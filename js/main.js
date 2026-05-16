import { FIN_TIPS, INCOME_CATEGORY_NAMES, EXPENSE_CATEGORY_NAMES, metaForCategory } from "./config.js";
import {
  formatMoney,
  formatAmountPlain,
  ymKey,
  escapeHtml,
  parseNumInput,
  generateId,
  formatYmLabel,
} from "./format.js";
import { loadState, saveState, normalizeState } from "./storage.js";
import {
  resolvePeriod,
  transactionInPeriod,
  filterTransactions,
  totalsForTransactions,
  monthAnalytics,
  emergencyFundStats,
  budgetProgress,
  spendingByCategoryMonth,
  buildPeriodOptions,
  applyRecurringForMonth,
  depositFutureValue,
} from "./domain.js";
import { updateCharts } from "./charts.js";
import { transactionsToCsv, downloadBlob, exportFullState } from "./export-import.js";
import { confirmModal, showToast } from "./modal.js";

const chartExpenseRef = { current: null };
const chartBalanceRef = { current: null };

let state = loadState();

function $(sel, root = document) {
  return root.querySelector(sel);
}

function persist() {
  saveState(state);
}

function validPeriodValue(val) {
  const opts = buildPeriodOptions();
  return opts.some((o) => o.value === val) ? val : "current";
}

function fillPeriodSelects() {
  const opts = buildPeriodOptions();
  const html = opts.map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join("");
  document.querySelectorAll(".js-period-select").forEach((sel) => {
    sel.innerHTML = html;
  });
  state.selectedPeriod = validPeriodValue(state.selectedPeriod);
}

function syncPeriodSelects() {
  const v = validPeriodValue(state.selectedPeriod);
  state.selectedPeriod = v;
  document.querySelectorAll(".js-period-select").forEach((sel) => {
    sel.value = v;
  });
}

function periodYmKey(resolved) {
  if (resolved.mode !== "month") return null;
  return ymKey(resolved.year, resolved.month - 1);
}

function syncTxCategorySelect(radioName, selectId) {
  const type =
    document.querySelector(`input[name="${radioName}"]:checked`)?.value === "expense" ? "expense" : "income";
  const list = type === "income" ? INCOME_CATEGORY_NAMES : EXPENSE_CATEGORY_NAMES;
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = list.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  if (list.includes(prev)) sel.value = prev;
}

function closeEditModal() {
  const overlay = $("#modal-edit-overlay");
  if (overlay) {
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
  }
}

function openEditModal(tx) {
  $("#edit-tx-id").value = tx.id;
  const typeRadio = document.querySelector(`input[name="edit-tx-type"][value="${tx.type}"]`);
  if (typeRadio) typeRadio.checked = true;
  syncTxCategorySelect("edit-tx-type", "edit-tx-category");
  $("#edit-tx-category").value = tx.category;
  $("#edit-tx-amount").value = String(tx.amount);
  $("#edit-tx-note").value = tx.note || "";
  $("#edit-tx-date").value = tx.date;
  const overlay = $("#modal-edit-overlay");
  overlay.hidden = false;
  overlay.setAttribute("aria-hidden", "false");
  $("#edit-tx-amount").focus();
}

function renderTip() {
  const tip = FIN_TIPS[Math.floor(Math.random() * FIN_TIPS.length)];
  $("#daily-tip").textContent = tip;
}

function renderThemeToggle() {
  const btn = $("#theme-toggle");
  const isLight = state.theme === "light";
  document.documentElement.dataset.theme = isLight ? "light" : "";
  btn.textContent = isLight ? "🌙 Тёмная тема" : "☀️ Светлая тема";
}

function renderOverviewStats() {
  const resolved = resolvePeriod(state.selectedPeriod);
  const txs = state.transactions.filter((t) => transactionInPeriod(t, resolved));
  const { income, expense, balance } = totalsForTransactions(txs);

  const balEl = $("#stat-balance");
  const incEl = $("#stat-income");
  const expEl = $("#stat-expense");

  if (resolved.mode === "all") {
    $("#stat-balance-label").textContent = "Баланс (весь период)";
    $("#stat-income-label").textContent = "Доходы (всего)";
    $("#stat-expense-label").textContent = "Расходы (всего)";
    $("#period-caption").textContent = "Фильтр: весь период — суммы по всем операциям.";
    balEl.classList.toggle("is-negative", balance < 0);
  } else {
    $("#stat-balance-label").textContent = "Остаток месяца";
    $("#stat-income-label").textContent = "Доходы";
    $("#stat-expense-label").textContent = "Расходы";
    $("#period-caption").textContent = `Фильтр: ${formatYmLabel(periodYmKey(resolved))}.`;
    balEl.classList.toggle("is-negative", balance < 0);
  }

  balEl.textContent = formatMoney(balance);
  incEl.textContent = formatMoney(income);
  expEl.textContent = formatMoney(expense);
}

