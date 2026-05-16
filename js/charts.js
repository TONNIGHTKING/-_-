import { metaForCategory } from "./config.js";
import { expenseByCategory, balanceSeries } from "./domain.js";

function chartTickColor() {
  const root = document.documentElement;
  const v = getComputedStyle(root).getPropertyValue("--chart-tick").trim();
  return v || "#8b9cb3";
}

function chartGridColor() {
  const root = document.documentElement;
  return getComputedStyle(root).getPropertyValue("--chart-grid").trim() || "rgba(45,58,77,0.6)";
}

export function updateCharts(state, periodResolved, chartExpenseRef, chartBalanceRef) {
  if (typeof Chart === "undefined") return;

  const tx = state.transactions;
  const exp = expenseByCategory(tx, periodResolved);
  const tick = chartTickColor();
  const grid = chartGridColor();

  const canvasExp = document.getElementById("chart-expenses");
  const canvasBal = document.getElementById("chart-balance");
  if (!canvasExp || !canvasBal) return;

  if (chartExpenseRef.current) {
    chartExpenseRef.current.destroy();
    chartExpenseRef.current = null;
  }
  if (chartBalanceRef.current) {
    chartBalanceRef.current.destroy();
    chartBalanceRef.current = null;
  }

  const bgColors =
    exp.labels.length > 0
      ? exp.labels.map((name) => metaForCategory(name).color)
      : ["#2d3a4d"];

  chartExpenseRef.current = new Chart(canvasExp, {
    type: "doughnut",
    data: {
      labels: exp.labels.length ? exp.labels : ["Нет данных"],
      datasets: [
        {
          data: exp.data.length ? exp.data : [1],
          backgroundColor: bgColors,
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: tick, padding: 12, font: { size: 11 } },
        },
      },
    },
  });

  const series = balanceSeries(tx, periodResolved);
  chartBalanceRef.current = new Chart(canvasBal, {
    type: "line",
    data: {
      labels: series.labels,
      datasets: [
        {
          label: "Баланс",
          data: series.values,
          fill: true,
          tension: 0.35,
          borderColor: "#3d9cf0",
          backgroundColor: "rgba(61, 156, 240, 0.12)",
          pointRadius: 3,
          pointHoverRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: tick, maxRotation: 45 },
          grid: { color: grid },
        },
        y: {
          ticks: { color: tick },
          grid: { color: grid },
        },
      },
      plugins: {
        legend: { display: false },
      },
    },
  });
}
