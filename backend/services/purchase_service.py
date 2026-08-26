"""
purchase_service.py — Dual Inbound Purchasing module (spec §2)

Planned Purchase:  draft -> approved -> (goods received) -> received/partially_received -> reconciled
Unplanned Purchase: created already 'received' (no draft/approval step — it already happened)

Both paths converge on the same ledger-posting logic (spec §2.3), and both
can register brand-new items inline (Unplanned always can; Planned only
references existing catalog items, matching the spec's distinction).
"""
from db import new_id
from ledger import post_transaction, recompute_weighted_avg_cost, convert_purchase_to_base
from services.items_service import create_item, find_fuzzy_matches, get_item
from services.audit import log_audit


def create_planned_purchase(conn, actor_id: str, supplier_id: str, line_items: list,
                             expected_delivery_date: str = None):
    """
    line_items: [{item_id, qty_ordered, price_per_purchase_unit}, ...]
    Existing catalog items only — Planned Purchase does not create new items
    (spec §2.1: "Must exist in master data").
    """
    po_id = new_id()
    conn.execute(
        """INSERT INTO purchase_orders
           (id, source_type, supplier_id, status, purchased_by, expected_delivery_date)
           VALUES (?, 'planned', ?, 'draft', ?, ?)""",
        (po_id, supplier_id, actor_id, expected_delivery_date),
    )
    for li in line_items:
        conn.execute(
            """INSERT INTO purchase_order_items
               (id, purchase_order_id, item_id, qty_ordered, price_per_purchase_unit)
               VALUES (?, ?, ?, ?, ?)""",
            (new_id(), po_id, li["item_id"], li["qty_ordered"], li["price_per_purchase_unit"]),
        )
    log_audit(conn, "purchase_orders", po_id, actor_id, "create", new_value="draft")
    conn.commit()
    return get_purchase_order(conn, po_id)


def approve_purchase_order(conn, actor_id: str, actor_role: str, po_id: str):
    """Requires manager role (spec §0.5, §2.1)."""
    if actor_role != "manager":
        return {"error": "forbidden", "message": "Only a manager can approve a purchase order."}

    po = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po:
        return {"error": "not_found"}
    if po["status"] != "draft":
        return {"error": "invalid_state", "message": f"Cannot approve a PO in '{po['status']}' state."}

    conn.execute(
        "UPDATE purchase_orders SET status = 'approved', approved_by = ?, updated_at = datetime('now') WHERE id = ?",
        (actor_id, po_id),
    )
    log_audit(conn, "purchase_orders", po_id, actor_id, "update", "status", "draft", "approved")
    conn.commit()
    return get_purchase_order(conn, po_id)


def receive_goods(conn, actor_id: str, po_id: str, receipts: list):
    """
    receipts: [{purchase_order_item_id, qty_received, condition_on_arrival}, ...]

    Posts a 'purchase' ledger transaction + recomputes weighted-avg cost for
    each line, and transitions the PO to 'received' or 'partially_received'
    depending on whether every line was fully received.
    """
    po = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po:
        return {"error": "not_found"}
    if po["status"] not in ("approved", "partially_received"):
        return {"error": "invalid_state", "message": f"Cannot receive goods for a PO in '{po['status']}' state."}

    all_lines = conn.execute(
        "SELECT * FROM purchase_order_items WHERE purchase_order_id = ?", (po_id,)
    ).fetchall()
    line_map = {l["id"]: l for l in all_lines}

    for r in receipts:
        line = line_map.get(r["purchase_order_item_id"])
        if not line:
            continue
        item = conn.execute("SELECT * FROM items WHERE id = ?", (line["item_id"],)).fetchone()

        qty_received_purchase_uom = r["qty_received"]
        qty_received_base = convert_purchase_to_base(qty_received_purchase_uom, item["purchase_to_base_factor"])
        price_per_base_unit = line["price_per_purchase_unit"] / item["purchase_to_base_factor"]

        if r.get("condition_on_arrival") != "rejected" and qty_received_base > 0:
            post_transaction(
                conn, item["id"], item["location_id"], "purchase", qty_received_base,
                "purchase_order", po_id, actor_id,
                notes=f"Received {qty_received_purchase_uom} {item['purchase_uom']}",
                idempotency_key=f"po-receive-{r['purchase_order_item_id']}",
            )
            recompute_weighted_avg_cost(conn, item["id"], qty_received_base, price_per_base_unit)
            conn.execute(
                "INSERT INTO item_price_history (id, item_id, ref_document_type, ref_document_id, price_per_purchase_unit) "
                "VALUES (?, ?, 'purchase_order', ?, ?)",
                (new_id(), item["id"], po_id, line["price_per_purchase_unit"]),
            )

        conn.execute(
            "UPDATE purchase_order_items SET qty_received = ?, condition_on_arrival = ? WHERE id = ?",
            (qty_received_purchase_uom, r.get("condition_on_arrival", "accepted"), line["id"]),
        )

    # Determine overall PO status: fully received only if every line's
    # qty_received >= qty_ordered (allowing rejected lines to still count as "resolved").
    refreshed_lines = conn.execute(
        "SELECT * FROM purchase_order_items WHERE purchase_order_id = ?", (po_id,)
    ).fetchall()
    fully_received = all(
        (l["qty_received"] is not None) and
        (l["qty_received"] >= l["qty_ordered"] or l["condition_on_arrival"] == "rejected")
        for l in refreshed_lines
    )
    new_status = "received" if fully_received else "partially_received"
    conn.execute(
        "UPDATE purchase_orders SET status = ?, updated_at = datetime('now') WHERE id = ?",
        (new_status, po_id),
    )
    log_audit(conn, "purchase_orders", po_id, actor_id, "update", "status", po["status"], new_status)
    conn.commit()
    return get_purchase_order(conn, po_id)


