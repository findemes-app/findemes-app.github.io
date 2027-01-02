// Un vencimiento tiene una identidad estable. El dinero sale únicamente de Movimientos.
import {todayISO,parseLocalDate} from "./dateUtils.js?v=15";
import {dateIn,monthOf,shift,validDate,cardName,confirmedPayment} from "./agenda.js?v=25";
import {monthlyPlan,installments,recurringLedger} from "./prediction.js?v=25";
import {centsOf,matchesService,invoiceValue} from "./finance.js?v=23";

const endOf=period=>shift(dateIn(period+"-01",1,1),-1);
const isDebit=m=>m.type==="expense"&&m.amount>0&&m.category!=="Ahorro";
const systemId=id=>/^(plan-|rec-pay-|cuota-|resumen-)/.test(id);
export const planKey=(period,key)=>"plan-"+period+"-"+key;
export const serviceName=r=>r.provider||r.label;
export const addUp=rows=>rows.reduce((n,r)=>n+r.cents,0);
export function compatibleBills(entries,name,period){
  return entries.filter(e=>e.type==="expense"&&(!e.ends||e.ends>=period)&&matchesService(e,name));
}
export function previousBill(state,row){
  const p=state.settings.monthPlan;
  if(!p||!row.month)return 0;
  const prev=monthOf(dateIn(row.month+"-01",-1,1)),id=planKey(prev,row.key);
  const paid=state.movements.find(m=>m.type==="expense"&&(m.id===id||p.links?.[id]===m.id));
  return paid?centsOf(paid.amount):p.invoices?.[id]||0;
}
export function monthlyServices(state,period){
  const {settings:s,movements:ms}=state,p=s.monthPlan;
  if(!p||p.currency!==s.currency)return [];
  return p.entries.filter(r=>r.type==="expense"&&!r.ends)
    .map(r=>({...r,...invoiceValue(p,r,r.starts>period?r.starts:period,ms)}));
}
function paidRows(state,period,today,ledger){
  const {settings:s,movements:ms}=state,p=s.monthPlan;
  const targets=new Map(), rows=[];
  const index=(id,data)=>{if(id)targets.set(id,data);};
  for(const [id,m] of Object.entries(p?.links||{}))index(m,{id,kind:"bill",linked:true});
  for(const [id,m] of Object.entries(s.recurringResolved||{}))if(m!==true)index(m,{id:"rec-pay-"+id,kind:"rec",linked:true});
  for(const r of ledger.cleared||[])if(r.automatic)index(r.payment.id,{id:"rec-pay-"+r.key,kind:"rec",linked:true});
  for(const [id,ids] of Object.entries(s.cardPayments||{}))for(const m of ids)index(m,{id,kind:"card",linked:!m.startsWith("resumen-abono-")});
  for(const m of ms){
    if(!isDebit(m)||!m.date.startsWith(period)||m.date>today)continue;
    const kind=m.id.startsWith("cuota-")?"quota":m.id.startsWith("resumen-")?"card":m.id.startsWith("rec-pay-")?"rec":"bill";
    if(!targets.has(m.id)&&!systemId(m.id))continue;
    const ref=targets.get(m.id)||{kind,id:m.id};
    const k=ref.id.slice(13),dueMonth=ref.id.slice(5,12);
    const e=ref.kind==="bill"&&(p?.past?.[ref.id]||p?.entries.find(x=>x.key===k));
    const card=ref.kind==="card"&&s.cards?.find(c=>ref.id==="resumen-"+c.id+"-"+ref.id.slice(-7));
    rows.push({...ref,label:e?serviceName(e):card?cardName(card):m.description||m.category||"Pago",
      key:k,month:dueMonth,date:m.date,cents:centsOf(m.amount),movement:m});
  }
  return rows.sort((a,b)=>b.date.localeCompare(a.date));
}

