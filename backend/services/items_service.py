"""
items_service.py — Stock List module (spec §1)

Implements:
  - CRUD over `items` master data (quantity fields are NEVER writable here —
    only through ledger-posting endpoints, per the core principle)
  - Fuzzy-match duplicate detection on item name (spec §1.7, §2.2)
  - Computed fields: current_stock, total_value, stock_status
"""
import difflib
from db import new_id
from ledger import get_current_stock_bulk, compute_stock_status
from services.audit import log_audit

FUZZY_MATCH_THRESHOLD = 0.82  # SequenceMatcher ratio; tune per real-world testing


def normalize(name: str) -> str:
    return " ".join(name.strip().lower().split())


def find_fuzzy_matches(conn, candidate_name: str, location_id: str = None):
    """
    Returns existing active items whose normalized name is similar enough to
    `candidate_name` that the caller should be warned before creating a new
    SKU. This is what stands between the Unplanned Purchase flow and silent
    catalog fragmentation ("Espresso Blend No. 1" vs "espresso blend 1").
    """
    query = "SELECT id, name FROM items WHERE is_active = 1"
    params = []
    if location_id:
        query += " AND location_id = ?"
        params.append(location_id)
    rows = conn.execute(query, params).fetchall()

    candidate_norm = normalize(candidate_name)
    matches = []
    for r in rows:
        ratio = difflib.SequenceMatcher(None, candidate_norm, normalize(r["name"])).ratio()
        if ratio >= FUZZY_MATCH_THRESHOLD:
            matches.append({"id": r["id"], "name": r["name"], "similarity": round(ratio, 3)})
    return sorted(matches, key=lambda m: -m["similarity"])


def _hydrate(conn, item_rows):
    """Attaches computed current_stock / total_value / stock_status to raw item rows."""
    item_ids = [r["id"] for r in item_rows]
    stock_map = get_current_stock_bulk(conn, item_ids)
    result = []
    for r in item_rows:
        d = dict(r)
        current_stock = stock_map.get(d["id"], 0.0)
        d["current_stock"] = current_stock
        d["total_value"] = round(current_stock * d["current_avg_cost"], 2)
        d["stock_status"] = compute_stock_status(current_stock, d["trigger_level"])
        result.append(d)
    return result


def list_items(conn, search: str = None, category: str = None, page: int = 1, page_size: int = 20):
    query = "SELECT * FROM items WHERE is_active = 1"
    params = []
    if search:
        query += " AND name LIKE ?"
        params.append(f"%{search}%")
    if category:
        query += " AND category = ?"
        params.append(category)

    count_row = conn.execute(
        query.replace("SELECT *", "SELECT COUNT(*) AS c"), params
    ).fetchone()
    total = count_row["c"]

    query += " ORDER BY name LIMIT ? OFFSET ?"
    params += [page_size, (page - 1) * page_size]
    rows = conn.execute(query, params).fetchall()

    return {
        "items": _hydrate(conn, rows),
        "total": total,
        "page": page,
        "page_size": page_size,
    }


def get_item(conn, item_id: str):
    row = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    if not row:
        return None
    return _hydrate(conn, [row])[0]


def create_item(conn, actor_id: str, data: dict, skip_fuzzy_check: bool = False):
    """
    Raises ValueError with a `fuzzy_matches` payload if near-duplicates exist
    and skip_fuzzy_check is False, so the caller (route layer) can surface a
    "did you mean...?" confirmation before the client retries with
    skip_fuzzy_check=True.
    """
    name = data["name"].strip()
    if not skip_fuzzy_check:
        matches = find_fuzzy_matches(conn, name, data.get("location_id"))
        if matches:
            raise ValueError({"code": "possible_duplicate", "matches": matches})

    item_id = new_id()
    conn.execute(
        """INSERT INTO items (
            id, name, name_normalized, category, sub_category, base_uom,
            purchase_uom, purchase_to_base_factor, consumption_uom,
            base_to_consumption_factor, trigger_level, reorder_qty,
            shelf_life_days, preferred_supplier_id, location_id, current_avg_cost
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            item_id, name, normalize(name), data["category"], data["sub_category"],
            data["base_uom"], data["purchase_uom"], data["purchase_to_base_factor"],
            data["consumption_uom"], data["base_to_consumption_factor"],
            data.get("trigger_level", 0), data.get("reorder_qty", 0),
            data.get("shelf_life_days"), data.get("preferred_supplier_id"),
            data["location_id"], data.get("initial_price_per_base_unit", 0),
        ),
    )
    log_audit(conn, "items", item_id, actor_id, "create", new_value=name)
    conn.commit()
    return get_item(conn, item_id)


def update_item(conn, actor_id: str, item_id: str, data: dict):
    """
    Only non-quantity master-data fields are editable here. base_uom is
    intentionally NOT editable once transactions exist (spec §1.5) — changing
    it in place would corrupt every historical qty_delta's unit meaning.
    """
    existing = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    if not existing:
        return None

    has_txns = conn.execute(
        "SELECT 1 FROM inventory_transactions WHERE item_id = ? LIMIT 1", (item_id,)
    ).fetchone()
    if has_txns and "base_uom" in data and data["base_uom"] != existing["base_uom"]:
        raise ValueError({
            "code": "uom_locked",
            "message": "base_uom cannot change once transactions exist. "
                       "Create a new item and migrate stock via a transfer transaction."
        })

    editable_fields = [
        "name", "category", "sub_category", "purchase_uom",
        "purchase_to_base_factor", "consumption_uom", "base_to_consumption_factor",
        "trigger_level", "reorder_qty", "shelf_life_days", "preferred_supplier_id",
    ]
    updates, params = [], []
    for f in editable_fields:
        if f in data and data[f] != existing[f]:
            updates.append(f"{f} = ?")
            params.append(data[f])
            log_audit(conn, "items", item_id, actor_id, "update", f, existing[f], data[f])
    if "name" in data:
        updates.append("name_normalized = ?")
        params.append(normalize(data["name"]))

    if updates:
        updates.append("updated_at = datetime('now')")
        params.append(item_id)
        conn.execute(f"UPDATE items SET {', '.join(updates)} WHERE id = ?", params)
        conn.commit()

    return get_item(conn, item_id)


def delete_item(conn, actor_id: str, item_id: str):
    """Soft delete only. Blocked if current_stock > 0 or referenced by a BOM (spec §1.7)."""
    item = get_item(conn, item_id)
    if not item:
        return {"error": "not_found"}
    if item["current_stock"] > 0:
        return {"error": "has_stock", "message": "Zero out stock via Opname write-off before deleting."}

    bom_refs = conn.execute(
        "SELECT COUNT(*) AS c FROM recipe_bom WHERE component_item_id = ?", (item_id,)
    ).fetchone()
    if bom_refs["c"] > 0:
        return {"error": "in_use", "message": f"Item is used in {bom_refs['c']} recipe(s)."}

    conn.execute("UPDATE items SET is_active = 0, updated_at = datetime('now') WHERE id = ?", (item_id,))
    log_audit(conn, "items", item_id, actor_id, "delete")
    conn.commit()
    return {"success": True}
