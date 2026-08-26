/**
 * view-stocklist.js — Stock List module (spec §1). current_stock / total_value
 * / stock_status are all computed server-side and rendered read-only here —
 * this view never lets a user directly edit a quantity.
 */
const StockListState = { search: "", category: "", page: 1, pageSize: 8 };

async function renderStockListView(root) {
  root.innerHTML = `<div class="loading-state">Loading stock list…</div>`;
  await loadAndRenderStockList(root);
}

async function loadAndRenderStockList(root) {
  let data;
  try {
    data = await api.get(
      `/items?search=${encodeURIComponent(StockListState.search)}&category=${encodeURIComponent(StockListState.category)}&page=${StockListState.page}&page_size=${StockListState.pageSize}`
    );
  } catch (e) {
    root.innerHTML = `<div class="danger-box">Failed to load items: ${e.message}</div>`;
    return;
  }

  const totalValue = data.items.reduce((s, i) => s + i.total_value, 0);
  const criticalCount = data.items.filter((i) => i.stock_status === "Critical").length;

  root.innerHTML = `
    <div class="view-header">
      <div>
        <div class="breadcrumb">INVENTORY &gt; DATABASE</div>
        <h1 class="view-title">Stock List</h1>
      </div>
      <div class="view-actions">
        <button class="btn btn-primary" id="new-stock-btn">+ New Stock List</button>
      </div>
    </div>

    <div class="toolbar">
      <input class="search-input" id="stock-search" placeholder="Search item name…" value="${StockListState.search}">
      <select class="select-input" id="stock-category-filter">
        <option value="">All Categories</option>
        ${AppState.meta.categories.map((c) => `<option value="${c}" ${c === StockListState.category ? "selected" : ""}>${c}</option>`).join("")}
      </select>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Category</th><th>Sub-Category</th><th>Item Name</th>
            <th>Current Stock</th><th>Trigger Level</th><th>Avg Cost</th>
            <th>Total Value</th><th>Status</th><th>Supplier</th><th>Actions</th>
          </tr>
        </thead>
        <tbody id="stock-tbody"></tbody>
      </table>
      <div id="stock-pagination"></div>
    </div>
  `;

  const tbody = document.getElementById("stock-tbody");
  if (!data.items.length) {
    tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state"><div class="empty-state-icon">📦</div>No items match your filters.</div></td></tr>`;
  } else {
    tbody.innerHTML = data.items.map((i) => `
      <tr>
        <td>${i.category}</td>
        <td class="text-muted">${i.sub_category}</td>
        <td style="font-weight:700">${i.name}</td>
        <td class="num ${i.stock_status === "Critical" ? "text-danger" : ""}">${fmtNumber(i.current_stock)} ${i.base_uom}</td>
        <td class="text-muted num">${fmtNumber(i.trigger_level)} ${i.base_uom}</td>
        <td class="num">${fmtCurrency(i.current_avg_cost)}</td>
        <td class="num" style="font-weight:700">${fmtCurrency(i.total_value)}</td>
        <td>${badge(i.stock_status)}</td>
        <td class="text-muted">${supplierName(i.preferred_supplier_id) || "—"}</td>
        <td>
          <button class="icon-btn" data-edit="${i.id}" title="Edit">✎</button>
          <button class="icon-btn" data-delete="${i.id}" title="Delete">🗑</button>
        </td>
      </tr>`).join("");
  }

  document.getElementById("stock-pagination").appendChild(
    renderPagination(data.total, data.page, data.page_size, (p) => {
      StockListState.page = p;
      loadAndRenderStockList(root);
    })
  );

  document.getElementById("stock-search").addEventListener("input", debounce((e) => {
    StockListState.search = e.target.value;
    StockListState.page = 1;
    loadAndRenderStockList(root);
  }, 350));
  document.getElementById("stock-category-filter").addEventListener("change", (e) => {
    StockListState.category = e.target.value;
    StockListState.page = 1;
    loadAndRenderStockList(root);
  });
  document.getElementById("new-stock-btn").addEventListener("click", () => openAddStockModal(root));
  tbody.querySelectorAll("[data-edit]").forEach((b) =>
    b.addEventListener("click", () => openEditStockModal(root, b.dataset.edit)));
  tbody.querySelectorAll("[data-delete]").forEach((b) =>
    b.addEventListener("click", () => handleDeleteItem(root, b.dataset.delete)));
}

