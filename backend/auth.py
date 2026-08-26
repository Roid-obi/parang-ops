"""
auth.py — DEMO-GRADE actor resolution.

Real production auth (sessions/JWT/SSO) is out of scope for this build, but
every role-gated business rule in the spec (§0.5) still needs to be enforced
correctly, so this resolves "who is calling" from an X-User-Id header and
loads their ROLE FROM THE DATABASE (never trusts a client-supplied role
header) — swap this module out for real auth middleware later without
touching any service-layer code, since services only ever receive
(actor_id, actor_role) as plain arguments.
"""
from flask import request, jsonify


class AuthError(Exception):
    def __init__(self, message, status=401):
        self.message = message
        self.status = status


def get_actor(conn):
    user_id = request.headers.get("X-User-Id")
    if not user_id:
        raise AuthError("Missing X-User-Id header.")
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise AuthError(f"Unknown user id '{user_id}'.")
    return {"id": row["id"], "role": row["role"], "name": row["name"]}


def require_role(actor, *allowed_roles):
    if actor["role"] not in allowed_roles:
        raise AuthError(
            f"Role '{actor['role']}' is not permitted to perform this action "
            f"(requires one of {allowed_roles}).",
            status=403,
        )
