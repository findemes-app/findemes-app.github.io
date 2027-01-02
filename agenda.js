import {parseLocalDate,toISODate} from "./dateUtils.js?v=15";

export const monthOf=d=>d.slice(0,7);
export const dateIn=(iso,offset,day)=>{
  const d=parseLocalDate(iso),y=d.getFullYear(),m=d.getMonth()+offset;
  return toISODate(new Date(y,m,Math.min(day,new Date(y,m+1,0).getDate()),12));
};
export const shift=(iso,n)=>{
  const d=parseLocalDate(iso);
  d.setDate(d.getDate()+n);
  return toISODate(d);
};
export const validDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&toISODate(parseLocalDate(d))===d;
const sum=(rows,fn)=>rows.reduce((n,r)=>n+fn(r),0);
const cents=m=>Math.round(m.amount*100);

// Freeze the agreed goal of each observed cycle. Never infer historic goals
// from the percentage selected today. A change within this cycle replaces it.
export function protectionLog(settings,goal,today){
  const log=settings.protection?.[settings.currency]||{};
  const from=goal.from;
  if(!validDate(from)||from>today||(!goal.target&&!log[from]&&!goal.confirmed))return log;
  const next={...log};
  for(const key of Object.keys(next))if(monthOf(key)===monthOf(from))delete next[key];
  next[from]=goal.target;
  return next;
}
export function reserveHistory(movements,settings,goal){
  const log=settings.protection?.[settings.currency]||{};
  const rows=[],dates=Object.keys(log).filter(d=>validDate(d)&&d<goal.from&&monthOf(d)!==monthOf(goal.from)).sort();
  const payments=Object.entries(settings.pilotDeposits||{}).filter(([key])=>key.startsWith(settings.currency+"-"));
  let kept=0;
  const prior=movements.filter(m=>m.date<goal.from).sort((a,b)=>a.date.localeCompare(b.date));
  let pos=0,balance=0;
  for(const [i,from] of dates.entries()){
    const until=dates[i+1]||goal.from;
    let external=0;
    while(pos<prior.length&&prior[pos].date<until){
      const m=prior[pos++],n=cents(m);
      balance+=m.type==="income"?n:-n;
      if(m.date>=from&&m.type==="expense"&&m.category==="Ahorro")external+=n;
    }
    const deposited=sum(payments,([key,n])=>key.slice(4)<until?n:0);
    const manual=sum(payments,([key,n])=>key.slice(4)>=from&&key.slice(4)<until?n:0);
    const available=Math.max(0,balance-deposited);
    kept=Math.min(kept,available);
    const extra=Math.min(Math.max(0,log[from]-manual-external),available-kept);
    kept+=extra;
    rows.push({from,until,target:log[from],kept:extra+external+manual});
  }
  return {rows,kept};
}
export function protection(goal,recorded,free,history){
  const full=Math.max(goal.target,goal.confirmed);
  const spent=Math.max(0,history.kept+goal.reserve-Math.round(recorded*100));
  const used=Math.min(spent,Math.max(0,full-goal.transferred));
  const remaining=full-used;
  const risk=Math.max(0,Math.min(remaining-goal.transferred,-Math.round(free*100)-spent));
  const older=Math.max(0,history.kept+goal.deposits-goal.covered-(spent-used));
  return {full,remaining,used,risk,older,history:history.rows,
    percent:full?Math.round(100*remaining/full):0};
}

// Una fecha de otro ciclo nunca confirma la del banco para esta compra.
export function dueForPurchase(date,c){
  const cycles=Object.values(c?.cycles||{}).filter(v=>validDate(v.closing)&&validDate(v.dueDate));
  const match=cycles.filter(v=>v.closing>=date&&v.closing<=dateIn(date,1,+date.slice(-2)))
    .sort((a,b)=>a.closing.localeCompare(b.closing))[0];
  return match?.dueDate||"";
}
export const confirmedPayment=(row,s)=>!!(row.statement||
  s.cards?.find(c=>c.id===row.plan.card)?.cycles?.[monthOf(row.date)]?.dueDate||
  row.number===1&&row.plan.confirmedFirst);
