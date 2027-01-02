import {confirmedPayment,dueForPurchase,matchStatements,reserveHistory,protection} from "./agenda.js?v=25";
import { toISODate, formatDate } from "./dateUtils.js?v=15";
import { daysInCurrentMonth, daysRemainingInMonth, parseLocalDate } from "./dateUtils.js?v=15";
import { getDashboardMetrics, currentMonthExpenses, currentMonthIncome, historicalDailyAverage, totalByType } from "./calculations.js?v=21";

import {profileOf, invoiceValue, isVariable, serviceKey, sameService, savingsFor} from "./finance.js?v=23";

// No reconstruir deudas anteriores a la incorporación del seguimiento.
const trackingStart="2026-12-29";
const normRecurring=v=>String(v||"").trim().replace(/\s+/g," ").toLowerCase();
const recurringText=v=>String(v||"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
export function recurringLedger(movements,settings,reference=new Date(),end=toISODate(reference)){
  const today=toISODate(reference);
  const start=today<trackingStart?today:trackingStart;
  const plan=settings.monthPlan?.currency===settings.currency?settings.monthPlan:null;
  const labels=new Set((plan?.entries||[]).filter(r=>r.type==="expense"&&(!r.ends||r.ends>=today.slice(0,7))).flatMap(r=>[r.provider,r.label].filter(Boolean).map(normRecurring)));
  const services=new Set([...labels].map(serviceKey).filter(Boolean));
  const cardLinks=Object.values(settings.cardPayments||{}).flat();
  const matched=new Set([...Object.values(settings.recurringResolved||{}),...cardLinks]);
  const resolved=settings.recurringResolved||{};
  const used=new Set([...Object.values(plan?.links||{}),...cardLinks]);
  const expenses=movements.filter(m=>m.type==="expense");
  if(!expenses.some(m=>m.recurring?.enabled&&!m.recurring.paused))return {pending:[],used,cleared:[],available:[]};
  const payments=expenses.filter(m=>!m.recurring?.enabled&&!/^(plan-|cuota-|resumen-|rec-pay-)/.test(m.id)&&!used.has(m.id));
  const byId=new Map(expenses.map(m=>[m.id,m]));
  const dates=new Map();
  for(const payment of payments){
    if(!dates.has(payment.date))dates.set(payment.date,[]);
    dates.get(payment.date).push(payment);
  }
  const rows=[];
  for(const m of expenses){
    const rec=m.recurring;
    if(!rec?.enabled||rec.paused||m.date>=end)continue;
    const name=normRecurring(m.description),category=normRecurring(m.category);
    if(used.has(m.id))continue;
    if(rec.frequency==="monthly"&&(labels.has(name)||services.has(serviceKey(name))||(!name&&labels.has(category))||
      plan?.entries.some(e=>e.type==="expense"&&normRecurring(e.label)===category&&e.cents===Math.round(m.amount*100))))continue;
    const from=[start,settings.recurringSince?.[m.id]||"",m.date].sort().pop();
    const day=Number(m.date.slice(-2));
    for(let d=parseLocalDate(from);toISODate(d)<=end;d.setDate(d.getDate()+1)){
      const date=toISODate(d);
      if(date<=m.date)continue;
      const due=rec.frequency==="monthly"?d.getDate()===Math.min(day,daysInCurrentMonth(d)):
        rec.frequency==="weekly"?(Date.parse(date)-Date.parse(m.date))%604800000===0:rec.frequency==="daily";
      if(!due)continue;
      const key=m.id+"@"+date;
      rows.push({key,date,source:m,label:m.description||m.category||"Gasto",amount:m.amount});
    }
  }
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
  const latest=new Map(),cleared=[];
  const pending=rows.filter(r=>{
    const actual=byId.get(resolved[r.key])||byId.get("rec-pay-"+r.key);
    if(actual&&actual.date<=today&&r.source.recurring.frequency==="monthly")latest.set(r.source.id,actual.amount);
    if(latest.has(r.source.id))r.amount=latest.get(r.source.id);
    const paid=resolved[r.key];
    if(paid===true)return false;
    if(byId.has("rec-pay-"+r.key)){cleared.push({...r,payment:actual});return false;}
    if(paid&&byId.has(paid)&&!used.has(paid)){used.add(paid);cleared.push({...r,payment:actual});return false;}
    return true;
  }).filter(r=>{
    const m=r.source;
    const match=dates.get(r.date)?.find(x=>!used.has(x.id)&&!matched.has(x.id)&&x.amount===r.amount&&
      normRecurring(x.description)===normRecurring(m.description)&&normRecurring(x.category)===normRecurring(m.category));
    if(!match||settings.recurringRejected?.[r.key]?.includes(match.id))return true;
    cleared.push({...r,payment:match,automatic:true});
    used.add(match.id);return false;
  });
  return {pending,used,cleared,available:payments.filter(m=>!used.has(m.id))};
}
export function getPendingRecurringExpenses(movements,reference=new Date(),settings={}){
  const end=toISODate(new Date(reference.getFullYear(),reference.getMonth()+1,0,12));
  return groupRecurring(recurringLedger(movements,settings,reference,end).pending);
}
function groupRecurring(rows){
  const groups=new Map();
  for(const row of rows){
    const m=row.source;
    if(!groups.has(m.id))groups.set(m.id,{...m,description:recurringText(row.label),occurrences:0,pendingAmount:0});
    const g=groups.get(m.id);
    g.occurrences++;
    g.pendingAmount=Math.round((g.pendingAmount+row.amount)*100)/100;
  }
  return [...groups.values()];
}
export const countRemainingOccurrences=(m,ref=new Date())=>getPendingRecurringExpenses([m],ref)[0]?.occurrences||0;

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

// La fecha de orden no es un vencimiento. Nunca imputar el día 1 a un fijo sin día.
export function monthlyPlan(movements,settings,reference=new Date()){
  const plan=settings.monthPlan;
  if(!plan||plan.currency!==settings.currency)return [];
  const month=toISODate(reference).slice(0,7);
  const last=daysInCurrentMonth(reference);
  const linked=new Set([...Object.values(plan.links||{}),...Object.values(settings.cardPayments||{}).flat()]);
  const norm=v=>String(v||"").trim().toLowerCase().replace(/\s+/g," ");
  const rows=plan.entries.filter(e=>(!e.starts||e.starts<=month)&&(!e.ends||e.ends>=month)).filter(e=>e.type!=="income"||profileOf(settings)!=="independent").map(entry=>{
    const id="plan-"+month+"-"+entry.key;
    const scheduledDay=plan.estimatedDays?.[id]??entry.day;
    const day=Math.min(last,scheduledDay||last);
    const date=entry.type==="income"?salaryDate(entry,reference):month+"-"+String(day).padStart(2,"0");
    const extra=entry.type==="expense"?{variable:isVariable(entry),...invoiceValue(plan,entry,month,movements)}:{};
    const exact=plan.dates?.[id];
    return {...entry,...extra,id,date:exact||date,day:exact?Number(exact.slice(-2)):scheduledDay,exact:!!exact,month};
  });
  if(month===plan.trackedMonth)rows.push(...(plan.arrears||[]));
  const used=new Set();
  // Dar prioridad a las coincidencias por concepto, antes que a las de importe.
  const result=rows.map(row=>{
    const recorded=movements.find(m=>m.type===row.type&&(m.id===row.id||m.id===plan.links?.[row.id]));
    const done=!!recorded||!!plan.ignored?.[row.id]||!!settings.plans?.some(p=>p.billId===row.id);
    const options=done?[]:movements.filter(m=>m.type===row.type&&m.category!=="Ahorro"&&!linked.has(m.id)&&
      !Object.values(settings.recurringResolved||{}).includes(m.id)&&
      !/^(plan-|cuota-|resumen-|rec-pay-)/.test(m.id)&&(m.date.startsWith(row.month)||row.overdue&&m.date.startsWith(month))&&!plan.rejected?.[row.id]?.includes(m.id));
    return {...row,done,amount:row.cents/100,options,possible:null};
  });
  for(const exact of [true,false])for(const row of result){
    if(row.done||row.possible)continue;
    const matches=row.options.filter(m=>{
      const same=Math.round(m.amount*100)===row.cents;
      const named=norm(m.description)===norm(row.label)||norm(m.category)===norm(row.label);
      const service=row.type==="expense"&&sameService(row,m);
      return !used.has(m.id)&&(exact?same&&named:service||norm(m.description)===norm(row.label)||
        (same&&!row.variable&&row.type!=="income")||row.type==="income"&&/\b(sueldo|salario|haberes|n[oó]mina)\b/i.test(m.description));
    });
    if(matches.length){
      row.possible=matches[0];
      row.uncertain=!exact||matches.length>1;
      used.add(row.possible.id);
    }
  }
  return result;
}

// Solo generar pendientes desde el mes en que empezó el seguimiento.
// Conservar sus importes originales aunque el usuario edite el plan siguiente.
export function rollPlan(movements,settings,reference=new Date()){
  const plan=settings.monthPlan,month=toISODate(reference).slice(0,7);
  if(!plan||plan.currency!==settings.currency||plan.trackedMonth===month)return null;
  const from=plan.trackedMonth;
  if(!from||!/^\d{4}-\d{2}$/.test(from))return {...plan,trackedMonth:month,arrears:[]};
  if(from>month)return null;
  const arrears=[], past={...plan.past};
  const d=parseLocalDate(from+"-01");
  for(let i=0;i<120&&toISODate(d).slice(0,7)<month;i++,d.setMonth(d.getMonth()+1)){
    for(const row of monthlyPlan(movements,settings,d)){
      if(row.type!=="expense")continue;
      const {label,id,cents,date,key,day,month:period,timing,variable,invoiced}=row;
      const snapshot={label,id,cents,date,key,day,provider:row.provider,remind:row.remind,exact:row.exact,month:period,type:"expense",timing,variable,invoiced,overdue:true};
      if(!row.done)arrears.push(snapshot);
      else if(!plan.ignored?.[id])past[id]=snapshot;
    }
  }
  return {...plan,trackedMonth:month,arrears,past};
}

export const getPrediction = (movements, settings, reference = new Date(), baseOnly=false) => {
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
  const end=toISODate(new Date(reference.getFullYear(),reference.getMonth()+1,0,12));
  const ledger=recurringLedger(movements,settings,reference,end);
  const variable = item => item.category!=="Ahorro" && !ledger.used.has(item.id) && !String(item.id).startsWith("plan-") && !String(item.id).startsWith("rec-pay-") && !planRows.some(r=>r.possible?.id===item.id || settings.monthPlan.links?.[r.id]===item.id) && !String(item.id).startsWith("cuota-") && !item.recurring?.enabled && !fixed.has(item.category);
  const dailyVariable = totalByType(expenses.filter(item =>
    variable(item) && parseLocalDate(item.date) <= reference), "expense") / elapsedDays;
  const historyAverageDaily = historicalDailyAverage(movements.filter(variable), reference);
  const blendedDaily = historyAverageDaily > 0 ? dailyVariable * 0.65 + historyAverageDaily * 0.35 : dailyVariable;
  const pendingRecurring = groupRecurring(ledger.pending);
  // Misma lista y mismos importes que la proyección, también sin fecha de cobro.
  const monthItems=ledger.pending.map(r=>({date:r.date,amount:r.amount,label:r.label,estimated:true}));
  for(const entry of pendingPlan.filter(e=>e.type==="expense")){

    monthItems.push({id:entry.id,label:entry.provider||entry.label,amount:entry.amount,date:entry.day?entry.date:null,
      period:entry.month,estimated:!entry.exact||entry.variable&&!entry.invoiced});
    pendingRecurring.push({description:String(entry.provider||entry.label).replaceAll("&","&amp;").replaceAll("<","&lt;"),occurrences:1,pendingAmount:entry.amount});
  }
  const month = toISODate(reference).slice(0,7);
  for (const row of installments(settings, movements)) {
    if(row.paid||row.date.slice(0,7)>month)continue;
    monthItems.push({date:isEstimate(row,settings)?null:row.date,period:month,amount:row.cents/100,label:cardLabel(row),estimated:isEstimate(row,settings)});
    pendingRecurring.push({
      description: (row.statement?"Resumen de tarjeta":"Tarjeta · cuota " + row.number + "/" + row.plan.count) + " · " + (isEstimate(row,settings)?"sin fecha":formatDate(row.date)),
      occurrences: 1, pendingAmount: row.cents / 100
    });
  }
  const recurringPendingTotal = pendingRecurring.reduce((sum, item) => sum + Math.round(item.pendingAmount*100), 0)/100;
  const projected = accumulated + blendedDaily * remainingDays + recurringPendingTotal;
  const budget = Number(settings.monthlyBudget || 0);
  const difference = budget ? budget - projected : 0;
  const availableNow = budget ? Math.max(budget - accumulated - recurringPendingTotal, 0) : 0;
  const budgetCap = Math.floor(availableNow / (remainingDays+1));
  const margin = baseOnly?null:cashWindow(movements,settings,getDashboardMetrics(movements,settings,reference),reference,0,
    {planRows,monthItems,remainingDays,recurringPendingTotal,blendedDaily,budget,availableNow,recommendedDaily:budgetCap});
  const recommendedDaily=baseOnly?budgetCap:margin.review||margin.pending?null:margin.cap;
  const usedRatio = budget ? projected / budget : 0;
  const risk = !budget || usedRatio < 0.7 ? "bajo" : usedRatio < 0.95 ? "medio" : "alto";
  const projectedSavings = monthlyIncome - projected;
  const savingsRate = monthlyIncome ? (projectedSavings / monthlyIncome) * 100 : 0;

  return {
    planRows, monthItems, accumulated, availableNow,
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
    margin,recommendedDaily,
    risk
  };
};

// El banco puede desplazar las fechas por feriados o por la acreditación de la compra.
const dayInMonth = (base, offset, day) => {
  const y = base.getFullYear(), m = base.getMonth() + offset;
  return new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
};

export function firstDue(date, card) {
  return dueForPurchase(date,card);
}

export function installments(settings, movements) {
  const ids = new Set(movements.map(m => m.id));
  const rows=(settings.plans || []).flatMap(plan => {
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
  });
  return matchStatements(rows,settings,movements);
}

// Importes en centavos. No acumula sobrantes de un mes al siguiente.
export function comparePurchase({movements, settings}, offer, reference = new Date()) {
  const {cash, financed, count, first, day, free} = offer;
  const current = toISODate(reference).slice(0,7);
  const p = getPrediction(movements, settings, reference);
  const balance = totalByType(movements,"income") - totalByType(movements,"expense");
  const remaining = balance - (offer.reserved || 0) - (p.projected - p.accumulated);
  const now = offer.cashWindow ?? Math.round(100 * (p.budget ? Math.min(remaining,p.difference) : remaining));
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
    const immediate=offer.target?schedule.filter(r=>r.date<offer.target).reduce((n,r)=>n+r.cents,0):0;
    const credit=before-(payment?.cents||0);
    months.push({key,before,existing,payment,cash:before-(i?0:cash),credit:i?credit:Math.min(credit,before-immediate)});
    if(key===last) return {months,extra:financed-cash};
  }
  throw new Error("El primer vencimiento debe estar dentro de los próximos 12 meses.");
}

