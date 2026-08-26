"""
prep_service.py — Preparation Log module (spec §4)

Handles weekly batch processing of semi-finished goods (syrups, toppings,
etc). Each prep batch looks up its recipe_bom, auto-computes and posts
consumption transactions for every raw-material component, and posts a
matching production transaction for the output item — atomically.
"""
from datetime import datetime, timedelta
from db import new_id
from ledger import post_transaction, get_current_stock, compute_stock_status, InsufficientStockError
from services.audit import log_audit


def get_recipe_for_output(conn, output_item_id: str):
    rows = conn.execute(
        """SELECT rb.*, i.name AS component_name, i.base_uom, i.consumption_uom,
                  i.base_to_consumption_factor
           FROM recipe_bom rb JOIN items i ON i.id = rb.component_item_id
           WHERE rb.parent_type = 'prep_output' AND rb.parent_id = ?""",
        (output_item_id,),
    ).fetchall()
    return [dict(r) for r in rows]


def preview_consumption(conn, output_item_id: str, qty_produced: float):
    """Used by the UI to show 'this will consume X, Y, Z' before the user confirms save."""
    recipe = get_recipe_for_output(conn, output_item_id)
    preview = []
    for comp in recipe:
        qty_consumed_consumption_uom = comp["qty_required"] * qty_produced
        qty_consumed_base = qty_consumed_consumption_uom / comp["base_to_consumption_factor"]
        available = get_current_stock(conn, comp["component_item_id"])
        preview.append({
            "component_item_id": comp["component_item_id"],
            "component_name": comp["component_name"],
            "qty_consumed_base": round(qty_consumed_base, 4),
            "base_uom": comp["base_uom"],
            "available": available,
            "sufficient": available >= qty_consumed_base,
        })
    return preview


def create_prep_batch(conn, actor_id: str, output_item_id: str, qty_produced: float, location_id: str):
    output_item = conn.execute("SELECT * FROM items WHERE id = ?", (output_item_id,)).fetchone()
    if not output_item:
        return {"error": "not_found"}

    recipe = get_recipe_for_output(conn, output_item_id)
    if not recipe:
        return {"error": "no_recipe", "message": f"No recipe_bom defined for {output_item['name']}."}

    preview = preview_consumption(conn, output_item_id, qty_produced)
    insufficient = [p for p in preview if not p["sufficient"]]
    if insufficient:
        return {
            "error": "insufficient_stock",
            "message": "Not enough raw material to prep this batch.",
            "shortfalls": insufficient,
        }

    batch_id = new_id()
    conn.execute(
        """INSERT INTO prep_batches (id, output_item_id, qty_produced, location_id, prepared_by)
           VALUES (?, ?, ?, ?, ?)""",
        (batch_id, output_item_id, qty_produced, location_id, actor_id),
    )

    try:
        for comp in preview:
            conn.execute(
                """INSERT INTO prep_batch_consumption (id, prep_batch_id, component_item_id, qty_consumed)
                   VALUES (?, ?, ?, ?)""",
                (new_id(), batch_id, comp["component_item_id"], comp["qty_consumed_base"]),
            )
            post_transaction(
                conn, comp["component_item_id"], location_id, "prep_consume",
                -comp["qty_consumed_base"], "prep_batch", batch_id, actor_id,
                notes=f"Consumed for {output_item['name']} batch",
            )

        output_qty_base = qty_produced  # qty_produced is already expressed in output item's base_uom
        post_transaction(
            conn, output_item_id, location_id, "prep_produce",
            output_qty_base, "prep_batch", batch_id, actor_id,
            notes="Batch produced",
        )
    except InsufficientStockError as e:
        conn.rollback()
        return {"error": "insufficient_stock", "message": str(e)}

    log_audit(conn, "prep_batches", batch_id, actor_id, "create", new_value=str(qty_produced))
    conn.commit()
    return get_prep_batch(conn, batch_id)


def get_prep_batch(conn, batch_id: str):
    row = conn.execute(
        """SELECT pb.*, i.name AS output_item_name, i.trigger_level, i.shelf_life_days,
                  u.name AS prepared_by_name, u.avatar_initials
           FROM prep_batches pb
           JOIN items i ON i.id = pb.output_item_id
           JOIN users u ON u.id = pb.prepared_by
           WHERE pb.id = ?""",
        (batch_id,),
    ).fetchone()
    if not row:
        return None
    d = dict(row)
    current_stock = get_current_stock(conn, d["output_item_id"])
    d["current_stock"] = current_stock
    d["stock_status"] = compute_stock_status(current_stock, d["trigger_level"])
    return d


def list_prep_batches(conn, week_start: str = None, week_end: str = None, category: str = None):
    """
    week_start/week_end: ISO date strings. Replaces the original hardcoded
    "Week 1-4" tabs with a real date-range filter, so months with a 5th
    partial week resolve correctly (spec §4.5).
    """
    query = """SELECT pb.*, i.name AS output_item_name, i.category, i.trigger_level,
                      i.shelf_life_days, u.name AS prepared_by_name, u.avatar_initials
               FROM prep_batches pb
               JOIN items i ON i.id = pb.output_item_id
               JOIN users u ON u.id = pb.prepared_by
               WHERE 1=1"""
    params = []
    if week_start:
        query += " AND pb.prepared_at >= ?"
        params.append(week_start)
    if week_end:
        query += " AND pb.prepared_at <= ?"
        params.append(week_end)
    if category:
        query += " AND i.category = ?"
        params.append(category)
    query += " ORDER BY pb.prepared_at DESC"

    rows = conn.execute(query, params).fetchall()
    results = []
    for r in rows:
        d = dict(r)
        current_stock = get_current_stock(conn, d["output_item_id"])
        d["current_stock"] = current_stock
        d["stock_status"] = compute_stock_status(current_stock, d["trigger_level"])
        results.append(d)
    return results


def current_iso_week_bounds(reference_date: datetime = None):
    """Helper for the frontend's default filter — real ISO week, not a hardcoded label."""
    ref = reference_date or datetime.now()
    start = ref - timedelta(days=ref.weekday())
    end = start + timedelta(days=6)
    return start.date().isoformat(), end.date().isoformat()
