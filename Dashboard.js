import { icon } from "./icons.js?v=15";
import { money, expensesByCategory, dailyExpenseEvolution } from "./calculations.js?v=15";
import { getPrediction } from "./prediction.js?v=15";
import { barList, lineChart } from "./charts.js?v=15";

import { toISODate, formatDate } from "./dateUtils.js?v=15";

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

export const Dashboard = ({ state, extraReserve=0, highlight="" }) => {
  const { movements, settings, metrics: m } = state;
  const p = getPrediction(movements, settings);
  const cash = n => money(n, settings.currency);
  const month = new Date().toLocaleDateString("es-AR", {month:"long", year:"numeric"});
  const reserve = settings.monthPlan?.currency === settings.currency
    ? (settings.salaryPlan?.income || 0) * (settings.monthPlan.rate || 0) / 10000 : 0;
  const available = m.balance - reserve - extraReserve;
  const limit = m.budget ? Math.min(available, m.budget - m.spentMonth) : available;
  const daily = Math.max(0, Math.floor((limit-p.recurringPendingTotal)/(p.remainingDays+1)));
  const closing = m.balance + (p.monthlyIncome-m.monthlyIncome) - (p.projected-p.accumulated);
  const used = m.budget ? Math.round(m.spentMonth / m.budget * 100) : 0;
  const categories = expensesByCategory(movements).map(item => ({
    ...item, name: String(item.name).replaceAll("&","&amp;").replaceAll("<","&lt;")
  }));
  const stat = (label, amount) => `<div><span>${label}</span><strong>${cash(amount)}</strong></div>`;
  if(!state.showReport){
    const recent=[...movements].sort((a,b)=>b.date.localeCompare(a.date)||String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,3);
    const waves=Array.from({length:25},(_,i)=>`<path d="M${45+i*5} -24 Q${220-i*2} ${14+i*2} ${226+i*4} ${-17+i*5} T420 ${35+i*4}"/>`).join("");
    const quick=(attr,name,label)=>`<button ${attr}><i>${icon(name)}</i>${label}</button>`;
    return `<div class="overview fd-home">
      <section class="balance fd-total">
        <svg viewBox="0 0 380 186" preserveAspectRatio="none" aria-hidden="true" class="fd-waves">${waves}</svg>
        <div class="fd-row"><span>Saldo total</span><button data-nav="month" aria-label="Ver mi mes">${month.split(" ")[0]} ›</button></div>
        <h1 style="--digits:${cash(m.balance).length}">${cash(m.balance)}</h1>
        <div class="fd-pair">${stat("Para gastar hoy",daily)}${stat("Cierre estimado",closing)}</div>
      </section>
      <div class="fd-shortcuts">
        ${quick('data-action="open-income"',"arrowDown","Ingreso")}
        ${quick('data-nav="simulate"',"target","¿Me alcanza?")}
        ${quick('data-nav="cards"',"wallet","Tarjetas")}
        ${quick('data-nav="month"',"chart","Mi mes")}
      </div>
      ${highlight?`<div class="fd-feature">${highlight}</div>`:""}
      <div class="fd-latest">
        <div class="fd-row"><h2>Últimos movimientos</h2><button data-action="show-all">Ver todos →</button></div>
        ${recent.map(m=>`<button class="fd-line ${m.type==="income"?"positive":""}" data-action="edit-movement" data-id="${safeText(m.id).replaceAll('"',"&quot;")}">
          <i>${icon(m.type==="income"?"arrowDown":"arrowUp")}</i>
          <span><b>${safeText(m.description||m.category||"Ingreso")}</b><small>${m.date===toISODate(new Date())?"Hoy":formatDate(m.date)}${m.paymentMethod?" · "+safeText(m.paymentMethod):""}</small></span>
          <strong>${m.type==="income"?"+":"−"}${cash(m.amount)}</strong>
        </button>`).join("")||`<button class="fd-first" data-nav="movements">${icon("upload")} Importar banco o tarjeta →</button>`}
      </div>
    </div>`;
  }
  return `<div class="overview fd-report">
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
