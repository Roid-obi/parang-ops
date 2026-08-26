from flask import Blueprint, request, jsonify
from db import get_connection
from auth import get_actor, AuthError
from services import items_service

bp = Blueprint("items", __name__, url_prefix="/api/items")


@bp.route("", methods=["GET"])
def list_items():
    conn = get_connection()
    result = items_service.list_items(
        conn,
        search=request.args.get("search"),
        category=request.args.get("category"),
        page=int(request.args.get("page", 1)),
        page_size=int(request.args.get("page_size", 20)),
    )
    conn.close()
    return jsonify(result)


@bp.route("/<item_id>", methods=["GET"])
def get_item(item_id):
    conn = get_connection()
    item = items_service.get_item(conn, item_id)
    conn.close()
    if not item:
        return jsonify({"error": "not_found"}), 404
    return jsonify(item)


@bp.route("", methods=["POST"])
def create_item():
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        skip_check = bool(data.pop("skip_fuzzy_check", False))
        item = items_service.create_item(conn, actor["id"], data, skip_fuzzy_check=skip_check)
        return jsonify(item), 201
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    except ValueError as e:
        return jsonify(e.args[0]), 409
    finally:
        conn.close()


@bp.route("/<item_id>", methods=["PUT"])
def update_item(item_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        item = items_service.update_item(conn, actor["id"], item_id, request.get_json())
        if not item:
            return jsonify({"error": "not_found"}), 404
        return jsonify(item)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    except ValueError as e:
        return jsonify(e.args[0]), 409
    finally:
        conn.close()


@bp.route("/<item_id>", methods=["DELETE"])
def delete_item(item_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        result = items_service.delete_item(conn, actor["id"], item_id)
        if "error" in result:
            return jsonify(result), 409
        return jsonify(result)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/check-duplicate", methods=["GET"])
def check_duplicate():
    """Lets the frontend live-check for near-duplicate names as the user types,
    before they even submit the Add New Stock / Unplanned Purchase form."""
    conn = get_connection()
    matches = items_service.find_fuzzy_matches(
        conn, request.args.get("name", ""), request.args.get("location_id")
    )
    conn.close()
    return jsonify({"matches": matches})
