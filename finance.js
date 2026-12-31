import {toISODate, parseLocalDate, daysInCurrentMonth} from "./dateUtils.js?v=15";

export const centsOf = n => Math.round(Number(n || 0)*100);
export const profileOf = s => ["mixed","independent"].includes(s.incomeProfile) ? s.incomeProfile : "salary";
export const profileNames = {salary:"Sueldo", independent:"Monotributista o independiente", mixed:"Sueldo + extras"};
export const normalizeLabel = v => String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
const providers = [
  ["luz", /\b(luz|energia electrica|electricidad|edesur|edenor|edelap|epec|edea|edemsa|edesa|edelsur)\b/],
  ["gas", /\b(gas|metrogas|naturgy|camuzzi|ecogas|gasnor|litoral gas)\b/],
  ["agua", /\b(aysa|aguas argentinas|aguas cordobesas|absa)\b|^agua$/],
  ["internet", /\b(internet|fibertel|telecentro|personal flow|iplan|movistar fibra)\b/],
  ["celular", /\b(celular|telefonia movil)\b/],
  ["monotributo", /\bmonotributo\b/],
  ["ingresos brutos", /\b(iibb|ingresos brutos)\b/]
];
export function serviceKey(name){
  const label=normalizeLabel(name);
  return providers.find(([,re])=>re.test(label))?.[0] || "";
}
export const isVariable = entry => entry.variable ?? ["luz","gas","agua","internet","celular"].includes(serviceKey(entry.label));
export function matchesService(row,name){
  const text=normalizeLabel(name);
  if(!text)return false;
  const key=serviceKey(text);
  return [row.label,row.provider].some(t=>t&&(normalizeLabel(t)===text||key&&serviceKey(t)===key));
}
export function sameService(row,m){
  return matchesService(row,m.description)||serviceKey(m.category)&&matchesService(row,m.category);
}
export function invoiceValue(plan,entry,month,movements){
  const id="plan-"+month+"-"+entry.key;
  const actual=plan.invoices?.[id];
  if(Number.isSafeInteger(actual)&&actual>0)return {cents:actual,invoiced:true};
  if(plan.estimates?.[id]!==undefined)return {cents:plan.estimates[id]};
  if(!isVariable(entry))return {cents:entry.cents};
  // Use a prior confirmed invoice, never a future charge or a mere suggestion.
  let last=entry.estimateFrom||"", cents=entry.cents;
  const prefix="plan-",suffix="-"+entry.key;
  const accept=(k,n)=>{
    if(!k?.startsWith(prefix)||k.slice(12)!==suffix || !Number.isSafeInteger(n)||n<=0)return;
    const period=k.slice(5,12);
    if(period<month&&period>=last){last=period;cents=n;}
  };
  for(const [k,n] of Object.entries(plan.invoices||{}))accept(k,n);
  const ids=new Map(Object.entries(plan.links||{}).map(([k,id])=>[id,k]));
  for(const m of movements)if(m.type==="expense")accept(ids.get(m.id)||m.id,centsOf(m.amount));
  return {cents};
}

const salaryName = m=>/\b(sueldo|salario|haberes|nomina)\b/.test(normalizeLabel(m.description));
export function savingsFor(movements,s,reference=new Date()){
  const today=toISODate(reference), month=today.slice(0,7);
  const plan=s.monthPlan?.currency===s.currency?s.monthPlan:null;
  const rate=Math.max(0,Math.min(100,Number(plan?.rate)||0));
  const salary=plan?.entries.find(e=>e.type==="income");
  const profile=profileOf(s), active=profile!=="independent"&&salary;
  const received=movements.filter(m=>m.type==="income"&&m.date<=today);
  const last=new Date(reference.getFullYear(),reference.getMonth()-1,1,12);
  const previous=toISODate(last).slice(0,7);
  const paycheck=period=>{
    if(!active)return null;
    const key="plan-"+period+"-"+salary.key;
    const linked=received.find(m=>m.id===key||m.id===plan.links?.[key]);
    if(linked)return linked;
    const named=received.filter(m=>m.date.startsWith(period)&&salaryName(m)&&
      !plan.rejected?.[key]?.includes(m.id)&&!Object.values(plan.links||{}).includes(m.id));
    return named.length===1?named[0]:null;
  };
  const pay=paycheck(month);
  const prior=pay?null:paycheck(previous);
  // A salary cycle spans the month boundary. Independent income uses a calendar month.
  const anchor=pay||prior;
  const from=anchor?.date||month+"-01";
  let base=anchor&&!s.excludeFromGoal?.[anchor.id]?centsOf(anchor.amount):0;
  if(profile!=="salary"){
    for(const m of received)if(m!==anchor&&m.date>=from&&
      !s.excludeFromGoal?.[m.id]&&(!active||!salaryName(m)))base+=centsOf(m.amount);
  }
  const target=Math.round(base*rate/100);
  let deposits=0,covered=0,transferred=0;
  for(const [key,n] of Object.entries(s.pilotDeposits||{})){
    if(!key.startsWith(s.currency+"-")||!Number.isSafeInteger(n)||n<=0)continue;
    const date=key.slice(4);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today)continue;
    deposits+=n;
    if(date>=from)covered+=n;
  }
  // A transfer already booked under Ahorro has reduced the cash balance.
  for(const m of movements)if(m.type==="expense"&&m.date>=from&&m.date<=today&&normalizeLabel(m.category)==="ahorro")
    transferred+=centsOf(m.amount);
  const confirmed=covered+transferred;
  const remaining=Math.max(0,target-confirmed);
  return {from,base,rate,target,confirmed,transferred,remaining,deposits,covered,reserve:deposits+remaining};
}

export function receivables(movements,s,reference=new Date()){
  const today=toISODate(reference),month=today.slice(0,7);
  const rows=Object.entries(s.receivables||{}).filter(([,r])=>r&&Number.isSafeInteger(r.cents)&&r.cents>0)
    .map(([id,r])=>({id,label:r.label,cents:r.cents,date:r.date}));
  for(const m of movements){
    if(m.type!=="income"||!m.recurring?.enabled||m.recurring.paused||m.date>=today)continue;
    if(profileOf(s)!=="independent"&&s.monthPlan?.entries.some(e=>e.type==="income")&&
      (salaryName(m)||Object.values(s.monthPlan.links||{}).includes(m.id)))continue;
    const rec=m.recurring.frequency;
    let date;
    if(rec==="monthly"){
      const d=Math.min(Number(m.date.slice(-2)),daysInCurrentMonth(reference));
      date=month+"-"+String(d).padStart(2,"0");
    }else{
      const span=rec==="weekly"?7:1;
      const diff=Math.floor((Date.parse(today)-Date.parse(m.date))/86400000);
      const due=parseLocalDate(today);
      due.setDate(due.getDate()-diff%span);
      date=toISODate(due);
    }
    if(date<=m.date||date>today)continue;
    rows.push({id:m.id+"@"+date,label:m.description||"Ingreso",cents:centsOf(m.amount),date,source:m.id});
  }
  return rows.filter(r=>{
    const id=s.receivedFor?.[r.id];
    return !(id===true||movements.some(m=>m.type==="income"&&m.id===id&&m.date<=today));
  });
}