const cardLabel=r=>r.statement?"Resumen · "+r.plan.label:r.plan.label+" · "+r.number+"/"+r.plan.count;
const isEstimate=(row,s)=>!confirmedPayment(row,s);

// Proyección local. El sueldo esperado marca el límite del período, nunca suma saldo.
export function untilPayday(movements,settings,available,reference=new Date()){
  if(profileOf(settings)==="independent")return null;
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
    target=paid?salaryDate(pay,reference,1):pay.date;
  }else if(settings.paySchedule){
    const paid=salaries.some(m=>m.date.startsWith(month));
    target=salaryDate(settings.paySchedule,reference,paid?1:0);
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
  if(!(span>0&&span<=62))return null;
  const labels=new Set(),linked=new Set([...Object.values(settings.monthPlan?.links||{}),...Object.values(settings.cardPayments||{}).flat()]);
  const commitments=new Map(),items=[],unknown=new Map();
  const add=(date,amount,label="Pago previsto",dated=true,estimated=false,period=date.slice(0,7),id="")=>{
    if(date>=target)return;
    items.push({id,label,amount:amount/100,date:dated?date:null,estimated,period});
    const key=date<today?today:date;
    commitments.set(key,(commitments.get(key)||0)+amount);
  };
  const norm=v=>String(v||"").trim().toLowerCase();
  for(const row of [...plan,...(target.slice(0,7)!==month?monthlyPlan(movements,settings,dateAt(1,1)):[])]){
    if(row.type!=="expense")continue;
    labels.add(norm(row.label));
    if(row.possible)linked.add(row.possible.id);
    if(row.done||row.possible)continue;
    if(!row.cents && (row.date<target||(!row.day&&row.timing!=="after"))){unknown.set(row.key,row.label);continue;}
    const period=row.date.slice(0,7);
    if(!row.day&&period===target.slice(0,7)){
      if(!row.timing){
        if(!row.overdue&&row.month===month)add(today,row.cents,row.provider||row.label,false,true,row.month,row.id);
        continue;
      }
      if(row.timing==="after")continue;
      add(today,row.cents,row.provider||row.label,false,true,row.month,row.id);
    }else add(row.date,row.cents,row.provider||row.label,!!row.day,!row.exact||row.variable&&!row.invoiced,row.month,row.id);
  }
  for(const r of installments(settings,movements))if(!r.paid)add(isEstimate(r,settings)?r.date.slice(0,7)+"-01":r.date,r.cents,cardLabel(r),!isEstimate(r,settings),isEstimate(r,settings));
  const lastDay=new Date(Date.parse(target)-86400000).toISOString().slice(0,10);
  const ledger=recurringLedger(movements,settings,reference,lastDay);
  for(const id of ledger.used)linked.add(id);
  for(const row of ledger.pending)
    add(row.date,cents(row.amount),row.label,true,true);
  // El saldo general incluye movimientos futuros. Deshacerlos y aplicar solo gastos hasta el cobro.
  let funds=cents(available);
  for(const m of movements)if(m.date>today){
    if(m.type==="income")funds-=cents(m.amount);
    else {funds+=cents(m.amount);add(m.date,cents(m.amount),m.description||m.category);}
  }
  const scheduled=[...commitments.values()].reduce((a,b)=>a+b,0);
  const free=funds-scheduled;
  const cap=Math.max(0,Math.floor(free/(100*span)));
  const sample=expenses.filter(m=>m.date<today&&days(today,m.date)<=30);
  const variable=sample.filter(m=>m.category!=="Ahorro"&&!m.recurring?.enabled&&!linked.has(m.id)&&
    !/^(plan-|cuota-|resumen-|rec-pay-)/.test(m.id)&&!labels.has(norm(m.description))&&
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
  return {target,inferred,span,cap,short,items,unknown:[...unknown.values()],free:free/100,funds:funds/100,pace:pace/100,windowDays,scheduled:scheduled/100,
    gap:Math.max(0,-free/100),cut:Math.max(0,Math.ceil(pace/100-cap)),balance:balance/100};
}

// Inicio, Mi mes y el simulador comparten la misma ventana de dinero disponible.
export function cashWindow(movements,settings,metrics,reference=new Date(),extraReserve=0,base=null){
  const p=base||getPrediction(movements,settings,reference,true),today=toISODate(reference);
  const savings=savingsFor(movements,settings,reference);
  const history=reserveHistory(movements,settings,savings);
  const reserve=(history.kept+savings.remaining+Math.max(Math.round(extraReserve*100),savings.deposits))/100;
  const recorded=movements.reduce((v,m)=>m.date>today?v:v+(m.type==="income"?1:-1)*Math.round(m.amount*100),0)/100;
  const f=untilPayday(movements,settings,metrics.balance-reserve,reference);
  const later=movements.filter(m=>m.type==="expense"&&m.date>today&&m.date.slice(0,7)===today.slice(0,7));
  const future=later.reduce((n,m)=>n+Math.round(m.amount*100),0)/100;
  const items=f?.items||[...p.monthItems,...later.map(m=>({label:m.description||m.category,date:m.date,amount:m.amount}))];
  const scheduled=items.reduce((n,m)=>n+Math.round(m.amount*100),0)/100;
  const free=(Math.round(recorded*100)-Math.round(reserve*100)-Math.round(scheduled*100))/100;
  const span=f?.span||p.remainingDays+1;
  const raw=Math.max(0,Math.floor(Math.round(free*100)/(100*span)));
  const limited=p.budget>0&&p.recommendedDaily<raw;
  const cap=limited?p.recommendedDaily:raw;
  const uncertain=p.planRows.filter(r=>r.uncertain||r.type==="expense"&&r.possible);
  const unpriced=p.planRows.filter(r=>r.type==="expense"&&!r.done&&!r.possible&&!r.cents&&
    (!f?.target||r.date<f.target||!r.day&&r.timing!=="after"));
  const end=f?.target||toISODate(new Date(reference.getFullYear(),reference.getMonth()+1,1,12));
  const missingCards=(settings.cards||[]).filter(c=>Object.values(c.cycles||{}).some(v=>
    v.dueDate<end&&!v.total&&!v.settled));
  const review=!!(missingCards.length||uncertain.length||f?.unknown?.length||unpriced.length);
  const room=free-(f?.target?(f.pace||0)*span:p.blendedDaily*p.remainingDays);
  const purchaseLimited=p.budget>0&&p.availableNow<room;
  const purchase=purchaseLimited?p.availableNow:room;
  return {...f,missingCards,today,items,scheduled,raw,cap,limited,free,recorded,reserve,savings,protected:protection(savings,recorded,free,history),future,span,review,uncertain,unpriced,purchase,purchaseLimited,
    cut:Math.max(0,Math.ceil((f?.pace||0)-cap))};
}

