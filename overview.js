import {dateIn,shift,monthOf} from "./agenda.js?v=25";
import {centsOf,profileOf,normalizeLabel} from "./finance.js?v=23";
import {parseLocalDate} from "./dateUtils.js?v=15";
import {money,spending,sortByDateDesc} from "./calculations.js?v=21";
import {getPrediction} from "./prediction.js?v=25";
import {amountValue,setAmount} from "./amounts.js?v=1";
import {icon} from "./icons.js?v=15";

const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const cashFor=s=>n=>money(n/100,s.currency);
const sum=rows=>rows.reduce((n,m)=>n+centsOf(m.amount),0);
const day=d=>parseLocalDate(d).toLocaleDateString("es-AR",{month:"short",day:"numeric"});
const month=d=>parseLocalDate(d).toLocaleDateString("es-AR",{month:"long",year:"numeric"}).replace(" de "," ");
const interval=(from,end)=>from===end?day(from)+" "+from.slice(0,4):
  day(from)+(from.slice(0,4)!==end.slice(0,4)?" "+from.slice(0,4):"")+" – "+day(end)+" "+end.slice(0,4);
const pair=(label,value,sub="")=>`<div class="pair24"><span>${esc(label)}${sub?`<small>${esc(sub)}</small>`:""}</span><b>${esc(value)}</b></div>`;
const list= (name,value,body,open=false)=>body?`<details class="list24" ${open?"open":""}><summary>${pair(name,value)}</summary>${body}</details>`:pair(name,value);
const dated=(ms,from,to)=>ms.filter(m=>m.date>=from&&m.date<=to);

export function totals(ms,from,to){
  const rows=dated(ms,from,to),income=rows.filter(m=>m.type==="income"),expenses=rows.filter(spending);
  const transfers=rows.filter(m=>m.type==="expense"&&!spending(m));
  const groups=new Map();
  for(const m of expenses){
    const k=m.category||"Otros";
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(m);
  }
  const categories=Array.from(groups,([name,items])=>({name,items,cents:sum(items)})).sort((a,b)=>b.cents-a.cents);
  return {from,to,income,expenses,transfers,categories,received:sum(income),spent:sum(expenses),saved:sum(transfers)};
}

// Usar el mismo corte que la reserva. Con un calendario sin plan, tomar el
// último sueldo identificable, nunca un ingreso futuro ni un extra cualquiera.
function cycles(state,f){
  const {settings:s,movements:ms}=state;
  const independent=profileOf(s)==="independent",today=f.today;
  const p=s.monthPlan?.currency===s.currency?s.monthPlan:null;
  const salary=p?.entries.find(e=>e.type==="income");
  const pay=period=>{
    const id="plan-"+period+"-"+salary?.key;
    const income=ms.filter(m=>m.type==="income"&&m.date<=today);
    const linked=salary&&income.find(m=>m.id===id||m.id===p.links?.[id]);
    if(linked)return linked.date;
    const matching=income.filter(m=>m.date.startsWith(period)&&/\b(sueldo|salario|haberes|nomina)\b/.test(normalizeLabel(m.description))&&
      !p?.rejected?.[id]?.includes(m.id)&&!Object.values(p?.links||{}).includes(m.id));
    return matching.length===1?matching[0].date:null;
  };
  const anchor=independent||(!salary&&!f.target)?null:pay(monthOf(today))||pay(monthOf(dateIn(today,-1,1)));
  const from=anchor||f.savings.from;
  const previous=anchor?pay(monthOf(dateIn(from,-1,1))):null;
  const prior=previous&&previous<from?previous:dateIn(from,-1,Number(from.slice(-2)));
  return {from,prior,calendar:!anchor,comparable:!anchor||previous===prior};
}
export function periods(state,f){
  const {movements:ms}=state,today=f.today,{from,prior,calendar,comparable:complete}=cycles(state,f),end=shift(from,-1);
  const current=totals(ms,from,today),last=totals(ms,prior,end);
  const year=totals(ms,dateIn(today,-11,1),today);
  const elapsed=(Date.parse(today)-Date.parse(from))/86400000;
  const through=shift(prior,elapsed);
  const comparable=complete&&through<=end&&ms.some(m=>m.date<=prior)&&current.expenses.length>0;
  const change=comparable?current.spent-sum(dated(last.expenses,prior,through)):null;
  return {current,last,year,change,calendar};
}

