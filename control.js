import * as overview24 from "./overview.js?v=25";
import {todayISO,toISODate,parseLocalDate,formatDate} from "./dateUtils.js?v=15";
import {eventList,cardName,needsStatement,monthOf,dateIn,validDate,shift,protectionLog} from "./agenda.js?v=25";
import {pendingRow,paidRow} from "./notebook.js?v=25";
import {book,applyPayment,compatibleBills,planKey,previousBill} from "./payments.js?v=25";
import {profileOf,isVariable,matchesService,invoiceValue,receivables,savingsFor} from "./finance.js?v=23";
import {monthlyPlan,recurringLedger,installments,firstDue} from "./prediction.js?v=25";
import {setAmount,amountValue} from "./amounts.js?v=1";
import {money} from "./calculations.js?v=21";
import {icon} from "./icons.js?v=15";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const clean=v=>String(v||"").replace(/[<>&"']/g,"").trim();
const fmt=(c,s)=>money(c/100,s.currency);
const short=d=>parseLocalDate(d).toLocaleDateString("es-AR",{day:"numeric",month:"short"});
const month=d=>parseLocalDate(d).toLocaleDateString("es-AR",{month:"long",year:"numeric"});
const amount=(name,value,placeholder="Importe")=>`<input name="${name}" type="number" step="0.01" min="0.01" max="99999999999" inputmode="decimal" placeholder="${placeholder}" value="${value?value/100:""}">`;
const events=(state,start=todayISO(),n=2)=>eventList(state,start,n,{receivables,monthlyPlan,recurringLedger,installments});
const row=(name,v)=>`<div class="fd-row"><span>${esc(name)}</span><b>${esc(v)}</b></div>`;
export function breakdown(state,f){
  return overview24.breakdown(state,f);
}
export function savingsBox(state,f,full=false){
  const {settings:s}=state,a=f.protected,g=f.savings;
  if(!a.full&&!g.rate&&!a.older&&!a.history.length)return "";
  const cash=n=>fmt(n,s);
  const balance=`<div class="fd-row"><b>Mis ahorros</b><small>Meta · ${g.rate}%</small></div>
    <div class="fd-row"><strong>${cash(a.remaining)}</strong><b>${a.percent}%</b></div>
    <progress max="100" value="${a.percent}" aria-label="Reserva disponible"></progress>
    <small>${!a.full?"Se activa cuando cobrás":a.used?"Usaste "+cash(a.used)+" de la reserva":a.risk?"Tus próximos pagos comprometen "+cash(a.risk):"Reserva protegida del mes"}</small>`;
  if(!full)return `<button data-nav="analysis" class="reserve22 ${a.used||a.risk?"warn22":""}">${balance}</button>`;
  return `<section class="fd-box reserve22 ${a.used||a.risk?"warn22":""}">${balance}
    <details><summary>Objetivo e historial</summary>
    ${row("Objetivo",cash(g.target))}${row("Reserva anterior disponible",cash(a.older))}
    ${row("Protegido en total",cash(a.older+a.remaining))}
    ${g.transferred?row("Ya separado en Movimientos",cash(g.transferred)):""}
    ${a.history.map(r=>row("Al cierre · "+short(shift(r.until,-1)),cash(r.kept))).join("")}
    <button data-action="plan-start" class="ghost-btn">Cambiar objetivo</button></details></section>`;
}
const symbols={close:"wallet",card:"wallet",income:"arrowDown",bill:"repeat"};
function eventRow(e,s){
  const caption={close:"Cierre",card:"Vencimiento",income:"Cobro",bill:"Vence"}[e.kind];
  const nav=["card","bill"].includes(e.kind)?`data-action="open-calendar23" data-period="${monthOf(e.date)}" data-day="${e.date}"`:e.kind==="close"?'data-nav="cards"' :e.kind==="income"&&profileOf(s)!=="salary"?'data-nav="collections"':'data-action="fixed-open"';
  return `<button class="event22" ${nav}>${icon(symbols[e.kind])}<span><b>${esc(e.label)}</b><small>${caption} · ${short(e.date)}${e.estimated?" · estimado":""}</small></span><b>${e.amount?fmt(e.amount,s):"›"}</b></button>`;
}
export function upcoming(state,target){
  // En Inicio sólo se resumen los pagos del período visible. El calendario conserva los siguientes.
  const end=target||dateIn(todayISO(),1,1);
  const items=events(state).filter(e=>e.date<end&&["card","bill"].includes(e.kind)).slice(0,2);
  if(!items.length)return '<button class="open24" data-nav="calendar">Calendario de pagos ›</button>';
  return `<section class="fd-box dates22"><div class="fd-row"><h2>Próximos pagos</h2><button data-nav="calendar">Calendario ›</button></div>${items.map(e=>eventRow(e,state.settings)).join("")}</section>`;
}
export function agenda(state,offset,selected="",listOnly=false){
  const today=todayISO(),start=dateIn(today,offset,1),stop=dateIn(start,1,1),period=monthOf(start);
  const b=book(state,period),s=state.settings;
  const items=events(state,start,1).filter(e=>e.kind==="close"||e.kind==="income"&&period>=monthOf(today));
  for(const r of b.pending)if(!r.undated&&monthOf(r.date)===period)
    items.push({date:r.date,kind:"bill",r});
  for(const r of [...b.paid,...b.transfers])items.push({date:r.date,kind:"paid",r});
  for(const m of state.movements)if(m.type==="income"&&monthOf(m.date)===period&&m.date<=today)
    items.push({date:m.date,kind:"received",label:m.description||"Ingreso",amount:Math.round(m.amount*100)});
  items.sort((a,b)=>a.date.localeCompare(b.date));
  const day=selected&&monthOf(selected)===period?selected:"";
  const visible=items.filter(e=>listOnly?e.kind==="bill":!day||e.date===day);
  const unknown=b.pending.filter(r=>r.undated&&r.kind==="quota"&&monthOf(r.date)===period);
  const pending=visible.filter(e=>e.kind==="bill");
  const total=pending.reduce((n,e)=>n+e.r.cents,0);
  const grouped=visible.map((e,i)=>{
    const header=listOnly&&visible[i-1]?.date!==e.date?`<h3 class="stamp25">${parseLocalDate(e.date).toLocaleDateString("es-AR",{weekday:"short",day:"numeric",month:"short"})}</h3>`:"";
    return header+(e.kind==="paid"?paidRow(state,e.r,period):e.kind==="bill"?pendingRow(state,e.r,period):
      e.kind==="received"?`<div class="pay23"><div class="pair23"><b>${esc(e.label)}</b><b>${fmt(e.amount,s)}</b></div><small>Cobrado · ${short(e.date)}</small></div>`:eventRow(e,s));
  }).join("");
  const tabs=`<div class="switch24 pair25"><button data-action="agenda25" data-mode="month" aria-pressed="${!listOnly}">Mes</button><button data-action="agenda25" data-mode="list" aria-pressed="${listOnly}">Por pagar</button></div>`;
  const first=(parseLocalDate(start).getDay()+6)%7,days=Number(shift(stop,-1).slice(-2));
  const legend={bill:"Pendiente",paid:"Pagado",close:"Cierre",income:"Cobro"};
  return `<div class="page-head"><h1>Calendario</h1><button data-nav="month" class="ghost-btn small">Mi mes</button></div>
    <section class="fd-box dates22 book23"><div class="fd-row"><button aria-label="Mes anterior" data-action="cal-month" data-step="-1">‹</button><b>${month(start)}</b><button aria-label="Mes siguiente" data-action="cal-month" data-step="1">›</button></div>
    ${tabs}${listOnly?"":`<div class="grid22">${[..."LMMJVSD"].map(d=>"<small>"+d+"</small>").join("")}
    ${Array.from({length:first+days},(_,i)=>{
      if(i<first)return "<span></span>";
      const num=i-first+1,d=dateIn(start,0,num),list=items.filter(e=>e.date===d),kinds=new Set(list.map(e=>e.kind==="received"?"income":e.kind));
      return `<button class="${today===d?"today23":""}" data-action="select23" aria-pressed="${d===day}" data-day="${d}" aria-label="${short(d)}, ${list.length} eventos">${num}<i>${[...kinds].map(k=>`<em class="${k}"></em>`).join("")}</i></button>`;
    }).join("")}</div>
    <div class="legend23">${Object.entries(legend).map(([k,v])=>`<span><em class="${k}"></em>${v}</span>`).join("")}</div>
    ${day?`<div class="pair23"><strong>${parseLocalDate(day).toLocaleDateString("es-AR",{day:"numeric",month:"long"})}</strong><button data-action="select23" data-day="">Ver mes</button></div>`:""}
    `}
    ${pending.length?`<div class="pair23 sum25"><strong>${day?"Por pagar ese día":"Pagos con fecha"}${pending.some(e=>!e.r.cents)?" · parcial":""}</strong><strong>${total?fmt(total,s):"Sin importe"}</strong></div>`:""}
    ${grouped||(listOnly?"<div class='blank23'>Sin pagos con fecha.</div>":"<div class='blank23'>Sin eventos.</div>")}
    ${!day&&unknown.length?`<details class="more25"><summary>Cuotas sin fecha · ${fmt(unknown.reduce((n,r)=>n+r.cents,0),s)}</summary>${unknown.map(r=>pendingRow(state,r,period)).join("")}</details>`:""}
    ${period>=monthOf(today)?`<button data-action="add-bill" data-day="${day}" data-period="${period}" class="ghost-btn">+ Agregar factura</button>`:""}</section>`;
}

export const picker=(mode,label)=>`<div class="scan22" data-read="${mode}">
  <b>${label}</b><div><button type="button" data-action="pick22">Foto</button><button type="button" data-action="pick22">Imagen</button><button type="button" data-action="pick22">PDF</button></div>
  <input hidden type="file" accept="image/*" capture="environment"><input hidden type="file" accept="image/*,.heic,.heif"><input hidden type="file" accept="application/pdf,.pdf">
  <small role="status"></small><div data-pages22 hidden><button type="button" data-action="prev22">Anterior</button><button type="button" data-action="next22">Siguiente</button></div></div>`;

export function guideServices(d,tags,field,fmt){
  return `<h2>Tus gastos del mes</h2>${picker("guide","Importá una factura")}
  <div class="chip-row tags22">${tags.map(label=>`<button type="button" class="chip" aria-pressed="${d.items.some(x=>x.label===label)}" data-action="plan-item" data-label="${label}">${label}</button>`).join("")}</div>
  ${d.items.map((item,i)=>`<details class="service22" ${d.edit===i?"open":""}><summary>
    <span>${esc(item.provider||item.label)}<small>${item.exactDate?short(item.exactDate):item.day?"Día "+item.day+" · estimado":"Sin fecha"}</small></span>
    <b>${item.cents?fmt(item.cents):"Completar"} ›</b></summary>
    <div class="form-stack">
      <label>Proveedor<input name="provider${i}" maxlength="38" value="${esc(item.provider)}" placeholder="${esc(item.label)}"></label>
      <div class="fd-bill-inputs">${field("sum"+i,item.cents).replace('min="0"',item.variable?'min="0"':'required min="0.01"').replace('placeholder="Importe"',item.variable?'placeholder="Estimado"':'placeholder="Importe"')}
      <select name="variable${i}" data-variable="${i}" aria-label="Importe"><option value="fixed">Fijo</option><option value="variable" ${item.variable?"selected":""}>Variable</option></select></div>
      ${dateChoice(item,i)}
      ${item.newItem?`<label>Primer vencimiento<select name="prior${i}"><option value="pending">Pendiente de pago</option>
      <option value="paid" ${item.paidBefore?"selected":""}>Registrar pago de hoy</option>
      <option value="next" ${item.startNext?"selected":""}>Ya estaba pago · empezar el mes que viene</option></select></label>`:""}
      <button type="button" data-action="plan-item" data-label="${esc(item.label)}" data-remove="yes" class="ghost-btn">Quitar gasto</button>
    </div></details>`).join("")}`;
}
function dateChoice(e,i=""){
  const mode=e.exactDate?"exact":e.day?"approx":"unknown";
  return `<label>Vencimiento<select name="mode${i}" data-datemode="${i}"><option value="unknown">Todavía no lo sé</option>
    <option value="approx" ${mode==="approx"?"selected":""}>Día habitual</option><option value="exact" ${mode==="exact"?"selected":""}>Fecha exacta</option></select></label>
    <input name="day${i}" type="number" min="1" max="31" inputmode="numeric" placeholder="Día de cada mes" value="${e.day||""}" ${mode==="approx"?"required":"hidden disabled"}>
    <input name="date${i}" type="date" aria-label="Fecha de vencimiento" value="${esc(e.exactDate)}" ${mode==="exact"?"required":"hidden disabled"}>
    <label class="switch"><input type="checkbox" name="notify${i}" ${e.remind===false?"":"checked"}>Avisarme un día antes</label>`;
}
export function readDates(e,data,i=""){
  e.exactDate=data.get("date"+i)||"";
  e.day=Number(e.exactDate.slice(-2)||data.get("day"+i));
  e.remind=data.has("notify"+i);
  e.provider=clean(data.get("provider"+i));
  delete e.timing;
}
export function saveDates(plan,entry,now){
  const month=entry.exactDate?.slice(0,7)||monthOf(now);
  const key="plan-"+month+"-"+entry.key;
  if(entry.exactDate){
    (plan.dates||={})[key]=entry.exactDate;
    if(entry.cents)(plan.invoices||={})[key]=entry.cents;
  }
  return key;
}

export function billView(app){
  const {settings:s,movements}=app.state;
  const plan=s.monthPlan?.currency===s.currency?s.monthPlan:null;
  const b=app.ui.billSeed||{},period=b.due?.slice(0,7)||app.ui.billPeriod||monthOf(todayISO());
  const bills=plan?.entries.filter(r=>r.type==="expense"&&(!r.ends||r.ends>=period||r.key===app.ui.billKey))||[];
  const e=bills.find(r=>r.key===app.ui.billKey);
  const id=e?planKey(period,e.key):"";
  const prior=plan?.arrears?.find(r=>r.id===id);
  const value=e?invoiceValue(plan,e,period,movements):{};
  const title=app.ui.newMonthly?"Gasto mensual":e?"Editar factura":"Agregar factura";
  const repeat=e?!e.ends:app.ui.newMonthly;
  return `<div class="page-head"><h1>${title}</h1></div>
    <section class="fd-box"><form data-form="bill22" class="form-stack">
    ${picker("bill","Importar factura")}
    <label ${bills.length?"":"hidden"}>Servicio<select name="existing" data-bill-select><option value="">Nuevo servicio</option>${bills.map(r=>`<option value="${esc(r.key)}" ${e===r?"selected":""}>${esc(r.provider||r.label)}</option>`).join("")}</select></label>
    <label>Proveedor o concepto<input required name="provider" maxlength="38" placeholder="Ej. Edenor" value="${esc(b.name||e?.provider||e?.label)}"></label>
    <label>Importe<span data-invoice-period>${month(period+"-01")}</span>${amount("amount",b.cents||prior?.cents||value.cents).replace("<input","<input required")}</label>
    ${dateChoice({...e,...prior,day:prior?.day??plan?.estimatedDays?.[id]??e?.day,exactDate:b.due||plan?.dates?.[id]})}
    <label>Frecuencia<select name="frequency"><option value="once">Solo esta vez</option>
    <option value="variable" ${repeat&&(!e||isVariable(e))?"selected":""}>Mensual · importe variable</option>
    <option value="fixed" ${repeat&&e&&!isVariable(e)?"selected":""}>Mensual · importe fijo</option></select></label>
    <label>Estado<select name="status"><option value="pending">Pendiente de pago</option><option value="paid">Ya la pagué · registrar gasto</option>${!e?'<option value="next">Ya estaba pago · empezar el mes que viene</option>':""}</select></label>
    <label hidden data-paid-date>Fecha de pago<input disabled name="paidOn" type="date" required max="${todayISO()}" value="${todayISO()}"></label>
    <button type="submit" class="primary-btn">Guardar</button>
    </form></section>`;
}
export function startNextMonth(entry,now){
  if(entry.exactDate&&monthOf(entry.exactDate)!==monthOf(now))return false;
  entry.starts=monthOf(dateIn(now,1,1));
  entry.estimateFrom=entry.starts;
  delete entry.exactDate;
  return true;
}

function saveBill(app,form){
  const data=new FormData(form),{settings:s,movements}=app.state,now=todayISO(),month=monthOf(now);
  const n=Math.round(Number(data.get("amount"))*100),name=clean(data.get("provider"));
  if(!name||!Number.isSafeInteger(n)||n<=0)return alert("Revisá el importe y el proveedor.");
  if(s.monthPlan&&s.monthPlan.currency!==s.currency)return alert("Volvé a la moneda de tu plan para editarlo.");
  const plan=structuredClone(s.monthPlan||{currency:s.currency,entries:[],trackedMonth:month,links:{},rate:0});
  const fields={};
  readDates(fields,data);
  if(fields.exactDate&&!validDate(fields.exactDate)||fields.day&&(!Number.isInteger(fields.day)||fields.day<1||fields.day>31))return alert("Revisá la fecha.");
  const period=fields.exactDate?monthOf(fields.exactDate):app.ui.billPeriod||month;
  let hit=plan.entries.find(e=>e.type==="expense"&&e.key===data.get("existing"));
  const similar=compatibleBills(plan.entries,name,period).filter(r=>r.key!==hit?.key);
  if(!hit&&similar.length){
    if(similar.length!==1)return alert("Hay varios servicios similares. Elegí el que corresponde.");
    const match=similar[0];
    if(confirm("Ya existe "+(match.provider||match.label)+". ¿Usar ese servicio? Cancelá si es otro gasto."))hit=match;
    else if(!confirm("¿Crear otro gasto independiente? Se van a contar los dos."))return;
  }
  const entry=hit||{type:"expense",key:crypto.randomUUID(),label:name,starts:period,cents:n,estimateFrom:period};
  const id=planKey(period,entry.key);
  if(hit&&app.ui.billPeriod<month&&app.ui.billPeriod!==period&&app.ui.billKey===hit.key)
    return alert("Elegí una fecha dentro del mes de la factura atrasada.");
  const overdue=plan.arrears?.find(r=>r.id===id);
  if(period<month&&!overdue)return alert("Para un mes anterior, elegí un pago atrasado en Mi mes.");
  if(plan.ignored?.[id]||movements.some(m=>m.id===id||m.id===plan.links?.[id])||s.plans?.some(q=>q.billId===id))
    return alert("Ese vencimiento ya está resuelto. Revisá Mi mes.");
  if(plan.invoices?.[id]&&!confirm("Ya hay una factura de ese mes. ¿Actualizarla?"))return;
  let frequency=data.get("frequency")||(data.has("repeat")?"variable":"once");
  if(hit&&!data.get("existing"))frequency=hit.ends?"once":isVariable(hit)?"variable":"fixed";
  const next=data.get("status")==="next";
  if(next&&(hit||frequency==="once"||period!==month))return alert("Elegí un gasto mensual nuevo de este mes para empezar el mes que viene.");
  if(!hit)plan.entries.push(entry);
  if(overdue){
    Object.assign(overdue,fields,{cents:n,invoiced:true,date:fields.exactDate||dateIn(period+"-01",0,fields.day||31),exact:!!fields.exactDate});
  }else{
    const once=entry.starts&&entry.starts===entry.ends;
    if(!once&&entry.ends&&period>entry.ends)return alert("Este gasto ya dejó de repetirse. Creá uno nuevo.");
    if(once&&entry.starts!==period){
      const old=planKey(entry.starts,entry.key);
      if(movements.some(m=>m.id===old||m.id===plan.links?.[old])||s.plans?.some(q=>q.billId===old))return alert("Esa factura ya está paga.");
      if(!confirm("¿Mover la factura al nuevo vencimiento?"))return;
      entry.starts=period;delete plan.invoices?.[old];delete plan.dates?.[old];
    }else if(entry.starts>period)entry.starts=period;
    if(hit&&period>month){
      const cur=planKey(month,entry.key);
      if(!entry.ends&&(!entry.starts||entry.starts<=month)&&!plan.dates?.[cur]&&plan.estimatedDays?.[cur]===undefined)
        (plan.estimatedDays||={})[cur]=entry.day||0;
      if(!entry.ends&&(!entry.starts||entry.starts<=month)&&!plan.invoices?.[cur]&&!plan.estimates?.[cur])
        (plan.estimates||={})[cur]=invoiceValue(plan,entry,month,movements).cents;
    }
    Object.assign(entry,fields);
    if(frequency==="once"){
      if(hit&&!hit.ends&&!confirm("¿Dejar de repetir este gasto después de este mes?"))return;
      entry.ends=period;
    }else delete entry.ends;
    entry.variable=frequency!=="fixed";
    if(!hit||!entry.variable||entry.starts===period){entry.cents=n;entry.estimateFrom=period;}
  }
  delete plan.estimatedDays?.[id];delete plan.estimates?.[id];
  if(next){
    startNextMonth(entry,now);
    app.ui.billSeed=null;app.ui.bookPeriod=entry.starts;app.ui.bookTab="pending";
    app.ui.view="month";history.replaceState({view:"month"},"","#month");
    app.updateSettings({monthPlan:plan},"Empieza el mes que viene");
    window.scrollTo(0,0);return;
  }
  if(fields.exactDate)(plan.dates||={})[id]=fields.exactDate;
  else delete plan.dates?.[id];
  (plan.invoices||={})[id]=n;
  const candidate={settings:{...s,monthPlan:plan},movements:movements.slice()};
  const prior=previousBill(candidate,{month:period,key:entry.key});
  const paid=data.get("status")==="paid",date=data.get("paidOn")||now;
  if(paid){
    const match=book(candidate,period).pending.find(r=>r.id===id)?.possible;
    if(match&&!confirm("Hay un gasto similar de "+money(match.amount,s.currency)+". ¿Vincularlo sin descontar de nuevo?"))return;
    if(match&&Math.round(match.amount*100)!==n&&!confirm("Se usará el importe de Movimientos en lugar del de la factura. ¿Continuar?"))return;
    if(!applyPayment(candidate,{period,id,cents:n,date,link:match?.id}))return alert("Revisá el importe, el mes y la fecha de pago.");
    app.state.movements=candidate.movements;
  }
  app.ui.bookPeriod=paid?monthOf(candidate.movements.find(m=>m.id===id||m.id===plan.links?.[id])?.date||date):period;
  app.ui.bookTab=paid?"paid":"pending";
  app.ui.billSeed=null;app.ui.view="month";history.replaceState({view:"month"},"","#month");
  app.updateSettings({monthPlan:plan},(paid?"Pago registrado":"Factura pendiente")+(prior&&prior!==n?" · "+((n/prior-1)*100).toLocaleString("es-AR",{maximumFractionDigits:1,signDisplay:"always"})+"%":""));
  window.scrollTo(0,0);
}

export function cardForms(c={},index=-1,rows=[]){
  const latest=Object.values(c.cycles||{}).filter(v=>!v.settled&&!rows.some(r=>r.statement&&r.paid&&r.cycle===v))
    .sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0];
  const title=!c.id?"Agregar tarjeta":latest?.total?"Editar o cargar otro resumen":"Cargar resumen";
  return `<details class="editor22 editor25" ${index===-1&&!c.id?"open":""}><summary>${title}</summary>
    <form class="form-stack" data-form="card22" data-original-total="${latest?.total?latest.total/100:' '}" data-index="${index}" autocomplete="off">
      <label>Nombre<input required name="alias" maxlength="30" value="${esc(c.name)}" placeholder="Visa Macro" autocomplete="off"></label>
      ${picker("card","Leer resumen en este dispositivo")}
      <label>Total a pagar en ${esc(c.currency||"ARS")}${amount("total",latest?.total,"0,00")}</label>
      <label>Vencimiento<input name="due" type="date" value="${latest?.dueDate||""}"></label>
      <div data-quota-review hidden></div>
      <details class="more25"><summary>Datos opcionales</summary>
        <label>Cierre de este resumen<input name="close" type="date" value="${latest?.closing||""}"></label>
        <label>Últimos cuatro dígitos<input inputmode="numeric" maxlength="4" autocomplete="off" name="last4" pattern="[0-9]{4}" value="${esc(c.last4)}" placeholder="0000"></label>
        <label>Próximo cierre confirmado<input type="date" name="nextClose" value="${c.nextClosing&&c.nextClosing>(latest?.closing||todayISO())?c.nextClosing:""}"></label>
      </details>
      <div data-next25 hidden></div>
      <button class="primary-btn" type="submit">${c.id?"Guardar resumen":"Guardar tarjeta"}</button></form></details>`;
}
export function cardSummary(c,i,rows,s){
  const mine=rows.filter(r=>r.plan.card===c.id);
  const statements=mine.filter(r=>r.statement&&!r.paid);
  const paid=mine.filter(r=>r.statement&&r.paid).at(-1);
  const blanks=Object.values(c.cycles||{}).filter(v=>!v.total&&!v.settled);
  const due=statements.map(r=>`<div class="pair23"><span>${r.applied?"Saldo pendiente":"A pagar"}</span><strong>${fmt(r.cents,s)}</strong></div>
    <div class="pair23"><small>${r.date<todayISO()?"Venció el":"Vence el"} ${short(r.date)}</small>
    <button data-action="pay23" data-id="${esc(r.id)}" data-period="${monthOf(r.date)}">Marcar pagado</button></div>
    ${r.applied?row("Ya abonaste",fmt(r.applied,s)):""}`).join("");
  return `<article class="card22 bank25">
    <h2>${esc(cardName(c))}</h2>${due}
    ${blanks.map(v=>`<small>Vence el ${short(v.dueDate)} · Falta el importe</small>`).join("")}
    ${!due&&!blanks.length?paid?`<span class="paid25">${icon("check")} Resumen pagado · ${fmt(paid.cycle.total,s)}</span>`:"<small>Sin resumen cargado</small>":""}
    ${c.nextClosing&&c.nextClosing>=todayISO()?`<small>Próximo cierre · ${short(c.nextClosing)}</small>`:""}
    ${Object.entries(c.cycles||{}).filter(([,v])=>v.settled).map(([k,v])=>`<button data-action="undo-statement" data-period="${esc(k)}" data-index="${i}">Reabrir resumen · ${short(v.dueDate)}</button>`).join("")}
    ${cardForms({...c,currency:s.currency},i,rows)}
    ${!mine.length&&!Object.keys(c.cycles||{}).length?`<button data-action="remove-card" data-index="${i}">Quitar tarjeta</button>`:""}</article>`;
}
function saveCard(app,form){
  if(form.isConnected===false)return;
  const data=Object.fromEntries(new FormData(form)),s=app.state.settings,cards=[...(s.cards||[])];
  const i=+form.dataset.index,c=cards[i]||{id:crypto.randomUUID()},name=clean(data.alias),last4=data.last4||"";
  const closing=data.close||"",dueDate=data.due||"",total=Math.round(Number(data.total||0)*100);
  if(!name||/\d{5}/.test(name.replace(/\D/g,""))||last4&&!/^\d{4}$/.test(last4))return alert("Usá un nombre sin el número de la tarjeta.");
  if(cards.some(x=>x.id!==c.id&&x.name.toLowerCase()===name.toLowerCase()&&(x.last4||"")===last4))return alert("Esa tarjeta ya existe.");
  if(!Number.isSafeInteger(total)||total<0)return alert("Revisá el importe del resumen.");
  const cycles={...c.cycles},key=dueDate.slice(0,7),old=cycles[key];
  if(dueDate||total||closing){
    if(!validDate(dueDate))return alert("Elegí cuándo vence este resumen.");
    if(closing&&(!validDate(closing)||closing>=dueDate||dueDate>shift(closing,60)))return alert("Revisá el cierre y el vencimiento.");
    const id="resumen-"+c.id+"-"+key;
    const statement=installments(s,app.state.movements).find(r=>r.id===id);
    if(statement?.applied&&total<statement.applied)return alert("El total es menor que lo pagado.");
    if(old?.settled||statement?.paid||app.state.movements.some(m=>m.id===id))return alert("Ese resumen ya está pago. Elegí el próximo período.");
    if(closing&&Object.entries(cycles).some(([k,v])=>k!==key&&v.closing&&monthOf(v.closing)===monthOf(closing)))return alert("Ya hay un resumen para ese cierre.");
    if(!total&&old?.total)return alert("Ingresá el total del resumen.");
    if(old?.total&&(old.total!==total||old.dueDate!==dueDate)&&!confirm("¿Actualizar el resumen que vence el "+short(old.dueDate)+"?"))return;
    cycles[key]={...old,closing,dueDate,total};
  }
  // Si el cierre que se había confirmado ya llegó al resumen actual, queda consumido.
  const nextClosing=data.nextClose===closing&&closing===c.nextClosing?"":data.nextClose||"";
  if(nextClosing&&(!validDate(nextClosing)||closing&&nextClosing<=closing))return alert("Revisá el próximo cierre.");
  // Los datos sugeridos del período siguiente solo se guardan al confirmarlos.
  if(data.acceptNext&&form.dataset.nextDue){
    const d=form.dataset.nextDue,k=monthOf(d);
    if(!dueDate||d<=dueDate||k===key||nextClosing&&nextClosing>=d||cycles[k])return alert("Revisá el próximo vencimiento. No se reemplazó ningún resumen.");
    cycles[k]={closing:nextClosing,dueDate:d,total:0};
  }
  const value={...c,name,last4,cycles,nextClosing};
  if(i>=0)cards[i]=value;else cards.push(value);
  const plans=[...(s.plans||[])];
  for(const el of form.querySelectorAll("[data-quota]:checked")){
    const q=JSON.parse(el.dataset.quota),count=q.count-q.number;
    if(count<=0||!total)continue;
    const first=dateIn(dueDate,1,1);
    if(plans.some(p=>p.card===c.id&&monthOf(p.first)===monthOf(first)&&p.cents===q.cents*count&&p.count===count))continue;
    plans.push({id:crypto.randomUUID(),card:c.id,label:"Cuotas del resumen",first,purchase:closing||todayISO(),day:1,count,cents:q.cents*count,settled:[]});
  }
  delete app.drafts?.cards;
  app.updateSettings({cards,plans},total?"Resumen guardado":"Tarjeta guardada");
}
export function purchaseDates(date,c){
  const due=firstDue(date,c);
  return `<label>Primer resumen<input type="month" name="firstMonth" required value="${due?monthOf(due):""}"></label>
    <label>Vencimiento si lo sabés<input type="date" name="first" value="${due}"></label>`;
}
export function pickPeriod(form,date,c,field){
  const f=form.elements;
  if(field==="firstMonth"){
    f.first.value=c?.cycles?.[f.firstMonth.value]?.dueDate||"";
  }else if(field==="first"){
    if(f.first.value)f.firstMonth.value=monthOf(f.first.value);
  }else{
    f.first.value=date&&c?firstDue(date,c):"";
    f.firstMonth.value=monthOf(f.first.value);
  }
}
export function creditFields(settings){
  const cards=settings.cards||[];
  if(!cards.length)return "";
  return `<fieldset class="form-stack credit22" hidden disabled>
    <label>Tarjeta<select name="creditCard" required><option value="">Elegí tu tarjeta</option>${cards.map((c,i)=>`<option value="${i}">${esc(cardName(c))}</option>`).join("")}</select></label>
    <label>Cuotas<input name="count" type="number" min="1" max="120" required value="1"></label>
    ${purchaseDates(todayISO(),null)}<small>Se descuenta al pagar el resumen.</small></fieldset>`;
}
export function updateCredit(form,s,field){
  const box=form.querySelector(".credit22");
  if(!box)return false;
  const f=form.elements,active=/^(credito|crédito|visa|mastercard|amex)$/i.test(f.paymentMethod.value);
  box.disabled=box.hidden=!active;
  if(!active)return false;
  if(field==="paymentMethod"||field==="quick"||!f.creditCard.value){
    const list=s.cards.map((c,i)=>[c.name.toLowerCase(),i]).filter(([name])=>name.includes(f.paymentMethod.value.toLowerCase())||s.cards.length===1);
    if(field==="paymentMethod"||list.length===1)f.creditCard.value=list.length===1?list[0][1]:"";
  }
  if(["first","firstMonth","paymentMethod","creditCard","date","quick"].includes(field))
    pickPeriod(form,f.date.value,s.cards[f.creditCard.value],field);
  form.querySelector("[data-bill]").hidden=true;
  form.querySelector("[type=submit]").textContent="Agendar compra en tarjeta";
  return true;
}

const scans=new WeakMap();
async function scan(app,panel,file,page=1){
  const mode=panel.dataset.read,form=panel.closest("form"),status=panel.querySelector("small");
  if(mode==="card"){
    form.dataset.scanned="1";
    form.querySelector("[data-next25]").hidden=true;
    form.querySelector("[data-next25]").replaceChildren();
    form.querySelector("[data-quota-review]").replaceChildren();
    delete form.dataset.nextDue;
    setAmount(form.elements.total,"");
    form.elements.close.value=form.elements.due.value=form.elements.nextClose.value="";
  }
  const f=form.elements,submit=form.querySelector('[type="submit"]');
  scans.get(panel)?.controller.abort();
  const controller=new AbortController(),token={file,controller,page};
  scans.set(panel,token);
  const ok=()=>panel.isConnected&&scans.get(panel)===token;
  const timer=setTimeout(()=>controller.abort(),85000);
  if(submit)submit.disabled=true;
  status.textContent="Leyendo…";
  try{
    const {readReceipt}=await import("./receiptReader.js?v=25");
    if(!ok())return;
    const {fields:b,pages}=await readReceipt(file,{mode,page,today:todayISO(),currency:app.state.settings.currency,signal:controller.signal,report:t=>{if(ok())status.textContent=t;}});
    if(!ok())return;
    panel.querySelector("[data-pages22]").hidden=pages<=1;
    panel.querySelector("[data-action=prev22]").disabled=page===1;
    panel.querySelector("[data-action=next22]").disabled=page>=pages;
    if(pages===1)scans.delete(panel);
    const check=(pages>1?"Página "+page+" de "+pages+" · ":"")+(b.period?"Período "+b.period+" · ":"")+(b.cents?"Revisá los datos antes de guardar.":"Completá el importe y revisá las fechas.");
    status.textContent=check;
    if(mode==="guide"){
      if(!b.name&&!b.cents&&!b.due){status.textContent="No pude reconocerla. Elegí el servicio abajo.";return;}
      app.planRead(form);
      const d=app.ui.guide;
      const label=clean(b.name)||"Servicio";
      const matches=d.items.filter(x=>matchesService(x,label));
      if(matches.length>1)return alert("Hay varios servicios similares. Elegí cuál actualizar en Mi mes.");
      const item=matches[0]||{type:"expense",key:crypto.randomUUID(),label,variable:true,newItem:true};
      if(!matches.length)d.items.push(item);
      Object.assign(item,{provider:label,cents:b.cents||0,day:Number(b.due.slice(-2)),exactDate:b.due,variable:true,remind:true});
      d.edit=d.items.indexOf(item);
      app.render();app.root.querySelector(".service22[open]")?.scrollIntoView({block:"center"});return;
    }
    if(mode==="card"){
      const next=form.querySelector("[data-next25]");
      if(b.name&&!f.alias.value)f.alias.value=b.name;
      if(b.last4&&f.last4.value&&b.last4!==f.last4.value){status.textContent="Los últimos dígitos no coinciden. Revisá la tarjeta.";return;}
      if(b.last4)f.last4.value=b.last4;
      f.close.value=b.closing||"";f.due.value=b.due||"";
      f.nextClose.value=b.nextClosing||"";
      if(b.closing||b.nextClosing||b.last4)f.close.closest("details").open=true;
      if(b.nextDue&&b.due){
        form.dataset.nextDue=b.nextDue;next.hidden=false;
        next.innerHTML=`<label class="switch"><input type="checkbox" name="acceptNext">Confirmar próximo vencimiento · ${formatDate(b.nextDue)}</label>`;
      }
      const currency=app.state.settings.currency;
      const separate=currency==="ARS"&&b.usd?("También hay USD "+(b.usd/100).toLocaleString("es-AR",{minimumFractionDigits:2})+". Se guardan solo pesos."):
        currency==="USD"&&b.ars?"Se guardan solo dólares.":b.foreign?"Revisá las monedas del resumen.":"";
      status.textContent=[pages>1?"Página "+page+" de "+pages:"",b.ambiguous?"Hay varios totales. Completá el importe a mano.":b.cents?"Revisá los datos antes de guardar.":"No pude confirmar el total. Completalo a mano.",separate].filter(Boolean).join(" · ");
      setAmount(f.total,b.cents?b.cents/100:"");
      const options=form.querySelector("[data-quota-review]");
      const qs=b.quotas.filter(q=>q.count>q.number);
      options.hidden=!qs.length;
      options.innerHTML="Agregar solo cuotas futuras que falten"+qs.map(q=>`<label class="switch"><input type="checkbox" data-quota="${esc(JSON.stringify(q))}">${q.count-q.number} × ${fmt(q.cents,app.state.settings)}</label>`).join("");
      return;
    }
    setAmount(f.amount,b.cents?b.cents/100:"");
    if(mode==="income"){
      f.description.value=clean(b.name);
      f.date.value=b.due||"";
      return;
    }
    const entries=app.state.settings.monthPlan?.entries||[];
    const matched=compatibleBills(entries,b.name,monthOf(b.due||todayISO()));
    if(matched.length===1)f.existing.value=matched[0].key;
    else f.existing.value="";
    f.provider.value=clean(b.name);
    f.mode.value=b.due?"exact":"unknown";switchDate(f.mode);f.date.value=b.due;
    f.status.value="pending";
    if(b.due)form.querySelector("[data-invoice-period]").textContent=month(b.due);
    paidField(form);
    if(matched.length===1)f.frequency.value=matched[0].ends?"once":isVariable(matched[0])?"variable":"fixed";
    billStatus(form);
    if(matched.length===1){
      const prev=previousBill(app.state,{month:monthOf(b.due||todayISO()),key:matched[0].key})||matched[0].cents;
      if(prev&&b.cents)status.textContent=fmt(prev,app.state.settings)+" → "+fmt(b.cents,app.state.settings)+" · "+check;
    }
  }catch(e){
    if(ok()){
      scans.delete(panel);
      panel.querySelector("[data-pages22]").hidden=true;
      status.textContent=e.name==="ReadError"?e.message:"No pude leerlo. Probá otra imagen o completá a mano.";
    }
  }finally{
    clearTimeout(timer);
    if(submit&&form.isConnected&&(!scans.has(panel)||scans.get(panel)===token))submit.disabled=false;
  }
}
function switchDate(el){
  const f=el.form.elements, i=el.dataset.datemode;
  for(const [name,mode] of [["day","approx"],["date","exact"]]){
    const field=f[name+i];field.disabled=field.hidden=el.value!==mode;field.required=!field.hidden;
  }
}
export function billStatus(form){
  if(!form)return;
  const f=form.elements;
  const opt=f.status.querySelector('[value="next"]');
  if(!opt)return;
  const disabled=!!f.existing.value||f.frequency.value==="once"||(!f.date.disabled&&!!f.date.value&&monthOf(f.date.value)!==monthOf(todayISO()));
  opt.hidden=opt.disabled=disabled;
  if(disabled&&f.status.value==="next")f.status.value="pending";
}
function paidField(form){
  const paid=form.elements.status.value==="paid";
  form.querySelector("[data-paid-date]").hidden=!paid;
  form.elements.paidOn.disabled=!paid;
}
export function onControlChange(app,el){
  if(el.name==="date"&&el.form?.dataset.form==="bill22"&&validDate(el.value)){
    el.form.querySelector("[data-invoice-period]").textContent=month(el.value);
  }
  if(el.name==="status"&&el.form?.dataset.form==="bill22"){paidField(el.form);return true;}
  const panel=el.closest?.("[data-read]");
  if(panel&&el.type==="file"){
    const file=el.files[0];el.value="";
    if(file)scan(app,panel,file);
    return true;
  }
  if(el.dataset.datemode!==undefined){switchDate(el);return true;}
  if(el.dataset.billSelect!==undefined){
    const f=el.form.elements,e=app.state.settings.monthPlan?.entries.find(x=>x.key===el.value);
    f.provider.value=e?.provider||e?.label||"";
    const period=app.ui.billSeed?.due?.slice(0,7)||app.ui.billPeriod||monthOf(todayISO()),plan=app.state.settings.monthPlan;
    const id=e?planKey(period,e.key):"";
    setAmount(f.amount,e?invoiceValue(plan,e,period,app.state.movements).cents/100:"");
    f.notify.checked=e?.remind!==false;
    f.frequency.value=e&&!e.ends?(isVariable(e)?"variable":"fixed"):app.ui.newMonthly?"variable":"once";
    f.date.value=plan?.dates?.[id]||app.ui.billSeed?.due||"";
    f.day.value=(plan?.estimatedDays?.[id]??e?.day)||"";
    f.mode.value=f.date.value?"exact":f.day.value?"approx":"unknown";switchDate(f.mode);
    return true;
  }
  if(el.name==="due"&&el.form?.dataset.form==="card22"&&el.defaultValue&&monthOf(el.value)!==monthOf(el.defaultValue)){
    const f=el.form.elements;
    if(f.close.value===f.close.defaultValue)f.close.value="";
    if(el.form.dataset.originalTotal===amountValue(f.total))setAmount(f.total,"");
  }
  return false;
}
export function onControlClick(app,btn){
  const action=btn.dataset.action,panel=btn.closest?.("[data-read]");
  if(action==="undo-statement"){
    const cards=app.state.settings.cards;
    const cycle=cards?.[btn.dataset.index]?.cycles?.[btn.dataset.period];
    if(cycle?.settled&&confirm("¿Volver a dejar el resumen pendiente?")){
      delete cycle.settled;app.updateSettings({cards},"Resumen pendiente");
    }
  }else if(action==="pick22"){
    const i=[...panel.querySelectorAll("[data-action=pick22]")].indexOf(btn);
    panel.querySelectorAll("input")[i].click();
  }else if(action==="prev22"||action==="next22"){
    const token=scans.get(panel);
    if(token)scan(app,panel,token.file,token.page+(action==="prev22"?-1:1));
  }else if(action==="agenda25"){
    app.ui.calList=btn.dataset.mode==="list";app.ui.calDay="";app.render();
  }else if(action==="cal-month"){
    app.ui.calDay="";app.ui.calOffset=Math.min(36,Math.max(-36,(app.ui.calOffset||0)+Number(btn.dataset.step)));app.render();
  }else if(action==="add-bill"||action==="seed-bill"){
    const f=btn.form?.elements;
    delete app.drafts?.bill;
    app.ui.billPeriod=btn.dataset.period||monthOf(todayISO());
    app.ui.newMonthly=btn.dataset.repeat==="yes";
    app.ui.billKey=btn.dataset.key||"";
    app.ui.billSeed=action==="seed-bill"?{name:f.description.value,cents:Math.round(Number(amountValue(f.amount))*100),due:btn.dataset.due}:null;
    if(btn.dataset.day)app.ui.billSeed={due:btn.dataset.day};
    if(app.ui.billSeed?.name){
      const matches=compatibleBills(app.state.settings.monthPlan?.entries||[],f.description.value,monthOf(btn.dataset.due||todayISO()));
      if(matches.length===1)app.ui.billKey=matches[0].key;
    }
    app.navigate("bill");
  }else if(action==="back22"){
    if(app.ui.guide){
      if(app.ui.guide.step>1){app.planRead(app.root.querySelector("[data-form=plan-guide]"));app.ui.guide.step--;}
      else app.ui.guide=null;
      app.render();
    }
    else if(history.state?.from){saveDraft(app);history.back();}
    else app.navigate("dashboard");
  }else if(action==="charge22"){
    const f=btn.form.elements;
    if(!f.amount.reportValidity()||!f.description.reportValidity())return true;
    const n=Math.round(Number(amountValue(f.amount))*100),label=clean(f.description.value);
    if(!label||n<=0||!Number.isSafeInteger(n))return true;
    if(!confirm("¿Agendar este cobro sin sumarlo al disponible?"))return true;
    app.ui.modal=null;
    app.updateSettings({receivables:{...app.state.settings.receivables,[crypto.randomUUID()]:{label,cents:n,date:f.date.value}}},"Agendado en Mis cobros");
  }else if(action==="key22"){
    const input=btn.form.elements.expression,k=btn.dataset.key;
    if(k==="expense"||k==="simulate"||k==="="){
      const result=btn.form.querySelector(".result-box strong").textContent.replace(/[^\d.,-]/g,"");
      const n=Number(result.replaceAll(".","").replace(",","."));
      if(!result||!Number.isFinite(n))return true;
      if(k==="=")input.value=result;
      else{
        if(n<=0)return true;
        if(k==="expense"){app.openModal("expense");app.root.querySelector("[data-fields]").open=true;}
        else app.navigate("simulate");
        const dest=app.root.querySelector(k==="expense"?"form[data-form=expense] [name=amount]":"[name=cash]");
        setAmount(dest,n);dest.dispatchEvent(new Event("input",{bubbles:true}));return true;
      }
    }else if(k==="C")input.value="";
    else if(k==="⌫")input.value=input.value.slice(0,-1);
    else if(input.value.length<100)input.value+=k;
    input.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:k==="⌫"?"deleteContentBackward":"insertText",data:k==="="?null:k}));
  }else return false;
  return true;
}
export function onControlSubmit(app,form){
  if(form.dataset.form==="bill22"){if(form.isConnected!==false)saveBill(app,form);}
  else if(form.dataset.form==="card22")saveCard(app,form);
  else if(form.dataset.form==="expense"&&form.elements.creditCard&&!form.querySelector(".credit22").disabled){
    const f=form.elements;
    if(!f.creditCard.value||!f.date.value||f.date.value>todayISO()||!f.firstMonth.value||f.first.value&&f.first.value<f.date.value){alert("Revisá la tarjeta y las fechas.");return true;}
    if(f.recurringEnabled.checked){alert("Elegí cuotas o gasto recurrente.");return true;}
    const values={card:f.creditCard.value,purchase:f.date.value,count:f.count.value,first:f.first.value,firstMonth:f.firstMonth.value,total:amountValue(f.amount),label:clean(f.description.value||f.category.value)};
    app.recordCardPurchase(values,true);
  }else return false;
  return true;
}
export function keepGoal(app){
  const {settings:s,movements}=app.state;
  const goal=savingsFor(movements,s);
  const log=protectionLog(s,goal,todayISO());
  if(Object.keys(log).length)s.protection={...s.protection,[s.currency]:log};
}


