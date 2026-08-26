from flask import Blueprint, request, jsonify
from db import get_connection
from auth import get_actor, AuthError
from services import opname_service

bp = Blueprint("opname", __name__, url_prefix="/api/opname")


@bp.route("/sessions", methods=["GET"])
def list_sessions():
    conn = get_connection()
    result = opname_service.list_sessions(conn, status=request.args.get("status"))
    conn.close()
    return jsonify({"sessions": result})


@bp.route("/sessions/<session_id>", methods=["GET"])
def get_session(session_id):
    conn = get_connection()
    session = opname_service.get_session(conn, session_id)
    conn.close()
    if not session:
        return jsonify({"error": "not_found"}), 404
    return jsonify(session)


@bp.route("/sessions", methods=["POST"])
def create_session():
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        result = opname_service.create_session(
            conn, actor["id"], data["location_id"], data.get("item_ids")
        )
        return jsonify(result), 201
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/sessions/<session_id>/submit", methods=["POST"])
def submit_session(session_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json()
        result = opname_service.submit_counts(conn, actor["id"], session_id, data["counts"])
        if "error" in result:
            return jsonify(result), 409
        return jsonify(result)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/sessions/<session_id>/approve", methods=["POST"])
def approve_session(session_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        result = opname_service.approve_session(conn, actor["id"], actor["role"], session_id)
        if "error" in result:
            status = 403 if result["error"] in ("forbidden", "self_approval_blocked") else 409
            return jsonify(result), status
        return jsonify(result)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()


@bp.route("/sessions/<session_id>/reject", methods=["POST"])
def reject_session(session_id):
    conn = get_connection()
    try:
        actor = get_actor(conn)
        data = request.get_json(silent=True) or {}
        result = opname_service.reject_session(conn, actor["id"], actor["role"], session_id, data.get("reason"))
        if "error" in result:
            return jsonify(result), 403
        return jsonify(result)
    except AuthError as e:
        return jsonify({"error": e.message}), e.status
    finally:
        conn.close()