const lineItems=(rows,cash)=>sortByDateDesc(rows).map(m=>pair(m.description||m.category||"Movimiento",
  cash(centsOf(m.amount)),[day(m.date),m.description&&m.category,m.paymentMethod].filter(Boolean).join(" · "))).join("");

export function needsReview(state,f){
  const {from}=cycles(state,f);
  return f.items.filter(r=>r.id&&r.date&&r.date<from&&!state.settings.monthPlan?.confirmedDebt?.[r.id]);
}
export function reviewButton(state,f){
  const n=needsReview(state,f).length;
  return n?`<button class="prior24" data-action="review24">${n===1?"Revisar 1 pago anterior":"Revisar "+n+" pagos anteriores"} ›</button>`:"";
}

export function breakdown(state,f,review=false){
  const cash=cashFor(state.settings),prior=needsReview(state,f);
  const groups=[["Para revisar",prior],["Vencidos",[]],["Confirmados",[]],["Estimados",[]]];
  for(const r of f.items){
    if(prior.includes(r))continue;
    const late=r.date&&r.date<f.today&&(!r.estimated||state.settings.monthPlan?.confirmedDebt?.[r.id]);
    groups[late?1:r.estimated?3:2][1].push(r);
  }
  const blocks=groups.filter(([,rows])=>rows.length).map(([title,rows])=>{
    const items=rows.sort((a,b)=>(a.date||"z").localeCompare(b.date||"z")).map(r=>{
      const when=r.date?day(r.date):r.period?month(r.period+"-01")+" · sin día":"Sin fecha";
      const label=when+(r.estimated?" · estimado":"");
      return `<div class="item24">${pair(r.label,cash(centsOf(r.amount)),label)}
        ${rows===prior?`<div class="choice24">
        <button data-action="prior24" data-id="${esc(r.id)}">Ya estaba pago</button>
        <button data-action="debt24" data-id="${esc(r.id)}">Lo debo</button></div>`:""}</div>`;
    }).join("");
    return `<section class="block24">${pair(title,cash(sum(rows)))}${items}</section>`;
  }).join("");
  return list("Pagos pendientes","− "+cash(centsOf(f.scheduled)),blocks,review||prior.length>0);
}

export function detail(state,f,review=false){
  const cash=cashFor(state.settings),t=totals(state.movements,cycles(state,f).from,f.today);
  const carry=centsOf(f.recorded)-t.received+t.spent+t.saved;
  const reserve=centsOf(f.reserve),free=centsOf(f.free);
  const used=Math.min(reserve,Math.max(0,-free)),net=free+used;
  const finish=f.target?shift(f.target,-1):dateIn(f.today,0,31);
  const pending=f.review||f.pending;
  return `<div class="modal-shell shade24" role="dialog" aria-modal="true" aria-labelledby="title24">
    <div class="modal-card compact-modal sheet24">
      <div class="modal-head"><div><h2 id="title24">Detalle del disponible</h2>
      <small>${f.target?"Antes de cobrar el "+day(f.target):interval(t.from,finish)}</small></div>
      <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button></div>
      ${carry?pair("Saldo anterior",cash(carry),"Al "+day(shift(t.from,-1))):""}
      ${list("Ingresos registrados",cash(t.received),lineItems(t.income,cash))}
      ${list("Gastos registrados","− "+cash(t.spent),lineItems(t.expenses,cash))}
      ${t.saved?list("Ya transferido a ahorro","− "+cash(t.saved),lineItems(t.transfers,cash)):""}
      <div class="sum24">${pair("Saldo registrado",cash(centsOf(f.recorded)))}</div>
      ${reserve?pair("Ahorro reservado","− "+cash(reserve)):""}
      ${breakdown(state,f,review)}
      ${used&&!pending?pair("Reserva comprometida","+ "+cash(used)):""}
      ${f.missingCards?.length?'<button class="ghost-btn" data-nav="cards">Completá el resumen ›</button>':pending?`<button class="ghost-btn" data-action="${f.noPlan?"open-income":"fixed-open"}">${f.pending?"Revisar ingreso":"Revisar pagos"} ›</button>`:
        `<div class="result24">${pair(net<0?"Faltante":"Disponible",cash(Math.abs(net)))}</div>`}
      <button data-nav="month" class="open24">Ver pagos en Mi mes ›</button>
    </div></div>`;
}

