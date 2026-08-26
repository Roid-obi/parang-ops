"""
ledger.py — THE CORE ENGINE.

Per the spec's central principle: no table stores an editable "current
quantity". Every quantity anywhere in the product is a derived SUM over
`inventory_transactions`. Every module (Purchasing, Repack, Prep Log, Opname,
Sales) posts through `post_transaction()` below, and every module reads
current stock through `get_current_stock()` below. Nothing else is allowed
to touch `inventory_transactions` directly, and nothing else is allowed to
compute stock some other way.
"""
from db import new_id
from datetime import datetime, timedelta


class InsufficientStockError(Exception):
    """Raised when an operation would drive current_stock below zero."""
    pass


def get_current_stock(conn, item_id: str) -> float:
    """The one and only way stock quantity is ever computed. Base UoM units."""
    row = conn.execute(
        "SELECT COALESCE(SUM(qty_delta), 0) AS qty "
        "FROM inventory_transactions WHERE item_id = ?",
        (item_id,),
    ).fetchone()
    return row["qty"]


def get_current_stock_bulk(conn, item_ids: list) -> dict:
    if not item_ids:
        return {}
    placeholders = ",".join("?" for _ in item_ids)
    rows = conn.execute(
        f"""SELECT item_id, COALESCE(SUM(qty_delta), 0) AS qty
            FROM inventory_transactions WHERE item_id IN ({placeholders})
            GROUP BY item_id""",
        item_ids,
    ).fetchall()
    result = {i: 0.0 for i in item_ids}
    for r in rows:
        result[r["item_id"]] = r["qty"]
    return result


def post_transaction(
    conn,
    item_id: str,
    location_id: str,
    txn_type: str,
    qty_delta: float,
    ref_document_type: str,
    ref_document_id: str,
    actor_id: str,
    notes: str = None,
    idempotency_key: str = None,
    allow_negative: bool = False,
):
    """
    Appends one immutable row to inventory_transactions.

    Guards enforced here (spec §9 Non-Functional Requirements):
      - Negative stock guard: blocks any negative-qty transaction that would
        drive current_stock below zero, UNLESS allow_negative=True (opname
        write-offs / corrections are allowed to explicitly zero or write down
        stock — everything else is not).
      - Idempotency: if idempotency_key is supplied and already exists, the
        insert is a silent no-op (safe retry), returning the existing row id.
    """
    if idempotency_key:
        existing = conn.execute(
            "SELECT id FROM inventory_transactions WHERE idempotency_key = ?",
            (idempotency_key,),
        ).fetchone()
        if existing:
            return existing["id"]

    if qty_delta < 0 and not allow_negative:
        current = get_current_stock(conn, item_id)
        if current + qty_delta < -1e-9:  # tiny epsilon for float rounding
            raise InsufficientStockError(
                f"Operation would drive item {item_id} to negative stock "
                f"(current={current}, attempted_delta={qty_delta})."
            )

    txn_id = new_id()
    conn.execute(
        """INSERT INTO inventory_transactions
           (id, item_id, location_id, txn_type, qty_delta, ref_document_type,
            ref_document_id, actor_id, notes, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (txn_id, item_id, location_id, txn_type, qty_delta, ref_document_type,
         ref_document_id, actor_id, notes, idempotency_key),
    )
    return txn_id


def recompute_weighted_avg_cost(conn, item_id: str, incoming_qty: float, incoming_price_per_base_unit: float):
    """
    Weighted-average costing (spec §1.3):
      new_avg = ((current_qty * current_avg) + (incoming_qty * incoming_price)) / (current_qty + incoming_qty)

    Called on every 'purchase' transaction. Caches the result on items.current_avg_cost.
    """
    row = conn.execute(
        "SELECT current_avg_cost FROM items WHERE id = ?", (item_id,)
    ).fetchone()
    current_avg = row["current_avg_cost"] or 0.0
    current_qty = get_current_stock(conn, item_id)

    denominator = current_qty + incoming_qty
    if denominator <= 0:
        new_avg = incoming_price_per_base_unit
    else:
        new_avg = ((current_qty * current_avg) + (incoming_qty * incoming_price_per_base_unit)) / denominator

    conn.execute(
        "UPDATE items SET current_avg_cost = ?, updated_at = datetime('now') WHERE id = ?",
        (new_avg, item_id),
    )
    return new_avg


def compute_stock_status(current_stock: float, trigger_level: float, is_expired: bool = False) -> str:
    """
    Codified 4-tier health state machine (spec §4.4 / §1.4).
    Thresholds are ratios of trigger_level. Kept as constants here; promote to
    a `system_settings` table if per-category tuning is needed later.
    """
    if is_expired:
        return "Critical"
    if trigger_level <= 0:
        return "Healthy" if current_stock > 0 else "Critical"

    ratio = current_stock / trigger_level
    if current_stock <= 0:
        return "Critical"
    elif ratio < 0.25:
        return "Critical"
    elif ratio < 0.75:
        return "Low Stock"
    elif ratio < 1.0:
        return "Monitoring"
    else:
        return "Healthy"


def convert_purchase_to_base(qty_in_purchase_uom: float, purchase_to_base_factor: float) -> float:
    return qty_in_purchase_uom * purchase_to_base_factor


def convert_base_to_consumption(qty_in_base: float, base_to_consumption_factor: float) -> float:
    return qty_in_base * base_to_consumption_factor


def convert_consumption_to_base(qty_in_consumption: float, base_to_consumption_factor: float) -> float:
    if base_to_consumption_factor == 0:
        return 0
    return qty_in_consumption / base_to_consumption_factor


def compute_expiry_date(produced_at_iso: str, shelf_life_days) -> str:
    if not shelf_life_days:
        return None
    produced = datetime.fromisoformat(produced_at_iso.replace("Z", ""))
    return (produced + timedelta(days=shelf_life_days)).date().isoformat()
