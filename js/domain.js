import { metaForCategory, MONTH_NAMES_RU } from "./config.js";
import { ymKey, pad2, daysInMonth } from "./format.js";

/** Период из значения селекта: all | current | YYYY-MM */
export function resolvePeriod(periodValue, now = new Date()) {
  if (periodValue === "all") return { mode: "all" };
  const y = now.getFullYear();
  const m0 = now.getMonth();
  if (periodValue === "current") return { mode: "month", year: y, month: m0 + 1 };
  const m = /^(\d{4})-(\d{2})$/.exec(periodValue);
  if (m) return { mode: "month", year: Number(m[1]), month: Number(m[2]) };
  return { mode: "month", year: y, month: m0 + 1 };
}

export function transactionInPeriod(t, periodResolved) {
  if (periodResolved.mode === "all") return true;
  const { year, month } = periodResolved;
  const prefix = `${year}-${pad2(month)}`;
  return t.date.startsWith(prefix);
}

export function filterTransactions(transactions, { periodValue, typeFilter, search }, now = new Date()) {
  const period = resolvePeriod(periodValue, now);
  let list = transactions.filter((t) => transactionInPeriod(t, period));
  if (typeFilter === "income") list = list.filter((t) => t.type === "income");
  if (typeFilter === "expense") list = list.filter((t) => t.type === "expense");
  const q = String(search || "")
    .trim()
    .toLowerCase();
  if (q) {
    list = list.filter((t) => {
      const cat = t.category.toLowerCase();
      const note = (t.note || "").toLowerCase();
      const amt = String(t.amount).replace(".", ",");
      const amt2 = String(t.amount);
      return cat.includes(q) || note.includes(q) || amt.includes(q) || amt2.includes(q);
    });
  }
  return list;
}

export function totalsForTransactions(list) {
  let income = 0;
  let expense = 0;
  for (const t of list) {
    if (t.type === "income") income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, balance: income - expense };
}

/** Накопительный баланс по всей истории до даты (не включая день dateISO) */
export function balanceBeforeDate(transactions, dateISO) {
  const sorted = [...transactions].sort((a, b) => {
    const c = a.date.localeCompare(b.date);
    return c !== 0 ? c : a.id.localeCompare(b.id);
  });
  let bal = 0;
  for (const t of sorted) {
    if (t.date >= dateISO) break;
    bal += t.type === "income" ? t.amount : -t.amount;
  }
  return bal;
}

export function sortedByDateAsc(transactions) {
  return [...transactions].sort((a, b) => {
    const c = a.date.localeCompare(b.date);
    return c !== 0 ? c : a.id.localeCompare(b.id);
  });
}

export function expenseByCategory(transactions, periodResolved) {
  const map = {};
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    if (!transactionInPeriod(t, periodResolved)) continue;
    map[t.category] = (map[t.category] || 0) + t.amount;
  }
  const labels = Object.keys(map);
  const data = labels.map((k) => map[k]);
  const colors = labels.map((k) => metaForCategory(k).color);
  return { labels, data, colors };
}

/** Серия накопительного баланса с учётом периода */
export function balanceSeries(transactions, periodResolved) {
  if (periodResolved.mode === "all") {
    const sorted = sortedByDateAsc(transactions);
    const labels = [];
    const values = [];
    let running = 0;
    for (const t of sorted) {
      running += t.type === "income" ? t.amount : -t.amount;
      labels.push(t.date);
      values.push(running);
    }
    if (labels.length === 0) {
      labels.push("—");
      values.push(0);
    }
    return { labels, values };
  }

  const { year, month } = periodResolved;
  const start = `${year}-${pad2(month)}-01`;
  const dim = daysInMonth(year, month);
  const end = `${year}-${pad2(month)}-${pad2(dim)}`;

  let running = balanceBeforeDate(transactions, start);
  const inMonth = transactions.filter((t) => t.date >= start && t.date <= end);
  const sorted = sortedByDateAsc(inMonth);
  const labels = [];
  const values = [];

  if (sorted.length === 0) {
    labels.push(start);
    values.push(running);
    return { labels, values };
  }

  for (const t of sorted) {
    running += t.type === "income" ? t.amount : -t.amount;
    labels.push(t.date);
    values.push(running);
  }
  return { labels, values };
}

/** Расходы по категориям за месяц */
export function spendingByCategoryMonth(transactions, year, month) {
  const period = { mode: "month", year, month };
  const map = {};
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    if (!transactionInPeriod(t, period)) continue;
    map[t.category] = (map[t.category] || 0) + t.amount;
  }
  return map;
}