function supplierName(id) {
  const s = AppState.meta.suppliers.find((s) => s.id === id);
  return s ? s.name : null;
}

function stockFormFields(item) {
  const uomOptions = AppState.meta.uom_options.map((u) => `<option value="${u}" ${item && item.base_uom === u ? "selected" : ""}>${u}</option>`).join("");
  return `
    <div class="field-group">
      <label class="field-label">Item Name</label>
      <input class="field-input" id="f-name" placeholder="e.g. Colombian Single Origin" value="${item ? item.name : ""}">
      <div class="field-error" id="f-name-error"></div>
    </div>
    <div class="field-row">
      <div class="field-group">
        <label class="field-label">Category</label>
        <input class="field-input" id="f-category" placeholder="e.g. Coffee" value="${item ? item.category : ""}">
      </div>
      <div class="field-group">
        <label class="field-label">Sub-Category</label>
        <input class="field-input" id="f-subcategory" placeholder="e.g. Espresso" value="${item ? item.sub_category : ""}">
      </div>
    </div>
    <div class="field-row">
      <div class="field-group">
        <label class="field-label">Base Unit (storage)</label>
        <select class="field-select" id="f-base-uom" ${item ? "disabled" : ""}>${uomOptions}</select>
        ${item ? '<div class="field-hint">Locked once transactions exist — create a new item to change units.</div>' : ""}
      </div>
      <div class="field-group">
        <label class="field-label">Location</label>
        <select class="field-select" id="f-location">${optionsHtml(AppState.meta.locations, "id", "name", item ? item.location_id : AppState.meta.locations[0].id)}</select>
      </div>
    </div>
    <div class="field-row">
      <div class="field-group">
        <label class="field-label">Purchase Unit</label>
        <input class="field-input" id="f-purchase-uom" placeholder="e.g. sack_25kg" value="${item ? item.purchase_uom : ""}">
      </div>
      <div class="field-group">
        <label class="field-label">Purchase → Base Factor</label>
        <input class="field-input" id="f-purchase-factor" type="number" step="any" placeholder="e.g. 25" value="${item ? item.purchase_to_base_factor : ""}">
      </div>
    </div>
    <div class="field-row">
      <div class="field-group">
        <label class="field-label">Consumption Unit</label>
        <input class="field-input" id="f-consumption-uom" placeholder="e.g. g" value="${item ? item.consumption_uom : ""}">
      </div>
      <div class="field-group">
        <label class="field-label">Base → Consumption Factor</label>
        <input class="field-input" id="f-consumption-factor" type="number" step="any" placeholder="e.g. 1000" value="${item ? item.base_to_consumption_factor : ""}">
      </div>
    </div>
    <div class="field-row">
      <div class="field-group">
        <label class="field-label">Trigger Level</label>
        <input class="field-input" id="f-trigger" type="number" step="any" value="${item ? item.trigger_level : "0"}">
      </div>
      <div class="field-group">
        <label class="field-label">Reorder Qty</label>
        <input class="field-input" id="f-reorder" type="number" step="any" value="${item ? item.reorder_qty : "0"}">
      </div>
    </div>
    <div class="field-row">
      <div class="field-group">
        <label class="field-label">Shelf Life (days, blank = non-perishable)</label>
        <input class="field-input" id="f-shelf-life" type="number" value="${item && item.shelf_life_days != null ? item.shelf_life_days : ""}">
      </div>
      <div class="field-group">
        <label class="field-label">Preferred Supplier</label>
        <select class="field-select" id="f-supplier">
          <option value="">— None —</option>
          ${optionsHtml(AppState.meta.suppliers, "id", "name", item ? item.preferred_supplier_id : null)}
        </select>
      </div>
    </div>
  `;
}