function history(state,f,t,cash,current){
  const s=state.settings;
  const records=f.protected.history.filter(r=>r.from>=t.from&&r.until<=shift(t.to,1));
  const savings=records.slice().reverse().map(r=>pair("Al "+day(shift(r.until,-1)),cash(r.kept))).join("");
  const deposits=Object.entries(s.pilotDeposits||{}).filter(([key])=>key.startsWith(s.currency+"-")&&key.slice(4)>=t.from&&key.slice(4)<=t.to)
    .reduce((n,[,v])=>n+v,0);
  return `<section class="fd-box facts24">
    ${list("Ingresos",cash(t.received),lineItems(t.income,cash))}
    ${list("Gastos",cash(t.spent),lineItems(t.expenses,cash))}
    ${t.saved+deposits?list("Ahorro separado",cash(t.saved+deposits),lineItems(t.transfers,cash)+(deposits?pair("Piloto de ahorro",cash(deposits)):"")):""}
    ${current&&f.protected.full?pair("Ahorro protegido",cash(f.protected.remaining),f.savings.confirmed?"Incluye lo separado":""):""}
    ${savings?list("Ahorro al cierre",cash(records[records.length-1].kept),savings):""}
    ${current?`<button class="open24" data-action="pending24">${pair("Pendientes",cash(centsOf(f.scheduled))+" ›",f.target?"Antes del "+day(f.target):"Hasta fin de mes")}</button>`:""}
  </section>`;
}


const limitsFor=s=>["",...new Set([...s.categories,...Object.keys(s.categoryBudgets||{})].filter(k=>k&&k!=="Ahorro"))];
const limit=(s,key)=>Number((key?s.categoryBudgets?.[key]:s.monthlyBudget)||0);
const meter=(n,total,label)=>`<progress aria-label="${esc(label)}" value="${Math.min(n,total)}" max="${total}"></progress>`;

function budgets(state,p,cash,open){
  const s=state.settings,today=p.margin.today,keys=limitsFor(s);
  const spent=totals(state.movements,dateIn(today,0,1),today);
  const active=keys.filter(k=>limit(s,k)>0);
  const bars=active.map(k=>{
    const max=centsOf(limit(s,k));
    const used=k?spent.categories.find(x=>x.name===k)?.cents||0:spent.spent;
    const title=k||"General",diff=max-used;
    const committed=centsOf(p.recurringPendingTotal)+centsOf(p.margin.future);
    const note=!k&&diff>0&&committed>0?`<small>Tras los pendientes del mes · ${cash(diff-committed)}</small>`:"";
    return `<div class="bar24 ${diff<0?"over24":""}">${pair(title,cash(used)+" de "+cash(max))}
      ${meter(used,max,title)}<small>${diff<0?"Te pasaste por ":diff?"Te quedan ":"Llegaste al tope"}${diff?cash(Math.abs(diff)):""}</small>${note}</div>`;
  }).join("");
  return `<section class="fd-box budget24"><div class="pair24"><h2>Presupuesto</h2><small>${month(today)}</small></div>
    ${bars}
    <details ${open?"open":""}><summary>${active.length?"Editar topes":"Poner un tope de gasto"}</summary>
    <form data-form="limit24" class="form-stack">
      <label>Tope mensual<select data-limit24 name="scope">${keys.map(k=>`<option value="${esc(k)}">${esc(k||"Todos los gastos")}</option>`).join("")}</select></label>
      <label>Importe<input type="number" name="amount" min="0.01" max="99999999999" step="0.01" inputmode="decimal" placeholder="Ej. 300.000" required value="${limit(s,"")||""}"></label>
      <button class="primary-btn" type="submit">Guardar tope</button>
      <button type="button" class="ghost-btn" data-action="clear24" ${limit(s,"")?"":"hidden"}>Quitar tope</button>
    </form></details></section>`;
}

function yearRows(state,t,cash){
  const rows=Array.from({length:12},(_,i)=>{
    const d=dateIn(t.to,-i,1),last=i?dateIn(d,0,31):t.to;
    return totals(state.movements,d,last);
  });
  const max=Math.max(1,...rows.map(r=>r.spent));
  return `<section class="fd-box"><h2>Mes a mes</h2>${rows.map(r=>`<details class="list24">
    <summary>${pair(month(r.from),cash(r.spent)+" en gastos")}${meter(r.spent,max,month(r.from))}</summary>
    ${pair("Ingresos",cash(r.received))}${pair("Transferido a ahorro",cash(r.saved))}
    ${lineItems(r.expenses,cash)}</details>`).join("")}</section>`;
}

