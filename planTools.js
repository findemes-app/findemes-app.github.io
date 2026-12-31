import {money} from "./calculations.js?v=21";
import {todayISO,formatDate} from "./dateUtils.js?v=15";
import {profileNames,savingsFor,receivables,sameService,centsOf} from "./finance.js?v=23";
import {amountValue} from "./amounts.js?v=1";
import {monthlyPlan} from "./prediction.js?v=23";

const esc=x=>String(x||"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const amountInput=(value="",hint="Importe")=>`<input type="number" name="amount" inputmode="decimal" min="0.01" max="99999999999" step="0.01" required placeholder="${hint}" value="${value||""}" aria-label="${hint}">`;
export function profiles(profile){
  return `<div class="fd-choices" role="group" aria-label="¿Cómo cobrás?"><strong>¿Cómo cobrás?</strong>
    ${Object.entries(profileNames).map(([key,name])=>`<button type="button" class="ghost-btn" data-action="choose-profile" data-profile="${key}" aria-pressed="${key===profile}">${name}</button>`).join("")}</div>`;
}
export function savingsPanel({settings:s,movements}){
  const f=savingsFor(movements,s);
  if(!f.rate&&!f.confirmed&&!f.deposits)return "";
  const fmt=n=>money(n/100,s.currency);
  return `<details class="fd-box fd-finance"><summary>Ahorro · ${fmt(f.confirmed)}${f.target?" de "+fmt(f.target):" separados"}</summary>
    <div class="form-stack">
      <div class="fd-row"><span>Meta · ${f.rate}% de lo cobrado</span><b>${fmt(f.target)}</b></div>
      <div class="fd-row"><span>Falta separar</span><b>${fmt(f.remaining)}</b></div>
      ${f.transferred?`<small>En movimientos de ahorro · ${fmt(f.transferred)}</small>`:""}
      <form data-form="separate" class="form-stack">
        <label>¿Cuánto separaste ahora?${amountInput(f.remaining/100)}</label>
        <button class="primary-btn" type="submit">Confirmar ahorro</button>
      </form>
      ${f.deposits?`<small>Separado acumulado en la app · ${fmt(f.deposits)}</small>`:""}
      <button class="ghost-btn" data-action="plan-start">Cambiar objetivo</button>
    </div></details>`;
}
export function collections({settings:s,movements}){
  const pending=receivables(movements,s),used=new Set([...Object.values(s.receivedFor||{}),...Object.values(s.monthPlan?.links||{})]);
  const fmt=n=>money(n/100,s.currency);
  const options=movements.filter(m=>m.type==="income"&&!used.has(m.id)&&m.date<=todayISO()&&!m.id.startsWith("plan-"));
  return `<div class="page-head"><h1>Mis cobros</h1><button class="ghost-btn small" data-nav="dashboard">Inicio</button></div>
    <section class="fd-box fd-finance"><div class="fd-row"><b>Por cobrar</b><strong>${fmt(pending.reduce((v,r)=>v+r.cents,0))}</strong></div>
      ${pending.map(r=>`<form class="form-stack fd-collection" data-form="collect" data-key="${esc(r.id)}">
        <div class="fd-row"><b>${esc(r.label)}</b><small>${r.date?formatDate(r.date):""}</small></div>
        ${amountInput(r.cents/100,"Importe cobrado")}
        <div class="fd-pair"><button class="primary-btn" type="submit">Ya cobré</button><button type="button" class="ghost-btn" data-action="omit-collection">Omitir</button></div>
        ${options.length?`<details><summary>Ya lo registré</summary><select name="record" aria-label="Vincular ingreso">${options.map(m=>`<option value="${esc(m.id)}">${esc(m.description)} · ${money(m.amount,s.currency)} · ${formatDate(m.date)}</option>`).join("")}</select>
        <button class="ghost-btn" type="button" data-action="link-collection">Vincular sin duplicar</button></details>`:""}
      </form>`).join("")}
      <details><summary>+ Agendar un cobro</summary>
        <form class="form-stack" data-form="receivable">
          <label>Cliente o trabajo<input name="label" required maxlength="70" placeholder="Ej. Diseño"></label>
          <label>Importe${amountInput()}</label>
          <label>Fecha prevista (opcional)<input name="date" type="date"></label>
          <button class="primary-btn" type="submit">Agendar</button>
        </form>
      </details>
      <button class="primary-btn" data-action="open-income">Registrar ingreso</button>
    </section>
    <div class="fd-profile"><button data-action="open-independent-mode">Simular trabajos o turnos</button>
    <button data-action="plan-start">Editar mi plan</button></div>`;
}

export function registerGoal(app,form){
  const s=app.state.settings, f=app.margin(), cents=centsOf(amountValue(form.elements.amount));
  if(!Number.isSafeInteger(cents)||cents<=0)return;
  if(cents>f.savings.remaining && !confirm("El importe supera lo que falta para tu meta. ¿Separar el excedente como ahorro extra?"))return;
  const key=s.currency+"-"+todayISO(),deposits={...s.pilotDeposits};
  const available=centsOf(f.recorded)-f.savings.deposits;
  if(cents>available)return alert("El importe supera tu saldo sin separar.");
  deposits[key]=(deposits[key]||0)+cents;
  app.updateSettings({pilotDeposits:deposits},"Ahorro actualizado");
}

export function collect(app,form,operation){
  const {settings:s,movements:ms}=app.state;
  const n=centsOf(amountValue(form.elements.amount));
  if(operation==="receivable"){
    const label=form.elements.label.value.trim().replace(/[<>"&]/g,"").trim();
    if(!label||!Number.isSafeInteger(n)||n<=0)return alert("Revisá el nombre y el importe.");
    return app.updateSettings({receivables:{...s.receivables,[crypto.randomUUID()]:{label,cents:n,date:form.elements.date.value}}},"Cobro agendado");
  }
  const row=receivables(ms,s).find(r=>r.id===form.dataset.key);
  if(!row)return app.render();
  let id;
  if(operation==="omit-collection"){
    if(!confirm("¿Quitar este pendiente sin sumar un ingreso?"))return;
    id=true;
  }else if(operation==="link-collection"){
    const m=ms.find(x=>x.type==="income"&&x.id===form.elements.record?.value);
    if(!m||m.id===row.source||Object.values(s.receivedFor||{}).includes(m.id))return alert("Elegí otro ingreso.");
    if(!confirm("¿Vincular este ingreso sin volver a sumarlo?"))return;
    id=m.id;
  }else{
    if(!Number.isSafeInteger(n)||n<=0)return;
    const same=ms.some(m=>m.type==="income"&&m.date.slice(0,7)===todayISO().slice(0,7)&&m.date<=todayISO()&&
      (centsOf(m.amount)===n||m.description===row.label));
    if(same&&!confirm("Hay un cobro parecido. Si ya lo cargaste, cancelá y usá «Ya lo registré». ¿Agregar otro?"))return;
    const time=new Date().toISOString();
    id=crypto.randomUUID();
    ms.unshift({id,type:"income",amount:n/100,description:row.label,date:todayISO(),category:"",paymentMethod:"",recurring:{enabled:false},createdAt:time,updatedAt:time});
  }
  app.updateSettings({receivedFor:{...s.receivedFor,[row.id]:id}},id===true?"Pendiente omitido":"Cobro registrado");
}

export function invoiceFor(state,id,n){
  const {movements,settings:s}=state;
  const row=monthlyPlan(movements,s).find(r=>r.id===id&&!r.done&&r.type==="expense");
  if(!row||!Number.isSafeInteger(n)||n<=0)return false;
  const plan=s.monthPlan;
  if(row.overdue){
    const old=plan.arrears.find(x=>x.id===id);
    old.cents=n;old.invoiced=true;
  }
  plan.invoices={...plan.invoices,[id]:n};
  return true;
}

// Offer a link while the user is reviewing the receipt. Reading a bill never pays it.
export function suggestBill(form,state){
  if(form.dataset.id)return;
  const rows=monthlyPlan(state.movements,state.settings).filter(r=>r.type==="expense"&&!r.done);
  const panel=form.querySelector("[data-bill]");
  if(!panel)return;
  const f=form.elements, desc=f.description.value, category=f.category.value;
  const matches=rows.filter(r=>sameService(r,{description:desc,category})||
    desc.trim().toLowerCase()===r.label.trim().toLowerCase());
  const amount=centsOf(amountValue(f.amount));
  const submit=form.querySelector("[type=submit]");
  const scanning=form.dataset.scanState==="review";
  const active=(matches.length>0||scanning&&rows.length>0&&["Servicios","Impuestos"].includes(category))&&amount>0&&!f.recurringEnabled.checked;
  if(!active){
    panel.hidden=true;
    panel.replaceChildren();
    return;
  }
  const candidates=[...matches,...rows.filter(r=>!matches.includes(r))];
  const key=matches.map(r=>r.id).join("|");
  if(panel.dataset.key!==key||!panel.children.length){
    panel.dataset.key=key;
    panel.innerHTML=`<label>¿A qué corresponde?<select name="bill">
      ${candidates.map(r=>`<option value="${esc(r.id)}">${esc(r.label)} · ${r.month} · ${r.amount?money(r.amount,state.settings.currency):"Sin estimar"}</option>`).join("")}
      <option value="">Es otro gasto</option></select></label>
      <button type="button" class="ghost-btn" data-action="invoice-only">Actualizar factura sin pagar</button>`;
    if(matches.length!==1||matches.some(r=>r.possible||r.overdue))panel.querySelector("select").value="";
  }
  panel.hidden=false;
  const linked=panel.querySelector("select").value;
  panel.querySelector("button").hidden=!linked;
  if(linked)submit.textContent="Registrar pago · "+money(amount/100,state.settings.currency);
}

