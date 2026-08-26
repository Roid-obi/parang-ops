/**
 * view-prep.js — Preparation Log module (spec §4). Filter is a real date
 * range (defaults to the current ISO week) instead of a hardcoded Week 1-4
 * tab set, so months with a 5th partial week resolve correctly. The "New
 * Prep Log" modal shows exactly what raw materials will be deducted via
 * recipe_bom before the user confirms.
 */
const PrepState = { weekStart: null, weekEnd: null };

async function renderPrepView(root) {
  root.innerHTML = `<div class="loading-state">Loading preparation log…</div>`;
  await ensureItemsCache();
  if (!PrepState.weekStart) {
    const bounds = await api.get("/prep/current-week");
    PrepState.weekStart = bounds.week_start;
    PrepState.weekEnd = bounds.week_end;
  }
  await loadAndRenderPrep(root);
}

async function loadAndRenderPrep(root) {
  const data = await api.get(`/prep?week_start=${PrepState.weekStart}&week_end=${PrepState.weekEnd}`);

  root.innerHTML = `
    <div class="view-header">
      <div>
        <div class="breadcrumb">INVENTORY &gt; PREPARATION LOG</div>
        <h1 class="view-title">Preparation Log</h1>
      </div>
      <div class="view-actions">
        <button class="btn btn-primary" id="new-prep-btn">+ New Prep Log</button>
      </div>
    </div>

    <div class="toolbar">
      <div class="field-group" style="min-width:160px">
        <label class="field-label">Week Start</label>
        <input class="field-input" type="date" id="week-start-input" value="${PrepState.weekStart}">
      </div>
      <div class="field-group" style="min-width:160px">
        <label class="field-label">Week End</label>
        <input class="field-input" type="date" id="week-end-input" value="${PrepState.weekEnd}">
      </div>
      <div style="align-self:flex-end">
        <button class="btn btn-secondary" id="apply-week-btn">Apply Range</button>
      </div>
    </div>

    <div class="card-grid" id="prep-grid"></div>
  `;

  const grid = document.getElementById("prep-grid");
  if (!data.batches.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-icon">🧪</div>No prep batches logged in this range.</div>`;
  } else {
    grid.innerHTML = data.batches.map((b) => {
      const pct = progressPct(b.current_stock, b.trigger_level);
      return `
      <div class="card">
        <div class="card-top">
          <div>
            <div class="card-eyebrow">${b.category}</div>
            <div class="card-name">${b.output_item_name}</div>
          </div>
          ${badge(b.stock_status)}
        </div>
        <div class="card-metric">${fmtNumber(b.qty_produced)}<span class="unit">this batch</span></div>
        <div class="card-progress"><div style="width:${pct}%;background:${progressColor(b.stock_status)}"></div></div>
        <div class="text-muted" style="font-size:12px">Current stock: ${fmtNumber(b.current_stock)} (trigger ${fmtNumber(b.trigger_level)})</div>
        <div class="card-footer">
          <span>${avatarInitials(b.avatar_initials)}${b.prepared_by_name}</span>
          <span>${fmtRelative(b.prepared_at)}</span>
        </div>
      </div>`;
    }).join("");
  }

  document.getElementById("new-prep-btn").addEventListener("click", () => openNewPrepModal(root));
  document.getElementById("apply-week-btn").addEventListener("click", () => {
    PrepState.weekStart = document.getElementById("week-start-input").value;
    PrepState.weekEnd = document.getElementById("week-end-input").value;
    loadAndRenderPrep(root);
  });
}

function openNewPrepModal(root) {
  const prepOutputs = ItemsCache.filter((i) => true); // any item can technically be a prep output
  openModal("New Prep Log", `
    <div class="field-group">
      <label class="field-label">Output (semi-finished good)</label>
      <select class="field-select" id="pp-output">
        <option value="">Select item…</option>
        ${prepOutputs.map((i) => `<option value="${i.id}">${i.name}</option>`).join("")}
      </select>
    </div>
    <div class="field-group">
      <label class="field-label">Qty Produced (base unit)</label>
      <input class="field-input" id="pp-qty" type="number" step="any" placeholder="0.00">
    </div>
    <div class="field-group">
      <label class="field-label">Location</label>
      <select class="field-select" id="pp-location">${optionsHtml(AppState.meta.locations, "id", "name")}</select>
    </div>
    <div id="pp-preview"></div>
  `, `
    <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
    <button class="btn btn-primary" id="save-btn">Save Batch</button>
  `);

  document.getElementById("cancel-btn").onclick = closeModal;
  document.getElementById("save-btn").onclick = () => submitPrepBatch(root);

  const updatePreview = debounce(async () => {
    const outputId = document.getElementById("pp-output").value;
    const qty = parseFloat(document.getElementById("pp-qty").value) || 0;
    const previewEl = document.getElementById("pp-preview");
    if (!outputId || qty <= 0) { previewEl.innerHTML = ""; return; }

    const recipe = await api.get(`/prep/recipe/${outputId}`);
    if (!recipe.recipe.length) {
      previewEl.innerHTML = `<div class="danger-box">No recipe (BOM) is defined for this item — a prep batch can't be logged until one exists.</div>`;
      return;
    }
    const res = await api.post("/prep/preview", { output_item_id: outputId, qty_produced: qty });
    previewEl.innerHTML = `
      <div class="divider-label">This batch will consume</div>
      ${res.preview.map((p) => `
        <div class="pane-row" style="padding:8px 0">
          <span>${p.component_name}</span>
          <span class="num ${p.sufficient ? "" : "text-danger"}">${fmtNumber(p.qty_consumed_base, 3)} ${p.base_uom} ${p.sufficient ? "" : `(only ${fmtNumber(p.available)} available!)`}</span>
        </div>`).join("")}
    `;
  }, 300);
  document.getElementById("pp-output").addEventListener("change", updatePreview);
  document.getElementById("pp-qty").addEventListener("input", updatePreview);
}

async function submitPrepBatch(root) {
  const outputId = document.getElementById("pp-output").value;
  const qty = parseFloat(document.getElementById("pp-qty").value);
  const locationId = document.getElementById("pp-location").value;
  if (!outputId || !qty) { showToast("Select an output item and quantity.", "error"); return; }

  try {
    await api.post("/prep", { output_item_id: outputId, qty_produced: qty, location_id: locationId });
    showToast("Prep batch logged — raw materials deducted automatically.", "success");
    closeModal();
    ItemsCache = null;
    loadAndRenderPrep(root);
  } catch (e) {
    if (e.payload && e.payload.shortfalls) {
      const list = e.payload.shortfalls.map((s) => `<li>${s.component_name}: need ${fmtNumber(s.qty_consumed_base)} ${s.base_uom}, only ${fmtNumber(s.available)} available</li>`).join("");
      showToast("Not enough raw material — see shortfall details.", "error");
      openModal("Insufficient Stock", `<div class="danger-box">Cannot log this batch:</div><ul style="padding-left:18px">${list}</ul>`,
        `<button class="btn btn-primary" id="ok-btn">OK</button>`);
      document.getElementById("ok-btn").onclick = () => openNewPrepModal(root);
    } else {
      showToast(e.payload?.message || e.message, "error");
    }
  }
}
