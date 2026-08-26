/**
 * view-purchase.js — Dual Inbound Purchasing module (spec §2).
 * Planned: draft -> approved -> received/partially_received -> reconciled.
 * Unplanned: lands directly as 'received', can register brand-new items
 * inline (with a fuzzy-match duplicate check first).
 */
const PurchaseState = { tab: "planned" };
let ItemsCache = null; // lazily-loaded full item list for line-item dropdowns

async function ensureItemsCache() {
  if (!ItemsCache) {
    const res = await api.get("/items?page_size=500");
    ItemsCache = res.items;
  }
  return ItemsCache;
}

async function renderPurchaseView(root) {
  root.innerHTML = `<div class="loading-state">Loading purchases…</div>`;
  await ensureItemsCache();
  await loadAndRenderPurchases(root);
}

async function loadAndRenderPurchases(root) {
  const data = await api.get(`/purchases?source_type=${PurchaseState.tab}`);

  root.innerHTML = `
    <div class="view-header">
      <div>
        <div class="breadcrumb">INVENTORY &gt; DATABASE</div>
        <h1 class="view-title">Stock Purchase</h1>
      </div>
      <div class="view-actions">
        <button class="btn btn-secondary" id="unplanned-btn">+ Unplanned Purchase</button>
        <button class="btn btn-primary" id="planned-btn">+ New Purchase</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${PurchaseState.tab === "planned" ? "active" : ""}" data-tab="planned">Planned Purchases</button>
      <button class="tab-btn ${PurchaseState.tab === "unplanned" ? "active" : ""}" data-tab="unplanned">Unplanned Purchases</button>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>PO</th><th>Supplier</th><th>Status</th><th>Items</th>
            <th>Total Price</th><th>Purchased By</th><th>Date</th><th>Actions</th>
          </tr>
        </thead>
        <tbody id="purchase-tbody"></tbody>
      </table>
    </div>
  `;

  const tbody = document.getElementById("purchase-tbody");
  if (!data.purchase_orders.length) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="empty-state-icon">🛒</div>No ${PurchaseState.tab} purchases yet.</div></td></tr>`;
  } else {
    tbody.innerHTML = data.purchase_orders.map((po) => `
      <tr>
        <td class="num text-muted">#${po.id.slice(0, 8)}</td>
        <td>${po.supplier_id ? supplierName(po.supplier_id) : (po.supplier_name_freeform || "—")}</td>
        <td>${badge(prettyStatus(po.status))}</td>
        <td class="text-muted">${po.line_items.length} item(s)</td>
        <td class="num" style="font-weight:700">${fmtCurrency(po.total_price)}</td>
        <td class="text-muted">${userName(po.purchased_by)}</td>
        <td class="text-muted">${fmtRelative(po.created_at)}</td>
        <td>${renderPoActions(po)}</td>
      </tr>`).join("");
  }

  document.querySelectorAll(".tab-btn").forEach((b) =>
    b.addEventListener("click", () => { PurchaseState.tab = b.dataset.tab; loadAndRenderPurchases(root); }));
  document.getElementById("planned-btn").addEventListener("click", () => openNewPlannedModal(root));
  document.getElementById("unplanned-btn").addEventListener("click", () => openUnplannedModal(root));

  tbody.querySelectorAll("[data-approve]").forEach((b) => b.addEventListener("click", () => handleApprove(root, b.dataset.approve)));
  tbody.querySelectorAll("[data-receive]").forEach((b) => b.addEventListener("click", () => openReceiveModal(root, b.dataset.receive, data)));
  tbody.querySelectorAll("[data-reconcile]").forEach((b) => b.addEventListener("click", () => handleReconcile(root, b.dataset.reconcile)));
}

function prettyStatus(s) { return s.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" "); }
function userName(id) { const u = AppState.meta.users.find((u) => u.id === id); return u ? u.name : "—"; }

function renderPoActions(po) {
  const btns = [];
  if (po.status === "draft") btns.push(`<button class="btn btn-sm btn-secondary" data-approve="${po.id}">Approve</button>`);
  if (po.status === "approved" || po.status === "partially_received") btns.push(`<button class="btn btn-sm btn-primary" data-receive="${po.id}">Receive Goods</button>`);
  if (po.status === "received" || po.status === "partially_received") btns.push(`<button class="btn btn-sm btn-secondary" data-reconcile="${po.id}">Reconcile</button>`);
  return btns.join(" ") || `<span class="text-muted">—</span>`;
}

/* ---------------- PLANNED PURCHASE ---------------- */
function newLineItemRow(idx) {
  return `
    <div class="line-item-row" data-row="${idx}">
      <div class="field-group">
        <label class="field-label">Item</label>
        <select class="field-select line-item-select">
          <option value="">Select Item</option>
          ${ItemsCache.map((i) => `<option value="${i.id}" data-uom="${i.purchase_uom}">${i.name}</option>`).join("")}
        </select>
      </div>
      <div class="field-group">
        <label class="field-label">Qty</label>
        <input class="field-input line-item-qty" type="number" step="any" placeholder="0">
      </div>
      <div class="field-group">
        <label class="field-label">Price/Unit</label>
        <input class="field-input line-item-price" type="number" step="any" placeholder="0">
      </div>
      <button class="icon-btn" data-remove-row="${idx}" title="Remove">🗑</button>
    </div>`;
}

function openNewPlannedModal(root) {
  let rowCount = 1;
  openModal("New Purchase", `
    <div class="field-group">
      <label class="field-label">Supplier</label>
      <select class="field-select" id="po-supplier">${optionsHtml(AppState.meta.suppliers, "id", "name")}</select>
    </div>
    <div class="divider-label">Items Purchased</div>
    <div id="line-items-container">${newLineItemRow(0)}</div>
    <button class="btn btn-secondary btn-sm" id="add-line-btn" style="align-self:flex-start">+ Add Another Item</button>
    <div class="field-group">
      <label class="field-label">Expected Delivery Date</label>
      <input class="field-input" id="po-expected-date" type="date">
    </div>
  `, `
    <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
    <button class="btn btn-primary" id="save-btn">Save Draft</button>
  `);

  document.getElementById("cancel-btn").onclick = closeModal;
  document.getElementById("add-line-btn").onclick = () => {
    document.getElementById("line-items-container").insertAdjacentHTML("beforeend", newLineItemRow(rowCount));
    wireRemoveButtons();
    rowCount++;
  };
  wireRemoveButtons();

  document.getElementById("save-btn").onclick = async () => {
    const rows = document.querySelectorAll(".line-item-row");
    const lineItems = [];
    rows.forEach((r) => {
      const itemId = r.querySelector(".line-item-select").value;
      const qty = parseFloat(r.querySelector(".line-item-qty").value);
      const price = parseFloat(r.querySelector(".line-item-price").value);
      if (itemId && qty > 0) lineItems.push({ item_id: itemId, qty_ordered: qty, price_per_purchase_unit: price || 0 });
    });
    if (!lineItems.length) { showToast("Add at least one valid line item.", "error"); return; }
    try {
      await api.post("/purchases/planned", {
        supplier_id: document.getElementById("po-supplier").value,
        line_items: lineItems,
        expected_delivery_date: document.getElementById("po-expected-date").value || null,
      });
      showToast("Purchase order saved as draft.", "success");
      closeModal();
      loadAndRenderPurchases(root);
    } catch (e) { showToast(e.message, "error"); }
  };
}

function wireRemoveButtons() {
  document.querySelectorAll("[data-remove-row]").forEach((b) => {
    b.onclick = () => {
      const rows = document.querySelectorAll(".line-item-row");
      if (rows.length > 1) b.closest(".line-item-row").remove();
      else showToast("At least one line item is required.", "error");
    };
  });
}

async function handleApprove(root, poId) {
  try {
    await api.post(`/purchases/planned/${poId}/approve`);
    showToast("Purchase order approved.", "success");
    loadAndRenderPurchases(root);
  } catch (e) { showToast(e.payload?.message || e.message, "error"); }
}

async function handleReconcile(root, poId) {
  try {
    await api.post(`/purchases/planned/${poId}/reconcile`);
    showToast("Purchase order reconciled.", "success");
    loadAndRenderPurchases(root);
  } catch (e) { showToast(e.payload?.message || e.message, "error"); }
}

function openReceiveModal(root, poId, listData) {
  const po = listData.purchase_orders.find((p) => p.id === poId);
  openModal("Receive Goods", `
    <div class="info-box">Enter the quantity actually received for each line. Partial deliveries are supported.</div>
    ${po.line_items.map((l) => `
      <div class="field-row" data-line="${l.id}">
        <div class="field-group">
          <label class="field-label">${l.item_name} (ordered ${fmtNumber(l.qty_ordered)} ${l.purchase_uom})</label>
          <input class="field-input recv-qty" type="number" step="any" value="${l.qty_ordered}">
        </div>
        <div class="field-group">
          <label class="field-label">Condition</label>
          <select class="field-select recv-condition">
            <option value="accepted">Accepted</option>
            <option value="partial">Partial</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>`).join("")}
  `, `
    <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
    <button class="btn btn-primary" id="save-btn">Confirm Receipt</button>
  `);
  document.getElementById("cancel-btn").onclick = closeModal;
  document.getElementById("save-btn").onclick = async () => {
    const receipts = [];
    document.querySelectorAll("[data-line]").forEach((row) => {
      receipts.push({
        purchase_order_item_id: row.dataset.line,
        qty_received: parseFloat(row.querySelector(".recv-qty").value) || 0,
        condition_on_arrival: row.querySelector(".recv-condition").value,
      });
    });
    try {
      await api.post(`/purchases/planned/${poId}/receive`, { receipts });
      showToast("Goods received — stock and weighted-avg cost updated.", "success");
      closeModal();
      ItemsCache = null;
      loadAndRenderPurchases(root);
    } catch (e) { showToast(e.payload?.message || e.message, "error"); }
  };
}

/* ---------------- UNPLANNED PURCHASE ---------------- */
function unplannedLineRow(idx) {
  return `
    <div class="card" data-unplanned-row="${idx}" style="gap:12px">
      <div class="field-row">
        <div class="field-group">
          <label class="field-label">Existing Item (or leave blank to create new)</label>
          <select class="field-select u-existing-item">
            <option value="">— New Item —</option>
            ${ItemsCache.map((i) => `<option value="${i.id}">${i.name}</option>`).join("")}
          </select>
        </div>
        <button class="icon-btn" data-remove-unplanned="${idx}" title="Remove" style="align-self:end;margin-bottom:8px">🗑</button>
      </div>
      <div class="new-item-fields">
        <div class="field-row">
          <input class="field-input u-new-name" placeholder="New item name">
          <input class="field-input u-new-category" placeholder="Category">
        </div>
        <div class="field-row">
          <input class="field-input u-new-subcategory" placeholder="Sub-category">
          <input class="field-input u-new-base-uom" placeholder="Base unit (e.g. kg)">
        </div>
        <div class="field-row">
          <input class="field-input u-new-shelf-life" type="number" placeholder="Shelf life (days)">
          <input class="field-input u-new-trigger" type="number" placeholder="Trigger level">
        </div>
      </div>
      <div class="field-row">
        <input class="field-input u-qty" type="number" step="any" placeholder="Qty received">
        <input class="field-input u-price" type="number" step="any" placeholder="Price per unit (Rp)">
      </div>
      <div class="field-error u-dup-warning"></div>
    </div>`;
}

function openUnplannedModal(root) {
  let rowCount = 1;
  openModal("Unplanned Purchase", `
    <div class="field-group">
      <label class="field-label">Supplier</label>
      <input class="field-input" id="u-supplier" placeholder="e.g. Indomart">
    </div>
    <div class="divider-label">Items Purchased</div>
    <div id="unplanned-container">${unplannedLineRow(0)}</div>
    <button class="btn btn-secondary btn-sm" id="add-unplanned-btn" style="align-self:flex-start">+ Add Another Item</button>
  `, `
    <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
    <button class="btn btn-primary" id="save-btn">Save Log</button>
  `);

  document.getElementById("cancel-btn").onclick = closeModal;
  document.getElementById("add-unplanned-btn").onclick = () => {
    document.getElementById("unplanned-container").insertAdjacentHTML("beforeend", unplannedLineRow(rowCount));
    wireUnplannedRemove();
    rowCount++;
  };
  wireUnplannedRemove();

  document.getElementById("save-btn").onclick = () => submitUnplanned(root, false);
}

function wireUnplannedRemove() {
  document.querySelectorAll("[data-remove-unplanned]").forEach((b) => {
    b.onclick = () => {
      const rows = document.querySelectorAll("[data-unplanned-row]");
      if (rows.length > 1) b.closest("[data-unplanned-row]").remove();
      else showToast("At least one line item is required.", "error");
    };
  });
}

function collectUnplannedLineItems() {
  const items = [];
  document.querySelectorAll("[data-unplanned-row]").forEach((row) => {
    const existingId = row.querySelector(".u-existing-item").value;
    const qty = parseFloat(row.querySelector(".u-qty").value) || 0;
    const price = parseFloat(row.querySelector(".u-price").value) || 0;
    if (existingId) {
      items.push({ is_new_item: false, item_id: existingId, qty_received: qty, price_per_purchase_unit: price });
    } else {
      const name = row.querySelector(".u-new-name").value.trim();
      if (!name) return;
      items.push({
        is_new_item: true,
        qty_received: qty,
        price_per_purchase_unit: price,
        new_item_data: {
          name,
          category: row.querySelector(".u-new-category").value.trim() || "Uncategorized",
          sub_category: row.querySelector(".u-new-subcategory").value.trim() || "General",
          base_uom: row.querySelector(".u-new-base-uom").value.trim() || "pcs",
          purchase_uom: row.querySelector(".u-new-base-uom").value.trim() || "pcs",
          purchase_to_base_factor: 1,
          consumption_uom: row.querySelector(".u-new-base-uom").value.trim() || "pcs",
          base_to_consumption_factor: 1,
          trigger_level: parseFloat(row.querySelector(".u-new-trigger").value) || 0,
          reorder_qty: 0,
          shelf_life_days: row.querySelector(".u-new-shelf-life").value ? parseInt(row.querySelector(".u-new-shelf-life").value) : null,
          location_id: AppState.meta.locations[0].id,
        },
      });
    }
  });
  return items;
}

async function submitUnplanned(root, skipFuzzy) {
  const lineItems = collectUnplannedLineItems();
  if (!lineItems.length) { showToast("Add at least one item.", "error"); return; }
  try {
    await api.post("/purchases/unplanned", {
      supplier_name: document.getElementById("u-supplier").value.trim() || null,
      line_items: lineItems,
      skip_fuzzy_check: skipFuzzy,
    });
    showToast("Unplanned purchase logged and stock updated.", "success");
    closeModal();
    ItemsCache = null;
    loadAndRenderPurchases(root);
  } catch (e) {
    if (e.status === 409 && e.payload && e.payload.error === "possible_duplicate") {
      const matches = e.payload.detail.matches;
      const list = matches.map((m) => `<li><strong>${m.name}</strong> (${Math.round(m.similarity * 100)}% similar)</li>`).join("");
      openModal("Possible Duplicate Item", `
        <div class="warning-box">One of the new items you're adding looks similar to an existing item:</div>
        <ul style="margin:0;padding-left:18px">${list}</ul>
      `, `
        <button class="btn btn-secondary" id="dup-cancel">Go Back</button>
        <button class="btn btn-primary" id="dup-confirm">Create New Item Anyway</button>
      `);
      document.getElementById("dup-cancel").onclick = () => openUnplannedModal(root);
      document.getElementById("dup-confirm").onclick = () => submitUnplanned(root, true);
    } else {
      showToast(e.message, "error");
    }
  }
}
