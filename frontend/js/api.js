/**
 * api.js — thin fetch wrapper. Injects the demo "acting user" as X-User-Id
 * on every request so the backend's role-gated business rules (approve PO,
 * approve opname, etc.) can be exercised from the UI by switching users in
 * the sidebar.
 */
const API_BASE = "/api";

const AppState = {
  currentUserId: localStorage.getItem("parang_current_user") || null,
  meta: null, // { users, locations, suppliers, categories, uom_options }
};

async function apiRequest(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (AppState.currentUserId) headers["X-User-Id"] = AppState.currentUserId;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try { data = await res.json(); } catch (e) { /* no body */ }

  if (!res.ok) {
    const err = new Error((data && (data.message || data.error)) || `Request failed (${res.status})`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

const api = {
  get: (path) => apiRequest("GET", path),
  post: (path, body) => apiRequest("POST", path, body),
  put: (path, body) => apiRequest("PUT", path, body),
  del: (path) => apiRequest("DELETE", path),
};

function fmtNumber(n, decimals = 2) {
  if (n === null || n === undefined) return "—";
  const rounded = Math.round(n * 10 ** decimals) / 10 ** decimals;
  return rounded.toLocaleString("en-US", { maximumFractionDigits: decimals });
}

function fmtCurrency(n) {
  if (n === null || n === undefined) return "—";
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso.replace(" ", "T"));
  if (isNaN(d)) return iso;
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function fmtRelative(iso) {
  if (!iso) return "—";
  const d = new Date(iso.replace(" ", "T"));
  if (isNaN(d)) return iso;
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min${mins > 1 ? "s" : ""} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

function statusBadgeClass(status) {
  const map = {
    "Healthy": "badge-success", "In Stock": "badge-success", "Available": "badge-success",
    "Monitoring": "badge-info",
    "Low Stock": "badge-warning",
    "Critical": "badge-danger", "Out of Stock": "badge-danger",
    "in_stock": "badge-success", "out_of_stock": "badge-danger",
    "expired": "badge-danger", "written_off": "badge-neutral",
  };
  return map[status] || "badge-neutral";
}