// The worker only needs reminder dates and generic service labels. No amounts,
// aliases, credentials, document text or customer details leave this page.
export const clearNotices=()=>navigator.serviceWorker?.controller?.postMessage({agenda22:null});
export function syncNotices(app){
  const worker=navigator.serviceWorker?.controller;
  const user=app.ui.cloudSession?.user.id;
  if(!worker||!user||localStorage.getItem("fd-device")!==user)return;
  const today=todayISO(),s=app.state.settings;
  const notices={};
  const safeName=name=>String(name).match(/\b(edenor|edesur|telecentro|metrogas|naturgy|aysa|internet|gas|luz|alquiler|expensas|agua|monotributo|celular|seguro|gimnasio|prepaga|electricidad)\b/i)?.[0]||"un servicio";
  for(const e of events(app.state,today,3)){
    if(!e.remind||!["card","bill"].includes(e.kind))continue;
    const subject=e.kind==="card"?"tu tarjeta":safeName(e.label);
    for(const n of [1,0]){
      const key=shift(e.date,-n);
      if(key<today)continue;
      (notices[key]||=[]).push({subject,approx:e.estimated,advance:n===1});
    }
  }
  // Una invitación mensual, nunca un vencimiento supuesto ni un aviso extra.
  const check=dateIn(today,Number(today.slice(-2))>1?1:0,1);
  if((s.cards||[]).some(c=>Object.keys(c.cycles||{}).length&&needsStatement(c,check)))
    (notices[check]||=[]).push({refresh:true});
  const f=app.margin(),a=f.protected;
  const alert=!a.full||f.pending||f.review?"":a.used?(a.percent<=50?"half":"used"):
    a.risk?"risk":f.free<=a.full/1000?"near":"";
  worker.postMessage({agenda22:{notices,alert,cycle:f.savings.from,asOf:today,quiet:!!localStorage.getItem("fd-quiet-"+user)}});
}

