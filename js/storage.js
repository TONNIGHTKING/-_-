import { generateId } from "./format.js";

const KEY_V2 = "fin_tracker_state_v2";
const KEY_V1 = "fin_tracker_transactions_v1";

export function defaultState() {
  return {
    version: 2,
    transactions: [],
    budgets: {},
    categoryLimits: {},
    recurring: [],
    goals: [],
    theme: "dark",
    selectedPeriod: "current",
  };
}

function migrateV1toV2(rawArray) {
  const base = defaultState();
  base.transactions = Array.isArray(rawArray)
    ? rawArray.map((t) => ({
        id: t.id || generateId(),
        type: t.type === "income" ? "income" : "expense",
        amount: Number(t.amount) || 0,
        category: String(t.category || "Прочее"),
        note: String(t.note || ""),
        date: String(t.date || ""),
        sourceRecurringId: t.sourceRecurringId || undefined,
      }))
    : [];
  return base;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY_V2);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return normalizeState(parsed);
      }
    }
  } catch {
    /* ignore */
  }

  try {
    const v1 = localStorage.getItem(KEY_V1);
    if (v1) {
      const arr = JSON.parse(v1);
      const migrated = migrateV1toV2(arr);
      saveState(migrated);
      return migrated;
    }
  } catch {
    /* ignore */
  }

  return defaultState();
}

export function normalizeState(s) {
  const d = defaultState();
  if (!s || typeof s !== "object") return d;
  return {
    version: 2,
    transactions: Array.isArray(s.transactions) ? s.transactions.map(normalizeTx) : [],
    budgets: typeof s.budgets === "object" && s.budgets ? { ...s.budgets } : {},
    categoryLimits:
      typeof s.categoryLimits === "object" && s.categoryLimits ? { ...s.categoryLimits } : {},
    recurring: Array.isArray(s.recurring) ? s.recurring.map(normalizeRecurring) : [],
    goals: Array.isArray(s.goals) ? s.goals.map(normalizeGoal) : [],
    theme: s.theme === "light" ? "light" : "dark",
    selectedPeriod:
      typeof s.selectedPeriod === "string" ? s.selectedPeriod : d.selectedPeriod,
  };
}

function normalizeTx(t) {
  return {
    id: String(t.id || generateId()),
    type: t.type === "income" ? "income" : "expense",
    amount: Math.abs(Number(t.amount) || 0),
    category: String(t.category || "Прочее"),
    note: String(t.note || ""),
    date: String(t.date || ""),
    sourceRecurringId: t.sourceRecurringId ? String(t.sourceRecurringId) : undefined,
  };
}

function normalizeRecurring(r) {
  return {
    id: String(r.id || generateId()),
    title: String(r.title || ""),
    type: r.type === "income" ? "income" : "expense",
    amount: Math.abs(Number(r.amount) || 0),
    category: String(r.category || "Прочее"),
    note: String(r.note || ""),
    dayOfMonth: Math.min(28, Math.max(1, parseInt(String(r.dayOfMonth), 10) || 1)),
  };
}

function normalizeGoal(g) {
  return {
    id: String(g.id || generateId()),
    name: String(g.name || "Цель"),
    targetAmount: Math.max(0, Number(g.targetAmount) || 0),
    currentAmount: Math.max(0, Number(g.currentAmount) || 0),
  };
}

export function saveState(state) {
  localStorage.setItem(KEY_V2, JSON.stringify(state));
}
