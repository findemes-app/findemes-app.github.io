import * as payCalendar from "./prediction.js?v=15";
import { icon } from "./icons.js?v=15";
import { money, expensesByCategory, dailyExpenseEvolution } from "./calculations.js?v=15";
import { getPrediction, monthlyPlan, installments } from "./prediction.js?v=15";
import { barList, lineChart } from "./charts.js?v=15";

import { toISODate, formatDate, parseLocalDate } from "./dateUtils.js?v=15";

const peso = cents => (cents / 100).toLocaleString("es-AR", {
  style:"currency", currency:"ARS", minimumFractionDigits:cents % 100 ? 2 : 0
});
const safeText = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");

// Solo egresos ya registrados. La alerta nunca modifica el saldo ni el ahorro.
export function smallPurchases(movements, settings, now=new Date()) {
  if (settings.currency !== "ARS") return null;
  const today=toISODate(now);
  const month=today.slice(0,7);
  const priorEnd=new Date(now.getFullYear(),now.getMonth(),0);
  const days=Math.min(priorEnd.getDate(),now.getDate());
  const previous=toISODate(priorEnd).slice(0,7);
  const excluded=new Set(["tarjeta","alquiler","servicios","gimnasio","impuestos","ahorro","inversiones","transferencia","transferencias"]);
  const groups=new Map();
  let total=0, count=0, prior=0, comparable=0;
  for(const item of movements) {
    const cents=Math.round(Number(item.amount)*100);
    if(item.type!=="expense" || !(cents>0 && cents<500000) || item.recurring?.enabled ||
       String(item.id).startsWith("cuota-") || item.paymentMethod==="Pago de tarjeta" ||
       !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || item.date>today) continue;
    const category=String(item.category || "Otros").trim();
    if(excluded.has(category.toLowerCase())) continue;
    const period=item.date.slice(0,7);
    const inWindow=Number(item.date.slice(-2))<=days;
    if(period===previous && inWindow) prior+=cents;
    if(period!==month) continue;
    if(inWindow) comparable+=cents;
    total+=cents;
    count++;
    if(!groups.has(category)) groups.set(category,{category,amount:0,items:[]});
    const group=groups.get(category);
    group.amount+=cents;
    group.items.push({date:item.date,description:item.description,cents});
  }
  const budget=Number(settings.monthlyBudget);
  const threshold=budget>0 ? Math.min(2500000,Math.ceil(budget*2)) : 2500000;
  if(count<5 || total<threshold) return null;
  return {count,total,days,prior,comparable,groups:[...groups.values()].sort((a,b)=>b.amount-a.amount)};
}

function smallPurchaseNotice(movements,settings) {
  const data=smallPurchases(movements,settings);
  if(!data) return "";
  const {total,count,days,prior,comparable,groups}=data;
  const delta=comparable-prior;
  return `<section class="fd-box outlook" id="small-spending">
    <div class="fd-row"><h2>Compras chicas</h2><b>Este mes</b></div>
    <div><strong style="font-size:1.65rem;letter-spacing:-.04em">${peso(total)}</strong>
      <p>En ${count} compras de menos de $5.000 cada una.</p></div>
    <div class="fd-row"><span>${safeText(groups[0].category)} · mayor gasto</span><b>${peso(groups[0].amount)}</b></div>
    <details><summary style="cursor:pointer;color:var(--primary);font-weight:700">¿En qué se fue?</summary>
      ${prior ? `<p style="margin:14px 0">Primeros ${days} días de cada mes: ${delta ? peso(Math.abs(delta))+(delta>0?" más":" menos"):"el mismo importe"} que el mes pasado, según tus registros.</p>` : ""}
      ${groups.map(group=>`<details style="padding:12px 0;border-bottom:1px solid var(--line)">
        <summary style="cursor:pointer">${safeText(group.category)} (${group.items.length}) · ${peso(group.amount)}</summary>
        ${group.items.sort((a,b)=>b.date.localeCompare(a.date)).map(item=>`<div class="fd-row" style="margin:10px 0">
          <span>${formatDate(item.date)} · ${safeText(item.description||group.category)}</span><b>${peso(item.cents)}</b></div>`).join("")}
      </details>`).join("")}
      
      <button data-nav="movements">Ver movimientos →</button>
    </details>
  </section>`;
}

