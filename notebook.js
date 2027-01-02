import {todayISO,parseLocalDate,formatDate} from "./dateUtils.js?v=15";
import {dateIn,monthOf,validDate,needsStatement} from "./agenda.js?v=25";
import {book,applyPayment,detachPayment,optionsFor,serviceName,monthlyServices,previousBill,planKey} from "./payments.js?v=25";
import {money} from "./calculations.js?v=21";
import {centsOf,isVariable,profileOf,receivables} from "./finance.js?v=23";
import {icon} from "./icons.js?v=15";
import {amountValue,setAmount} from "./amounts.js?v=1";

const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const cash=(state,cents)=>money(cents/100,state.settings.currency);
const short=iso=>parseLocalDate(iso).toLocaleDateString("es-AR",{day:"numeric",month:"short"});
const monthName=period=>parseLocalDate(period+"-01").toLocaleDateString("es-AR",{month:"long",year:"numeric"});
const current=()=>monthOf(todayISO());
const periodOf=app=>app.ui.bookPeriod||current();
const periodTitle=p=>monthName(p).replace(" de "," ");
const attrs=(r,p)=>`data-id="${esc(r.id)}" data-period="${p}"`;
const keyAttrs=(r,p)=>`data-key="${esc(r.key)}" data-period="${r.month||p}"`;
const paymentTitle=r=>r.possible?"Revisar":r.kind==="empty"?"Cargar resumen":"Marcar pagado";
function caption(r){
  if(r.undated&&r.kind==="quota")return periodTitle(monthOf(r.date))+" · sin fecha";
  if(r.undated)return "Sin fecha"+(r.overdue?" · "+periodTitle(r.month):"");
  const today=todayISO();
  const prefix=r.estimated?"Estimado · ":r.date<today?"Venció el ":r.date===today?"Vence hoy · ":"Vence el ";
  return prefix+short(r.date);
}
export function pendingRow(state,r,p){
  const sub=[r.sub,r.applied?"Abonaste "+cash(state,r.applied):"",r.variable&&!r.invoiced&&r.cents&&!r.estimated?"Importe estimado":""].filter(Boolean).join(" · ");
  const canEdit=r.kind==="bill"||r.kind==="rec";
  return `<article class="pay23">
    <div class="pair23"><strong>${esc(r.label)}</strong><b>${r.cents?cash(state,r.cents):"Sin importe"}</b></div>
    ${sub?`<small>${esc(sub)}</small>`:""}
    <div class="pair23"><small class="${!r.undated&&r.date<todayISO()&&!r.estimated?"late23":""}">${caption(r)}</small>
    <button data-action="pay23" ${attrs(r,p)}>${paymentTitle(r)}</button></div>
    ${canEdit?`<details><summary aria-label="Opciones de ${esc(r.label)}">•••</summary>
      ${r.kind==="bill"?`<button data-action="add-bill" ${keyAttrs(r,p)}>Editar o importar factura</button>`:""}
      <button data-action="skip23" ${attrs(r,p)}>Omitir este vencimiento</button></details>`:""}
    </article>`;
}
export function paidRow(state,r,p){
  if(r.kind==="credit")return `<div class="pay23"><div class="pair23"><b>${esc(r.label)}</b><b>${cash(state,r.cents)}</b></div><small>${short(r.date)} · En ${esc(r.card)}</small><button data-nav="cards">Ver tarjeta</button></div>`;
  const other=r.kind==="bill"&&r.month!==p?r.month:r.kind==="card"&&r.id.slice(-7)!==p?r.id.slice(-7):"";
  return `<details class="pay23 done23"><summary><span>${icon("check")}${esc(r.label)}</span><b>${cash(state,r.cents)}</b>
    <small>Pagado el ${short(r.date)}${other?" · "+periodTitle(other):""}</small></summary>
    <small>${esc(r.movement.description||"Pago")} · ${formatDate(r.date)}</small>
    <button data-action="undo23" data-id="${esc(r.movement.id)}" data-period="${p}">${r.linked?"Desvincular movimiento":"Deshacer pago"}</button></details>`;
}
export function monthView(app){
  const state=app.state,p=periodOf(app),s=state.settings;
  const b=book(state,p),paid=app.ui.bookTab==="paid",now=current();
  const tab=(val,title,n,total)=>`<button data-action="tab23" data-tab="${val}" aria-pressed="${paid===(val==="paid")}">
    <span>${title} · ${n}</span><b>${cash(state,total)}</b></button>`;
  const currentMonth=p===now;
  const empty=paid?b.transfers.length?"Sin pagos directos":"Todavía no registraste pagos en este mes.":b.paid.length?"Todo al día":"Sin pagos pendientes";
  return `<div class="page-head"><h1>Mi mes</h1><button data-action="open-calendar23" data-period="${p}" class="ghost-btn small">Calendario</button></div>
    <section class="fd-box book23">
    <div class="pair23 month23"><button data-action="period23" data-step="-1" aria-label="Mes anterior">‹</button>
    <button data-action="period23" data-step="0" aria-label="Volver al mes actual">${periodTitle(p)}</button>
    <button data-action="period23" data-step="1" aria-label="Mes siguiente">›</button></div>
    <div class="tabs23">${tab("pending","Pendientes",b.pending.length,b.scheduled)}${tab("paid","Pagados",b.paid.length,b.spent)}</div>
    ${!paid&&currentMonth&&(s.cards||[]).some(c=>needsStatement(c,todayISO()))?'<button class="open24" data-nav="cards">Actualizar resumen de tarjeta ›</button>':""}
    ${(paid?b.paid.map(r=>paidRow(state,r,p)):b.pending.map(r=>pendingRow(state,r,p))).join("")||`<div class="blank23">${empty}</div>`}
    ${paid&&b.transfers.length?`<details class="more23"><summary>Con tarjeta · ${b.transfers.length}</summary>${b.transfers.map(r=>paidRow(state,r,p)).join("")}</details>`:""}
    ${!paid&&b.omitted.length?`<details class="more23"><summary>Omitidos · ${b.omitted.length}</summary>${b.omitted.map(r=>`<button data-action="restore23" ${attrs(r,p)}>Recuperar ${esc(r.label)} · ${short(r.date)}</button>`).join("")}</details>`:""}
    </section>
    ${p>=now?`<button class="primary-btn" data-action="add-bill" data-period="${p}">${icon("plus")} Agregar factura</button>`:""}
    ${currentMonth&&!paid?app.planSummary():""}
    <div class="fd-profile">
    <button data-nav="services">${icon("repeat")}Mis gastos mensuales</button>
    <button data-nav="cards">${icon("wallet")}Tarjetas y cuotas</button>
    ${profileOf(s)!=="salary"||receivables(state.movements,s).length?`<button data-nav="collections">${icon("arrowDown")}Mis cobros</button>`:""}
    <button data-nav="analysis">${icon("chart")}Ahorros y resumen del mes</button>
    </div>`;
}

