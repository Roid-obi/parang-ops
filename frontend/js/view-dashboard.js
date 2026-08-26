/**
 * view-dashboard.js — Utility module (spec §6). Every figure here comes from
 * a live aggregate query on the backend, not a cached number.
 */
async function renderDashboardView(root) {
  root.innerHTML = `<div class="loading-state">Loading dashboard…</div>`;
  let data;
  try {
    data = await api.get("/dashboard/overview");
  } catch (e) {
    root.innerHTML = `<div class="danger-box">Failed to load dashboard: ${e.message}</div>`;
    return;
  }

  root.innerHTML = `
    <div class="view-header">
      <div>
        <div class="breadcrumb">OPERATIONS</div>
        <h1 class="view-title">Dashboard</h1>
      </div>
    </div>

    <div class="stat-row">
      <div class="stat-card">
        <div class="stat-label">Total Inventory Value</div>
        <div class="stat-value">${fmtCurrency(data.total_value)}</div>
        <div class="stat-sub">Live, weighted-average cost basis</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Critical Alerts</div>
        <div class="stat-value danger">${data.critical_alert_count} Items</div>
        <div class="stat-sub">Below 25% of trigger level</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Expiring Soon (≤3 days)</div>
        <div class="stat-value">${data.expiring_soon.count} Lots</div>
        <div class="stat-sub">From Repacked Stock</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Pending Deliveries</div>
        <div class="stat-value">${data.pending_deliveries.count} POs</div>
        <div class="stat-sub">Approved or partially received</div>
      </div>
    </div>

    <div class="split-pane">
      <div class="pane">
        <div class="pane-header available">
          <span>● Available Stocks</span>
          <span class="badge badge-success">${data.available_stocks.count} ITEMS</span>
        </div>
        ${renderPaneRows(data.available_stocks.items, false)}
      </div>
      <div class="pane">
        <div class="pane-header critical">
          <span>● Critical Depletion</span>
          <span class="badge badge-danger">${data.critical_depletion.count} ITEMS</span>
        </div>
        ${renderPaneRows(data.critical_depletion.items, true)}
      </div>
    </div>

    <div style="height:16px"></div>

    <div class="split-pane">
      <div class="pane">
        <div class="pane-header" style="background:#FFF8EC">
          <span>⏱ Expiring Soon</span>
        </div>
        ${renderExpiringRows(data.expiring_soon.items)}
      </div>
      <div class="pane">
        <div class="pane-header" style="background:#F4F8FF">
          <span>📦 Pending Deliveries</span>
        </div>
        ${renderPendingRows(data.pending_deliveries.orders)}
      </div>
    </div>
  `;
}

function renderPaneRows(items, isCritical) {
  if (!items.length) {
    return `<div class="pane-empty">No ${isCritical ? "critical" : "available"} items.</div>`;
  }
  return items.slice(0, 8).map((i) => `
    <div class="pane-row">
      <div>
        <div style="font-weight:600">${i.name}</div>
        <div class="text-muted" style="font-size:11.5px">${i.category} / ${i.sub_category}</div>
      </div>
      <div style="text-align:right">
        <div class="num ${isCritical ? "text-danger" : ""}">${fmtNumber(i.current_stock)} ${i.base_uom}</div>
        ${badge(i.status)}
      </div>
    </div>`).join("");
}

function renderExpiringRows(items) {
  if (!items.length) return `<div class="pane-empty">Nothing expiring in the next 3 days.</div>`;
  return items.map((i) => `
    <div class="pane-row">
      <div>
        <div style="font-weight:600">${i.item_name}</div>
        <div class="text-muted" style="font-size:11.5px">Lot ${i.lot_id} · ${i.qty_packs} packs</div>
      </div>
      <div class="text-danger" style="font-size:12.5px;font-weight:700">${i.expiry_date}</div>
    </div>`).join("");
}

function renderPendingRows(orders) {
  if (!orders.length) return `<div class="pane-empty">No pending deliveries.</div>`;
  return orders.map((o) => `
    <div class="pane-row">
      <div>
        <div style="font-weight:600">PO #${o.id.slice(0, 8)}</div>
        <div class="text-muted" style="font-size:11.5px">${o.source_type} · ${o.status.replace("_", " ")}</div>
      </div>
      <div class="text-muted" style="font-size:12px">${o.expected_delivery_date || "No ETA"}</div>
    </div>`).join("");
}