// El mes elegido se refiere al vencimiento para pendientes y a la fecha de pago para pagados.
// Los atrasados se muestran una sola vez en el mes actual.
export function book(state,period=monthOf(todayISO()),today=todayISO()){
  const {settings:s,movements:ms}=state,p=s.monthPlan,current=monthOf(today);
  const pending=[],omitted=[],incomes=[];
  const first=period+"-01",end=endOf(period);
  const belongs=d=>d<=end&&(d>=first||period===current);
  let plan=monthlyPlan(ms,s,parseLocalDate(period===current?today:first));
  if(period<current){
    // No proyectar el plan de hoy sobre meses anteriores al alta.
    plan=monthlyPlan(ms,s,parseLocalDate(today)).filter(r=>r.overdue&&r.month===period);
  }
  for(const [i,e] of plan.entries()){
    if(e.type==="income"){
      if(!e.done&&period>=current)incomes.push({...e,index:i});
      continue;
    }
    const row={...e,kind:"bill",label:serviceName(e),estimated:!!e.day&&!e.exact,undated:!e.day};
    if(p.ignored?.[e.id])omitted.push(row);
    else if(!e.done)pending.push(row);
  }
  const ledger=recurringLedger(ms,s,parseLocalDate(today),end);
  for(const r of ledger.pending)if(belongs(r.date))pending.push({kind:"rec",id:"rec-pay-"+r.key,date:r.date,
    label:r.label,estimated:true,cents:centsOf(r.amount),source:r.source,key:r.key});
  for(const [key,val] of Object.entries(s.recurringResolved||{})){
    const date=key.slice(-10),src=val===true&&validDate(date)&&ms.find(m=>m.id===key.slice(0,-11));
    if(src&&monthOf(date)===period)omitted.push({id:"rec-pay-"+key,date,label:src.description||src.category});
  }
  const cards=installments(s,ms);
  for(const r of cards)if(!r.paid&&belongs(r.date)){
    const c=s.cards?.find(x=>x.id===r.plan.card);
    pending.push({kind:r.statement?"card":"quota",id:r.id,day:Number(r.date.slice(-2)),date:r.date,
      label:cardName(c),cents:r.cents,applied:r.applied,total:r.cycle?.total,estimated:!confirmedPayment(r,s),undated:!confirmedPayment(r,s),
      sub:r.statement?"Resumen":r.plan.label+" · "+r.number+"/"+r.plan.count});
  }
  for(const c of s.cards||[]){
    for(const [k,v] of Object.entries(c.cycles||{})){
      if(belongs(v.dueDate)&&!v.total&&!v.settled&&!cards.some(r=>r.plan.card===c.id&&monthOf(r.date)===k))
        pending.push({kind:"empty",id:"importe-"+c.id+"-"+k,date:v.dueDate,label:cardName(c),cents:0,sub:"Falta el resumen",card:c.id});
    }
  }
  pending.sort((a,b)=>Number(!!a.undated)-Number(!!b.undated)||a.date.localeCompare(b.date)||a.label.localeCompare(b.label));
  const paid=paidRows(state,period,today,ledger);
  // El gasto de un servicio pagado con crédito sale de caja al abonar la tarjeta.
  const transfers=[];
  for(const q of s.plans||[]){
    if(!q.billId||!q.purchase?.startsWith(period)||q.purchase>today)continue;
    const e=p?.entries.find(r=>r.key===q.billId.slice(13))||p?.past?.[q.billId];
    const c=s.cards?.find(c=>c.id===q.card);
    transfers.push({id:q.billId,kind:"credit",date:q.purchase,label:e?serviceName(e):q.label,cents:q.cents,card:cardName(c)});
  }
  return {period,pending,paid,transfers,omitted,incomes,scheduled:addUp(pending),spent:addUp(paid)};
}

