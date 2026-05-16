import { MONTH_NAMES_RU } from "./config.js";

export function formatAmountPlain(n) {
  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
}

export function formatMoney(n) {
  return formatAmountPlain(n) + " ₽";
}

export function pad2(n) {
  return String(n).padStart(2, "0");
}

/** @returns {string} YYYY-MM */
export function ymKey(year, monthIndex0) {
  return `${year}-${pad2(monthIndex0 + 1)}`;
}

export function parseYm(key) {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return null;
  return { year: y, month: m };
}

export function formatYmLabel(key) {
  const p = parseYm(key);
  if (!p) return key;
  return `${MONTH_NAMES_RU[p.month - 1]} ${p.year}`;
}

export function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

export function parseNumInput(v) {
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** @param month1to12 число месяца 1–12 */
export function daysInMonth(year, month1to12) {
  return new Date(year, month1to12, 0).getDate();
}

export function generateId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