function renderBudget() {
  const resolved = resolvePeriod(state.selectedPeriod);
  const hint = $("#budget-card-hint");
  const body = $("#budget-body");
  const input = $("#budget-input");

  if (resolved.mode === "all") {
    hint.textContent = "Бюджет задаётся для конкретного месяца — выберите месяц в фильтре выше.";
    body.style.display = "none";
    input.disabled = true;
    input.value = "";
    return;
  }

  body.style.display = "";
  input.disabled = false;
  const ym = periodYmKey(resolved);
  hint.textContent = `Бюджет на ${formatYmLabel(ym)}.`;

  const budgetAmt = parseNumInput(state.budgets[ym] || 0);
  input.value = budgetAmt > 0 ? String(budgetAmt) : "";

  const spentMap = spendingByCategoryMonth(state.transactions, resolved.year, resolved.month);
  const spent = Object.values(spentMap).reduce((s, x) => s + x, 0);

  $("#budget-spent").textContent = formatMoney(spent);
  const left = budgetAmt - spent;
  $("#budget-left").textContent = formatMoney(left);

  const fill = $("#budget-progress-fill");
  const status = $("#budget-status-text");

  if (!budgetAmt || budgetAmt <= 0) {
    fill.style.width = "0%";
    fill.className = "progress-bar__fill progress-bar__fill--ok";
    status.textContent = "Укажите лимит расходов, чтобы видеть прогресс.";
    return;
  }

  const { pct, tone } = budgetProgress(budgetAmt, spent);
  fill.style.width = `${Math.min(100, pct)}%`;
  fill.className =
    "progress-bar__fill " +
    (tone === "bad" ? "progress-bar__fill--bad" : tone === "warn" ? "progress-bar__fill--warn" : "progress-bar__fill--ok");

  if (tone === "bad") status.textContent = "Бюджет почти исчерпан — пора сокращать траты.";
  else if (tone === "warn") status.textContent = "Потрачено больше 70% бюджета.";
  else status.textContent = "Расходы в пределах бюджета.";
}

function renderLimits() {
  const tbody = $("#limits-body");
  tbody.innerHTML = "";

  const resolved = resolvePeriod(state.selectedPeriod);
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  let hintMonth = "текущий месяц";

  if (resolved.mode === "month") {
    y = resolved.year;
    m = resolved.month;
    hintMonth = formatYmLabel(periodYmKey(resolved));
  }

  const spentMap = spendingByCategoryMonth(state.transactions, y, m);

  for (const cat of EXPENSE_CATEGORY_NAMES) {
    const meta = metaForCategory(cat);
    const spent = spentMap[cat] || 0;
    const limRaw = state.categoryLimits[cat];
    const lim = parseNumInput(limRaw || 0);
    const tr = document.createElement("tr");

    let statusHtml = "—";
    if (lim > 0) {
      if (spent > lim) {
        statusHtml = `<span class="alert-inline alert-inline--bad" style="margin:0;display:inline-block">Лимит превышен на ${formatMoney(spent - lim)}</span>`;
      } else if (spent > lim * 0.85) {
        statusHtml = `<span class="alert-inline" style="margin:0;display:inline-block">Близко к лимиту</span>`;
      } else {
        statusHtml = "В норме";
      }
    }

    tr.innerHTML = `
      <td>
        <span class="cat-cell">
          <span class="cat-dot" style="background:${escapeHtml(meta.color)}"></span>
          <span>${escapeHtml(meta.icon)} ${escapeHtml(cat)}</span>
        </span>
      </td>
      <td><input type="number" min="0" step="100" data-limit-cat="${escapeHtml(cat)}" value="${lim > 0 ? lim : ""}" placeholder="—" /></td>
      <td>${escapeHtml(formatMoney(spent))}</td>
      <td>${statusHtml}</td>
    `;
    tbody.appendChild(tr);
  }

  tbody.querySelectorAll("[data-limit-cat]").forEach((inp) => {
    inp.addEventListener("change", () => {
      const cat = inp.getAttribute("data-limit-cat");
      const v = parseNumInput(inp.value);
      if (v > 0) state.categoryLimits[cat] = v;
      else delete state.categoryLimits[cat];
      persist();
      renderLimits();
      renderChartsSafe();
    });
  });

  $("#limits-body").closest(".card").querySelector(".card__hint").textContent =
    resolved.mode === "all"
      ? `Расходы по категориям за ${hintMonth} (при «Весь период» для таблицы берётся текущий календарный месяц).`
      : `Лимиты и потраченные суммы за ${hintMonth}.`;
}