export function servicesView(app){
  const state=app.state,now=current(),p=state.settings.monthPlan;
  const rows=monthlyServices(state,now);
  const old=state.movements.filter(m=>!Object.values(p?.links||{}).includes(m.id)&&m.recurring?.enabled&&m.recurring.frequency==="monthly"&&m.type==="expense");
  return `<div class="page-head"><h1>Mis gastos mensuales</h1></div>
    <section class="fd-box book23">
    ${rows.map(e=>{
      const period=e.starts>now?e.starts:now,id=planKey(period,e.key);
      const paid=state.settings.plans?.some(q=>q.billId===id)||p.links?.[id]||state.movements.some(m=>m.id===id)||p.ignored?.[id];
      const next=paid?monthOf(dateIn(period+"-01",1,1)):period;
      return `<details class="pay23 service23"><summary><strong>${esc(serviceName(e))}</strong><b>${e.cents?cash(state,e.cents):"Sin importe"}</b>
      <small>${isVariable(e)?"Variable":"Fijo"} · ${e.day?"Día "+e.day:"Sin fecha"}${e.starts>now?" · Desde "+periodTitle(e.starts):""}</small></summary>
      <button data-action="add-bill" data-key="${esc(e.key)}" data-period="${next}">${paid?"Cargar próxima factura":"Editar o importar factura"}</button>
      <button data-action="stop23" data-key="${esc(e.key)}">Dejar de repetir</button></details>`;
    }).join("")||(!old.length?'<div class="blank23">Agregá los gastos que se repiten cada mes.</div>':"")}
    ${old.map(m=>`<div class="pay23"><div class="pair23"><b>${esc(m.description||m.category)}</b><b>${cash(state,centsOf(m.amount))}</b></div>
      <button data-action="toggle-recurring" data-id="${esc(m.id)}">${m.recurring.paused?"Reanudar":"Pausar"} repetición</button></div>`).join("")}
    </section>
    <button class="primary-btn" data-action="add-bill" data-repeat="yes">+ Agregar gasto mensual</button>
    <button class="ghost-btn" data-nav="month">Ver pagos del mes</button>`;
}