// Proyección local. El sueldo esperado marca el límite del período, nunca suma saldo.
export function untilPayday(movements,settings,available,reference=new Date()){
  const today=toISODate(reference),month=today.slice(0,7);
  const dateAt=(offset,day)=>new Date(reference.getFullYear(),reference.getMonth()+offset,
    Math.min(day,new Date(reference.getFullYear(),reference.getMonth()+offset+1,0).getDate()),12);
  const index=iso=>Number(iso.slice(0,4))*12+Number(iso.slice(5,7));
  const days=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
  const cents=n=>Math.round(n*100);
  const recorded=movements.filter(m=>m.date<=today);
  const expenses=recorded.filter(m=>m.type==="expense");
  const salaries=recorded.filter(m=>m.type==="income"&&/\b(sueldo|salario|haberes|nomina|nómina)\b/i.test(m.description||"")).sort((a,b)=>b.date.localeCompare(a.date));
  const plan=monthlyPlan(movements,settings,reference);
  const pay=plan.find(e=>e.type==="income"&&e.day);
  let target,inferred=false;
  if(pay){
    const payment=pay.possible||movements.find(m=>m.id===pay.id||m.id===settings.monthPlan?.links?.[pay.id]);
    const paid=payment&&payment.date<=today;
    if(!paid&&pay.date<=today)return {pending:true};
    target=paid?payCalendar.salaryDate(pay,reference,1):pay.date;
  }else if(settings.paySchedule){
    const paid=salaries.some(m=>m.date.startsWith(month));
    target=payCalendar.salaryDate(settings.paySchedule,reference,paid?1:0);
    if(target<=today)return {pending:true,noPlan:true};
  }else{
    const last=salaries.slice(0,3);
    if(last.length<3||last.some((m,i)=>index(last[0].date)-index(m.date)!==i))return null;
    const dates=last.map(m=>Number(m.date.slice(-2))).sort((a,b)=>a-b);
    const offset=1+index(last[0].date)-index(today);
    if(offset<0||dates[2]-dates[0]>3)return null;
    target=toISODate(dateAt(offset,dates[1]));
    if(target<=today)return null;
    inferred=true;
  }
  const span=days(target,today);
  if(!(span>0&&span<=35))return null;
  const labels=new Set(),linked=new Set(Object.values(settings.monthPlan?.links||{}));
  const commitments=new Map();
  const add=(date,amount)=>{
    if(date>=target)return;
    const key=date<today?today:date;
    commitments.set(key,(commitments.get(key)||0)+amount);
  };
  const norm=v=>String(v||"").trim().toLowerCase();
  for(const row of [...plan,...(target.slice(0,7)!==month?monthlyPlan(movements,settings,dateAt(1,1)):[])]){
    if(row.type!=="expense")continue;
    labels.add(norm(row.label));
    if(row.possible)linked.add(row.possible.id);
    if(!row.done&&!row.possible)add(row.date,row.cents);
  }
  for(const r of installments(settings,movements))if(!r.paid)add(r.date,r.cents);
  for(const m of expenses){
    const freq=m.recurring?.frequency;
    if(!m.recurring?.enabled||m.recurring.paused||labels.has(norm(m.description))||labels.has(norm(m.category)))continue;
    for(let i=0;i<span;i++){
      const iso=new Date(Date.parse(today)+86400000*i).toISOString().slice(0,10);
      if(iso<=m.date)continue;
      if(freq==="daily"||freq==="weekly"&&days(iso,m.date)%7===0||
        freq==="monthly"&&iso===toISODate(dateAt(index(iso)-index(today),Number(m.date.slice(-2))))){
        const already=expenses.some(x=>x.id!==m.id&&x.date===iso&&norm(x.description)===norm(m.description)&&x.category===m.category);
        if(!already)add(iso,cents(m.amount));
      }
    }
  }
  // El saldo general incluye movimientos futuros. Deshacerlos y aplicar solo gastos hasta el cobro.
  let funds=cents(available);
  for(const m of movements)if(m.date>today){
    if(m.type==="income")funds-=cents(m.amount);
    else {funds+=cents(m.amount);add(m.date,cents(m.amount));}
  }
  const scheduled=[...commitments.values()].reduce((a,b)=>a+b,0);
  const free=funds-scheduled;
  const cap=Math.max(0,Math.floor(free/(100*span)));
  const sample=expenses.filter(m=>m.date<today&&days(today,m.date)<=30);
  const variable=sample.filter(m=>!m.recurring?.enabled&&!linked.has(m.id)&&
    !/^(plan-|cuota-)/.test(m.id)&&!labels.has(norm(m.description))&&
    !plan.some(e=>e.type==="expense"&&norm(e.label)===norm(m.category)&&e.cents===cents(m.amount)));
  const windowDays=variable.reduce((n,m)=>Math.max(n,days(today,m.date)),0);
  const enough=windowDays>=7&&new Set(variable.map(m=>m.date)).size>=4&&variable.some(m=>days(today,m.date)<=7);
  const pace=enough?Math.round(variable.reduce((v,m)=>v+cents(m.amount),0)/windowDays):0;
  let balance=funds,short=null;
  for(let i=0;i<span;i++){
    const date=new Date(Date.parse(today)+86400000*i).toISOString().slice(0,10);
    balance-=pace+(commitments.get(date)||0);
    if(balance<0&&!short)short=date;
  }
  return {target,inferred,span,cap,short,pace:pace/100,windowDays,scheduled:scheduled/100,
    gap:Math.max(0,-free/100),cut:Math.max(0,Math.ceil(pace/100-cap)),balance:balance/100};
}

