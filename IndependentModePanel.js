import {todayISO} from "./dateUtils.js?v=15";
import { icon } from "./icons.js?v=15";
import { money } from "./calculations.js?v=21";
import { getIndependentProjection } from "./independentMode.js?v=21";

export const IndependentModePanel = ({ state }) => {
  const currency = state.settings.currency;
  const data = state.settings.independentMode || {};
  const outdated=state.settings.independentPeriod!==todayISO().slice(0,7);
  const projection = getIndependentProjection(outdated?{...data,attendedSessions:0,expectedSessions:0}:data);
  const goalLabel = projection.idealGoal ? "meta ideal" : projection.minimumGoal ? "meta minima" : "tu meta";

  return `
    <div class="modal-shell" role="dialog" aria-modal="true">
      <div class="modal-card independent-modal">
        <div class="modal-head">
          <div>
            <span class="eyebrow">${icon("wallet")} Modo Monotributista</span>
            <h2>Simulá tu mes</h2>
          </div>
          <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>
        </div>

        <section class="independent-mode">
          ${outdated&&(data.attendedSessions||data.expectedSessions)?`<details><summary>Última simulación guardada</summary><p>${data.attendedSessions} realizados · ${data.expectedSessions} previstos</p></details>`:""}
          <form class="form-stack compact independent-form" data-form="independent-mode">
            <label>Valor por trabajo o turno
              <input name="sessionValue" inputmode="decimal" type="number" min="0" step="1" value="${projection.sessionValue || ""}" placeholder="0" />
            </label>
            <label>Trabajos o turnos realizados
              <input name="attendedSessions" inputmode="numeric" type="number" min="0" step="1" value="${projection.attendedSessions || ""}" placeholder="0" />
            </label>
            <label>Trabajos o turnos previstos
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
            <button class="primary-btn" type="submit">${icon("check")} Calcular proyección</button>
          </form>

          <div class="metric-grid independent-metrics">
            <article class="metric-card">
              <span>Valor de lo realizado</span>
              <strong>${money(projection.workValue, currency)}</strong>
            </article>
            <article class="metric-card">
              <span>Trabajos por hacer</span>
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
              <span>Trabajos para cubrir gastos</span>
              <strong>${projection.breakEvenPatients}</strong>
            </article>
            <article class="metric-card">
              <span>Trabajos extra para ${goalLabel}</span>
              <strong>${projection.targetGoal ? projection.patientsToGoal : "-"}</strong>
            </article>
          </div>

          <div class="alert ${projection.monthStatus.level}">
            ${icon("alert")} Proyección: ${projection.monthStatus.label}.
          </div>
          ${projection.totalExpenses?`<p class="large-copy">Si cobrás todo lo previsto, cubrirías el <strong>${Math.round(projection.expensesCoverage)}%</strong> de tus gastos estimados.</p>`:""}
          ${projection.patientsToBreakEven>0?`<p>Te faltarían ${projection.patientsToBreakEven} trabajos para cubrir los gastos.</p>`:""}
        </section>
      </div>
    </div>
  `;
};
