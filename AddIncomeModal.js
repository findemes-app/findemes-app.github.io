import {picker} from "./control.js?v=251";
import { icon } from "./icons.js?v=15";
import { todayISO } from "./dateUtils.js?v=15";

export const AddIncomeModal = ({ movement,settings={} }) => {
  const editing = Boolean(movement);
  const recurring = movement?.recurring || {};
  return `
    <div class="modal-shell" role="dialog" aria-modal="true">
      <div class="modal-card">
        <div class="modal-head">
          <div>
            <span class="eyebrow">${icon("plus")} ${editing ? "Editar" : "Nuevo"} ingreso</span>
            <h2>${editing ? "Editar ingreso" : "Agregar ingreso"}</h2>
          </div>
          <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>
        </div>
        <form class="form-stack" data-form="income" data-id="${movement?.id || ""}">
          ${editing?"":`<details><summary>Importar factura emitida</summary>${picker("income","Factura a cobrar")}
          <button type="button" class="ghost-btn" data-action="charge22">Agendar como pendiente</button></details>`}
          <label>Monto
            <input name="amount" inputmode="decimal" type="number" min="0.01" step="0.01" required placeholder="0" value="${movement?.amount || ""}" />
          </label>
          <label>Descripcion
            <input name="description" type="text" required placeholder="Ej: sueldo, venta, transferencia" value="${movement?.description || ""}" />
          </label>
          <label>Fecha de cobro
            <input name="date" type="date" required value="${movement?.date || todayISO()}" />
          </label>
          ${["independent","mixed"].includes(settings.incomeProfile)&&settings.monthPlan?.rate?`<div class="switch-row">
            <input type="hidden" name="goalPreference" value="1">
            <label class="switch"><input name="includeGoal" type="checkbox" ${settings.excludeFromGoal?.[movement?.id]?"":"checked"}> Incluir en la meta de ahorro</label>
          </div>`:""}
          <div class="switch-row">
            <label class="switch"><input name="recurringEnabled" type="checkbox" ${recurring.enabled ? "checked" : ""} /> <span>Ingreso recurrente</span></label>
            <select name="frequency">
              <option value="daily" ${recurring.frequency === "daily" ? "selected" : ""}>Diario</option>
              <option value="weekly" ${recurring.frequency === "weekly" ? "selected" : ""}>Semanal</option>
              <option value="monthly" ${!recurring.frequency || recurring.frequency === "monthly" ? "selected" : ""}>Mensual</option>
            </select>
          </div>
          <button class="primary-btn income" type="submit">${icon("check")} Guardar ingreso</button>
        </form>
      </div>
    </div>
  `;
};
