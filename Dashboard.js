import { icon } from "./icons.js?v=15";
import { money, expensesByCategory, dailyExpenseEvolution } from "./calculations.js?v=15";
import { getPrediction } from "./prediction.js?v=15";
import { barList, lineChart } from "./charts.js?v=15";

export const Dashboard = ({ state }) => {
  const { movements, settings, metrics: m } = state;
  const p = getPrediction(movements, settings);
  const cash = n => money(n, settings.currency);
  const month = new Date().toLocaleDateString("es-AR", {month:"long", year:"numeric"});
  const used = m.budget ? Math.round(m.spentMonth / m.budget * 100) : 0;
  const categories = expensesByCategory(movements).map(item => ({
    ...item, name: String(item.name).replaceAll("&","&amp;").replaceAll("<","&lt;")
  }));
  const stat = (label, amount) => `<div><span>${label}</span><strong>${cash(amount)}</strong></div>`;
  return `
    <div class="overview">
      <section class="balance">
        <div class="fd-row">
          <span>Saldo registrado</span>
          <button data-action="toggle-theme" aria-label="Cambiar tema">${icon(settings.theme === "dark" ? "sun" : "moon")}</button>
        </div>
        <h1>${cash(m.balance)}</h1>
        <div class="fd-pair">
          ${stat("Ingresos del mes",m.monthlyIncome)}
          ${stat("Gastos del mes",m.spentMonth)}
        </div>
        <div class="fd-pair actions">
          <button data-action="open-expense">${icon("minus")} Gasto</button>
          <button data-action="open-income">${icon("plus")} Ingreso</button>
        </div>
      </section>
      <section class="fd-box plan">
        <div class="fd-row"><h2>Presupuesto</h2><span>${month}</span></div>
        ${m.budget ? `
          <div class="fd-row"><b>${used}% usado</b><span>de ${cash(m.budget)}</span></div>
          <progress aria-label="Presupuesto usado" value="${Math.min(100,used)}" max="100"></progress>
          ${p.remainingDays ? `<div class="fd-pair">${stat("Margen diario",p.recommendedDaily)}${stat("Reservado",p.recurringPendingTotal)}</div>
          <small>Desde mañana, descontando los pagos recurrentes pendientes.</small>` : "<p>Hoy cierra el mes.</p>"}
        ` : `<p>Definí cuánto querés gastar este mes para ver tu margen diario después de los pagos pendientes.</p>`}
        <button data-nav="budget">${icon("target")} ${m.budget ? "Editar" : "Definir"} presupuesto</button>
      </section>
      <section class="fd-box outlook">
        <div class="fd-row"><h2>Cierre estimado</h2><button data-nav="prediction">Ver proyección →</button></div>
        ${movements.length ? `<div class="fd-pair">${stat("Gasto previsto",p.projected)}${stat(p.projectedSavings < 0 ? "Déficit estimado" : "Ahorro estimado",Math.abs(p.projectedSavings))}</div>
        ${m.budget && p.difference < 0 ? `<p class="over">Al ritmo actual, superarías el presupuesto por ${cash(-p.difference)}.</p>` : ""}`
        : "<p>Registrá el primer movimiento para empezar a proyectar el mes.</p>"}
      </section>
      <section class="fd-box">
        <h2>Gastos por categoría</h2>
        ${barList(categories, settings.currency, "Todavía no registraste gastos este mes.")}
      </section>
      <section class="fd-box">
        <div class="fd-row"><h2>Gastos acumulados</h2><button data-nav="movements">Ver detalle →</button></div>
        ${m.spentMonth ? lineChart(dailyExpenseEvolution(movements),settings.currency) : ""}
        <div class="fd-pair">${stat("Hoy",m.spentToday)}${stat("Esta semana",m.spentWeek)}</div>
      </section>
      <section class="fd-box outlook">
        <div class="fd-row"><h2>Balance del mes</h2><button data-nav="history">Ver historial →</button></div>
        <div class="fd-pair">${stat("Ingresos menos gastos",m.monthDifference)}${stat("Saldo total",m.balance)}</div>
      </section>
    </div>`;
};
