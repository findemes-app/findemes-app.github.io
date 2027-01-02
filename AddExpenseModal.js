import {creditFields} from "./control.js?v=251";
import { icon } from "./icons.js?v=15";
import { todayISO, toISODate } from "./dateUtils.js?v=15";

export const AddExpenseModal = ({ settings, movement }) => {
  const editing = Boolean(movement);
  const recurring = movement?.recurring || {};
  return `
    <div class="modal-shell" role="dialog" aria-modal="true">
      <div class="modal-card">
        <div class="modal-head">
          <div>
            <span class="eyebrow">${icon("minus")} ${editing ? "Editar" : "Nuevo"} gasto</span>
            <h2>${editing ? "Editar gasto" : "Agregar gasto"}</h2>
          </div>
          <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>
        </div>
        <form class="form-stack" data-form="expense" data-id="${movement?.id || ""}">
          ${editing?"":`<label>Escribí o dictá con el teclado
            <input name="quick" maxlength="180" autocomplete="off" enterkeyhint="done" placeholder="25 lucas en nafta con Visa" style="font-size:16px">
            <span role="status" data-quick-status></span>
          </label>`}
          <details data-fields ${editing?"open":""}><summary style="cursor:pointer;padding:10px 0">Cargar a mano</summary>
          <div class="form-stack">
          <label>Monto
            <input name="amount" inputmode="decimal" type="number" min="0.01" step="0.01" required placeholder="0" value="${movement?.amount || ""}" />
          </label>
          <label>Categoría
            <select name="category" required>
              <option value="">Elegí una categoría</option>
              ${settings.categories.map((category) => `<option ${movement?.category === category ? "selected" : ""}>${category}</option>`).join("")}
            </select>
          </label>
          <div class="two-col">
            <label>Fecha
              <input name="date" type="date" required value="${movement?.date || todayISO()}" />
            </label>
            <label>Medio de pago
              <select name="paymentMethod" required>
                <option value="">Elegí cómo pagaste</option>
                ${[...new Set([...settings.paymentMethods,"Visa","Mastercard","Amex"])].map((method) => `<option ${movement?.paymentMethod === method ? "selected" : ""}>${method}</option>`).join("")}
              </select>
            </label>
          </div>
          ${editing?"":creditFields(settings)}
          <label>Descripción opcional
            <input name="description" type="text" placeholder="Ej: cafe, farmacia, nafta" value="${movement?.description || ""}" />
          </label>
          <details ${editing?"open":""}><summary style="padding:8px 0;cursor:pointer">Más opciones</summary>
          <div class="form-stack">
          <div class="chip-row">
            ${settings.categories
              .slice(0, 8)
              .map((category) => `<button type="button" class="chip" data-action="pick-category" data-category="${category}">${category}</button>`)
              .join("")}
          </div>
          <label>Crear categoria nueva
            <input name="newCategory" type="text" placeholder="Ej: Mascotas" />
          </label>
          <label>Nota rapida
            <textarea name="note" rows="2" placeholder="Detalle opcional">${movement?.note || ""}</textarea>
          </label>
          <div class="switch-row">
            <label class="switch"><input name="recurringEnabled" type="checkbox" ${recurring.enabled ? "checked" : ""} /> <span>Gasto recurrente</span></label>
            <select name="frequency">
              <option value="daily" ${recurring.frequency === "daily" ? "selected" : ""}>Diario</option>
              <option value="weekly" ${recurring.frequency === "weekly" ? "selected" : ""}>Semanal</option>
              <option value="monthly" ${!recurring.frequency || recurring.frequency === "monthly" ? "selected" : ""}>Mensual</option>
            </select>
          </div>
          </div></details>
          </div></details>
          ${editing?"":`<div hidden class="fd-finance" data-bill></div>`}
          <button class="primary-btn" type="submit">${icon("check")} Guardar gasto</button>
        </form>
      </div>
    </div>
  `;
};

