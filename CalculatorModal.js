import { icon } from "./icons.js?v=15";
import { money } from "./calculations.js?v=21";

export const CalculatorModal = ({ settings, calculator }) => {
  const tab = calculator.tab || "quick";
  const result = getCalculatorResult(calculator, settings.currency);
  return `
    <div class="modal-shell" role="dialog" aria-modal="true">
      <div class="modal-card">
        <div class="modal-head">
          <div>
            <span class="eyebrow">${icon("calculator")} Herramientas</span>
            <h2>Calculadora rápida</h2>
          </div>
          <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>
        </div>
        <div class="segmented">
          ${[
            ["quick", "Calc"],
            ["split", "Dividir"],
            ["installments", "Cuotas"],
            ["daily", "Por día"]
          ]
            .map(([value, label]) => `<button data-action="calculator-tab" data-tab="${value}" class="${tab === value ? "active" : ""}">${label}</button>`)
            .join("")}
        </div>
        <form class="form-stack" data-form="calculator">
          <input type="hidden" name="tab" value="${tab}" />
          ${calculatorFields(tab, calculator)}
          ${tab==="quick"?`<div class="keys22">${["C","⌫","%","/","7","8","9","*","4","5","6","-","1","2","3","+","0",",","="].map(key=>`<button type="button" data-key="${key}" data-action="key22">${({"/":"÷","*":"×","-":"−"})[key]||key}</button>`).join("")}</div>`:""}
          <div class="result-box">
            <span>Resultado</span>
            <strong>${result}</strong>
          </div>
          ${tab==="quick"?'<div class="fd-pair"><button type="button" class="ghost-btn" data-action="key22" data-key="expense">Usar en gasto</button><button type="button" class="ghost-btn" data-action="key22" data-key="simulate">¿Me alcanza?</button></div>':""}
        </form>
      </div>
    </div>
  `;
};

const calculatorFields = (tab, calculator) => {
  if (tab === "split") {
    return `
      <label>Monto total <input data-calc name="amount" type="number" min="0" step="0.01" value="${calculator.amount || ""}" /></label>
      <label>Personas <input data-calc name="people" type="number" min="1" step="1" value="${calculator.people || 2}" /></label>
    `;
  }
  if (tab === "installments") {
    return `
      <label>Monto total <input data-calc name="amount" type="number" min="0" step="0.01" value="${calculator.amount || ""}" /></label>
      <label>Cantidad de cuotas <input data-calc name="installments" type="number" min="1" step="1" value="${calculator.installments || 3}" /></label>
      <label>Interés opcional (%) <input data-calc name="interest" type="number" min="0" step="0.01" value="${calculator.interest || ""}" /></label>
    `;
  }
  if (tab === "daily") {
    return `
      <label>Disponible <input data-calc name="amount" type="number" min="0" step="0.01" value="${calculator.amount || ""}" /></label>
      <label>Días restantes <input data-calc name="days" type="number" min="1" step="1" value="${calculator.days || 7}" /></label>
    `;
  }
  return `
    <label>Cuenta rápida <input data-calc name="expression" type="text" inputmode="none" autocomplete="off" maxlength="100" placeholder="Ej: 1200+350/2" value="${String(calculator.expression||"").replaceAll("&","&amp;").replaceAll('"',"&quot;")}" /></label>
  `;
};

export const getCalculatorResult = (calculator, currency) => {
  const amount = Number(calculator.amount || 0);
  if (calculator.tab === "split") {
    const people = Math.max(Number(calculator.people || 2), 1);
    return money(amount / people, currency);
  }
  if (calculator.tab === "installments") {
    const installments = Math.max(Number(calculator.installments || 3), 1);
    const interest = Number(calculator.interest || 0) / 100;
    return money((amount * (1 + interest)) / installments, currency);
  }
  if (calculator.tab === "daily") {
    const days = Math.max(Number(calculator.days || 7), 1);
    return money(amount / days, currency);
  }
  try {
    const raw=String(calculator.expression||"");
    if(/[^0-9%+\-*/()., ]/.test(raw))return "Revisá la cuenta";
    const expression=raw.replace(/[\d.,]+/g,part=>{
      if(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(part))return part.replaceAll(".","").replace(",",".");
      return part.replace(",",".");
    });
    if (!expression.trim()) return money(0, currency);
    let pos=0;
    const exp=expression.replaceAll(" ","");
    const factor=()=>{
      if(exp[pos]==="-"){pos++;return -factor();}
      if(exp[pos]==="+"){pos++;return factor();}
      let v;
      if(exp[pos]==="("){pos++;v=compute();if(exp[pos++]!==")")throw Error();}
      else{
        const match=exp.slice(pos).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
        if(!match)throw Error();
        pos+=match[0].length;v=Number(match[0]);
      }
      if(exp[pos]==="%"){pos++;v/=100;}
      return v;
    };
    const term=()=>{let v=factor();while(exp[pos]==="*"||exp[pos]==="/")v=exp[pos++]==="*"?v*factor():v/factor();return v;};
    const compute=()=>{let v=term();while(exp[pos]==="+"||exp[pos]==="-")v=exp[pos++]==="+"?v+term():v-term();return v;};
    const value=compute();
    if(pos!==exp.length||Math.abs(value)>99999999999)throw Error();
    return Number.isFinite(value) ? money(value,currency) : "Revisá la cuenta";
  } catch {
    return "Revisa la cuenta";
  }
};