function spendingHistory(movements,cash){
  const now=new Date();
  const totals=new Map();
  let months=0,total=0;
  for(let i=1;i<=3;i++){
    const month=toISODate(new Date(now.getFullYear(),now.getMonth()-i,1,12)).slice(0,7);
    const rows=movements.filter(m=>m.type==="expense"&&m.date.startsWith(month));
    if(new Set(rows.map(m=>m.date)).size<4)break;
    months++;
    for(const m of rows){
      total+=m.amount;
      const category=m.category||"Otros";
      totals.set(category,(totals.get(category)||0)+m.amount);
    }
  }
  if(months<2)return "";
  const [category,amount]=[...totals].sort((a,b)=>b[1]-a[1])[0];
  return `<section class="fd-box outlook"><h2>Tu gasto habitual</h2>
    <strong>${cash(total/months)} por mes</strong>
    <p>Promedio registrado en los últimos ${months} meses cerrados. Tu mayor gasto fue en ${safeText(category)} · ${cash(amount/months)} por mes.</p></section>`;
}

function payCard(f,cash,full){
  const day=iso=>parseLocalDate(iso).toLocaleDateString("es-AR",{day:"numeric",month:"short"});
  if(!f||f.pending)return full?`<section class="fd-box outlook"><h2>Hasta el próximo cobro</h2>
    <p>${f?.noPlan?"Registrá el sueldo de este mes cuando lo cobres.":f?.pending?"Confirmá si ya cobraste el sueldo de este mes.":"Indicá tu día de cobro para calcular cuánto te alcanza."}</p>
    <button data-action="${f?.noPlan?"open-income":f?.pending?"fixed-open":"plan-start"}">${f?.noPlan?"Registrar ingreso":f?.pending?"Revisar cobro":"Configurar mi plan"} →</button></section>`:"";
  const headline=f.short?`El ${day(f.short)} podría faltarte plata`:f.pace?`A este ritmo llegás al ${day(f.target)}`:`Cobro previsto el ${day(f.target)}`;
  const advice=f.gap?`Te faltan ${cash(Math.ceil(f.gap))} para cubrir lo reservado, incluso sin gastos extra.`:
    f.short?`Bajá unos ${cash(f.cut)} por día para llegar al ${day(f.target)}.`:
    `Margen hasta el cobro: ${cash(f.cap)} por día.`;
  if(!full)return `<button class="fd-invite" style="display:grid;text-align:left;justify-content:start;gap:5px" data-nav="month"><strong>${headline}</strong><span>${advice} →</span></button>`;
  return `<section class="fd-box outlook" id="payday"><h2>Hasta el próximo cobro</h2>
    <strong>${headline}</strong><p>${advice}</p>
    <details><summary>Cómo se calcula</summary>
    <p>${f.inferred?"Cobro estimado por los últimos tres sueldos":"Cobro según tu plan"} · ${day(f.target)}</p>
    <p>Pagos pendientes hasta entonces · ${cash(f.scheduled)}</p>
    <p>${f.pace?"Gasto variable diario de los últimos "+f.windowDays+" días · "+cash(f.pace):"Todavía faltan gastos registrados para estimar el ritmo."}</p>
    ${f.pace?`<p>Saldo libre estimado antes de cobrar · ${cash(f.balance)}</p>`:""}
    <button data-action="plan-start">Revisar mi plan →</button></details></section>`;
}

