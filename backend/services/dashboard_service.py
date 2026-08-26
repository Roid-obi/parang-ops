"""
dashboard_service.py — Utility module (spec §6)

Every figure here is a live aggregate over inventory_transactions /
repack_batches / purchase_orders — never a cached or manually-set number
(spec §6.2).
"""
from datetime import datetime, timedelta
from ledger import get_current_stock_bulk, compute_stock_status

EXPIRING_SOON_DAYS = 3


def get_overview(conn, location_id: str = None):
    query = "SELECT * FROM items WHERE is_active = 1"
    params = []
    if location_id:
        query += " AND location_id = ?"
        params.append(location_id)
    items = conn.execute(query, params).fetchall()

    item_ids = [i["id"] for i in items]
    stock_map = get_current_stock_bulk(conn, item_ids)

    available, critical = [], []
    total_value = 0.0
    for i in items:
        current_stock = stock_map.get(i["id"], 0.0)
        status = compute_stock_status(current_stock, i["trigger_level"])
        total_value += current_stock * i["current_avg_cost"]
        entry = {
            "item_id": i["id"],
            "name": i["name"],
            "category": i["category"],
            "sub_category": i["sub_category"],
            "current_stock": current_stock,
            "base_uom": i["base_uom"],
            "status": status,
        }
        if status == "Critical":
            critical.append(entry)
        else:
            available.append(entry)

    # --- Expiring soon: repacked lots within EXPIRING_SOON_DAYS -------------
    today = datetime.now().date()
    cutoff = (today + timedelta(days=EXPIRING_SOON_DAYS)).isoformat()
    expiring_rows = conn.execute(
        """SELECT rb.lot_id, rb.expiry_date, oi.name AS item_name, rb.qty_packs
           FROM repack_batches rb JOIN items oi ON oi.id = rb.output_item_id
           WHERE rb.status = 'in_stock' AND rb.expiry_date IS NOT NULL AND rb.expiry_date <= ?
           ORDER BY rb.expiry_date ASC""",
        (cutoff,),
    ).fetchall()
    expiring_soon = [dict(r) for r in expiring_rows]

    # --- Pending deliveries: approved / partially_received POs --------------
    pending_rows = conn.execute(
        """SELECT id, source_type, status, expected_delivery_date, supplier_id
           FROM purchase_orders WHERE status IN ('approved', 'partially_received')
           ORDER BY expected_delivery_date ASC"""
    ).fetchall()
    pending_deliveries = [dict(r) for r in pending_rows]

    return {
        "total_value": round(total_value, 2),
        "critical_alert_count": len(critical),
        "available_stocks": {"count": len(available), "items": available},
        "critical_depletion": {"count": len(critical), "items": critical},
        "expiring_soon": {"count": len(expiring_soon), "items": expiring_soon},
        "pending_deliveries": {"count": len(pending_deliveries), "orders": pending_deliveries},
    }
