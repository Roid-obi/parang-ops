from flask import Blueprint, request, jsonify
from db import get_connection
from auth import get_actor, AuthError
from services import dashboard_service, sales_service

bp = Blueprint("dashboard", __name__, url_prefix="/api")


@bp.route("/dashboard/overview", methods=["GET"])
def overview():
    conn = get_connection()
    result = dashboard_service.get_overview(conn, location_id=request.args.get("location_id"))
    conn.close()
    return jsonify(result)


@bp.route("/products", methods=["GET"])
def list_products():
    conn = get_connection()
    result = sales_service.list_products(conn)
    conn.close()
    return jsonify({"products": result})


@bp.route("/sales/simulate", methods=["POST"])
def simulate_sale():
    """Demonstrates spec §8: a POS sale auto-deducting raw stock via recipe_bom."""
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        result = sales_service.simulate_sale(
            conn, actor["id"], data["product_id"], int(data["qty_sold"]), data["location_id"]
        )
        if "error" in result:
            return jsonify(result), 409
        return jsonify(result), 201
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/meta", methods=["GET"])
def meta():
    """Bootstraps frontend dropdowns: users, locations, suppliers, categories, UoMs."""
    conn = get_connection()
    users = [dict(r) for r in conn.execute("SELECT id, name, role, avatar_initials FROM users").fetchall()]
    locations = [dict(r) for r in conn.execute("SELECT * FROM locations").fetchall()]
    suppliers = [dict(r) for r in conn.execute("SELECT * FROM suppliers").fetchall()]
    categories = [r["category"] for r in conn.execute("SELECT DISTINCT category FROM items").fetchall()]
    conn.close()
    return jsonify({
        "users": users,
        "locations": locations,
        "suppliers": suppliers,
        "categories": categories,
        "uom_options": ["kg", "g", "L", "ml", "pcs", "btl", "pack",
                         "sack_25kg", "sack_50kg", "carton_12L", "bag_5kg", "sleeve_50pcs"],
    })
