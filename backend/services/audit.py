from db import new_id


def log_audit(conn, entity_type, entity_id, actor_id, action, field_changed=None, old_value=None, new_value=None):
    conn.execute(
        """INSERT INTO audit_log
           (id, entity_type, entity_id, actor_id, action, field_changed, old_value, new_value)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (new_id(), entity_type, entity_id, actor_id, action, field_changed,
         str(old_value) if old_value is not None else None,
         str(new_value) if new_value is not None else None),
    )
