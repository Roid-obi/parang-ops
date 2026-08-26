/**
 * app.js — bootstraps meta reference data, wires sidebar navigation, and
 * routes between views. Each view module (view-*.js) exposes a single
 * render<Name>View(root) entrypoint.
 */
const VIEWS = {
  "dashboard": renderDashboardView,
  "stock-list": renderStockListView,
  "purchase": renderPurchaseView,
  "repack": renderRepackView,
  "prep": renderPrepView,
  "opname": renderOpnameView,
};

let currentView = "dashboard";

async function bootstrap() {
  try {
    AppState.meta = await api.get("/meta");
  } catch (e) {
    document.getElementById("view-root").innerHTML =
      `<div class="danger-box">Could not reach the Parang Ops API. Is the Flask server running? (${e.message})</div>`;
    return;
  }

  if (!AppState.currentUserId || !AppState.meta.users.find((u) => u.id === AppState.currentUserId)) {
    AppState.currentUserId = AppState.meta.users[0].id;
  }

  const userSelect = document.getElementById("user-select");
  userSelect.innerHTML = AppState.meta.users.map((u) =>
    `<option value="${u.id}" ${u.id === AppState.currentUserId ? "selected" : ""}>${u.name} (${u.role})</option>`
  ).join("");
  userSelect.addEventListener("change", (e) => {
    AppState.currentUserId = e.target.value;
    localStorage.setItem("parang_current_user", AppState.currentUserId);
    showToast(`Now acting as ${userSelect.selectedOptions[0].textContent}.`);
    navigateTo(currentView); // re-render so role-gated buttons reflect the new user
  });

  document.getElementById("reset-demo-btn").addEventListener("click", async () => {
    if (!confirm("This wipes all demo data and reseeds from scratch. Continue?")) return;
    await api.post("/admin/reset-demo-data", {});
    ItemsCache = null;
    AppState.meta = await api.get("/meta");
    showToast("Demo data reset.", "success");
    navigateTo(currentView);
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigateTo(btn.dataset.view));
  });

  navigateTo("dashboard");
}

async function navigateTo(viewName) {
  currentView = viewName;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  const root = document.getElementById("view-root");
  try {
    await VIEWS[viewName](root);
  } catch (e) {
    root.innerHTML = `<div class="danger-box">Failed to render this view: ${e.message}</div>`;
    console.error(e);
  }
}

document.addEventListener("DOMContentLoaded", bootstrap);
