from flask import Blueprint, request, jsonify
from db import get_connection
from auth import get_actor, AuthError
from services import prep_service

bp = Blueprint("prep", __name__, url_prefix="/api/prep")


@bp.route("", methods=["GET"])
def list_batches():
    conn = get_connection()
    result = prep_service.list_prep_batches(
        conn,
        week_start=request.args.get("week_start"),
        week_end=request.args.get("week_end"),
        category=request.args.get("category"),
    )
    conn.close()
    return jsonify({"batches": result})


@bp.route("/current-week", methods=["GET"])
def current_week():
    start, end = prep_service.current_iso_week_bounds()
    return jsonify({"week_start": start, "week_end": end})


@bp.route("/recipe/<output_item_id>", methods=["GET"])
def get_recipe(output_item_id):
    conn = get_connection()
    recipe = prep_service.get_recipe_for_output(conn, output_item_id)
    conn.close()
    return jsonify({"recipe": recipe})


@bp.route("/preview", methods=["POST"])
def preview():
    conn = get_connection()
    data = request.get_json()
    result = prep_service.preview_consumption(conn, data["output_item_id"], float(data["qty_produced"]))
    conn.close()
    return jsonify({"preview": result})


@bp.route("", methods=["POST"])
def create_batch():
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        result = prep_service.create_prep_batch(
            conn, actor["id"], data["output_item_id"], float(data["qty_produced"]), data["location_id"]
        )
        if "error" in result:
            return jsonify(result), 409
        return jsonify(result), 201
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()
