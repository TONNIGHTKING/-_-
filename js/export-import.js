import { formatAmountPlain } from "./format.js";

export function transactionsToCsv(transactions) {
  const headers = ["date", "type", "category", "amount", "note"];
  const rows = transactions.map((t) => [
    t.date,
    t.type,
    t.category,
    formatAmountPlain(t.amount).replace(/\s/g, ""),
    (t.note || "").replace(/"/g, '""'),
  ]);
  const esc = (cell) => `"${String(cell).replace(/"/g, '""')}"`;
  const lines = [headers.join(";"), ...rows.map((r) => r.map(esc).join(";"))];
  return "\uFEFF" + lines.join("\r\n");
}

export function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function exportFullState(state) {
  const clean = {
    version: state.version,
    exportedAt: new Date().toISOString(),
    transactions: state.transactions,
    budgets: state.budgets,
    categoryLimits: state.categoryLimits,
    recurring: state.recurring,
    goals: state.goals,
    theme: state.theme,
    selectedPeriod: state.selectedPeriod,
  };
  return JSON.stringify(clean, null, 2);
}