export function needsStatement(card,today){
  const last=Object.values(card.cycles||{}).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).at(-1);
  return !last||monthOf(last.dueDate)<monthOf(today);
}
export const cardName=c=>c?c.name+(c.last4?" · "+c.last4:""):"Tarjeta";
export function matchStatements(rows,settings,movements){
  const debits=new Map(movements.filter(m=>m.type==="expense").map(m=>[m.id,cents(m)]));
  const credited=new Set();
  // A partial payment is a real debit. Only its identifier is stored in the cycle.
  for(const row of rows){
    const actual=debits.get(row.id);
    row.applied=actual??(row.paid?row.cents:0);
  }
  for(const c of settings.cards||[]){
    for(const [month,cycle] of Object.entries(c.cycles||{})){
      const group=rows.filter(r=>r.plan.card===c.id&&monthOf(r.date)===month);
      for(const r of group)if(!r.paid)r.date=cycle.dueDate;
      if(!Number.isSafeInteger(cycle.total)||cycle.total<=0)continue;
      // A statement replaces the sum of its lines, even when the bank applied a credit.
      const id="resumen-"+c.id+"-"+month;
      const ids=[id,...(settings.cardPayments?.[id]||[])].filter(k=>{
        if(!debits.has(k)||credited.has(k))return false;
        credited.add(k);return true;
      });
      const applied=sum(group,r=>r.applied)+sum(ids,k=>debits.get(k));
      const remainder=Math.max(0,cycle.total-applied);
      for(const r of group)if(!r.paid){r.covered=true;r.paid=true;}
      rows.push({id,statement:true,cycle,plan:{card:c.id,label:cardName(c),count:1,settled:[]},
        cents:remainder,date:cycle.dueDate,number:1,applied,payments:ids,paid:!remainder||!!cycle.settled});
    }
  }
  return rows.sort((a,b)=>a.date.localeCompare(b.date));
}
export function eventList(state,start,count,api){
  const {settings:s,movements:ms}=state, end=dateIn(start,count,1);
  const entries=[],push=(date,label,kind,amount,estimated=false,remind=true)=>{
    if(date&&date>=start&&date<end)entries.push({date,label,kind,amount,estimated,remind});
  };
  for(let i=0;i<count;i++){
    const d=parseLocalDate(dateIn(start,i,1));
    for(const r of api.monthlyPlan(ms,s,d)){
      if(r.overdue||r.done||r.possible||!r.day)continue;
      push(r.date,r.provider||r.label,r.type==="income"?"income":"bill",r.cents,r.type==="expense"&&!r.exact,r.remind!==false);
    }
  }
  for(const r of api.receivables(ms,s,parseLocalDate(start)))push(r.date,r.label,"income",r.cents);
  const groups=new Map();
  for(const c of s.cards||[]){
    const cycles=Object.values(c.cycles||{});
    const closes=new Set(cycles.map(v=>v.closing).filter(validDate));
    if(validDate(c.nextClosing)&&!cycles.some(v=>v.closing&&monthOf(v.closing)===monthOf(c.nextClosing)))closes.add(c.nextClosing);
    for(const closing of closes)push(closing,cardName(c),"close",0,false,false);
    for(const v of cycles)if(v.dueDate&&!v.total&&!v.settled)
      groups.set(c.id+"-"+v.dueDate,{date:v.dueDate,c,cents:0,exact:true});
  }
  for(const r of api.installments(s,ms).filter(r=>!r.paid)){
    const c=s.cards?.find(x=>x.id===r.plan.card);
    if(!confirmedPayment(r,s))continue;
    const key=r.plan.card+"-"+r.date;
    const group=groups.get(key)||{date:r.date,c,cents:0,exact:true};
    group.cents+=r.cents;
    groups.set(key,group);
  }
  for(const g of groups.values())push(g.date,cardName(g.c),"card",g.cents,!g.exact);
  const ledger=api.recurringLedger(ms,s,parseLocalDate(start),shift(end,-1));
  for(const r of ledger.pending)push(r.date,r.label,"bill",Math.round(r.amount*100),true);
  return entries.sort((a,b)=>a.date.localeCompare(b.date));
}