function renderEmergency() {
  const em = emergencyFundStats(state.transactions, 6);
  $("#emergency-avg").textContent = formatMoney(em.avgMonthlyExpense);
  $("#emergency-min").textContent = formatMoney(em.minCushion);
  $("#emergency-comfort").textContent = formatMoney(em.comfortCushion);
  $("#emergency-hint").textContent =
    em.monthsUsed > 0
      ? `Оценка по последним ${em.monthsUsed} мес. с расходами (расходы по операциям).`
      : "Добавьте расходы за несколько месяцев — тогда появится рекомендация по подушке.";
}

function analyticsTargetMonth() {
  const resolved = resolvePeriod(state.selectedPeriod);
  const now = new Date();
  if (resolved.mode === "month") return { year: resolved.year, month: resolved.month };
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function renderAnalytics() {
  const resolved = resolvePeriod(state.selectedPeriod);
  const { year, month } = analyticsTargetMonth();
  const a = monthAnalytics(state.transactions, year, month);

  $("#an-avg-day").textContent = formatMoney(a.avgDailyExpense);
  $("#an-max-day").textContent =
    a.maxExpenseDay != null ? `${a.maxExpenseDay} (${formatMoney(a.maxExpenseDayAmount)})` : "—";
  $("#an-top-cat").textContent =
    a.topExpenseCategory != null
      ? `${a.topExpenseCategory} (${formatMoney(a.topExpenseCategoryAmount)})`
      : "—";
  $("#an-count").textContent = String(a.transactionCount);
  $("#an-net").textContent = formatMoney(a.net);
  $("#an-ratio").textContent =
    a.income > 0 ? `${a.expenseRatioPct.toFixed(0)}%` : a.expense > 0 ? "—" : "0%";

  $("#analytics-hint").textContent =
    resolved.mode === "all"
      ? `Аналитика за ${formatYmLabel(ymKey(year, month - 1))} (при «Весь период» показывается текущий месяц).`
      : `Аналитика за ${formatYmLabel(ymKey(year, month - 1))}.`;

  let summary = "";
  if (a.income > 0) {
    summary = `В этом месяце вы потратили ${a.expenseRatioPct.toFixed(0)}% от доходов. `;
  }
  if (a.topExpenseCategory) summary += `Больше всего ушло на «${a.topExpenseCategory}».`;
  $("#analytics-summary").textContent = summary.trim() || "Добавьте операции за месяц.";
}

function renderChartsSafe() {
  const resolved = resolvePeriod(state.selectedPeriod);
  updateCharts(state, resolved, chartExpenseRef, chartBalanceRef);
}

function renderHistory() {
  const typeFilter = $("#history-filter-type").value;
  const search = $("#history-search").value;
  const list = filterTransactions(state.transactions, {
    periodValue: state.selectedPeriod,
    typeFilter,
    search,
  }).sort((a, b) => {
    const d = b.date.localeCompare(a.date);
    return d !== 0 ? d : b.id.localeCompare(a.id);
  });

  const tbody = $("#history-body");
  tbody.innerHTML = "";

  list.forEach((t) => {
    const tr = document.createElement("tr");
    const meta = metaForCategory(t.category);
    const amountClass = t.type === "income" ? "amount--income" : "amount--expense";
    const sign = t.type === "income" ? "+" : "−";
    const amountStr = `${sign} ${formatAmountPlain(t.amount)} ₽`;
    tr.innerHTML = `
      <td>${escapeHtml(t.date)}</td>
      <td>${t.type === "income" ? "Доход" : "Расход"}</td>
      <td>
        <span class="cat-cell">
          <span class="cat-dot" style="background:${escapeHtml(meta.color)}"></span>
          <span>${escapeHtml(meta.icon)} ${escapeHtml(t.category)}</span>
        </span>
      </td>
      <td class="${amountClass}">${escapeHtml(amountStr)}</td>
      <td>${escapeHtml(t.note || "—")}</td>
      <td>
        <div class="table-actions">
          <button type="button" class="btn btn--ghost btn--sm btn-edit" data-id="${escapeHtml(t.id)}">Изменить</button>
          <button type="button" class="btn btn--danger btn--sm btn-del" data-id="${escapeHtml(t.id)}">Удалить</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  const emptyGlobal = state.transactions.length === 0;
  const emptyFiltered = list.length === 0;
  $("#history-empty").textContent = emptyGlobal
    ? "Операций пока нет — добавьте первую на вкладке «Обзор»."
    : "Нет операций по текущим фильтрам.";
  $("#history-empty").classList.toggle("is-visible", emptyFiltered);

  tbody.querySelectorAll(".btn-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-id");
      const ok = await confirmModal({
        title: "Удалить операцию?",
        message: "Эту операцию нельзя будет восстановить.",
        confirmText: "Удалить",
      });
      if (!ok) return;
      state.transactions = state.transactions.filter((x) => x.id !== id);
      persist();
      renderAll();
      showToast("Операция удалена");
    });
  });

  tbody.querySelectorAll(".btn-edit").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-id");
      const tx = state.transactions.find((x) => x.id === id);
      if (tx) openEditModal(tx);
    });
  });
}

function renderGoals() {
  const host = $("#goals-list");
  host.innerHTML = "";

  if (!state.goals.length) {
    host.innerHTML = `<p class="card__hint">Целей пока нет.</p>`;
    return;
  }

  state.goals.forEach((g) => {
    const ratioPct = g.targetAmount > 0 ? (g.currentAmount / g.targetAmount) * 100 : 0;
    const barPct = Math.min(100, ratioPct);
    const div = document.createElement("div");
    div.className = "goal-item";
    div.innerHTML = `
      <div class="goal-item__head">
        <span class="goal-item__name">${escapeHtml(g.name)}</span>
        <span class="goal-item__pct">${ratioPct.toFixed(0)}%</span>
      </div>
      <div class="progress-bar"><div class="progress-bar__fill progress-bar__fill--ok" style="width:${barPct}%"></div></div>
      <div class="goal-item__inputs">
        <span class="card__hint" style="margin:0">Нужно: ${escapeHtml(formatMoney(g.targetAmount))}</span>
        <label class="card__hint">Накоплено:</label>
        <input type="number" min="0" step="100" data-goal-current="${escapeHtml(g.id)}" value="${g.currentAmount}" />
        <button type="button" class="btn btn--danger btn--sm" data-goal-del="${escapeHtml(g.id)}">Удалить</button>
      </div>
    `;
    host.appendChild(div);
  });

  host.querySelectorAll("[data-goal-current]").forEach((inp) => {
    inp.addEventListener("change", () => {
      const id = inp.getAttribute("data-goal-current");
      const g = state.goals.find((x) => x.id === id);
      if (g) {
        g.currentAmount = Math.max(0, parseNumInput(inp.value));
        persist();
        renderGoals();
      }
    });
  });

  host.querySelectorAll("[data-goal-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-goal-del");
      const ok = await confirmModal({
        title: "Удалить цель?",
        message: "Цель будет удалена из списка.",
        confirmText: "Удалить",
      });
      if (!ok) return;
      state.goals = state.goals.filter((x) => x.id !== id);
      persist();
      renderGoals();
      showToast("Цель удалена");
    });
  });
}

function renderRecurring() {
  syncTxCategorySelect("rec-type", "rec-category");
  const host = $("#recurring-list");
  host.innerHTML = "";

  if (!state.recurring.length) {
    host.innerHTML = `<p class="card__hint">Шаблонов пока нет.</p>`;
    return;
  }

  state.recurring.forEach((r) => {
    const meta = metaForCategory(r.category);
    const div = document.createElement("div");
    div.className = "recurring-item";
    div.innerHTML = `
      <div>
        <strong>${escapeHtml(r.title || "Без названия")}</strong>
        <div class="card__hint" style="margin:0.25rem 0 0">
          ${escapeHtml(meta.icon)} ${escapeHtml(r.category)} · ${r.type === "income" ? "доход" : "расход"} · ${escapeHtml(formatMoney(r.amount))} · ${r.dayOfMonth}-е число
        </div>
      </div>
      <button type="button" class="btn btn--danger btn--sm" data-rec-del="${escapeHtml(r.id)}">Удалить</button>
    `;
    host.appendChild(div);
  });

  host.querySelectorAll("[data-rec-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-rec-del");
      const ok = await confirmModal({
        title: "Удалить шаблон?",
        message: "Уже созданные операции не удалятся.",
        confirmText: "Удалить",
      });
      if (!ok) return;
      state.recurring = state.recurring.filter((x) => x.id !== id);
      persist();
      renderRecurring();
      showToast("Шаблон удалён");
    });
  });
}

function updateDepositResultDisplay() {
  const start = parseNumInput($("#dep-start").value);
  const rate = parseNumInput($("#dep-rate").value);
  const months = parseInt(String($("#dep-months").value), 10) || 1;
  const monthly = parseNumInput($("#dep-monthly").value);

  const { total, contributed, interest } = depositFutureValue(start, rate, months, monthly);

  $("#dep-result-total").textContent = formatMoney(total);
  $("#dep-result-contributed").textContent = formatMoney(contributed);
  $("#dep-result-interest").textContent = formatMoney(Math.max(0, interest));

  $("#dep-result-note").textContent =
    "Модель: проценты каждый месяц на остаток, затем пополнение. Условия банков могут отличаться.";
}

function renderAll() {
  syncPeriodSelects();
  renderThemeToggle();
  renderOverviewStats();
  renderBudget();
  renderLimits();
  renderEmergency();
  renderAnalytics();
  renderChartsSafe();
  renderHistory();
  renderGoals();
  renderRecurring();
}

function bindEvents() {
  document.querySelectorAll(".js-period-select").forEach((sel) => {
    sel.addEventListener("change", () => {
      state.selectedPeriod = validPeriodValue(sel.value);
      document.querySelectorAll(".js-period-select").forEach((s) => {
        s.value = state.selectedPeriod;
      });
      persist();
      renderAll();
    });
  });

  $("#theme-toggle").addEventListener("click", () => {
    state.theme = state.theme === "light" ? "dark" : "light";
    persist();
    renderThemeToggle();
    renderChartsSafe();
  });

  document.querySelectorAll('input[name="tx-type"]').forEach((r) => {
    r.addEventListener("change", () => syncTxCategorySelect("tx-type", "tx-category"));
  });

  $("#form-transaction").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const type = form.querySelector('input[name="tx-type"]:checked').value;
    const amount = parseNumInput(form.amount.value);
    if (!amount || amount <= 0) return;

    state.transactions.push({
      id: generateId(),
      type,
      amount,
      category: form.category.value,
      note: form.note.value.trim(),
      date: form.date.value,
    });
    persist();
    form.amount.value = "";
    form.note.value = "";
    renderAll();
    showToast("Операция добавлена");
  });

  $("#budget-input").addEventListener("change", () => {
    const resolved = resolvePeriod(state.selectedPeriod);
    if (resolved.mode === "all") return;
    const ym = periodYmKey(resolved);
    const v = parseNumInput($("#budget-input").value);
    if (v > 0) state.budgets[ym] = v;
    else delete state.budgets[ym];
    persist();
    renderBudget();
  });

  $("#history-filter-type").addEventListener("change", renderHistory);

  let searchTimer;
  $("#history-search").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderHistory, 220);
  });

  $("#btn-clear-all").addEventListener("click", async () => {
    if (!state.transactions.length) return;
    const ok = await confirmModal({
      title: "Удалить все операции?",
      message: "Вы точно хотите удалить все операции? Это действие нельзя отменить.",
      confirmText: "Удалить всё",
    });
    if (!ok) return;
    state.transactions = [];
    persist();
    renderAll();
    showToast("История очищена");
  });

  $("#btn-export-csv").addEventListener("click", () => {
    const typeFilter = $("#history-filter-type").value;
    const search = $("#history-search").value;
    const list = filterTransactions(state.transactions, {
      periodValue: state.selectedPeriod,
      typeFilter,
      search,
    });
    const csv = transactionsToCsv(list.sort((a, b) => a.date.localeCompare(b.date)));
    downloadBlob(`fin_tracker_${periodYmKey(resolvePeriod(state.selectedPeriod)) || "all"}.csv`, csv, "text/csv;charset=utf-8");
    showToast("CSV сохранён");
  });

  $("#btn-export-json").addEventListener("click", () => {
    const json = exportFullState(state);
    downloadBlob(`fin_tracker_backup_${new Date().toISOString().slice(0, 10)}.json`, json, "application/json");
    showToast("JSON сохранён");
  });

  $("#btn-import-json").addEventListener("click", () => $("#import-file").click());

  $("#import-file").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const payload = Array.isArray(parsed) ? { transactions: parsed } : parsed;
      state = normalizeState(payload);
      persist();
      fillPeriodSelects();
      syncPeriodSelects();
      syncTxCategorySelect("tx-type", "tx-category");
      renderAll();
      showToast("Данные импортированы");
    } catch {
      showToast("Не удалось прочитать JSON");
    }
  });

  $("#form-deposit").addEventListener("submit", (e) => {
    e.preventDefault();
    updateDepositResultDisplay();
  });
  ["dep-start", "dep-rate", "dep-months", "dep-monthly"].forEach((id) => {
    $("#" + id).addEventListener("input", updateDepositResultDisplay);
  });

  $("#form-new-goal").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#goal-name").value.trim();
    const target = parseNumInput($("#goal-target").value);
    const current = parseNumInput($("#goal-current").value);
    if (!name || target <= 0) return;
    state.goals.push({
      id: generateId(),
      name,
      targetAmount: target,
      currentAmount: Math.min(current, target),
    });
    persist();
    e.target.reset();
    $("#goal-current").value = "0";
    renderGoals();
    showToast("Цель добавлена");
  });

  document.querySelectorAll('input[name="rec-type"]').forEach((r) => {
    r.addEventListener("change", () => syncTxCategorySelect("rec-type", "rec-category"));
  });

  $("#form-recurring").addEventListener("submit", (e) => {
    e.preventDefault();
    const type = document.querySelector('input[name="rec-type"]:checked').value;
    const recAmt = parseNumInput($("#rec-amount").value);
    if (!recAmt || recAmt <= 0) return;
    state.recurring.push({
      id: generateId(),
      title: $("#rec-title").value.trim(),
      type,
      amount: recAmt,
      category: $("#rec-category").value,
      note: $("#rec-note").value.trim(),
      dayOfMonth: Math.min(28, Math.max(1, parseInt($("#rec-day").value, 10) || 1)),
    });
    persist();
    e.target.reset();
    $("#rec-day").value = "1";
    syncTxCategorySelect("rec-type", "rec-category");
    renderRecurring();
    showToast("Шаблон сохранён");
  });

  $("#btn-apply-recurring").addEventListener("click", () => {
    const resolved = resolvePeriod(state.selectedPeriod);
    if (resolved.mode === "all") {
      showToast("Выберите конкретный месяц в фильтре");
      return;
    }
    const added = applyRecurringForMonth(state, resolved.year, resolved.month, generateId);
    if (!added.length) {
      showToast("Нечего добавлять (все шаблоны уже созданы за этот месяц)");
      return;
    }
    state.transactions.push(...added);
    persist();
    renderAll();
    showToast(`Добавлено операций: ${added.length}`);
  });

  $("#edit-tx-cancel").addEventListener("click", closeEditModal);
  $("#modal-edit-overlay").addEventListener("click", (e) => {
    if (e.target.id === "modal-edit-overlay") closeEditModal();
  });

  document.querySelectorAll('input[name="edit-tx-type"]').forEach((r) => {
    r.addEventListener("change", () => syncTxCategorySelect("edit-tx-type", "edit-tx-category"));
  });

  $("#form-edit-tx").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("#edit-tx-id").value;
    const tx = state.transactions.find((x) => x.id === id);
    if (!tx) return;
    const type = document.querySelector('input[name="edit-tx-type"]:checked').value;
    const amount = parseNumInput($("#edit-tx-amount").value);
    if (!amount || amount <= 0) return;
    tx.type = type;
    tx.amount = amount;
    tx.category = $("#edit-tx-category").value;
    tx.note = $("#edit-tx-note").value.trim();
    tx.date = $("#edit-tx-date").value;
    persist();
    closeEditModal();
    renderAll();
    showToast("Операция обновлена");
  });

  document.querySelectorAll(".tabs__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const panelId = btn.dataset.panel;
      document.querySelectorAll(".tabs__btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-selected", b === btn ? "true" : "false");
      });
      document.querySelectorAll(".panel").forEach((p) => {
        const show = p.id === panelId;
        p.hidden = !show;
        p.classList.toggle("is-visible", show);
      });
    });
  });
}

function init() {
  fillPeriodSelects();
  syncPeriodSelects();

  const d = $("#tx-date");
  if (d) d.valueAsDate = new Date();

  syncTxCategorySelect("tx-type", "tx-category");
  syncTxCategorySelect("rec-type", "rec-category");

  renderTip();
  bindEvents();
  updateDepositResultDisplay();
  renderAll();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
