"""
sales_service.py — Product/Sales BOM integration (spec §8)

Not one of the original 5 mockup screens, but included because it's what
makes Stock List numbers move in real time as the cafe actually operates,
instead of only moving when someone manually logs a purchase/prep/opname.
This endpoint simulates what a real POS integration would call on every sale.
"""
from db import new_id
from ledger import post_transaction, get_current_stock, InsufficientStockError


def get_product_recipe(conn, product_id: str):
    rows = conn.execute(
        """SELECT rb.*, i.name AS component_name, i.base_uom, i.consumption_uom,
                  i.base_to_consumption_factor
           FROM recipe_bom rb JOIN items i ON i.id = rb.component_item_id
           WHERE rb.parent_type = 'product' AND rb.parent_id = ?""",
        (product_id,),
    ).fetchall()
    return [dict(r) for r in rows]


def simulate_sale(conn, actor_id: str, product_id: str, qty_sold: int, location_id: str):
    product = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if not product:
        return {"error": "not_found"}

    recipe = get_product_recipe(conn, product_id)
    if not recipe:
        return {"error": "no_recipe", "message": f"No recipe_bom defined for {product['name']}."}

    sale_id = new_id()
    consumed = []
    try:
        for comp in recipe:
            # qty_required is stored per spec in the component's consumption_uom
            # (e.g. ml, g) — must be converted to base_uom (e.g. L, kg) before
            # it means anything to the ledger, same conversion prep_service does.
            qty_consumed_consumption_uom = comp["qty_required"] * qty_sold
            qty_consumed_base = qty_consumed_consumption_uom / comp["base_to_consumption_factor"]
            post_transaction(
                conn, comp["component_item_id"], location_id, "sale_consume",
                -qty_consumed_base, "sales_order", sale_id, actor_id,
                notes=f"{qty_sold}x {product['name']}",
            )
            consumed.append({
                "component_item_id": comp["component_item_id"],
                "component_name": comp["component_name"],
                "qty_consumed": qty_consumed_base,
                "base_uom": comp["base_uom"],
                "remaining_stock": get_current_stock(conn, comp["component_item_id"]),
            })
    except InsufficientStockError as e:
        conn.rollback()
        return {"error": "insufficient_stock", "message": str(e)}

    conn.commit()
    return {
        "sale_id": sale_id,
        "product_name": product["name"],
        "qty_sold": qty_sold,
        "revenue": product["price"] * qty_sold,
        "consumed_components": consumed,
    }


def list_products(conn):
    rows = conn.execute("SELECT * FROM products WHERE is_active = 1").fetchall()
    return [dict(r) for r in rows]
