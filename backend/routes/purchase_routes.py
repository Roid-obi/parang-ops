from flask import Blueprint, request, jsonify
from db import get_connection
from auth import get_actor, AuthError
from services import purchase_service

bp = Blueprint("purchases", __name__, url_prefix="/api/purchases")


@bp.route("", methods=["GET"])
def list_purchases():
    conn = get_connection()
    result = purchase_service.list_purchase_orders(
        conn, source_type=request.args.get("source_type"), status=request.args.get("status")
    )
    conn.close()
    return jsonify({"purchase_orders": result})


@bp.route("/<po_id>", methods=["GET"])
def get_purchase(po_id):
    conn = get_connection()
    po = purchase_service.get_purchase_order(conn, po_id)
    conn.close()
    if not po:
        return jsonify({"error": "not_found"}), 404
    return jsonify(po)


@bp.route("/planned", methods=["POST"])
def create_planned():
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        po = purchase_service.create_planned_purchase(
            conn, actor["id"], data["supplier_id"], data["line_items"],
            data.get("expected_delivery_date"),
        )
        return jsonify(po), 201
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/planned/<po_id>/approve", methods=["POST"])
def approve_planned(po_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        result = purchase_service.approve_purchase_order(conn, actor["id"], actor["role"], po_id)
        if "error" in result:
            status = 403 if result["error"] == "forbidden" else 409
            return jsonify(result), status
        return jsonify(result)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/planned/<po_id>/receive", methods=["POST"])
def receive_planned(po_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        result = purchase_service.receive_goods(conn, actor["id"], po_id, data["receipts"])
        if "error" in result:
            return jsonify(result), 409
        return jsonify(result)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/planned/<po_id>/reconcile", methods=["POST"])
def reconcile_planned(po_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        result = purchase_service.reconcile_purchase_order(conn, actor["id"], actor["role"], po_id)
        if "error" in result:
            status = 403 if result["error"] == "forbidden" else 409
            return jsonify(result), status
        return jsonify(result)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/unplanned", methods=["POST"])
def create_unplanned():
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        result = purchase_service.create_unplanned_purchase(
            conn, actor["id"], data.get("supplier_name"), data["line_items"],
            skip_fuzzy_check=bool(data.get("skip_fuzzy_check", False)),
        )
        if isinstance(result, dict) and result.get("error") == "possible_duplicate":
            return jsonify(result), 409
        return jsonify(result), 201
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()
