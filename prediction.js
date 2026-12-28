import { toISODate, formatDate } from "./dateUtils.js?v=15";
import { daysInCurrentMonth, daysRemainingInMonth, parseLocalDate } from "./dateUtils.js?v=15";
import { currentMonthExpenses, currentMonthIncome, historicalDailyAverage, totalByType } from "./calculations.js?v=15";

export const countRemainingOccurrences = (movement, reference = new Date()) => {
  if (!movement.recurring?.enabled || movement.recurring?.paused || movement.type !== "expense") return 0;

  const anchor = parseLocalDate(movement.date);
  const monthEnd = new Date(reference.getFullYear(), reference.getMonth() + 1, 0);
  if (anchor > monthEnd) return 0;
  // La primera fecha cargada ya está incluida en el total del mes.
  const startDay = Math.max(reference.getDate(), anchor > reference ? anchor.getDate() : 0);
  let count = 0;

  if (movement.recurring.frequency === "daily") {
    return Math.max(monthEnd.getDate() - startDay, 0);
  }

  if (movement.recurring.frequency === "weekly") {
    for (let day = startDay + 1; day <= monthEnd.getDate(); day += 1) {
      const candidate = new Date(reference.getFullYear(), reference.getMonth(), day);
      if (candidate.getDay() === anchor.getDay()) count += 1;
    }
    return count;
  }

  if (movement.recurring.frequency === "monthly") {
    const targetDay = Math.min(anchor.getDate(), monthEnd.getDate());
    return targetDay > startDay ? 1 : 0;
  }

  return 0;
};

export const getPendingRecurringExpenses = (movements, reference = new Date()) =>
  movements
    .filter((item) => item.type === "expense" && item.recurring?.enabled && !item.recurring?.paused)
    .map((item) => ({
      ...item,
      occurrences: countRemainingOccurrences(item, reference),
      pendingAmount: countRemainingOccurrences(item, reference) * item.amount
    }))
    .filter((item) => item.occurrences > 0);

// Argentina. Cierres extraordinarios conocidos que pueden afectar el fin de mes.
// BCRA P51247: el asueto del 31/12/2026 es optativo para cada entidad.
const yearEndClosures = new Set(["2026-12-31"]);
function holyWeek(year){
  // Pascua gregoriana. Jueves y Viernes Santo pueden coincidir con el cierre de marzo.
  const a=year%19,b=Math.floor(year/100),c=year%100;
  const h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
  const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
  const n=h+l-7*Math.floor((a+11*h+22*l)/451)+114;
  return [3,2].map(offset=>toISODate(new Date(year,Math.floor(n/31)-1,n%31+1-offset,12)));
}
export function salaryDate(rule,reference=new Date(),offset=0){
  const d=new Date(reference.getFullYear(),reference.getMonth()+offset+1,0,12);
  if(!rule.lastBusinessDay){
    d.setDate(Math.min(d.getDate(),Math.max(1,Number(rule.day)||1)));
  }else{
    const holy=holyWeek(d.getFullYear());
    while([0,6].includes(d.getDay())||yearEndClosures.has(toISODate(d))||holy.includes(toISODate(d))){
      d.setDate(d.getDate()-1);
    }
  }
  return toISODate(d);
}

export function monthlyPlan(movements,settings,reference=new Date()) {
  const plan=settings.monthPlan;
  if(!plan || plan.currency!==settings.currency) return [];
  const month=toISODate(reference).slice(0,7);
  const last=daysInCurrentMonth(reference);
  const used=new Set();
  return plan.entries.map(entry=>{
    const id="plan-"+month+"-"+entry.key;
    const day=Math.min(last,entry.day||1);
    const date=entry.type==="income"?salaryDate(entry,reference):month+"-"+String(day).padStart(2,"0");
    const previous=movements.find(m=>m.id===id);
    const linked=plan.links?.[id];
    const existing=previous||movements.find(m=>m.id===linked && m.type===entry.type && m.date.startsWith(month));
    const possible=movements.filter(m=>!used.has(m.id)&&m.type===entry.type&&m.date.startsWith(month)&&
      !String(m.id).startsWith("plan-")&&!String(m.id).startsWith("cuota-") &&
      !Object.values(plan.links||{}).includes(m.id) &&
      (String(m.description||"").trim().toLowerCase()===entry.label.toLowerCase() ||
       (m.type==="income" && Math.round(m.amount*100)===entry.cents) ||
       (m.category===entry.label && Math.round(m.amount*100)===entry.cents)));
    const match=existing||possible[0];
    if(match) used.add(match.id);
    return {...entry,id,date,done:!!existing,possible:existing?null:possible[0],amount:entry.cents/100};
  });
}