export function optionsFor(state,r,today=todayISO()){
  if(!r||r.kind==="quota"||r.kind==="empty")return [];
  const s=state.settings;
  const ledger=recurringLedger(state.movements,s,parseLocalDate(today),endOf(monthOf(today)));
  const used=new Set([...ledger.used,...Object.values(s.recurringResolved||{})]);
  const allowed=r.kind==="bill"?new Set((r.options||[]).map(m=>m.id)):null;
  const list=state.movements.filter(m=>isDebit(m)&&!systemId(m.id)&&m.date<=today&&!used.has(m.id)&&
    (!allowed||allowed.has(m.id)||!m.date.startsWith(r.month)&&!s.monthPlan.rejected?.[r.id]?.includes(m.id))&&
    (!m.recurring?.enabled||allowed?.has(m.id))&&
    (r.kind!=="card"||centsOf(m.amount)<=r.cents));
  return list.sort((a,b)=>Number(b.id===r.possible?.id)-Number(a.id===r.possible?.id)||b.date.localeCompare(a.date));
}
export function debit(id,cents,date,label,category,method=""){
  const time=new Date().toISOString();
  return {id,amount:cents/100,type:"expense",date,description:label,category,paymentMethod:method,
    recurring:{enabled:false},note:"",createdAt:time,updatedAt:time};
}
export function applyPayment(state,{period,id,cents,date,link,expected},today=todayISO()){
  const row=book(state,period,today).pending.find(r=>r.id===id);
  if(!row||row.kind==="empty"||expected!==undefined&&expected!==row.cents)return false;
  const {settings:s,movements:ms}=state;
  const m=link&&optionsFor(state,row,today).find(m=>m.id===link);
  if(link&&!m)return false;
  if(m){cents=centsOf(m.amount);date=m.date;}
  if(!validDate(date)||date>today||!Number.isSafeInteger(cents)||cents<=0||
     row.kind==="card"&&cents>row.cents||row.kind==="quota"&&cents!==row.cents)return false;
  if(row.kind!=="card"&&ms.some(x=>x.id===id))return false;
  let key=id,method="",name=row.label,category="Servicios";
  if(row.kind==="bill"){
    const p=s.monthPlan;
    if(!row.variable)category=row.label;
    if(m)(p.links||={})[id]=m.id;
    if(row.variable||row.cents!==cents)(p.invoices||={})[id]=cents;
    const old=p.arrears?.find(r=>r.id===id);
    if(old){old.cents=cents;old.invoiced=true;}
  }else if(row.kind==="rec"){
    if(m)(s.recurringResolved||={})[row.key]=m.id;
    category=row.source.category;method=row.source.paymentMethod;
  }else{
    method="Pago de tarjeta";category="Tarjeta";
    name=row.kind==="card"?"Resumen "+row.label:row.sub+" · "+row.label;
    if(row.kind==="card"&&(m||cents<row.cents||ms.some(x=>x.id===id))){
      key=m?m.id:"resumen-abono-"+crypto.randomUUID();
      s.cardPayments={...s.cardPayments,[id]:[...(s.cardPayments?.[id]||[]),key]};
    }
  }
  if(!m)ms.unshift(debit(key,cents,date,name,category,method));
  return true;
}

// Si era un movimiento bancario vinculado, deshacer solo quita el vínculo.
export function detachPayment(state,movementId,unlink=false,today=todayISO()){
  const {settings:s,movements:ms}=state,p=s.monthPlan;
  const payment=ms.find(m=>m.id===movementId);
  if(!payment)return;
  const bill=Object.entries(p?.links||{}).find(([,v])=>v===movementId)?.[0]||movementId;
  if(payment.type==="expense"&&bill.startsWith("plan-")&&p&&bill.slice(5,12)<monthOf(today)&&!p.arrears?.some(r=>r.id===bill)){
    const row=p.past?.[bill]||monthlyPlan(ms,s,parseLocalDate(bill.slice(5,12)+"-01")).find(r=>r.id===bill);
    if(row){
      const {label,id,date,key,day,provider,remind,exact,month,variable}=row;
      (p.arrears||=[]).push({label,id,date,key,day,provider,remind,exact,month,variable,
        cents:centsOf(payment.amount),invoiced:true,overdue:true,type:"expense"});
      delete p.past?.[bill];
    }
  }
  if(unlink&&p?.links?.[bill]===movementId){
    p.rejected={...p.rejected,[bill]:[...(p.rejected?.[bill]||[]),movementId]};
  }
  if(unlink){
    const entry=book(state,monthOf(payment.date),today).paid.find(r=>r.movement.id===movementId);
    if(entry?.kind==="rec"){
      const key=entry.id.slice(8);
      s.recurringRejected={...s.recurringRejected,[key]:[...(s.recurringRejected?.[key]||[]),movementId]};
    }
  }
  for(const map of [p?.links,s.recurringResolved,s.receivedFor]){
    for(const [key,id] of Object.entries(map||{}))if(id===movementId)delete map[key];
  }
  for(const [id,ids] of Object.entries(s.cardPayments||{})){
    if(ids.includes(movementId))s.cardPayments[id]=ids.filter(x=>x!==movementId);
  }
  if(!unlink){
    delete s.excludeFromGoal?.[movementId];
    state.movements=ms.filter(m=>m.id!==movementId);
  }
}
