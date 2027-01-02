import {dateIn,monthOf,validDate,dueForPurchase,cardName} from "./agenda.js?v=25";
import {periods} from "./overview.js?v=25";
import {getPrediction,installments,monthlyPlan,recurringLedger} from "./prediction.js?v=25";
import {centsOf} from "./finance.js?v=23";
import {money} from "./calculations.js?v=21";
import {parseLocalDate,todayISO} from "./dateUtils.js?v=15";
import {amountValue} from "./amounts.js?v=1";

const sum=rows=>rows.reduce((n,r)=>n+r.cents,0);
const monthLabel=d=>parseLocalDate(d).toLocaleDateString("es-AR",{month:"long",year:"numeric"}).replace(" de "," ");
const short=d=>parseLocalDate(d).toLocaleDateString("es-AR",{day:"numeric",month:"short"});
const esc=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

// Una sugerencia requiere ambas fechas del mismo ciclo. El día de cierre
// depende de la hora de procesamiento del banco. Nunca preseleccionar tarjeta.
export function suggestions(cards=[],today=todayISO()){
  return cards.flatMap(c=>{
    const due=dueForPurchase(today,c),v=c.cycles?.[due.slice(0,7)];
    return v&&!v.settled&&v.closing>today&&v.closing<due&&v.dueDate===due
      ?[{due,label:cardName(c)}]:[];
  });
}

// Un mes es suficiente si todos sus días posibles caen del mismo lado del cobro.
// La ventana del disponible, igual que en Inicio, excluye el día del cobro.
export function assess(state,total,count=1,reference=new Date(),start=""){
  if(!Number.isSafeInteger(total)||!Number.isInteger(count)||count<1||count>120||total<count)return null;
  const {movements:ms,settings:s}=state,p=getPrediction(ms,s,reference),f=p.margin;
  const first=Math.ceil(total/count),free=centsOf(f.free),end=f.target||dateIn(f.today,1,1);
  const result={first,total,count,before:f.cap,span:f.span,reserve:centsOf(f.reserve),target:f.target,
    uncertain:f.missingCards.length?"cards":f.review||f.pending?"plan":!ms.some(m=>m.type==="income"&&m.date<=f.today)?"income":"",
    pace:f.pace||0,inferred:f.inferred};
  let impact=first;
  if(count>1){
    if(!start)return {...result,need:"start"};
    const monthOnly=/^\d{4}-\d{2}$/.test(start),base=monthOnly?start+"-01":start;
    if(!validDate(base)||monthOf(base)<monthOf(f.today)||(!monthOnly&&base<f.today)||base>dateIn(f.today,12,31))return null;
    result.schedule=Array.from({length:count},(_,i)=>({
      period:monthOf(dateIn(base,i,1)),cents:Math.floor(total/count)+Number(i<total%count)
    }));
    result.start=start;
    result.sameDay=start===f.target;
    impact=0;
    for(const [i,q] of result.schedule.entries()){
      const from=!i&&!monthOnly?start:q.period+"-01",to=!i&&!monthOnly?start:dateIn(from,0,31);
      if(from>=end)break;
      if(to>=end){
        if(!i)return {...result,need:"day"};
        // Las cuotas sucesivas sólo tienen mes. No inventar un segundo día de pago.
        result.possible=q.cents;
        break;
      }
      impact+=q.cents;
    }
  }
  const left=free-impact;
  // El presupuesto es mensual, mientras que el disponible va de cobro a cobro.
  const monthCost=count===1?impact:impact&&result.schedule[0].period===monthOf(f.today)?first:0;
  Object.assign(result,{impact,left,room:centsOf(f.purchase)-impact,limited:p.budget>0&&monthCost>centsOf(p.availableNow),
    after:impact?Math.max(0,Math.floor(left/(100*f.span))):f.cap});
  if(p.budget&&impact)result.after=Math.max(0,Math.min(result.after,Math.floor((centsOf(p.availableNow)-monthCost)/(100*(p.remainingDays+1)))));
  if(count===1||result.uncertain)return result;

  // Seguir sólo los meses de esta compra. Los resúmenes sustituyen las cuotas
  // cubiertas a través de la misma conciliación que utiliza Mi mes.
  const future=result.schedule.filter((q,i)=>i>0||!impact);
  const rows=installments(s,ms).filter(r=>!r.paid);
  const amounts=new Map();
  for(const row of rows){
    const key=monthOf(row.date);
    amounts.set(key,(amounts.get(key)||0)+row.cents);
  }
  for(const q of future){
    const amount=amounts.get(q.period)||0;
    if(amount>(result.peak?.amount||0))result.peak={month:q.period+"-01",amount};
    if(s.cards?.some(c=>{
      const v=c.cycles?.[q.period];return v&&!v.total&&!v.settled;
    }))result.futureMissing=true;
  }
  if(result.futureMissing)return result;
  const {last}=periods(state,f);
  const gap=Date.parse(last.to)-Date.parse(last.from);
  if(gap<23*86400000||gap>39*86400000||!last.received||!last.spent||
     !ms.some(m=>m.date<=last.from)||new Set(last.expenses.map(m=>m.date)).size<3||!last.expenses.some(m=>Date.parse(last.to)-Date.parse(m.date)<=10*86400000))return result;
  const linked=new Set(Object.values(s.cardPayments||{}).flat());
  const priorCard=last.expenses.filter(m=>/^(cuota-|resumen-)/.test(m.id)||linked.has(m.id))
    .reduce((n,m)=>n+centsOf(m.amount),0);
  const protectedGoal=Math.max(last.saved,Math.round(last.received*f.savings.rate/100));
  const leftThen=last.received-last.spent-protectedGoal;
  const lastMonth=future.at(-1).period+"-01";
  const recurring=recurringLedger(ms,s,reference,dateIn(lastMonth,0,31));
  const priorPlanned=last.expenses.filter(m=>m.id.startsWith("plan-")||Object.values(s.monthPlan?.links||{}).includes(m.id))
    .reduce((n,m)=>n+centsOf(m.amount),0);
  const priorRecurring=last.expenses.filter(m=>m.recurring?.enabled||m.id.startsWith("rec-pay-")||Object.values(s.recurringResolved||{}).includes(m.id))
    .reduce((n,m)=>n+centsOf(m.amount),0);
  const recurringByMonth=new Map();
  for(const item of recurring.pending){
    const key=monthOf(item.date);
    recurringByMonth.set(key,(recurringByMonth.get(key)||0)+centsOf(item.amount));
  }
  let worst=Infinity,month="";
  for(const q of future){
    const date=q.period+"-01";
    const plans=monthlyPlan(ms,s,parseLocalDate(date)).filter(e=>e.type==="expense"&&!e.overdue&&!s.monthPlan?.ignored?.[e.id]&&!s.plans?.some(plan=>plan.billId===e.id));
    if(plans.some(e=>!e.cents&&!e.done)){result.planMissing=true;return result;}
    // El ciclo anterior ya incluye compromisos y consumos. Sumar sólo aumentos
    // de carga conocida, sin suponer que se va a cobrar más ni liberar reservas.
    const extra=Math.max(0,(amounts.get(q.period)||0)-priorCard)+Math.max(0,sum(plans)-priorPlanned)
      +Math.max(0,(recurringByMonth.get(q.period)||0)-priorRecurring);
    const margin=Math.min(leftThen,p.budget?centsOf(p.budget)-last.spent:Infinity)-q.cents-extra;
    if(margin<worst){worst=margin;month=date;}
  }
  result.history={leftThen,worst,month};
  return result;
}