const draftForms=app=>[...app.root.querySelectorAll('form[data-form="bill22"], form[data-form="simulate"], form[data-form="card22"], form[data-form="plan"]')];
export function saveDraft(app){
  if(!app.root.querySelectorAll||app.ui.showAuth||app.ui.guide)return;
  const drafts=app.drafts||={};
  const list=draftForms(app).filter(f=>!f.dataset.scanned).map(f=>({
    form:f.dataset.form,idx:f.dataset.index,open:f.closest("details")?.open,
    fields:[...f.elements].filter(el=>el.name&&el.type!=="file"&&el.type!=="submit").map(el=>[el.name,el.value,el.checked])
  }));
  if(list.length)drafts[app.ui.view]=list;else delete drafts[app.ui.view];
}
export function restoreDraft(app){
  const draft=app.drafts?.[app.ui.view];
  if(!draft||app.ui.showAuth)return;
  delete app.drafts[app.ui.view];
  for(const f of draftForms(app)){
    const previous=draft.find(x=>f.dataset.form===x.form&&f.dataset.index===x.idx);
    if(!previous)continue;
    if(previous.open&&f.closest("details"))f.closest("details").open=true;
    for(const [key,value,checked] of previous.fields){
      const input=f.elements[key];
      if(!input)continue;
      input.value=value;
      if(input.type==="checkbox")input.checked=checked;
      if(input.dataset.datemode!==undefined)switchDate(input);
    }
    if(f.dataset.form==="bill22"){paidField(f);billStatus(f);}
    if(f.dataset.form==="card22"&&previous.open&&f.elements.close.value)f.elements.close.closest("details").open=true;
    if(f.elements.cash)app.quickPurchase(f);
  }
}
