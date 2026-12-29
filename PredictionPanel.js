import { icon } from "./icons.js?v=15";
import { money } from "./calculations.js?v=15";
import { getPrediction } from "./prediction.js?v=15";
import { getIndependentProjection } from "./independentMode.js?v=15";

export const PredictionPanel = ({ state }) => {
  const { movements, settings } = state;
  const prediction = getPrediction(movements, settings);
  const monotributo = getIndependentProjection(settings.independentMode);
  const currency = settings.currency;
  const f=state.margin||prediction.margin;
  const daily=f?.pending||f?.review?"Por confirmar":money(f?.cap??prediction.recommendedDaily,currency);
  const riskClass = { bajo: "ok", medio: "warning", alto: "danger" }[prediction.risk];
  return `
    <section class="page-head">
      <div>
        <span class="eyebrow">${icon("chart")} Proyeccion local</span>
        <h1>Prediccion</h1>
      </div>
      <button class="fab-inline" data-action="open-calculator">${icon("calculator")}</button>
    </section>

    <section class="hero-card prediction">
      <span class="eyebrow">Gasto mensual proyectado</span>
      <h1>${money(prediction.projected, currency)}</h1>
      <div class="alert ${riskClass}">
        ${icon("alert")} Riesgo ${prediction.risk}: ${prediction.budget ? `${money(prediction.difference, currency)} contra presupuesto` : "defini un presupuesto para medir desvio"}.
      </div>
    </section>

    <section class="metric-grid">
      <article class="metric-card ${prediction.projectedSavings >= 0 ? "positive" : "negative"}">
        <span>Ahorro estimado al cierre</span>
        <strong>${money(prediction.projectedSavings, currency)}</strong>
      </article>
      <article class="metric-card">
        <span>Tasa de ahorro estimada</span>
        <strong>${Math.round(prediction.savingsRate)}%</strong>
      </article>
      <article class="metric-card">
        <span>Promedio diario</span>
        <strong>${money(prediction.blendedDaily, currency)}</strong>
      </article>
      <article class="metric-card">
        <span>Recurrentes pendientes</span>
        <strong>${money(prediction.recurringPendingTotal, currency)}</strong>
      </article>
      <article class="metric-card">
        <span>Días del mes, incluido hoy</span>
        <strong>${prediction.remainingDays+1}</strong>
      </article>
      <article class="metric-card">
        <span>Para gastar hoy</span>
        <strong>${daily}</strong>
      </article>
    </section>

    <section class="card">
      <div class="section-head">
        <div>
          <span class="eyebrow">Recomendacion</span>
          <h2>Ritmo sugerido</h2>
        </div>
      </div>
      ${f?.pending||f?.review?'<button data-action="fixed-open">Revisar mi plan →</button>':f?.target?'<button data-action="see-margin">Ver el cálculo hasta cobrar →</button>':""}
      <p class="large-copy">Al cierre del mes se estima ${prediction.projectedSavings<0?"un faltante":"un ahorro"} de <strong>${money(Math.abs(prediction.projectedSavings), currency)}</strong>.</p>
    </section>

    <section class="card">
      <div class="section-head">
        <div>
          <span class="eyebrow">${icon("repeat")} Recurrentes</span>
          <h2>Incluidos en la prediccion</h2>
        </div>
      </div>
      ${
        prediction.pendingRecurring.length
          ? prediction.pendingRecurring
              .map(
                (item) => `
                  <div class="recurring-row">
                    <span>${item.description || item.category}<small>${item.occurrences} pendiente(s)</small></span>
                    <strong>${money(item.pendingAmount, currency)}</strong>
                  </div>
                `
              )
              .join("")
          : `<div class="empty mini">No hay gastos recurrentes pendientes este mes.</div>`
      }
    </section>

    <section class="card monotributo-access">
      <div class="section-head">
        <div>
          <span class="eyebrow">${icon("wallet")} Modo Monotributista</span>
          <h2>Ingresos variables</h2>
        </div>
        <button class="ghost-btn small" data-action="open-independent-mode">Abrir</button>
      </div>
      <p class="large-copy">Calcula tu cierre de mes segun turnos, pacientes o servicios cobrados.</p>
      <div class="alert ${monotributo.monthStatus.level}">
        ${icon("alert")} Resultado estimado: <strong>${money(monotributo.estimatedResult, currency)}</strong> · ${monotributo.monthStatus.label}.
      </div>
    </section>
  `;
};