export function panel(state={},today=todayISO()){
  const cards=suggestions(state.settings?.cards,today);
  const months=[0,1,2].map(i=>{
    const date=dateIn(today,i,1);
    const label=i===0?"Este mes":i===1?"El próximo mes":"Dentro de dos meses";
    return `<option value="${monthOf(date)}">${label} · ${monthLabel(date)}</option>`;
  }).join("");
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
        <div class="start251" hidden>
          <label>¿Cuándo pagás la primera cuota?
            <select name="starts" disabled>
              <option value="">Todavía no sé</option>
              ${cards.map(c=>`<option value="${c.due}">${esc(c.label)} · ${short(c.due)}</option>`).join("")}
              ${months}
              <option value="exact">Elegir fecha</option>
            </select>
          </label>
          <label data-date251 hidden>Primer vencimiento
            <input type="date" name="dueOn" min="${today}" max="${dateIn(today,12,31)}" disabled>
          </label>
        </div>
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
  const {starts,dueOn}=form.elements,dayLabel=form.querySelector("[data-date251]");
  starts.disabled=form.querySelector(".start251").hidden=!credit;
  const today=todayISO(),month=credit&&/^\d{4}-\d\d$/.test(starts.value)?starts.value:"";
  const showDay=show=>{dayLabel.hidden=dueOn.disabled=!show;};
  const min=month&&month>monthOf(today)?month+"-01":today;
  const max=month?dateIn(month+"-01",0,31):dateIn(today,12,31);
  dueOn.min=min;dueOn.max=max;
  if(dueOn.value&&(dueOn.value<min||dueOn.value>max))dueOn.value="";
  const exact=credit&&starts.value==="exact";
  showDay(exact||!!(month&&dueOn.value));
  const box=form.parentElement.querySelector("#quick-answer");
  if(!cash.value){box.textContent="";return;}
  const start=exact?dueOn.value:month&&dueOn.value||starts.value;
  const r=cash.validity.valid&&(!credit||terms.validity.valid)&&assess(state,centsOf(amountValue(cash)),credit?Number(terms.value):1,new Date(),start);
  if(!r){box.textContent=credit?"Revisá el total, las cuotas y la fecha.":"Revisá el importe.";return;}
  const fmt=n=>money(n/100,state.settings.currency);
  const installment=credit?`<div class="piece25"><small>${r.count} cuotas${r.total%r.count?" de hasta":" de"}</small><strong>${fmt(r.first)}</strong></div>`:"";
  if(credit&&r.need==="start"){
    box.innerHTML=installment+'<div class="hint251">Elegí el primer vencimiento para ver cuándo te afecta.</div>';
    return;
  }
  if(r.uncertain){
    const [action,text]=r.uncertain==="cards"?['data-nav="cards"',"Completá el resumen para calcular"]:r.uncertain==="income"?['data-action="open-income"',"Registrá un ingreso para calcular"]:['data-nav="month"',"Revisá tus pagos e ingresos para calcular"];
    box.innerHTML=installment+`<button class="ghost-btn" ${action}>${text} ›</button>`;
    return;
  }
  if(r.need==="day"){
    showDay(true);
    box.innerHTML=installment+`<div class="hint251">Tu cobro${r.inferred?" estimado":""} es el ${short(r.target)}. Elegí el día para saber si pagás antes.</div>`;
    return;
  }
  const when=r.target?"hasta el "+short(r.target):"hasta fin de mes";
  const shortfall=Math.max(0,-r.left),fromSaving=Math.min(shortfall,r.reserve);
  if(credit){
    const path=r.history;
    const note=r.futureMissing?"Falta el total de un resumen próximo.":r.planMissing?"Falta el importe de un gasto mensual.":!path?
      "Falta historial para estimar los meses siguientes.":
      path.worst<0?`En ${monthLabel(path.month)} te faltarían ${fmt(-path.worst)} al ritmo anterior.`:
      path.worst===0?`En ${monthLabel(path.month)} quedarías justo al ritmo anterior.`:
      `Margen estimado en el mes más ajustado · ${monthLabel(path.month)} · ${fmt(path.worst)}.`;
    const danger=r.impact&&(shortfall||r.limited||!r.left||r.room<0)||path?.worst<=0;
    const warning=r.sameDay?"Vence el día que cobrás. Revisá el horario del débito.":r.possible?
      `Otra cuota de ${fmt(r.possible)} podría vencer antes de cobrar. Falta confirmar ese día.`:"";
    const impact=r.impact?shortfall>r.reserve?`Te faltarían ${fmt(shortfall-r.reserve)} incluso usando el ahorro.`:
      fromSaving?`Tocarías ${fmt(fromSaving)} de tu ahorro.`:r.limited?"Superarías el presupuesto.":!r.left?"Llegarías justo.":r.room<0?"Tendrías que gastar menos por día.":"" :"";
    const head=!r.impact?"Tu disponible no cambia":r.possible?"Impacto mínimo antes de cobrar":"Saldrían de este período";
    const lines=r.schedule.map((q,i)=>`<div class="pair24"><span>${i+1} · ${monthLabel(q.period+"-01")}</span><b>${fmt(q.cents)}</b></div>`).join("");
    box.innerHTML=installment+`<section class="summary24 verdict25 ${danger?"tight25":"neutral251"}">
      <small>${r.target?"Antes del cobro"+(r.inferred?" estimado":"")+" del "+short(r.target):"Hasta fin de mes"}</small>
      <h2>${head}</h2>${r.impact?`<strong>${fmt(r.impact)}</strong>`:`<div>Primer pago en ${monthLabel(r.schedule[0].period+"-01")}</div>`}
      ${impact?`<div>${impact}</div>`:""}${warning?`<div>${warning}</div>`:""}
      </section>
      ${r.impact&&!r.possible&&r.left>=0?`<div class="pair23 daily25"><span>Te quedarían</span><b>${fmt(r.left)}</b></div>
       <div class="pair23 daily25"><span>Por día</span><b>${fmt(r.before*100)} → ${fmt(r.after*100)}</b></div>`:""}
      <div class="more25">${note}${r.peak?`<small>En ${monthLabel(r.peak.month)} ya tenés ${fmt(r.peak.amount)} en tarjetas.</small>`:""}</div>
      <details class="terms251"><summary>Ver cuotas por mes</summary>${lines}</details>`;
    return;
  }
  const title=shortfall>r.reserve?"No llegás con el disponible":shortfall?"Tocarías tus ahorros":r.limited?"Te pasás del presupuesto":
    r.left===0?"Llegás justo":r.room<0?"Tendrías que gastar menos":"Te alcanza con lo registrado";
  const risk=shortfall||r.limited||r.room<0||!r.left;
  const status=shortfall>r.reserve?"Te faltarían "+fmt(shortfall-r.reserve)+" incluso usando la reserva.":
    fromSaving?"Usarías "+fmt(fromSaving)+" de tu reserva.":
    r.reserve?"Tu ahorro queda intacto.":"";
  box.innerHTML=`<section class="summary24 verdict25 ${risk?"tight25":""}">
    <small>Si comprás hoy</small>
    <h2>${title}</h2>
    ${shortfall?"":`<strong>${fmt(r.left)}</strong><div>disponibles ${when}</div>`}
    ${status?`<small>${status}</small>`:""}
    </section>
    <div class="pair23 daily25"><span>Por día</span><b>${fmt(r.before*100)} → ${fmt(r.after*100)}</b></div>`;
}