function openAddStockModal(root) {
  openModal("Add New Stock", stockFormFields(null), `
    <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
    <button class="btn btn-primary" id="save-btn">💾 Save Item</button>
  `);
  document.getElementById("cancel-btn").onclick = closeModal;
  document.getElementById("save-btn").onclick = () => submitNewStock(root, false);
}

function collectStockFormData() {
  return {
    name: document.getElementById("f-name").value.trim(),
    category: document.getElementById("f-category").value.trim(),
    sub_category: document.getElementById("f-subcategory").value.trim(),
    base_uom: document.getElementById("f-base-uom").value,
    location_id: document.getElementById("f-location").value,
    purchase_uom: document.getElementById("f-purchase-uom").value.trim(),
    purchase_to_base_factor: parseFloat(document.getElementById("f-purchase-factor").value) || 1,
    consumption_uom: document.getElementById("f-consumption-uom").value.trim(),
    base_to_consumption_factor: parseFloat(document.getElementById("f-consumption-factor").value) || 1,
    trigger_level: parseFloat(document.getElementById("f-trigger").value) || 0,
    reorder_qty: parseFloat(document.getElementById("f-reorder").value) || 0,
    shelf_life_days: document.getElementById("f-shelf-life").value ? parseInt(document.getElementById("f-shelf-life").value) : null,
    preferred_supplier_id: document.getElementById("f-supplier").value || null,
  };
}

async function submitNewStock(root, skipFuzzyCheck) {
  const data = collectStockFormData();
  if (!data.name || !data.category || !data.sub_category) {
    document.getElementById("f-name-error").textContent = "Name, category, and sub-category are required.";
    return;
  }
  data.skip_fuzzy_check = skipFuzzyCheck;
  try {
    await api.post("/items", data);
    showToast(`"${data.name}" added to Stock List.`, "success");
    closeModal();
    loadAndRenderStockList(root);
  } catch (e) {
    if (e.status === 409 && e.payload && e.payload.code === "possible_duplicate") {
      showDuplicateWarning(root, data, e.payload.matches, () => submitNewStock(root, true));
    } else {
      showToast(e.message, "error");
    }
  }
}

function showDuplicateWarning(root, data, matches, onConfirm) {
  const list = matches.map((m) => `<li><strong>${m.name}</strong> (${Math.round(m.similarity * 100)}% similar)</li>`).join("");
  openModal("Possible Duplicate Item", `
    <div class="warning-box">
      "${data.name}" looks similar to an existing item. Creating it anyway will fragment your catalog.
    </div>
    <ul style="margin:0;padding-left:18px">${list}</ul>
  `, `
    <button class="btn btn-secondary" id="dup-cancel">Cancel</button>
    <button class="btn btn-primary" id="dup-confirm">Create Anyway</button>
  `);
  document.getElementById("dup-cancel").onclick = closeModal;
  document.getElementById("dup-confirm").onclick = onConfirm;
}

function openEditStockModal(root, itemId) {
  api.get(`/items/${itemId}`).then((item) => {
    openModal("Edit Item", stockFormFields(item), `
      <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
      <button class="btn btn-primary" id="save-btn">💾 Save Changes</button>
    `);
    document.getElementById("cancel-btn").onclick = closeModal;
    document.getElementById("save-btn").onclick = async () => {
      const data = collectStockFormData();
      delete data.base_uom; // locked field on edit
      try {
        await api.put(`/items/${itemId}`, data);
        showToast("Item updated.", "success");
        closeModal();
        loadAndRenderStockList(root);
      } catch (e) {
        showToast(e.message, "error");
      }
    };
  });
}

async function handleDeleteItem(root, itemId) {
  if (!confirm("Delete this item? This is blocked if it still has stock or is used in a recipe.")) return;
  try {
    await api.del(`/items/${itemId}`);
    showToast("Item deleted.", "success");
    loadAndRenderStockList(root);
  } catch (e) {
    showToast(e.payload && e.payload.message ? e.payload.message : e.message, "error");
  }
}