def reconcile_purchase_order(conn, actor_id: str, actor_role: str, po_id: str):
    if actor_role != "manager":
        return {"error": "forbidden"}
    po = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po or po["status"] not in ("received", "partially_received"):
        return {"error": "invalid_state"}
    conn.execute(
        "UPDATE purchase_orders SET status = 'reconciled', updated_at = datetime('now') WHERE id = ?",
        (po_id,),
    )
    conn.commit()
    return get_purchase_order(conn, po_id)


def create_unplanned_purchase(conn, actor_id: str, supplier_name_freeform: str, line_items: list,
                               skip_fuzzy_check: bool = False):
    """
    line_items: [{
        item_id (optional if is_new_item), is_new_item, new_item_data (if new),
        qty_received, price_per_purchase_unit
    }, ...]

    Always lands directly in 'received' status — an unplanned purchase means
    it already happened and was already paid for (spec §2.2).

    IMPORTANT: all new-item names are fuzzy-checked in a single pass BEFORE
    any item is created. items_service.create_item() commits internally (so
    it also works standalone via its own route), which means if duplicate
    detection happened interleaved with creation, a duplicate found on line 2
    would leave line 1's new item already permanently committed even though
    the whole submission should be rejected for user confirmation. Pre-
    validating everything up front avoids that partial-application state
    entirely, rather than requiring a rollback strategy after the fact.
    """
    if not skip_fuzzy_check:
        for li in line_items:
            if li.get("is_new_item"):
                matches = find_fuzzy_matches(
                    conn, li["new_item_data"]["name"], li["new_item_data"].get("location_id")
                )
                if matches:
                    return {
                        "error": "possible_duplicate",
                        "detail": {"code": "possible_duplicate", "item_name": li["new_item_data"]["name"], "matches": matches},
                    }

    po_id = new_id()
    conn.execute(
        """INSERT INTO purchase_orders
           (id, source_type, supplier_name_freeform, status, purchased_by)
           VALUES (?, 'unplanned', ?, 'received', ?)""",
        (po_id, supplier_name_freeform, actor_id),
    )

    created_items = []
    for li in line_items:
        if li.get("is_new_item"):
            # Already fuzzy-checked in the pre-validation pass above — safe to
            # force-create here regardless of the caller's original flag.
            item = create_item(conn, actor_id, li["new_item_data"], skip_fuzzy_check=True)
            item_id = item["id"]
            created_items.append(item)
        else:
            item_id = li["item_id"]
            item = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()

        qty_received_purchase_uom = li["qty_received"]
        qty_received_base = convert_purchase_to_base(qty_received_purchase_uom, item["purchase_to_base_factor"])
        price_per_base_unit = li["price_per_purchase_unit"] / item["purchase_to_base_factor"]

        conn.execute(
            """INSERT INTO purchase_order_items
               (id, purchase_order_id, item_id, qty_ordered, qty_received,
                price_per_purchase_unit, condition_on_arrival)
               VALUES (?, ?, ?, ?, ?, ?, 'accepted')""",
            (new_id(), po_id, item_id, qty_received_purchase_uom, qty_received_purchase_uom,
             li["price_per_purchase_unit"]),
        )

        post_transaction(
            conn, item_id, item["location_id"], "purchase", qty_received_base,
            "purchase_order", po_id, actor_id,
            notes="Unplanned purchase",
            idempotency_key=f"unplanned-{po_id}-{item_id}",
        )
        recompute_weighted_avg_cost(conn, item_id, qty_received_base, price_per_base_unit)
        conn.execute(
            "INSERT INTO item_price_history (id, item_id, ref_document_type, ref_document_id, price_per_purchase_unit) "
            "VALUES (?, ?, 'purchase_order', ?, ?)",
            (new_id(), item_id, po_id, li["price_per_purchase_unit"]),
        )

    log_audit(conn, "purchase_orders", po_id, actor_id, "create", new_value="unplanned/received")
    conn.commit()

    # Re-fetch created_items AFTER commit — the snapshots captured inside the
    # loop above were taken before this line item's own purchase transaction
    # was posted, so they'd otherwise report stale (pre-purchase) stock.
    created_items = [get_item(conn, i["id"]) for i in created_items]

    result = get_purchase_order(conn, po_id)
    result["created_items"] = created_items
    return result


def get_purchase_order(conn, po_id: str):
    po = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po:
        return None
    lines = conn.execute(
        """SELECT poi.*, i.name AS item_name, i.purchase_uom
           FROM purchase_order_items poi JOIN items i ON i.id = poi.item_id
           WHERE poi.purchase_order_id = ?""",
        (po_id,),
    ).fetchall()
    d = dict(po)
    d["line_items"] = [dict(l) for l in lines]
    d["total_price"] = sum((l["qty_ordered"] or 0) * l["price_per_purchase_unit"] for l in lines)
    return d


def list_purchase_orders(conn, source_type: str = None, status: str = None):
    query = "SELECT * FROM purchase_orders WHERE 1=1"
    params = []
    if source_type:
        query += " AND source_type = ?"
        params.append(source_type)
    if status:
        query += " AND status = ?"
        params.append(status)
    query += " ORDER BY created_at DESC"
    rows = conn.execute(query, params).fetchall()
    return [get_purchase_order(conn, r["id"]) for r in rows]
