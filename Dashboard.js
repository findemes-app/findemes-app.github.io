import {reviewButton} from "./overview.js?v=25";
import {savingsBox,upcoming} from "./control.js?v=251";
import {profileOf,receivables} from "./finance.js?v=23";
import * as payCalendar from "./prediction.js?v=25";
import { icon } from "./icons.js?v=15";
import { money, expensesByCategory, dailyExpenseEvolution } from "./calculations.js?v=21";
import { getPrediction, monthlyPlan, installments } from "./prediction.js?v=25";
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

export const untilPayday=(...args)=>payCalendar.untilPayday(...args);
const cashWindow=(...args)=>payCalendar.cashWindow(...args);

function spendingHistory(movements,cash){
  const now=new Date();
  const totals=new Map();
  let months=0,total=0;
  for(let i=1;i<=3;i++){
    const month=toISODate(new Date(now.getFullYear(),now.getMonth()-i,1,12)).slice(0,7);
    const rows=movements.filter(m=>m.type==="expense"&&m.category!=="Ahorro"&&m.date.startsWith(month));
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

const shortDay=iso=>parseLocalDate(iso).toLocaleDateString("es-AR",{day:"numeric",month:"short"});

function payCard(f,cash,full){
  if(!f.target)return full?`<section class="fd-box outlook"><h2>Hasta el próximo cobro</h2>
    <p>${f.pending?"¿Ya cobraste este mes?":"Indicá cuándo cobrás para calcular tu margen."}</p>
    <button data-action="${f.noPlan?"open-income":f.pending?"fixed-open":"plan-start"}">${f.noPlan?"Registrar ingreso":f.pending?"Revisar cobro":"Configurar mi plan"} →</button></section>`:"";
  const day=shortDay(f.target);
  const title=f.review?"Falta revisar un pago":f.gap?f.gap<=f.reserve?"Disponible · "+cash(0):"Te faltan "+cash(f.gap-f.reserve):"Hasta el "+day+" · "+cash(f.cap)+" por día";
  const advice=f.review?"Revisá tus gastos fijos para calcular el margen.":f.gap?f.gap<=f.reserve?"Parte de tu reserva está comprometida.":"Para cubrir los pagos antes del "+day+".":
    f.short?"A este ritmo podría faltarte plata el "+shortDay(f.short)+". Bajá unos "+cash(f.cut)+" por día.":
    f.limited?"Tu presupuesto mensual limita el gasto de hoy.":f.pace?"A este ritmo llegás al "+day+".":"";
  if(!full)return `<button class="fd-invite" style="display:grid;text-align:left;justify-content:start;gap:5px" data-nav="month">${advice} →</button>`;
  return `<section class="fd-box outlook" id="payday"><h2>Hasta el próximo cobro</h2>
    <strong>${title}</strong>${advice?"<p>"+advice+"</p>":""}
    ${f.review?'<button data-action="fixed-open">Revisar pagos →</button>':""}
    <details><summary>Cómo se calcula</summary>
    <p>Saldo registrado · ${cash(f.recorded)}</p>
    ${f.reserve?"<p>Ahorro reservado · "+cash(f.reserve)+"</p>":""}
    <p>Pagos antes del ${day} · ${cash(f.scheduled)}</p>
    ${f.items.map(x=>`<div class="fd-row" style="font-size:.87rem;overflow-wrap:anywhere"><span>${safeText(x.label)}${x.date?" · "+shortDay(x.date):x.period?" · "+parseLocalDate(x.period+"-01").toLocaleDateString("es-AR",{month:"short"}):""}${x.estimated?" (estimado)":""}</span><b>${cash(x.amount)}</b></div>`).join("")}
    ${f.review?"":`<p>${cash(Math.max(f.free,0))} para ${f.span} ${f.span===1?"día":"días"}, contando hoy.</p>`}
    ${f.limited&&!f.review?"<p>Tope diario por presupuesto · "+cash(f.cap)+"</p>":""}
    ${f.inferred?"<p>Fecha estimada por los últimos tres sueldos.</p>":""}
    ${f.pace&&!f.review?"<p>Gasto diario observado · "+cash(f.pace)+"</p>":""}
    <button data-action="plan-start">Revisar mi plan →</button></details></section>`;
}

export const Dashboard = ({ state, extraReserve=0, highlight="" }) => {
  const { movements, settings, metrics: m } = state;
  const p = getPrediction(movements, settings);
  const cash = n => money(n, settings.currency);
  const month = new Date().toLocaleDateString("es-AR", {month:"long", year:"numeric"});
  const forecast=p.margin||cashWindow(movements,settings,m,new Date(),extraReserve);
  const daily=forecast.cap;
  const independent=profileOf(settings)==="independent";
  const flexible=profileOf(settings)!=="salary";
  const dueIncome=receivables(movements,settings);
  const outstanding=dueIncome.reduce((n,r)=>n+r.cents,0)/100;
  const needsCard=forecast.missingCards?.length>0;
  const activePay=p.planRows.find(e=>e.type==="income"&&!e.done);
  const action=activePay&&!activePay.possible?"salary-paid":"fixed-open";
  if(!state.showReport){
    if(state.checkSalary&&activePay&&!activePay.possible){
      highlight=`<strong>¿Ya cobraste este sueldo?</strong><div class="fd-pair"><button data-action="salary-paid">Sí, ya cobré</button><button data-action="salary-later">Todavía no</button></div>`;
    }else if(forecast.pending||forecast.review){
      const check=forecast.review||activePay?.possible;
      const task=check?"fixed-open":forecast.noPlan?"open-income":action;
      const note=forecast.unpriced?.length?"Falta estimar un gasto":forecast.unknown?.length?"Falta una fecha de vencimiento":check?"¿Ya registraste este pago?":forecast.noPlan?"Registrar mi sueldo":"¿Ya cobraste? · Confirmar sueldo";
      highlight=needsCard?`<button data-nav="cards" class="fd-invite">Completá el importe del resumen →</button>`:`<button data-action="${task}" class="fd-invite">${note} →</button>`;
    }else if(outstanding&&!/fixed-open/.test(highlight)){
      highlight=`<button class="fd-invite" data-nav="collections">Por cobrar · ${cash(outstanding)} →</button>`;
    }else if(forecast.target&&!/fixed-open|data-action="push"/.test(highlight)&&(forecast.short||(!highlight&&forecast.pace)))highlight=payCard(forecast,cash,false);
  }
  const net=forecast.free+Math.min(Math.max(0,-forecast.free),forecast.reserve);
  const amount=forecast.review||forecast.pending?forecast.recorded:net;
  const period=forecast.target?"hasta el "+shortDay(forecast.target):"hasta fin de mes";
  const unknown=forecast.review||forecast.pending;
  const label=unknown?"Saldo registrado":amount<0?"Faltante "+period:"Disponible "+period;
  const tag=forecast.limited?"Tope de hoy · Presupuesto":"Para gastar hoy";
  const today=toISODate(new Date());
  const previousBalance=movements.filter(x=>x.date.slice(0,7)<today.slice(0,7)).reduce((n,x)=>n+(x.type==="income"?1:-1)*x.amount,0);
  const transfers=movements.filter(x=>x.type==="expense"&&x.category==="Ahorro"&&x.date.startsWith(today.slice(0,7))).reduce((n,x)=>n+x.amount,0);
  const closing=previousBalance+p.projectedSavings-transfers;
  const used = m.budget ? Math.round(m.spentMonth / m.budget * 100) : 0;
  const categories = expensesByCategory(movements).map(item => ({
    ...item, name: String(item.name).replaceAll("&","&amp;").replaceAll("<","&lt;")
  }));
  const stat = (label, amount) => `<div><span>${label}</span><strong>${cash(amount)}</strong></div>`;
  if(!state.showReport){
    const recent=[...movements].sort((a,b)=>b.date.localeCompare(a.date)||String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,3);
    // Evolución real del saldo registrado en los últimos 14 días, sin proyecciones.
    const byDay=new Map();
    for(const m of movements){
      if(m.date>today)continue;
      byDay.set(m.date,(byDay.get(m.date)||0)+(m.type==="expense"?-1:1)*Math.round(m.amount*100));
    }
    const points=[];
    let balance=Math.round(forecast.recorded*100);
    for(let i=0;i<14;i++){
      const d=new Date();d.setDate(d.getDate()-i);
      points.unshift(balance);
      balance-=byDay.get(toISODate(d))||0;
    }
    const lo=Math.min(...points),hi=Math.max(...points);
    const path=points.map((v,i)=>`${i?"L":"M"}${i*24} ${hi===lo?18:Math.round(32-28*(v-lo)/(hi-lo))}`).join(" ");
    const graph=hi>lo&&new Set(points).size>=3?`<svg class="trend251" viewBox="0 0 312 40" preserveAspectRatio="none" role="img" aria-label="Saldo registrado · últimos 14 días">
      <title>Saldo registrado · últimos 14 días</title>
      <defs><linearGradient id="t251" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9ff9b1" stop-opacity=".24"/><stop offset="1" stop-color="#9ff9b1" stop-opacity=".01"/></linearGradient></defs>
      <path d="${path} L312 40H0Z" fill="url(#t251)"/><path d="${path}" stroke="#b0efb1" stroke-width="1.6" vector-effect="non-scaling-stroke" fill="none"/></svg>`:"";
    const greeting=new Date().getHours()<12?"Buen día":new Date().getHours()<20?"Buenas tardes":"Buenas noches";
    const quick=(attr,name,label)=>`<button ${attr}><i>${icon(name)}</i>${label}</button>`;
    return `<div class="overview fd-home">
      <div class="greet251"><b>${greeting}</b><span>${new Date().toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"short"})}</span></div>
      <section class="balance fd-total">

        <div class="fd-row"><span>${label}</span><button data-action="detail24">Ver detalle ›</button></div>
        <h1 style="--digits:${cash(Math.abs(amount)).length}">${cash(unknown?amount:Math.abs(amount)).replace(/(,\d\d)$/,'<small>$1</small>')}</h1>
        ${graph}
        <button ${needsCard?'data-nav="cards"':`data-action="${unknown?(forecast.noPlan?"open-income":"fixed-open"):"detail24"}"`} class="fd-row" style="border:0;border-radius:0;background:transparent;width:100%;color:white;border-top:1px solid #ffffff38;padding:13px 0 0;gap:8px;flex-wrap:wrap;text-align:left">
          <span>${unknown?"Disponible por confirmar":tag}</span><strong style="color:#d2ffad;font-size:1.15rem;letter-spacing:-.03em">${unknown?"Revisar":cash(daily)} ›</strong></button>
      </section>
      ${reviewButton(state,forecast)}
      ${savingsBox(state,forecast)}
      <div class="fd-shortcuts">
        ${quick('data-nav="simulate"',"calculator","¿Me alcanza?")}
        ${quick('data-nav="cards"',"wallet","Tarjetas")}
        ${quick('data-nav="radar"',"target","Beneficios")}
        ${flexible?quick('data-nav="collections"',"arrowDown","Mis cobros"):quick('data-nav="overview"',"chart","¿Cómo vengo?")}
      </div>
      ${upcoming(state,forecast.target)}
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
      ${independent?`<section class="fd-box outlook" id="payday"><h2>Hasta fin de mes</h2>
        <strong>${unknown?"Disponible por confirmar":cash(forecast.free)}</strong>
        <details><summary>Cómo se calcula</summary>
        <p>Saldo registrado · ${cash(forecast.recorded)}</p>
        <p>Pagos pendientes · ${cash(forecast.scheduled)}</p>
        <p>Ahorro reservado · ${cash(forecast.reserve)}</p></details>
        ${unknown?'<button data-action="fixed-open">Revisar pagos →</button>':""}</section>`:payCard(forecast,cash,true)}
      <details class="fd-box"><summary style="cursor:pointer;font-weight:700">Ver análisis del mes</summary>
      <div style="display:grid;gap:14px;margin-top:14px;min-width:0">
      ${spendingHistory(movements,cash)}
      <section class="fd-box plan">
        <div class="fd-pair">${stat("Ingresos",m.monthlyIncome)}${stat("Gastos",m.spentMonth)}</div>
        <div class="fd-row"><h2>Presupuesto</h2><span>${month}</span></div>
        ${m.budget ? `
          <div class="fd-row"><b>${used}% usado</b><span>de ${cash(m.budget)}</span></div>
          <progress aria-label="Presupuesto usado" value="${Math.min(100,used)}" max="100"></progress>
          ${p.remainingDays ? `<div class="fd-pair">${unknown?"<span>Margen por confirmar</span>":stat("Para gastar hoy",daily)}${stat("Reservado",p.recurringPendingTotal)}</div>
          ` : "<p>Hoy cierra el mes.</p>"}
        ` : `<p>Sin presupuesto.</p>`}
        <button data-nav="budget">${icon("target")} ${m.budget ? "Editar" : "Definir"} presupuesto</button>
      </section>
      ${smallPurchaseNotice(movements,settings)}
      <section class="fd-box outlook">
        <div class="fd-row"><h2>Cierre estimado</h2><button data-nav="prediction">Ver proyección →</button></div>
        <strong>${cash(closing)}</strong>
        ${movements.length ? `<div class="fd-pair">${stat("Gasto previsto",p.projected)}${stat(p.projectedSavings < 0 ? "Déficit estimado" : "Excedente estimado",Math.abs(p.projectedSavings))}</div>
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
        <div class="fd-pair">${stat("Ingresos menos gastos",m.monthDifference)}${stat("Saldo registrado",forecast.recorded)}</div>
      </section>
      </div></details>
    </div>`;
};
