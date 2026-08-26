"""
repack_service.py — Repacked Stock module (spec §3)

Handles bulk-to-pack conversion with:
  - Blocking validation: cannot consume more raw material than is on hand
  - Auto-computed yield loss (input vs. output)
  - Auto-generated, collision-proof lot IDs: {SKU}-{YYYYMMDD}-{sequence}
  - Expiry inherited from the source item's shelf_life_days
"""
import re
from datetime import datetime
from db import new_id
from ledger import (
    post_transaction, get_current_stock, compute_expiry_date,
    InsufficientStockError,
)
from services.audit import log_audit

YIELD_LOSS_TOLERANCE_PCT = 5.0  # flags for manager review above this, does not block


def _sku_prefix(item_name: str) -> str:
    """Derives a short uppercase prefix for lot IDs, e.g. 'Espresso Blend No. 1' -> 'ESP-BLE'."""
    words = re.findall(r"[A-Za-z0-9]+", item_name.upper())
    letters = "".join(w[:3] for w in words[:2])
    return letters[:8] if letters else "ITEM"


def _next_lot_sequence(conn, date_str: str, prefix: str) -> str:
    """Returns the next letter suffix (A, B, C, ...) for lots created on the same day/prefix."""
    existing = conn.execute(
        "SELECT lot_id FROM repack_batches WHERE lot_id LIKE ?",
        (f"{prefix}-{date_str}-%",),
    ).fetchall()
    used = {row["lot_id"].split("-")[-1] for row in existing}
    for i in range(26):
        letter = chr(ord("A") + i)
        if letter not in used:
            return letter
    return str(len(existing) + 1)  # fallback beyond 26 same-day runs


def create_repack_batch(conn, actor_id: str, source_item_id: str, output_item_id: str,
                         input_qty_consumed: float, pack_name: str, qty_packs: int,
                         weight_per_pack: float, location_id: str):
    source_item = conn.execute("SELECT * FROM items WHERE id = ?", (source_item_id,)).fetchone()
    output_item = conn.execute("SELECT * FROM items WHERE id = ?", (output_item_id,)).fetchone()
    if not source_item or not output_item:
        return {"error": "not_found"}

    # --- Blocking validation: enough raw stock on hand? (spec §3.3) ----------
    available = get_current_stock(conn, source_item_id)
    if input_qty_consumed > available + 1e-9:
        return {
            "error": "insufficient_stock",
            "message": f"Cannot consume {input_qty_consumed} {source_item['base_uom']} — "
                       f"only {available} {source_item['base_uom']} available.",
        }

    # --- Output quantity + yield loss (spec §3.1) -----------------------------
    output_qty_in_consumption_uom = qty_packs * weight_per_pack
    output_qty_base = output_qty_in_consumption_uom / output_item["base_to_consumption_factor"]

    yield_loss_qty = input_qty_consumed - output_qty_base
    yield_loss_pct = (yield_loss_qty / input_qty_consumed * 100) if input_qty_consumed > 0 else 0

    # --- Lot ID generation (fixes the collision issue found in the prototype) -
    prefix = _sku_prefix(output_item["name"])
    date_str = datetime.now().strftime("%Y%m%d")
    sequence = _next_lot_sequence(conn, date_str, prefix)
    lot_id = f"{prefix}-{date_str}-{sequence}"

    expiry_date = compute_expiry_date(datetime.now().isoformat(), source_item["shelf_life_days"])

    batch_id = new_id()
    conn.execute(
        """INSERT INTO repack_batches (
            id, lot_id, source_item_id, output_item_id, input_qty_consumed,
            output_qty_produced, yield_loss_qty, yield_loss_pct, pack_name,
            qty_packs, weight_per_pack, location_id, produced_by, expiry_date, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_stock')""",
        (batch_id, lot_id, source_item_id, output_item_id, input_qty_consumed,
         output_qty_base, yield_loss_qty, yield_loss_pct, pack_name, qty_packs,
         weight_per_pack, location_id, actor_id, expiry_date),
    )

    # --- Post the two-sided ledger transaction (spec §3.3) --------------------
    try:
        post_transaction(
            conn, source_item_id, source_item["location_id"], "repack_out",
            -input_qty_consumed, "repack_batch", batch_id, actor_id,
            notes=f"Repacked into lot {lot_id}",
        )
        post_transaction(
            conn, output_item_id, location_id, "repack_in",
            output_qty_base, "repack_batch", batch_id, actor_id,
            notes=f"Lot {lot_id} produced",
        )
    except InsufficientStockError as e:
        conn.rollback()
        return {"error": "insufficient_stock", "message": str(e)}

    log_audit(conn, "repack_batches", batch_id, actor_id, "create", new_value=lot_id)
    conn.commit()

    result = get_repack_batch(conn, batch_id)
    result["yield_warning"] = yield_loss_pct > YIELD_LOSS_TOLERANCE_PCT
    return result


def get_repack_batch(conn, batch_id: str):
    row = conn.execute(
        """SELECT rb.*, si.name AS source_item_name, oi.name AS output_item_name,
                  u.name AS produced_by_name
           FROM repack_batches rb
           JOIN items si ON si.id = rb.source_item_id
           JOIN items oi ON oi.id = rb.output_item_id
           JOIN users u ON u.id = rb.produced_by
           WHERE rb.id = ?""",
        (batch_id,),
    ).fetchone()
    return dict(row) if row else None


def list_repack_batches(conn, status: str = None):
    query = """SELECT rb.*, si.name AS source_item_name, oi.name AS output_item_name,
                      u.name AS produced_by_name
               FROM repack_batches rb
               JOIN items si ON si.id = rb.source_item_id
               JOIN items oi ON oi.id = rb.output_item_id
               JOIN users u ON u.id = rb.produced_by
               WHERE 1=1"""
    params = []
    if status:
        query += " AND rb.status = ?"
        params.append(status)
    query += " ORDER BY rb.produced_at DESC"
    rows = conn.execute(query, params).fetchall()

    # Auto-expire lots whose expiry_date has passed (spec §3.3 scheduled-job note;
    # done inline here for simplicity instead of a background job)
    today = datetime.now().date().isoformat()
    results = []
    for r in rows:
        d = dict(r)
        if d["expiry_date"] and d["expiry_date"] < today and d["status"] == "in_stock":
            conn.execute("UPDATE repack_batches SET status = 'expired' WHERE id = ?", (d["id"],))
            d["status"] = "expired"
        results.append(d)
    conn.commit()
    return results
