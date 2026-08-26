"""
opname_service.py — Stock Adjustment / Opname module (spec §5)

The ONLY legitimate path by which current_stock can be corrected outside of
Purchase / Repack / Prep / Sale. Enforces a two-person submit -> approve
control: whoever counts and submits cannot also approve their own session.
"""
from db import new_id
from ledger import post_transaction, get_current_stock
from services.audit import log_audit


def create_session(conn, actor_id: str, location_id: str, item_ids: list = None):
    """
    Snapshots system_qty for every in-scope item at session-creation time.
    item_ids=None means "all active items at this location".
    """
    session_id = new_id()
    conn.execute(
        "INSERT INTO opname_sessions (id, location_id, status) VALUES (?, ?, 'in_progress')",
        (session_id, location_id),
    )

    if item_ids is None:
        rows = conn.execute(
            "SELECT id FROM items WHERE location_id = ? AND is_active = 1", (location_id,)
        ).fetchall()
        item_ids = [r["id"] for r in rows]

    for item_id in item_ids:
        system_qty = get_current_stock(conn, item_id)
        conn.execute(
            """INSERT INTO opname_lines (id, opname_session_id, item_id, system_qty)
               VALUES (?, ?, ?, ?)""",
            (new_id(), session_id, item_id, system_qty),
        )

    conn.commit()
    return get_session(conn, session_id)


def submit_counts(conn, actor_id: str, session_id: str, counts: list):
    """counts: [{opname_line_id, counted_qty, reason_code, notes}, ...]"""
    session = conn.execute("SELECT * FROM opname_sessions WHERE id = ?", (session_id,)).fetchone()
    if not session or session["status"] != "in_progress":
        return {"error": "invalid_state"}

    for c in counts:
        line = conn.execute("SELECT * FROM opname_lines WHERE id = ?", (c["opname_line_id"],)).fetchone()
        if not line:
            continue
        variance = c["counted_qty"] - line["system_qty"]
        if variance != 0 and not c.get("reason_code"):
            return {
                "error": "reason_required",
                "message": f"A reason_code is required for item {line['item_id']} (variance={variance}).",
            }
        conn.execute(
            "UPDATE opname_lines SET counted_qty = ?, variance = ?, reason_code = ?, notes = ? WHERE id = ?",
            (c["counted_qty"], variance, c.get("reason_code"), c.get("notes"), line["id"]),
        )

    conn.execute(
        "UPDATE opname_sessions SET status = 'submitted', submitted_by = ? WHERE id = ?",
        (actor_id, session_id),
    )
    log_audit(conn, "opname_sessions", session_id, actor_id, "update", "status", "in_progress", "submitted")
    conn.commit()
    return get_session(conn, session_id)


def approve_session(conn, actor_id: str, actor_role: str, session_id: str):
    """
    Posts opname_adjustment transactions for every variance. Requires manager
    role AND a different person than whoever submitted (two-person control,
    spec §0.5 / §5.3).
    """
    if actor_role != "manager":
        return {"error": "forbidden", "message": "Only a manager can approve an opname session."}

    session = conn.execute("SELECT * FROM opname_sessions WHERE id = ?", (session_id,)).fetchone()
    if not session or session["status"] != "submitted":
        return {"error": "invalid_state"}
    if session["submitted_by"] == actor_id:
        return {"error": "self_approval_blocked",
                "message": "The person who submitted the count cannot also approve it."}

    lines = conn.execute(
        "SELECT * FROM opname_lines WHERE opname_session_id = ?", (session_id,)
    ).fetchall()

    for line in lines:
        if line["variance"] and abs(line["variance"]) > 1e-9:
            item = conn.execute("SELECT * FROM items WHERE id = ?", (line["item_id"],)).fetchone()
            post_transaction(
                conn, line["item_id"], item["location_id"], "opname_adjustment",
                line["variance"], "opname_session", session_id, actor_id,
                notes=f"{line['reason_code']}: {line['notes'] or ''}".strip(),
                allow_negative=True,  # opname is explicitly the sanctioned write-down path
            )

    conn.execute(
        "UPDATE opname_sessions SET status = 'approved', approved_by = ? WHERE id = ?",
        (actor_id, session_id),
    )
    log_audit(conn, "opname_sessions", session_id, actor_id, "update", "status", "submitted", "approved")
    conn.commit()
    return get_session(conn, session_id)


def reject_session(conn, actor_id: str, actor_role: str, session_id: str, reason: str = None):
    if actor_role != "manager":
        return {"error": "forbidden"}
    conn.execute(
        "UPDATE opname_sessions SET status = 'rejected' WHERE id = ? AND status = 'submitted'",
        (session_id,),
    )
    log_audit(conn, "opname_sessions", session_id, actor_id, "update", "status", "submitted", "rejected")
    conn.commit()
    return get_session(conn, session_id)


def get_session(conn, session_id: str):
    session = conn.execute("SELECT * FROM opname_sessions WHERE id = ?", (session_id,)).fetchone()
    if not session:
        return None
    lines = conn.execute(
        """SELECT ol.*, i.name AS item_name, i.base_uom
           FROM opname_lines ol JOIN items i ON i.id = ol.item_id
           WHERE ol.opname_session_id = ?""",
        (session_id,),
    ).fetchall()
    d = dict(session)
    d["lines"] = [dict(l) for l in lines]
    return d


def list_sessions(conn, status: str = None):
    query = "SELECT * FROM opname_sessions WHERE 1=1"
    params = []
    if status:
        query += " AND status = ?"
        params.append(status)
    query += " ORDER BY created_at DESC"
    rows = conn.execute(query, params).fetchall()
    return [get_session(conn, r["id"]) for r in rows]