export const Dashboard = ({ state, extraReserve=0, highlight="" }) => {
  const { movements, settings, metrics: m } = state;
  const p = getPrediction(movements, settings);
  const cash = n => money(n, settings.currency);
  const month = new Date().toLocaleDateString("es-AR", {month:"long", year:"numeric"});
  const reserve = settings.monthPlan?.currency === settings.currency
    ? (settings.salaryPlan?.income || 0) * (settings.monthPlan.rate || 0) / 10000 : 0;
  const deposits=Object.entries(settings.pilotDeposits||{}).reduce((sum,[id,n])=>id.startsWith(settings.currency+"-")&&Number.isSafeInteger(n)&&n>0?sum+n:sum,0);
  const available = m.balance - reserve - Math.max(extraReserve,deposits/100);
  const forecast=untilPayday(movements,settings,available);
  if(!state.showReport&&forecast?.target&&!/fixed-open|data-action="push"/.test(highlight)){
    if(forecast.short||(!highlight&&forecast.pace))highlight=payCard(forecast,cash,false);
  }
  const limit = m.budget ? Math.min(available, m.budget - m.spentMonth) : available;
  const daily = Math.min(forecast?.cap??Infinity,Math.max(0, Math.floor((limit-p.recurringPendingTotal)/(p.remainingDays+1))));
  const closing = m.balance + (p.monthlyIncome-m.monthlyIncome) - (p.projected-p.accumulated);
  const used = m.budget ? Math.round(m.spentMonth / m.budget * 100) : 0;
  const categories = expensesByCategory(movements).map(item => ({
    ...item, name: String(item.name).replaceAll("&","&amp;").replaceAll("<","&lt;")
  }));
  const stat = (label, amount) => `<div><span>${label}</span><strong>${cash(amount)}</strong></div>`;
  if(!state.showReport){
    const recent=[...movements].sort((a,b)=>b.date.localeCompare(a.date)||String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,3);
    const waves=Array.from({length:14},(_,i)=>`<path d="M${45+i*5} -24 Q${220-i*2} ${14+i*2} ${226+i*4} ${-17+i*5} T420 ${35+i*4}"/>`).join("");
    const quick=(attr,name,label)=>`<button ${attr}><i>${icon(name)}</i>${label}</button>`;
    return `<div class="overview fd-home">
      <section class="balance fd-total">
        <svg viewBox="0 0 380 186" preserveAspectRatio="none" aria-hidden="true" class="fd-waves">${waves}</svg>
        <div class="fd-row"><span>Saldo total</span><button data-nav="month" aria-label="Ver mi mes">${month.split(" ")[0]} ›</button></div>
        <h1 style="--digits:${cash(m.balance).length}">${cash(m.balance)}</h1>
        <div class="fd-row" style="border-top:1px solid #ffffff38;padding-top:13px;gap:8px;flex-wrap:wrap"><span>Para gastar hoy</span><strong style="color:#d2ffad;font-size:1.2rem;letter-spacing:-.03em">${cash(daily)}</strong></div>
      </section>
      <div class="fd-shortcuts">
        ${quick('data-action="open-income"',"arrowDown","Ingreso")}
        ${quick('data-nav="simulate"',"target","¿Me alcanza?")}
        ${quick('data-nav="cards"',"wallet","Tarjetas")}
        ${quick('data-nav="month"',"chart","Mi mes")}
      </div>
      ${highlight?`<div class="fd-feature">${highlight}</div>`:""}
      <div class="fd-latest">
        <div class="fd-row"><h2>Movimientos</h2><button data-action="show-all">Ver todos ›</button></div>
        ${recent.map(m=>`<button class="fd-line ${m.type==="income"?"positive":""}" data-action="edit-movement" data-id="${safeText(m.id).replaceAll('"',"&quot;")}">
          <i>${icon(m.type==="income"?"arrowDown":"arrowUp")}</i>
          <span><b>${safeText(m.description||m.category||"Ingreso")}</b><small>${m.date===toISODate(new Date())?"Hoy":formatDate(m.date)}${m.paymentMethod?" · "+safeText(m.paymentMethod):""}</small></span>
          <strong>${m.type==="income"?"+":"−"}${cash(m.amount)}</strong>
        </button>`).join("")||`<button class="fd-first" data-nav="movements">${icon("upload")} Importar banco o tarjeta →</button>`}
      </div>
    </div>`;
  }
  return `<div class="overview fd-report">
      ${payCard(forecast,cash,true)}
      ${spendingHistory(movements,cash)}
      <section class="fd-box plan">
        <div class="fd-pair">${stat("Ingresos",m.monthlyIncome)}${stat("Gastos",m.spentMonth)}</div>
        <div class="fd-row"><h2>Presupuesto</h2><span>${month}</span></div>
        ${m.budget ? `
          <div class="fd-row"><b>${used}% usado</b><span>de ${cash(m.budget)}</span></div>
          <progress aria-label="Presupuesto usado" value="${Math.min(100,used)}" max="100"></progress>
          ${p.remainingDays ? `<div class="fd-pair">${stat("Para gastar hoy",daily)}${stat("Reservado",p.recurringPendingTotal)}</div>
          ` : "<p>Hoy cierra el mes.</p>"}
        ` : `<p>Sin presupuesto.</p>`}
        <button data-nav="budget">${icon("target")} ${m.budget ? "Editar" : "Definir"} presupuesto</button>
      </section>
      ${smallPurchaseNotice(movements,settings)}
      <section class="fd-box outlook">
        <div class="fd-row"><h2>Cierre estimado</h2><button data-nav="prediction">Ver proyección →</button></div>
        <strong>${cash(closing)}</strong>
        ${movements.length ? `<div class="fd-pair">${stat("Gasto previsto",p.projected)}${stat(p.projectedSavings < 0 ? "Déficit estimado" : "Ahorro estimado",Math.abs(p.projectedSavings))}</div>
        ${m.budget && p.difference < 0 ? `<p class="over">Al ritmo actual, superarías el presupuesto por ${cash(-p.difference)}.</p>` : ""}`
        : "<p>Sin movimientos.</p>"}
      </section>
      <section class="fd-box">
        <h2>Gastos por categoría</h2>
        ${barList(categories, settings.currency, "Todavía no registraste gastos este mes.")}
      </section>
      <section class="fd-box">
        <div class="fd-row"><h2>Gastos acumulados</h2><button data-nav="movements">Ver detalle →</button></div>
        ${m.spentMonth ? lineChart(dailyExpenseEvolution(movements),settings.currency) : ""}
        <div class="fd-pair">${stat("Hoy",m.spentToday)}${stat("Esta semana",m.spentWeek)}</div>
      </section>
      <section class="fd-box outlook">
        <div class="fd-row"><h2>Balance del mes</h2><button data-nav="history">Ver historial →</button></div>
        <div class="fd-pair">${stat("Ingresos menos gastos",m.monthDifference)}${stat("Saldo total",m.balance)}</div>
      </section>
    </div>`;
};
