from flask import Blueprint, request, jsonify
from db import get_connection
from auth import get_actor, AuthError
from services import repack_service

bp = Blueprint("repack", __name__, url_prefix="/api/repack")


@bp.route("", methods=["GET"])
def list_batches():
    conn = get_connection()
    result = repack_service.list_repack_batches(conn, status=request.args.get("status"))
    conn.close()
    return jsonify({"batches": result})


@bp.route("/<batch_id>", methods=["GET"])
def get_batch(batch_id):
    conn = get_connection()
    batch = repack_service.get_repack_batch(conn, batch_id)
    conn.close()
    if not batch:
        return jsonify({"error": "not_found"}), 404
    return jsonify(batch)


@bp.route("", methods=["POST"])
def create_batch():
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        result = repack_service.create_repack_batch(
            conn, actor["id"],
            source_item_id=data["source_item_id"],
            output_item_id=data["output_item_id"],
            input_qty_consumed=float(data["input_qty_consumed"]),
            pack_name=data["pack_name"],
            qty_packs=int(data["qty_packs"]),
            weight_per_pack=float(data["weight_per_pack"]),
            location_id=data["location_id"],
        )
        if "error" in result:
            return jsonify(result), 409
        return jsonify(result), 201
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()