export function overview(state,tab="current",edit=false,reference=new Date()){
  const p=getPrediction(state.movements,state.settings,reference),f=p.margin;
  const cash=cashFor(state.settings);
  const options=[["current","Actual"],["last","Anterior"],["year","12 meses"]];
  const data=periods(state,f),t=data[tab]||data.current;
  const present=t===data.current,empty=!t.income.length&&!t.expenses.length&&!t.transfers.length;
  const insight=present&&data.change!==null&&data.change!==0?`<small>Gastaste ${cash(Math.abs(data.change))} ${data.change>0?"más":"menos"} que a esta altura del período anterior.</small>`:"";
  const categories=t.categories.map(c=>`<details class="list24"><summary>${pair(c.name,cash(c.cents))}
    ${meter(c.cents,t.spent,c.name)}</summary>${lineItems(c.items,cash)}</details>`).join("");
  const heading=present?data.calendar?"Este mes":"Desde tu cobro":tab==="year"?"Últimos 12 meses":"Período anterior";
  return `<div class="overview24"><div class="page-head"><h1>¿Cómo vengo?</h1></div>
    <div class="switch24">${options.map(([key,name])=>`<button data-action="tab24" data-tab="${key}" aria-pressed="${t===data[key]}">${name}</button>`).join("")}</div>
    <section class="summary24"><small>${heading} · ${interval(t.from,t.to)}</small>
      ${empty?"<h2>Todavía no hay movimientos</h2>":`<div>Ingresos menos gastos</div><strong>${cash(t.received-t.spent)}</strong>${insight}`}
    </section>
    ${present||!empty?history(state,f,t,cash,present):""}
    ${present?`<div class="pair25 quick25"><button class="ghost-btn" data-nav="simulate">¿Me alcanza?</button><button class="ghost-btn" data-nav="calendar">Calendario</button></div>`:""}
    ${present?budgets(state,p,cash,edit):""}
    ${categories?`<section class="fd-box"><h2>¿En qué se fue?</h2>${categories}</section>`:""}
    ${tab==="year"&&!empty?yearRows(state,t,cash):""}
    <button class="open24" data-nav="analysis">Ahorros, historial y proyecciones ›</button></div>`;
}

export function chooseLimit(state,el){
  const field=el.form.elements.amount,n=limit(state.settings,el.value);
  setAmount(field,n||"");
  el.form.querySelector('[data-action="clear24"]').hidden=!n;
}

export function saveLimit(app,form,remove=false){
  if(form.isConnected===false)return;
  const key=form.elements.scope.value;
  const n=remove?0:centsOf(amountValue(form.elements.amount));
  if(!limitsFor(app.state.settings).includes(key)||!Number.isSafeInteger(n)||n<0||(!remove&&!n)||n>9999999999900)
    return alert("Revisá el importe del tope.");
  const patch=key?{categoryBudgets:{...app.state.settings.categoryBudgets,[key]:n/100}}:{monthlyBudget:n/100};
  app.updateSettings(patch,remove?"Tope eliminado":"Tope guardado");
}

export function click(app,button){
  const {action,id,tab}=button.dataset;
  if(action==="tab24"){
    app.ui.overviewTab=tab;app.render();
  }else if(action==="detail24"||action==="pending24"||action==="review24"){
    app.openModal(action==="pending24"?"review24":action);
  }else if(action==="clear24"){
    saveLimit(app,button.form,true);
  }else if(action==="prior24"||action==="debt24"){
    const state=app.state,s=state.settings,p=s.monthPlan;
    const row=needsReview(state,app.margin()).find(r=>r.id===id);
    if(button.isConnected===false||!row||!p)return true;
    const omit=action==="prior24";
    if(omit&&!confirm(row.label+" · "+day(row.date)+"\n¿Ya estaba pago antes de este período? Se quita de pendientes sin registrar otro gasto."))return true;
    const field=omit?"ignored":"confirmedDebt";
    const plan={...p,[field]:{...p[field],[id]:true}};
    if(app.ui?.modal==="detail24")app.ui.modal="review24";
    app.updateSettings({monthPlan:plan},omit?"Listo, sin otro descuento":"Sigue pendiente de pago");
  }else return false;
  return true;
}
