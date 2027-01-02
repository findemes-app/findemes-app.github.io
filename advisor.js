import {dateIn,monthOf} from "./agenda.js?v=25";
import {periods} from "./overview.js?v=25";
import {getPrediction,installments,monthlyPlan} from "./prediction.js?v=25";
import {centsOf} from "./finance.js?v=23";
import {money} from "./calculations.js?v=21";
import {parseLocalDate} from "./dateUtils.js?v=15";
import {amountValue} from "./amounts.js?v=1";

const sum=rows=>rows.reduce((n,r)=>n+r.cents,0);
const monthLabel=d=>parseLocalDate(d).toLocaleDateString("es-AR",{month:"long",year:"numeric"});

// La simulación no crea planes ni movimientos. La primera cuota se prueba hoy,
// sin suponer una tarjeta, una fecha de cierre o un ingreso futuro.
export function assess(state,total,count=1,reference=new Date()){
  if(!Number.isSafeInteger(total)||!Number.isInteger(count)||count<1||count>120||total<count)return null;
  const {movements:ms,settings:s}=state,p=getPrediction(ms,s,reference),f=p.margin;
  const first=Math.ceil(total/count),free=centsOf(f.free),left=free-first;
  const result={first,total,count,left,before:f.cap,span:f.span,
    after:Math.max(0,Math.floor(left/(100*f.span))),
    reserve:centsOf(f.reserve),target:f.target,
    uncertain:f.missingCards.length?"cards":f.review||f.pending?"plan":!ms.some(m=>m.type==="income"&&m.date<=f.today)?"income":"",
    pace:f.pace||0,room:centsOf(f.purchase)-first,
    limited:p.budget>0&&first>centsOf(p.availableNow)};
  if(p.budget)result.after=Math.max(0,Math.min(result.after,Math.floor((centsOf(p.availableNow)-first)/(100*(p.remainingDays+1)))));
  if(count===1||result.uncertain)return result;
  const {last}=periods(state,f);
  const rows=installments(s,ms).filter(r=>!r.paid);
  // Sin calendario de la compra, comparar contra la mayor carga mensual conocida.
  // Si la primera cuota vence el mes próximo también podría caer en el último mes.
  const byMonth=new Map();
  for(const r of rows){
    const key=monthOf(r.date);
    if(key<=monthOf(f.today)||key>monthOf(dateIn(f.today,count,1)))continue;
    if(!byMonth.has(key))byMonth.set(key,[]);
    byMonth.get(key).push(r);
  }
  const peaks=[...byMonth].map(([m,items])=>({month:m+"-01",amount:sum(items)})).sort((a,b)=>b.amount-a.amount);
  result.peak=peaks[0]||null;
  const gap=Date.parse(last.to)-Date.parse(last.from);
  if(gap<23*86400000||gap>39*86400000||!last.received||!last.spent||
     !ms.some(m=>m.date<=last.from)||new Set(last.expenses.map(m=>m.date)).size<3||!last.expenses.some(m=>Date.parse(last.to)-Date.parse(m.date)<=10*86400000))return result;
  const linked=new Set(Object.values(s.cardPayments||{}).flat());
  const priorCard=last.expenses.filter(m=>/^(cuota-|resumen-)/.test(m.id)||linked.has(m.id))
    .reduce((n,m)=>n+centsOf(m.amount),0);
  const protectedGoal=Math.max(last.saved,Math.round(last.received*f.savings.rate/100));
  const leftThen=last.received-last.spent-protectedGoal;
  // Conservar el gasto previo como piso. Sumar solo los aumentos de las tarjetas
  // y del plan para no restar dos veces los mismos gastos mensuales.
  const planCost=d=>sum(monthlyPlan(ms,s,parseLocalDate(d)).filter(e=>e.type==="expense"&&!e.overdue&&!s.monthPlan?.ignored?.[e.id]&&!s.plans?.some(q=>q.billId===e.id)));
  const priorPlanned=last.expenses.filter(m=>m.id.startsWith("plan-")||Object.values(s.monthPlan?.links||{}).includes(m.id))
    .reduce((n,m)=>n+centsOf(m.amount),0);
  const previous=Math.min(priorPlanned,planCost(last.from));
  let worst=leftThen-first;
  for(let i=1;i<=count;i++){
    const date=dateIn(f.today,i,1);
    if((s.cards||[]).some(c=>c.cycles?.[monthOf(date)]&&!c.cycles[monthOf(date)].total&&!c.cycles[monthOf(date)].settled)){
      result.futureMissing=true;return result;
    }
    const extraCard=Math.max(0,sum(byMonth.get(monthOf(date))||[])-priorCard);
    const more=Math.max(0,planCost(date)-previous);
    worst=Math.min(worst,leftThen-first-extraCard-more);
  }
  result.history={leftThen,worst};
  return result;
}

