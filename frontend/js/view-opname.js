/**
 * view-opname.js — Stock Adjustment / Opname module (spec §5). The ONLY
 * screen that can write down current_stock outside of Purchase/Repack/Prep/
 * Sale. Enforces submit -> approve as two distinct steps, and the backend
 * blocks a manager from approving their own submission.
 */
async function renderOpnameView(root) {
  root.innerHTML = `<div class="loading-state">Loading opname sessions…</div>`;
  await loadAndRenderOpname(root);
}

async function loadAndRenderOpname(root) {
  const data = await api.get("/opname/sessions");

  root.innerHTML = `
    <div class="view-header">
      <div>
        <div class="breadcrumb">INVENTORY &gt; STOCK OPNAME</div>
        <h1 class="view-title">Stock Opname</h1>
        <div class="text-muted" style="font-size:12.5px;margin-top:4px">The only sanctioned way to correct stock counts outside of purchases, repacks, prep, or sales.</div>
      </div>
      <div class="view-actions">
        <button class="btn btn-primary" id="new-opname-btn">+ New Opname Session</button>
      </div>
    </div>

    <div class="table-wrap">
      <table>
        <thead><tr><th>Session</th><th>Location</th><th>Status</th><th>Submitted By</th><th>Approved By</th><th>Date</th><th>Actions</th></tr></thead>
        <tbody id="opname-tbody"></tbody>
      </table>
    </div>
  `;

  const tbody = document.getElementById("opname-tbody");
  if (!data.sessions.length) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="empty-state-icon">✓</div>No opname sessions yet.</div></td></tr>`;
  } else {
    tbody.innerHTML = data.sessions.map((s) => `
      <tr>
        <td class="num text-muted">#${s.id.slice(0, 8)}</td>
        <td>${locationName(s.location_id)}</td>
        <td>${badge(prettyStatus(s.status))}</td>
        <td class="text-muted">${s.submitted_by ? userName(s.submitted_by) : "—"}</td>
        <td class="text-muted">${s.approved_by ? userName(s.approved_by) : "—"}</td>
        <td class="text-muted">${fmtRelative(s.created_at)}</td>
        <td><button class="btn btn-sm btn-secondary" data-open="${s.id}">${s.status === "in_progress" ? "Count" : "View"}</button></td>
      </tr>`).join("");
  }

  document.getElementById("new-opname-btn").addEventListener("click", () => openNewOpnameModal(root));
  tbody.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openSessionDetail(root, b.dataset.open)));
}

function locationName(id) { const l = AppState.meta.locations.find((l) => l.id === id); return l ? l.name : id; }

function openNewOpnameModal(root) {
  openModal("New Opname Session", `
    <div class="field-group">
      <label class="field-label">Location</label>
      <select class="field-select" id="op-location">${optionsHtml(AppState.meta.locations, "id", "name")}</select>
    </div>
    <div class="info-box">This snapshots the system quantity for every active item at this location right now — count physically, then enter results on the next screen.</div>
  `, `
    <button class="btn btn-secondary" id="cancel-btn">Cancel</button>
    <button class="btn btn-primary" id="start-btn">Start Session</button>
  `);
  document.getElementById("cancel-btn").onclick = closeModal;
  document.getElementById("start-btn").onclick = async () => {
    try {
      const session = await api.post("/opname/sessions", { location_id: document.getElementById("op-location").value });
      closeModal();
      openSessionDetail(root, session.id);
    } catch (e) { showToast(e.message, "error"); }
  };
}

const REASON_CODES = ["spoilage", "breakage", "theft_suspected", "count_error", "expired", "other"];

async function openSessionDetail(root, sessionId) {
  const session = await api.get(`/opname/sessions/${sessionId}`);
  const editable = session.status === "in_progress";
  const canApprove = session.status === "submitted";

  openModal(`Opname Session #${session.id.slice(0, 8)} — ${prettyStatus(session.status)}`, `
    <div class="table-wrap" style="box-shadow:none">
      <table>
        <thead><tr><th>Item</th><th>System Qty</th><th>Counted Qty</th><th>Variance</th><th>Reason</th></tr></thead>
        <tbody>
          ${session.lines.map((l) => `
            <tr data-line="${l.id}">
              <td>${l.item_name}</td>
              <td class="num text-muted">${fmtNumber(l.system_qty)} ${l.base_uom}</td>
              <td>${editable
                ? `<input class="field-input line-counted" type="number" step="any" value="${l.counted_qty ?? l.system_qty}" style="width:100px">`
                : `<span class="num">${fmtNumber(l.counted_qty)} ${l.base_uom}</span>`}</td>
              <td class="num variance-cell ${l.variance < 0 ? "text-danger" : ""}">${l.variance != null ? fmtNumber(l.variance) : "—"}</td>
              <td>${editable
                ? `<select class="field-select line-reason" style="min-width:130px">
                     <option value="">—</option>
                     ${REASON_CODES.map((r) => `<option value="${r}" ${l.reason_code === r ? "selected" : ""}>${r.replace("_", " ")}</option>`).join("")}
                   </select>`
                : (l.reason_code ? `<span class="badge badge-neutral">${l.reason_code.replace("_", " ")}</span>` : "—")}
              </td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>
    ${session.status === "submitted" ? '<div class="info-box">Submitted for approval. A manager other than the submitter must approve before the ledger is adjusted.</div>' : ""}
    ${session.status === "approved" ? '<div class="success-box">Approved — variances have been posted to the inventory ledger as opname_adjustment transactions.</div>' : ""}
  `, `
    <button class="btn btn-secondary" id="close-btn">Close</button>
    ${editable ? '<button class="btn btn-primary" id="submit-btn">Submit Count</button>' : ""}
    ${canApprove ? '<button class="btn btn-danger" id="reject-btn">Reject</button><button class="btn btn-primary" id="approve-btn">Approve</button>' : ""}
  `);

  document.getElementById("close-btn").onclick = closeModal;

  if (editable) {
    document.getElementById("submit-btn").onclick = async () => {
      const counts = [];
      document.querySelectorAll("[data-line]").forEach((row) => {
        const lineId = row.dataset.line;
        const counted = parseFloat(row.querySelector(".line-counted").value);
        const reason = row.querySelector(".line-reason").value;
        counts.push({ opname_line_id: lineId, counted_qty: counted, reason_code: reason || null });
      });
      try {
        await api.post(`/opname/sessions/${sessionId}/submit`, { counts });
        showToast("Counts submitted for approval.", "success");
        closeModal();
        loadAndRenderOpname(root);
      } catch (e) { showToast(e.payload?.message || e.message, "error"); }
    };
  }

  if (canApprove) {
    document.getElementById("approve-btn").onclick = async () => {
      try {
        await api.post(`/opname/sessions/${sessionId}/approve`);
        showToast("Session approved — stock adjusted.", "success");
        closeModal();
        loadAndRenderOpname(root);
      } catch (e) { showToast(e.payload?.message || e.message, "error"); }
    };
    document.getElementById("reject-btn").onclick = async () => {
      try {
        await api.post(`/opname/sessions/${sessionId}/reject`, {});
        showToast("Session rejected — sent back for recount.", "success");
        closeModal();
        loadAndRenderOpname(root);
      } catch (e) { showToast(e.payload?.message || e.message, "error"); }
    };
  }
}
