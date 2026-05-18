import { icon } from "./icons.js?v=14";
import { monthlySummaries, money } from "./calculations.js?v=14";

export const MonthlyHistoryPanel = ({ state }) => {
  const summaries = monthlySummaries(state.movements, state.settings);
  const currency = state.settings.currency;
  return `
    <section class="page-head">
      <div>
        <span class="eyebrow">${icon("chart")} Cierres guardados</span>
        <h1>Meses</h1>
      </div>
    </section>

    <section class="card">
      <div class="section-head">
        <div>
          <span class="eyebrow">Historial</span>
          <h2>Mes calendario</h2>
        </div>
      </div>
      ${
        summaries.length
          ? summaries.map((summary) => monthRow(summary, currency)).join("")
          : `<div class="empty mini">Todavia no hay meses con movimientos.</div>`
      }
    </section>
  `;
};

const monthRow = (summary, currency) => `
  <article class="month-row">
    <div>
      <strong>${summary.label}</strong>
      <span>${summary.closed ? "Cerrado" : "Mes actual"} · ${summary.movements} movimiento(s)</span>
    </div>
    <div>
      <small>Ingresos</small>
      <strong>${money(summary.income, currency)}</strong>
    </div>
    <div>
      <small>Gastos</small>
      <strong>${money(summary.expenses, currency)}</strong>
    </div>
    <div class="${summary.balance >= 0 ? "positive" : "negative"}">
      <small>Ahorro</small>
      <strong>${money(summary.balance, currency)}</strong>
      <em>${Math.round(summary.savingsRate)}%</em>
    </div>
  </article>
`;