export function paymentModal(app){
  const {period,id}=app.ui.payment,state=app.state;
  const r=book(state,period).pending.find(x=>x.id===id);
  const close=`<button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>`;
  if(!r)return `<div class="modal-shell"><div class="modal-card">El pago ya cambió. ${close}</div></div>`;
  const options=optionsFor(state,r),prev=r.kind==="bill"&&previousBill(state,r);
  const suggest=options.some(m=>m.id===r.possible?.id);
  const delta=prev&&r.invoiced&&r.cents!==prev?" · "+((r.cents/prev-1)*100).toLocaleString("es-AR",{maximumFractionDigits:1,signDisplay:"always"})+"%":"";
  const detail=prev?"Mes anterior · "+cash(state,prev)+delta:r.kind==="card"?"Saldo del resumen · "+cash(state,r.cents):"";
  return `<div class="modal-shell" role="dialog" aria-modal="true" aria-label="Registrar pago">
    <div class="modal-card compact-modal book23">
      <div class="modal-head"><div><span class="eyebrow">${caption(r)}</span><h2>${esc(r.label)}</h2></div>${close}</div>
      ${detail?`<small>${detail}</small>`:""}
      ${options.length?`<details class="more23" ${suggest?"open":""}><summary>${suggest?"Hay un gasto similar":"Ya lo cargué en Movimientos"}</summary>
       <form class="form-stack" data-form="link23" ${attrs(r,period)} data-expected="${r.cents}">
       <select name="link" aria-label="Gasto registrado" required>${options.map(m=>`<option value="${esc(m.id)}">${short(m.date)} · ${cash(state,centsOf(m.amount))} · ${esc(m.description||m.category)}</option>`).join("")}</select>
       <button class="primary-btn" type="submit">Vincular sin volver a descontar</button></form></details>`:""}
      <form class="form-stack" data-form="payment23" ${attrs(r,period)} data-expected="${r.cents}">
      <label>${r.kind==="card"?"Importe abonado (total o parcial)":"Importe pagado"}<input name="amount" type="number" step="0.01" inputmode="decimal" min="0.01" max="${r.kind==="card"?r.cents/100:99999999999}" required value="${r.cents?r.cents/100:""}" ${r.kind==="quota"?"readonly":""}></label>
      <label>Fecha de pago<input name="paidOn" required type="date" max="${todayISO()}" value="${todayISO()}"></label>
      <button type="submit" class="${suggest?"ghost-btn":"primary-btn"}">${suggest?"Registrar otro pago":"Registrar pago"}</button>
      </form>
    </div></div>`;
}

