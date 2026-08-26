/**
 * components.js — small reusable UI primitives shared by every view.
 */

function showToast(message, type = "default") {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function openModal(titleHtml, bodyHtml, footerHtml) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal-overlay" id="modal-overlay">
      <div class="modal">
        <div class="modal-header">
          <div class="modal-title">${titleHtml}</div>
          <button class="modal-close" id="modal-close-btn">✕</button>
        </div>
        <div class="modal-body" id="modal-body">${bodyHtml}</div>
        <div class="modal-footer" id="modal-footer">${footerHtml || ""}</div>
      </div>
    </div>`;
  document.getElementById("modal-close-btn").onclick = closeModal;
  document.getElementById("modal-overlay").addEventListener("click", (e) => {
    if (e.target.id === "modal-overlay") closeModal();
  });
}

function closeModal() {
  document.getElementById("modal-root").innerHTML = "";
}

function badge(status) {
  return `<span class="badge ${statusBadgeClass(status)}">${status}</span>`;
}

function avatarInitials(initials) {
  return `<span class="avatar">${initials || "?"}</span>`;
}

function optionsHtml(list, valueKey, labelKey, selected) {
  return list.map(
    (item) => `<option value="${item[valueKey]}" ${item[valueKey] === selected ? "selected" : ""}>${item[labelKey]}</option>`
  ).join("");
}

function progressColor(status) {
  const map = { "Healthy": "#1D8A4B", "Monitoring": "#3A50C4", "Low Stock": "#B4790E", "Critical": "#D9432F" };
  return map[status] || "#B7BCD6";
}

function progressPct(current, trigger) {
  if (!trigger || trigger <= 0) return current > 0 ? 100 : 0;
  return Math.min(100, Math.round((current / trigger) * 100));
}

/** Renders a paginated footer control. onPageChange(page) is called on click. */
function renderPagination(total, page, pageSize, onPageChange) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const el = document.createElement("div");
  el.className = "pagination";
  el.innerHTML = `
    <span>Showing ${Math.min((page - 1) * pageSize + 1, total)}–${Math.min(page * pageSize, total)} of ${total}</span>
    <div class="pagination-controls" id="pg-controls"></div>`;
  const controls = el.querySelector("#pg-controls");
  const mkBtn = (label, targetPage, active = false, disabled = false) => {
    const b = document.createElement("button");
    b.className = "page-btn" + (active ? " active" : "");
    b.textContent = label;
    b.disabled = disabled;
    b.onclick = () => onPageChange(targetPage);
    return b;
  };
  controls.appendChild(mkBtn("‹", Math.max(1, page - 1), false, page === 1));
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, start + 4);
  for (let p = start; p <= end; p++) controls.appendChild(mkBtn(String(p), p, p === page));
  controls.appendChild(mkBtn("›", Math.min(totalPages, page + 1), false, page === totalPages));
  return el;
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