export const getPrediction = (movements, settings, reference = new Date()) => {
  const expenses = currentMonthExpenses(movements, reference);
  const income = currentMonthIncome(movements, reference);
  const accumulated = totalByType(expenses, "expense");
  const planRows=monthlyPlan(movements,settings,reference);
  const pendingPlan=planRows.filter(r=>!r.done && !r.possible);
  const monthlyIncome = totalByType(income, "income")+pendingPlan.filter(e=>e.type==="income").reduce((n,e)=>n+e.amount,0);
  const elapsedDays = Math.max(reference.getDate(), 1);
  const remainingDays = daysRemainingInMonth(reference);
  const averageDaily = accumulated / elapsedDays;
  // Los gastos programados se cuentan por fecha, sin extrapolarlos a diario.
  const fixed = new Set(["Alquiler", "Servicios", "Impuestos", "Gimnasio", "Tarjeta"]);
  const variable = item => !String(item.id).startsWith("plan-") && !planRows.some(r=>r.possible?.id===item.id || settings.monthPlan.links?.[r.id]===item.id) && !String(item.id).startsWith("cuota-") && !item.recurring?.enabled && !fixed.has(item.category);
  const dailyVariable = totalByType(expenses.filter(item =>
    variable(item) && parseLocalDate(item.date) <= reference), "expense") / elapsedDays;
  const historyAverageDaily = historicalDailyAverage(movements.filter(variable), reference);
  const blendedDaily = historyAverageDaily > 0 ? dailyVariable * 0.65 + historyAverageDaily * 0.35 : dailyVariable;
  const pendingRecurring = getPendingRecurringExpenses(movements, reference);
  for(const entry of pendingPlan.filter(e=>e.type==="expense")){
    if(pendingRecurring.some(r=>r.recurring?.enabled && [r.description,r.category].includes(entry.label))) continue;
    pendingRecurring.push({description:String(entry.label).replaceAll("&","&amp;").replaceAll("<","&lt;"),occurrences:1,pendingAmount:entry.amount});
  }
  const month = toISODate(reference).slice(0,7);
  for (const row of installments(settings, movements)) {
    if (!row.paid && row.date.slice(0,7) <= month) pendingRecurring.push({
      description: "Tarjeta · cuota " + row.number + "/" + row.plan.count + " · " + formatDate(row.date),
      occurrences: 1, pendingAmount: row.cents / 100
    });
  }
  const recurringPendingTotal = pendingRecurring.reduce((sum, item) => sum + item.pendingAmount, 0);
  const projected = accumulated + blendedDaily * remainingDays + recurringPendingTotal;
  const budget = Number(settings.monthlyBudget || 0);
  const difference = budget ? budget - projected : 0;
  const availableNow = budget ? Math.max(budget - accumulated - recurringPendingTotal, 0) : 0;
  const recommendedDaily = remainingDays ? availableNow / remainingDays : availableNow;
  const usedRatio = budget ? projected / budget : 0;
  const risk = !budget || usedRatio < 0.7 ? "bajo" : usedRatio < 0.95 ? "medio" : "alto";
  const projectedSavings = monthlyIncome - projected;
  const savingsRate = monthlyIncome ? (projectedSavings / monthlyIncome) * 100 : 0;

  return {
    planRows, accumulated,
    monthlyIncome,
    averageDaily,
    historyAverageDaily,
    blendedDaily,
    remainingDays,
    daysInMonth: daysInCurrentMonth(reference),
    pendingRecurring,
    recurringPendingTotal,
    projected,
    projectedSavings,
    savingsRate,
    budget,
    difference,
    recommendedDaily,
    risk
  };
};

// El banco puede desplazar las fechas por feriados o por la acreditación de la compra.
const dayInMonth = (base, offset, day) => {
  const y = base.getFullYear(), m = base.getMonth() + offset;
  return new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
};

export function firstDue(date, card) {
  const purchase = parseLocalDate(date);
  const closing = dayInMonth(purchase, purchase.getDate() > card.close ? 1 : 0, card.close);
  const sameMonth = dayInMonth(closing, 0, card.due);
  return toISODate(sameMonth > closing ? sameMonth : dayInMonth(closing, 1, card.due));
}

export function installments(settings, movements) {
  const ids = new Set(movements.map(m => m.id));
  return (settings.plans || []).flatMap(plan => {
    if (!Number.isInteger(plan.count) || plan.count < 1 || plan.count > 120 ||
        !Number.isSafeInteger(plan.cents) || plan.cents < plan.count ||
        !/^\d{4}-\d{2}-\d{2}$/.test(plan.first)) return [];
    const first = parseLocalDate(plan.first);
    return Array.from({length:plan.count}, (_,i) => {
      const id = "cuota-" + plan.id + "-" + i;
      const cents = Math.floor(plan.cents / plan.count) + Number(i < plan.cents % plan.count);
      return { id, plan, number:i+1, cents, paid:ids.has(id) || !!plan.settled?.includes(i),
        date:toISODate(dayInMonth(first, i, i ? plan.day : first.getDate())) };
    });
  }).sort((a,b) => a.date.localeCompare(b.date));
}

// Importes en centavos. No acumula sobrantes de un mes al siguiente.
export function comparePurchase({movements, settings}, offer, reference = new Date()) {
  const {cash, financed, count, first, day, free} = offer;
  const current = toISODate(reference).slice(0,7);
  const p = getPrediction(movements, settings, reference);
  const balance = totalByType(movements,"income") - totalByType(movements,"expense");
  const remaining = balance - (offer.reserved || 0) - (p.projected - p.accumulated);
  const now = Math.round(100 * (p.budget ? Math.min(remaining,p.difference) : remaining));
  const pending = installments(settings, movements).filter(r=>!r.paid);
  const schedule = installments({plans:[{id:"preview",cents:financed,count,first,day}]}, []);
  if (!schedule.length || first < toISODate(reference)) throw new Error("Revisá las cuotas y el primer vencimiento.");
  const last = schedule.at(-1).date.slice(0,7);
  const months = [];
  for(let i=0;i<132;i++){
    const key=toISODate(dayInMonth(reference,i,1)).slice(0,7);
    const existing=pending.reduce((sum,r)=>sum+(r.date.slice(0,7)===key || (!i && r.date.slice(0,7)<key) ? r.cents : 0),0);
    // La proyección de este mes ya reserva los pagos pendientes y vencidos.
    const before=i ? free-existing : now;
    const payment=schedule.find(r=>r.date.startsWith(key));
    months.push({key,before,existing,payment,cash:before-(i?0:cash),credit:before-(payment?.cents||0)});
    if(key===last) return {months,extra:financed-cash};
  }
  throw new Error("El primer vencimiento debe estar dentro de los próximos 12 meses.");
}
