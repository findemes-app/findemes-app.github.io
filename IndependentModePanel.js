import { icon } from "./icons.js?v=15";
import { money } from "./calculations.js?v=15";
import { getIndependentProjection } from "./independentMode.js?v=15";

export const IndependentModePanel = ({ state }) => {
  const currency = state.settings.currency;
  const data = state.settings.independentMode || {};
  const projection = getIndependentProjection(data);
  const goalLabel = projection.idealGoal ? "meta ideal" : projection.minimumGoal ? "meta minima" : "tu meta";

  return `
    <div class="modal-shell" role="dialog" aria-modal="true">
      <div class="modal-card independent-modal">
        <div class="modal-head">
          <div>
            <span class="eyebrow">${icon("wallet")} Modo Monotributista</span>
            <h2>Proyeccion para ingresos variables</h2>
          </div>
          <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>
        </div>

        <section class="independent-mode">
          <form class="form-stack compact independent-form" data-form="independent-mode">
            <label>Valor promedio por sesion
              <input name="sessionValue" inputmode="decimal" type="number" min="0" step="1" value="${projection.sessionValue || ""}" placeholder="0" />
            </label>
            <label>Pacientes o turnos ya atendidos
              <input name="attendedSessions" inputmode="numeric" type="number" min="0" step="1" value="${projection.attendedSessions || ""}" placeholder="0" />
            </label>
            <label>Turnos esperados para lo que queda del mes
              <input name="expectedSessions" inputmode="numeric" type="number" min="0" step="1" value="${projection.expectedSessions || ""}" placeholder="0" />
            </label>
            <label>Asistencia o cobro estimado
              <input name="attendanceRate" inputmode="decimal" type="number" min="0" max="100" step="1" value="${projection.attendanceRate === 0 ? 0 : projection.attendanceRate || 100}" placeholder="100" />
            </label>
            <label>Gastos fijos mensuales
              <input name="fixedExpenses" inputmode="decimal" type="number" min="0" step="1" value="${projection.fixedExpenses || ""}" placeholder="0" />
            </label>
            <label>Gastos variables estimados
              <input name="variableExpenses" inputmode="decimal" type="number" min="0" step="1" value="${projection.variableExpenses || ""}" placeholder="0" />
            </label>
            <label>Meta minima mensual
              <input name="minimumGoal" inputmode="decimal" type="number" min="0" step="1" value="${projection.minimumGoal || ""}" placeholder="Opcional" />
            </label>
            <label>Meta ideal mensual
              <input name="idealGoal" inputmode="decimal" type="number" min="0" step="1" value="${projection.idealGoal || ""}" placeholder="Opcional" />
            </label>
            <button class="primary-btn" type="submit">${icon("check")} Guardar modo monotributista</button>
          </form>

          <div class="metric-grid independent-metrics">
            <article class="metric-card">
              <span>Ingresos confirmados</span>
              <strong>${money(projection.confirmedIncome, currency)}</strong>
            </article>
            <article class="metric-card">
              <span>Ingresos proyectados</span>
              <strong>${money(projection.projectedIncome, currency)}</strong>
            </article>
            <article class="metric-card">
              <span>Gastos estimados</span>
              <strong>${money(projection.totalExpenses, currency)}</strong>
            </article>
            <article class="metric-card ${projection.estimatedResult >= 0 ? "positive" : "negative"}">
              <span>Resultado estimado</span>
              <strong>${money(projection.estimatedResult, currency)}</strong>
            </article>
            <article class="metric-card">
              <span>Pacientes necesarios para cubrir gastos</span>
              <strong>${projection.breakEvenPatients}</strong>
            </article>
            <article class="metric-card">
              <span>Pacientes necesarios para llegar a ${goalLabel}</span>
              <strong>${projection.targetGoal ? projection.patientsToGoal : "-"}</strong>
            </article>
          </div>

          <div class="alert ${projection.monthStatus.level}">
            ${icon("alert")} Estado del mes: ${projection.monthStatus.label}.
          </div>
          <p class="large-copy">Con lo que ya atendiste, cubriste <strong>${Math.round(projection.expensesCoverage)}%</strong> de tus gastos estimados.</p>
          <p class="large-copy">${
            projection.patientsToBreakEven > 0
              ? `Necesitas <strong>${projection.patientsToBreakEven}</strong> pacientes mas para llegar a cero.`
              : "Estas por encima de tu punto de equilibrio."
          }</p>
          <p class="large-copy">Si se mantiene este ritmo, cerrarias el mes con <strong>${money(projection.estimatedResult, currency)}</strong>.</p>
          ${
            projection.targetGoal
              ? `<p class="large-copy">Con <strong>${projection.patientsToGoal}</strong> turnos mas, llegas a ${goalLabel}.</p>`
              : ""
          }
        </section>
      </div>
    </div>
  `;
};
