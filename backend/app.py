"""
app.py — Parang Ops backend entrypoint.

Run with:  python3 app.py
Serves the REST API under /api/* AND the static frontend at / (so the whole
thing runs as one process with zero CORS/proxy configuration needed).
"""
import os
from flask import Flask, send_from_directory, jsonify
from db import reset_and_init_db, seed_demo_data, db_exists

from routes import items_routes, purchase_routes, repack_routes, prep_routes, opname_routes, dashboard_routes

FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend")

app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")

app.register_blueprint(items_routes.bp)
app.register_blueprint(purchase_routes.bp)
app.register_blueprint(repack_routes.bp)
app.register_blueprint(prep_routes.bp)
app.register_blueprint(opname_routes.bp)
app.register_blueprint(dashboard_routes.bp)


@app.route("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


@app.route("/api/admin/reset-demo-data", methods=["POST"])
def reset_demo_data():
    """Convenience endpoint for the demo — wipes and reseeds the DB."""
    reset_and_init_db()
    seed_demo_data()
    return jsonify({"status": "reset_complete"})


@app.errorhandler(404)
def not_found(e):
    if "/api/" in str(e):
        return jsonify({"error": "not_found"}), 404
    return send_from_directory(FRONTEND_DIR, "index.html")


if __name__ == "__main__":
    if not db_exists():
        print("No database found — initializing schema and seeding demo data...")
        reset_and_init_db()
        seed_demo_data()
        print("Done.")
    port = int(os.environ.get("PORT", 8000))
    app.run(host="0.0.0.0", port=port, debug=True)