export function budgetProgress(budgetAmount, spentExpense) {
  if (!budgetAmount || budgetAmount <= 0) {
    return { pct: 0, remaining: null, tone: "neutral" };
  }
  const pct = Math.min(100, (spentExpense / budgetAmount) * 100);
  const remaining = budgetAmount - spentExpense;
  let tone = "ok";
  if (pct > 90 || remaining <= budgetAmount * 0.1) tone = "bad";
  else if (pct > 70) tone = "warn";
  return { pct, remaining, tone };
}

/** Аналитика за календарный месяц */
export function monthAnalytics(transactions, year, month) {
  const period = { mode: "month", year, month };
  const list = transactions.filter((t) => transactionInPeriod(t, period));
  const { income, expense } = totalsForTransactions(list);
  const dim = daysInMonth(year, month);
  const avgDailyExpense = dim > 0 ? expense / dim : 0;

  const byDay = {};
  for (const t of list) {
    if (t.type !== "expense") continue;
    byDay[t.date] = (byDay[t.date] || 0) + t.amount;
  }
  let maxDay = null;
  let maxAmt = 0;
  for (const [d, a] of Object.entries(byDay)) {
    if (a > maxAmt) {
      maxAmt = a;
      maxDay = d;
    }
  }

  let topCat = null;
  let topCatAmt = 0;
  const spendMap = spendingByCategoryMonth(transactions, year, month);
  for (const [c, a] of Object.entries(spendMap)) {
    if (a > topCatAmt) {
      topCatAmt = a;
      topCat = c;
    }
  }

  const expenseRatioPct = income > 0 ? (expense / income) * 100 : expense > 0 ? 100 : 0;

  return {
    income,
    expense,
    net: income - expense,
    avgDailyExpense,
    maxExpenseDay: maxDay,
    maxExpenseDayAmount: maxAmt,
    topExpenseCategory: topCat,
    topExpenseCategoryAmount: topCatAmt,
    transactionCount: list.length,
    expenseRatioPct,
  };
}

/** Средний месячный расход и подушка по последним полным месяцам */
export function emergencyFundStats(transactions, monthsLookback = 6, now = new Date()) {
  const totalsByYm = {};
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    const ym = t.date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    totalsByYm[ym] = (totalsByYm[ym] || 0) + t.amount;
  }

  const keys = Object.keys(totalsByYm).sort();
  const recent = keys.slice(-monthsLookback);
  if (recent.length === 0) {
    return {
      avgMonthlyExpense: 0,
      minCushion: 0,
      comfortCushion: 0,
      monthsUsed: 0,
    };
  }
  const sum = recent.reduce((s, k) => s + totalsByYm[k], 0);
  const avg = sum / recent.length;
  return {
    avgMonthlyExpense: avg,
    minCushion: avg * 3,
    comfortCushion: avg * 6,
    monthsUsed: recent.length,
  };
}

/** Добавить операции из правил повторения за месяц year/month */
export function applyRecurringForMonth(state, year, month, generateIdFn) {
  const ym = ymKey(year, month - 1);
  const dim = daysInMonth(year, month);
  const added = [];
  for (const rule of state.recurring) {
    const exists = state.transactions.some(
      (t) => t.sourceRecurringId === rule.id && t.date.startsWith(ym),
    );
    if (exists) continue;
    const day = Math.min(rule.dayOfMonth, dim);
    const date = `${year}-${pad2(month)}-${pad2(day)}`;
    added.push({
      id: generateIdFn(),
      type: rule.type,
      amount: rule.amount,
      category: rule.category,
      note: rule.note || rule.title || "",
      date,
      sourceRecurringId: rule.id,
    });
  }
  return added;
}

/** Ежемесячная капитализация + пополнение в конце месяца */
export function depositFutureValue(start, annualPercent, months, monthlyAdd) {
  const r = annualPercent / 100 / 12;
  const n = months;
  const M = monthlyAdd;
  const P = start;

  if (r === 0) {
    const total = P + M * n;
    const contributed = P + M * n;
    return { total, contributed, interest: total - contributed };
  }

  const factor = Math.pow(1 + r, n);
  const total = P * factor + M * ((factor - 1) / r);
  const contributed = P + M * n;
  const interest = total - contributed;
  return { total, contributed, interest };
}

/** Опции селекта периода: текущий ±36 мес, опционально вперёд */
export function buildPeriodOptions(now = new Date()) {
  const opts = [
    { value: "all", label: "Весь период" },
    { value: "current", label: "Текущий месяц" },
  ];
  const start = new Date(now.getFullYear(), now.getMonth() - 36, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 12, 1);
  for (let d = new Date(start); d <= end; d.setMonth(d.getMonth() + 1)) {
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const value = `${y}-${pad2(m)}`;
    const label = `${MONTH_NAMES_RU[m - 1]} ${y}`;
    opts.push({ value, label });
  }
  return opts;
}