const fold=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const words="cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve".split(" ");
const nums=Object.fromEntries(words.map((w,i)=>[w,i]));
Object.assign(nums,{treinta:30,cuarenta:40,cincuenta:50,sesenta:60,setenta:70,ochenta:80,noventa:90,cien:100,ciento:100,doscientos:200,trescientos:300,cuatrocientos:400,quinientos:500,seiscientos:600,setecientos:700,ochocientos:800,novecientos:900});
const categories=[
 ["Delivery","delivery|pedidos ?ya|rappi"],["Supermercado","super|supermercado|carrefour|coto|changomas|jumbo|disco|almacen"],
 ["Transporte","nafta|combustible|gnc|sube|uber|cabify|didi|taxi|peaje|colectivo|tren|subte|estacionamiento|ypf|shell"],
 ["Salud","farmacia|medico|dentista|remedios|prepaga"],["Alquiler","alquiler"],["Gimnasio","gym|gimnasio"],
 ["Servicios","internet|wifi|luz|gas|agua|celular|expensas|edenor|aysa"],
 ["Entretenimiento","netflix|spotify|cine|streaming|disney|youtube"],["Mascotas","veterinaria|veterinario|mascotas"],
 ["Ropa","ropa|zapatillas|remera|jean"],["Salidas","bar|boliche|salida"],["Impuestos","impuesto|monotributo|arba|patente"],
 ["Comida","comida|cafe|almuerzo|cena|pizza|helado|kiosco|panaderia|verduleria|carniceria|restaurante|empanadas|hamburguesa|desayuno|merienda"]
];
function parseQuick(value){
  let text=fold(value).replace(/[<>"&]/g,"").replace(/[.,!]+$/g,"").trim();
  const raw=text;
  const day=new Date();
  const relative=text.match(/\b(anteayer|antes de ayer|ayer|hoy)\b/);
  if(relative){day.setDate(day.getDate()-(relative[0]==="hoy"?0:relative[0]==="ayer"?1:2));text=text.replace(relative[0]," ");}
  const date=text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if(date){
    day.setFullYear(Number(date[3]||day.getFullYear()),Number(date[2])-1,Number(date[1]));
    if(day.getDate()!==Number(date[1])||day.getMonth()!==Number(date[2])-1||relative)return {error:"Revisá la fecha."};
    text=text.replace(date[0]," ");
  }
  if(/\b(millon|millones|cuotas?|dolares|usd|euros|lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana)\b|[-/]\s*\d/.test(text))return {error:"Completá este gasto a mano."};
  const payment=text.match(/\b(visa|mastercard|master card|amex|mercado ?pago|mp|efectivo|debito|credito|transferencia|billetera|cash|modo|cuenta dni)\b/g)||[];
  const methods={visa:"Visa",mastercard:"Mastercard","master card":"Mastercard",amex:"Amex",cash:"Efectivo",mp:"Billetera",mercadopago:"Billetera","mercado pago":"Billetera",modo:"Billetera","cuenta dni":"Billetera"};
  if(payment.length>1&&!(payment.length===2&&payment.some(x=>["visa","mastercard","master card","amex"].includes(x))&&payment.some(x=>["debito","credito"].includes(x))))return {error:"Elegí un solo medio de pago."};
  const method=payment.find(x=>x==="debito"||x==="credito")||payment[0];
  for(const token of payment) text=text.replace(new RegExp("\\b"+token+"\\b")," ");
  text=text.replace(/\b(una luca|un mil|una luka)\b/g,"1000").replace(/\b(un|una) (?=peso|mil|luca|luka)/g,"1 ")
    .replace(/\b([a-z]+)(?: y ([a-z]+))?\b/g,(all,a,b)=>Object.hasOwn(nums,a)&&(!b||nums[b]<10&&nums[a]>=30)?String(nums[a]+(nums[b]||0)):all)
    .replace(/\bmil\b/g,(word,i,str)=>/\d\s*$/.test(str.slice(0,i))?word:"1000");
  // Combinar centenas y miles dictados, sin sumar dos precios separados.
  if(!/\d/.test(raw.replace(/\d+\/\d+(?:\/\d+)?/g,"")))text=text.replace(/\b([1-9]00) ([1-9]\d?)\b/g,(_,a,b)=>String(+a + +b))
    .replace(/\b(\d+) mil ([1-9]\d{0,2})\b/g,(_,a,b)=>String(+a*1000 + +b))
    .replace(/\b1000 ([1-9]\d{2})\b/g,(_,b)=>String(1000 + +b));
  const hits=[...text.matchAll(/\d+(?:[.,]\d+)*(?:\s*(?:mil|lu[ck]as?|k)\b)?/g)];
  if(hits.length!==1)return {error:hits.length?"Dejá un solo importe.":"Falta el importe."};
  const token=hits[0][0],scaled=/[a-z]/.test(token);
  const n=token.replace(/\s*[a-z]+$/,"");
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(n)&&!/^\d+\.\d{1,2}$/.test(n))return {error:"Revisá el importe."};
  const amount=Number((/^\d+\.\d{1,2}$/.test(n)?n:n.replaceAll(".","")).replace(",","."))*(scaled?1000:1);
  if(!(amount>0&&amount<1e12))return {error:"Revisá el importe."};
  const category=categories.find(([,pattern])=>new RegExp("\\b("+pattern+")\\b").test(raw))?.[0];
  const description=text.replace(token," ").replace(/\b(gaste|pague|compre|pesos?|en|con|por|de|el|la|un|una|tarjeta|mi|al)\b|[$.,:]/g," ").replace(/\s+/g," ").trim();
  return {amount:Math.round(amount*100)/100,category,method:methods[method]||method,date:toISODate(day),description};
}

export function fillQuickExpense(input){
  const form=input.form,fields=form.elements;
  const result=input.value.trim()?parseQuick(input.value):{};
  const pick=(select,val)=>Array.from(select.options).find(o=>val&&fold(o.value)===fold(val))?.value||"";
  fields.amount.value=result.amount||"";
  fields.newCategory.value="";
  fields.category.required=true;
  fields.description.value=result.description||"";
  fields.date.value=result.date||todayISO();
  fields.category.value=pick(fields.category,result.category)||pick(fields.category,result.description);
  fields.paymentMethod.value=pick(fields.paymentMethod,result.method);
  form.querySelector("[data-quick-status]").textContent=result.error||"";
}