const difference=(p,q)=>12*(+p.slice(0,4)-q.slice(0,4))+(+p.slice(-2)-q.slice(-2));
export function click(app,button){
  const {action,id,period:p,step,day,key}=button.dataset,u=app.ui,state=app.state,s=state.settings;
  if(action==="period23"){
    const next=+step?monthOf(dateIn(periodOf(app)+"-01",+step,1)):current();
    if(Math.abs(difference(next,current()))<=36)u.bookPeriod=next;
    app.render();
  }else if(action==="tab23"){
    u.bookTab=button.dataset.tab;app.render();
  }else if(action==="paid23"){
    app.navigate("month");u.bookTab="paid";app.render();
  }else if(action==="open-calendar23"){
    app.navigate("calendar");
    u.calOffset=difference(p,current());u.calDay=day||"";app.render();
  }else if(action==="select23"){
    u.calDay=u.calDay===day?"":day;app.render();
    const legend=app.root.querySelector(".legend23");
    if(u.calDay&&legend&&legend.getBoundingClientRect().bottom>window.innerHeight-370)legend.scrollIntoView({block:"center"});
  }else if(action==="pay23"){
    const row=book(state,p).pending.find(x=>x.id===id);
    if(!row){app.render();return true;}
    if(row.kind==="empty"){
      app.navigate("cards");
      const i=s.cards.findIndex(c=>c.id===row.card);
      const f=app.root.querySelector('form[data-form="card22"][data-index="'+i+'"]');
      if(f){
        f.closest("details").open=true;
        const cycle=s.cards[i].cycles[monthOf(row.date)];
        f.elements.close.value=cycle.closing||"";f.elements.due.value=cycle.dueDate;
        setAmount(f.elements.total,"");f.scrollIntoView({block:"center"});
      }
    }else{
      u.payment={period:p,id};u.modal="payment";app.render();
    }
  }else if(action==="undo23"){
    const r=book(state,p).paid.find(x=>x.movement.id===id);
    if(!r||!confirm(r.linked?"¿Desvincular el pago? El gasto seguirá en Movimientos.":"¿Deshacer este pago de "+cash(state,r.cents)+" y borrar el movimiento que generó?"))return true;
    detachPayment(state,id,r.linked);app.updateSettings({},r.linked?"Pago desvinculado":"Pago deshecho");
  }else if(action==="stop23"){
    const e=s.monthPlan?.entries.find(x=>x.key===key&&x.type==="expense");
    if(!e||!confirm("¿Dejar de repetir "+serviceName(e)+"? Se conservan los pagos y el vencimiento actual."))return true;
    const end=current();
    const dated=Object.keys(s.monthPlan.invoices||{}).filter(k=>k.slice(13)===key&&k.slice(5,12)>end);
    if(dated.length||e.starts>end){
      const last=[end,e.starts||end,...dated.map(k=>k.slice(5,12))].sort().pop();
      if(!confirm("Hay facturas futuras. ¿Dejar de repetir después de "+periodTitle(last)+"?"))return true;
      e.ends=last;
      app.updateSettings({},"Se conserva la última factura");return true;
    }
    e.ends=end;app.updateSettings({},"Ya no se repite");
  }else if(action==="skip23"){
    const r=book(state,p).pending.find(x=>x.id===id);
    if(!r||!confirm("¿Omitir solo este vencimiento sin registrar un gasto?"))return true;
    if(r.kind==="bill")(s.monthPlan.ignored||={})[id]=true;
    else if(r.kind==="rec")(s.recurringResolved||={})[r.key]=true;
    app.updateSettings({},"Vencimiento omitido");
  }else if(action==="restore23"){
    if(id.startsWith("rec-pay-"))delete s.recurringResolved?.[id.slice(8)];
    else delete s.monthPlan?.ignored?.[id];
    app.updateSettings({},"Vencimiento recuperado");
  }else return false;
  return true;
}

export function submit(app,f){
  const {form,period,id,expected}=f.dataset,u=app.ui;
  if(f.isConnected===false||u.payment?.id!==id||u.modal!=="payment")return;
  const row=book(app.state,period).pending.find(x=>x.id===id);
  const link=form==="link23"?f.elements.link.value:"";
  const matched=link&&optionsFor(app.state,row).find(m=>m.id===link);
  if(form==="link23"&&!matched)return alert("Elegí un movimiento disponible.");
  const cents=matched?centsOf(matched.amount):centsOf(amountValue(f.elements.amount));
  const date=matched?matched.date:f.elements.paidOn.value;
  if(matched&&cents!==row.cents&&!confirm("El importe del movimiento es "+cash(app.state,cents)+". ¿Usar ese importe?"))return;
  if(!matched&&row?.possible&&!confirm("Ya hay un gasto similar en Movimientos. ¿Registrar otro pago?"))return;
  if(!validDate(date)||!applyPayment(app.state,{period,id,cents,date,link,expected:Number(expected)}))
    return alert("No pude registrar el pago. Revisá el saldo, el importe y la fecha.");
  const partial=row.kind==="card"&&cents<row.cents;
  u.modal=null;u.payment=null;
  app.updateSettings({},partial?"Quedan "+cash(app.state,row.cents-cents):"Pago registrado · "+short(date));
}
