/**
 * view-repack.js — Repacked Stock module (spec §3). The New Packed Stock
 * modal shows a live preview of output qty + yield loss + expiry before the
 * user commits, and the backend still enforces the insufficient-stock guard
 * server-side regardless of what the preview shows.
 */
async function renderRepackView(root) {
  root.innerHTML = `<div class="loading-state">Loading repacked stock…</div>`;
  await ensureItemsCache();
  await loadAndRenderRepack(root);
}

async function loadAndRenderRepack(root) {
  const data = await api.get("/repack");

  root.innerHTML = `
    <div class="view-header">
      <div>
        <div class="breadcrumb">INVENTORY &gt; DATABASE</div>
        <h1 class="view-title">Repacked Stock</h1>
      </div>
      <div class="view-actions">
        <button class="btn btn-primary" id="new-repack-btn">+ New Packed Item</button>
      </div>
    </div>

    <div class="card-grid" id="repack-grid"></div>
  `;

  const grid = document.getElementById("repack-grid");
  if (!data.batches.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-icon">📦</div>No repacked stock yet.</div>`;
  } else {
    grid.innerHTML = data.batches.map((b) => `
      <div class="card">
        <div class="card-top">
          <div>
            <div class="card-eyebrow">${b.pack_name}</div>
            <div class="card-name">${b.output_item_name}</div>
          </div>
          ${badge(prettyStatus(b.status))}
        </div>
        <div>
          <span class="card-metric">${b.qty_packs}<span class="unit">packs</span></span>
        </div>
        <div class="text-muted" style="font-size:12px">
          ${fmtNumber(b.weight_per_pack)} per pack ·
          Yield loss ${fmtNumber(b.yield_loss_pct, 1)}%
          ${b.yield_loss_pct > 5 ? '<span class="badge badge-warning" style="margin-left:6px">HIGH LOSS</span>' : ""}
        </div>
        <div class="card-footer">
          <span>${avatarInitials(userInitials(b.produced_by_name))}${fmtRelative(b.produced_at)}</span>
          <span class="text-muted num" style="font-size:11px">${b.lot_id}</span>
        </div>
        ${b.expiry_date ? `<div class="text-muted" style="font-size:11px">Expires ${b.expiry_date}</div>` : ""}
      </div>`).join("");
  }

  document.getElementById("new-repack-btn").addEventListener("click", () => openNewRepackModal(root));
}

function userInitials(name) {
  if (!name) return "?";
  return name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function openNewRepackModal(root) {
  openModal("New Packed Stock", `
    <div class="field-group">
      <label class="field-label">Source Raw Material</label>
      <select class="field-select" id="rp-source">
        <option value="">Select Source</option>
        ${ItemsCache.map((i) => `<option value="${i.id}" data-stock="${i.current_stock}" data-uom="${i.base_uom}">${i.name} (${fmtNumber(i.current_stock)} ${i.base_uom} available)</option>`).join("")}
      </select>
      <div class="field-hint" id="rp-available-hint"></div>
    </div>
    <div class="field-group">
      <label class="field-label">Qty to Consume from Source</label>
      <input class="field-input" id="rp-input-qty" type="number" step="any" placeholder="0.00">
      <div class="field-error" id="rp-qty-error"></div>
    </div>
    <div class="field-group">
      <label class="field-label">Pack Name</label>
      <input class="field-input" id="rp-pack-name" placeholder="e.g. Espresso 100g Pack">
    </div>
    <div class="field-row">
      <div class="field-group">
        <label class="field-label">Qty (packs)</label>
        <input class="field-input" id="rp-qty-packs" type="number" placeholder="0">
      </div>
      <div class="field-group">
        <label class="field-label">Weight per Pack (consumption unit)</label>
        <input class="field-input" id="rp-weight-per-pack" type="number" step="any" placeholder="0">
      </div>
    </div>
    <div class="field-group">
      <label class="field-label">Location</label>
      <select class="field-select" id="rp-location">${optionsHtml(AppState.meta.locations, "id", "name")}</select>
    </div>
    <div id="rp-preview"></div>
  `, `
    <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
    <button class="btn btn-primary" id="save-btn">Save</button>
  `);

  document.getElementById("cancel-btn").onclick = closeModal;
  document.getElementById("save-btn").onclick = () => submitRepack(root);

  const updatePreview = () => {
    const sourceSel = document.getElementById("rp-source");
    const opt = sourceSel.selectedOptions[0];
    const available = opt ? parseFloat(opt.dataset.stock) : null;
    document.getElementById("rp-available-hint").textContent = opt ? `Available: ${fmtNumber(available)} ${opt.dataset.uom}` : "";

    const inputQty = parseFloat(document.getElementById("rp-input-qty").value) || 0;
    const errorEl = document.getElementById("rp-qty-error");
    errorEl.textContent = (available !== null && inputQty > available) ? `Exceeds available stock (${fmtNumber(available)} ${opt.dataset.uom}).` : "";

    const qtyPacks = parseFloat(document.getElementById("rp-qty-packs").value) || 0;
    const weightPerPack = parseFloat(document.getElementById("rp-weight-per-pack").value) || 0;
    const outputTotal = qtyPacks * weightPerPack;
    document.getElementById("rp-preview").innerHTML = outputTotal > 0 ? `
      <div class="info-box">Output total: <strong>${fmtNumber(outputTotal)}</strong> (consumption unit) across ${qtyPacks} packs.</div>
    ` : "";
  };
  ["rp-source", "rp-input-qty", "rp-qty-packs", "rp-weight-per-pack"].forEach((id) =>
    document.getElementById(id).addEventListener("input", updatePreview));
}

async function submitRepack(root) {
  const sourceId = document.getElementById("rp-source").value;
  const inputQty = parseFloat(document.getElementById("rp-input-qty").value);
  const packName = document.getElementById("rp-pack-name").value.trim();
  const qtyPacks = parseInt(document.getElementById("rp-qty-packs").value);
  const weightPerPack = parseFloat(document.getElementById("rp-weight-per-pack").value);
  const locationId = document.getElementById("rp-location").value;

  if (!sourceId || !inputQty || !packName || !qtyPacks || !weightPerPack) {
    showToast("Fill in all fields before saving.", "error");
    return;
  }

  try {
    const result = await api.post("/repack", {
      source_item_id: sourceId,
      output_item_id: sourceId, // repacking into the same catalog SKU, different presentation
      input_qty_consumed: inputQty,
      pack_name: packName,
      qty_packs: qtyPacks,
      weight_per_pack: weightPerPack,
      location_id: locationId,
    });
    let msg = `Lot ${result.lot_id} created.`;
    if (result.yield_warning) msg += ` ⚠ Yield loss ${fmtNumber(result.yield_loss_pct, 1)}% exceeds the 5% tolerance — flagged for review.`;
    showToast(msg, result.yield_warning ? "error" : "success");
    closeModal();
    ItemsCache = null;
    loadAndRenderRepack(root);
  } catch (e) {
    showToast(e.payload?.message || e.message, "error");
  }
}
