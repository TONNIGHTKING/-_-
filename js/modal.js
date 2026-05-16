/**
 * Кастомное модальное подтверждение (без alert/confirm).
 */
export function confirmModal({ title, message, confirmText = "Удалить", cancelText = "Отмена", danger = true }) {
  return new Promise((resolve) => {
    const overlay = document.getElementById("modal-overlay");
    const titleEl = document.getElementById("modal-title");
    const msgEl = document.getElementById("modal-message");
    const btnCancel = document.getElementById("modal-cancel");
    const btnConfirm = document.getElementById("modal-confirm");

    if (!overlay || !titleEl || !msgEl || !btnCancel || !btnConfirm) {
      resolve(window.confirm(message || title));
      return;
    }

    titleEl.textContent = title || "";
    msgEl.textContent = message || "";
    btnConfirm.textContent = confirmText;
    btnCancel.textContent = cancelText;
    btnConfirm.className = "btn " + (danger ? "btn--danger-solid" : "btn--primary");

    let settled = false;
    const close = (result) => {
      if (settled) return;
      settled = true;
      overlay.hidden = true;
      overlay.setAttribute("aria-hidden", "true");
      btnCancel.removeEventListener("click", onCancel);
      btnConfirm.removeEventListener("click", onConfirm);
      overlay.removeEventListener("click", onOverlay);
      document.removeEventListener("keydown", onKey);
      resolve(result);
    };

    const onCancel = () => close(false);
    const onConfirm = () => close(true);
    const onOverlay = (e) => {
      if (e.target === overlay && e.currentTarget === overlay) close(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") close(false);
    };

    btnCancel.addEventListener("click", onCancel);
    btnConfirm.addEventListener("click", onConfirm);
    overlay.addEventListener("click", onOverlay);
    document.addEventListener("keydown", onKey);

    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    btnConfirm.focus();
  });
}

export function showToast(text, duration = 3200) {
  const host = document.getElementById("toast-host");
  if (!host) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add("toast--show"));
  setTimeout(() => {
    el.classList.remove("toast--show");
    setTimeout(() => el.remove(), 280);
  }, duration);
}