export function panel(){
  return `<div class="page-head"><h1>¿Me alcanza?</h1></div>
    <section class="fd-box stack25 advisor25">
      <form class="form-stack" data-form="simulate">
        <div class="switch24 pair25">
          <button type="button" data-action="mode25" data-mode="cash" aria-pressed="true">Al contado</button>
          <button type="button" data-action="mode25" data-mode="credit" aria-pressed="false">En cuotas</button>
        </div>
        <input type="hidden" name="payMode" value="cash">
        <label><span data-price25>¿Cuánto cuesta?</span>
          <input name="cash" type="number" min="0.01" step="0.01" max="99999999999" placeholder="0,00" required inputmode="decimal" enterkeyhint="done">
        </label>
        <label data-terms25 hidden>¿En cuántas cuotas?
          <input type="number" name="terms" step="1" min="2" max="120" required disabled value="3" inputmode="numeric" enterkeyhint="done">
        </label>
        <button type="submit" hidden>Calcular</button>
      </form>
      <div id="quick-answer" aria-live="polite"></div>
      <button data-nav="overview" class="open24">¿Cómo vengo? ›</button>
    </section>`;
}
export function update(form,state){
  const {cash,terms,payMode}=form.elements,credit=payMode.value==="credit";
  form.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===payMode.value)));
  form.querySelector("[data-price25]").textContent=credit?"Precio total con intereses":"¿Cuánto cuesta?";
  terms.disabled=form.querySelector("[data-terms25]").hidden=!credit;
  const box=form.parentElement.querySelector("#quick-answer");
  if(!cash.value){box.textContent="";return;}
  const r=cash.validity.valid&&(!credit||terms.validity.valid)&&assess(state,centsOf(amountValue(cash)),credit?Number(terms.value):1);
  if(!r){box.textContent=credit?"Revisá el total y la cantidad de cuotas.":"Revisá el importe.";return;}
  const fmt=n=>money(n/100,state.settings.currency);
  const installment=credit?`<div class="piece25"><small>${r.count} cuotas${r.total%r.count?" de hasta":" de"}</small><strong>${fmt(r.first)}</strong></div>`:"";
  if(r.uncertain){
    const [action,text]=r.uncertain==="cards"?['data-nav="cards"',"Completá el resumen para calcular"]:r.uncertain==="income"?['data-action="open-income"',"Registrá un ingreso para calcular"]:['data-nav="month"',"Revisá tus pagos e ingresos para calcular"];
    box.innerHTML=installment+`<button class="ghost-btn" ${action}>${text} ›</button>`;
    return;
  }
  const when=r.target?"hasta el "+parseLocalDate(r.target).toLocaleDateString("es-AR",{day:"numeric",month:"short"}):"hasta fin de mes";
  const short=Math.max(0,-r.left),fromSaving=Math.min(short,r.reserve);
  const title=short>r.reserve?"No llegás con el disponible":short?"Tocarías tus ahorros":r.limited?"Te pasás del presupuesto":
    r.left===0?"Llegás justo":r.history?.worst<0?"Las cuotas te dejan justo":r.room<0?"Tendrías que gastar menos":
    credit?"La primera cuota entra":"Te alcanza con lo registrado";
  const risk=short||r.limited||r.room<0||r.history?.worst<0||!r.left;
  const status=short>r.reserve?"Te faltarían "+fmt(short-r.reserve)+" incluso usando la reserva.":
    fromSaving?"Usarías "+fmt(fromSaving)+" de tu reserva.":
    r.reserve?"Tu ahorro queda intacto.":"";
  const older=r.futureMissing?"Falta el importe de un resumen próximo.":r.history?(r.history.worst<0?"Con el ritmo anterior faltarían "+fmt(-r.history.worst)+" en el mes más ajustado.":"Con el ritmo anterior quedaría un margen estimado de "+fmt(r.history.worst)+" por mes."):
    "Todavía falta historial para evaluar las demás cuotas.";
  box.innerHTML=installment+`<section class="summary24 verdict25 ${risk?"tight25":""}">
    <small>${credit?"Si pagás la primera hoy":"Si comprás hoy"}</small>
    <h2>${title}</h2>
    ${short?"":`<strong>${fmt(r.left)}</strong><div>disponibles ${when}</div>`}
    ${status?`<small>${status}</small>`:""}
    </section>
    <div class="pair23 daily25"><span>Por día</span><b>${fmt(r.before*100)} → ${fmt(r.after*100)}</b></div>
    ${credit?`<div class="more25">${older}${r.peak?`<small>En ${monthLabel(r.peak.month)} ya tenés ${fmt(r.peak.amount)} en tarjetas.</small>`:""}</div>`:""}`;
}
