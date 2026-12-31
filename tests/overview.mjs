import test from "node:test";
import assert from "node:assert/strict";
import {normalizeState} from "../storage.js";
import {parseLocalDate} from "../dateUtils.js";
import {getPrediction,rollPlan} from "../prediction.js";
import {book,applyPayment} from "../payments.js";
import {overview,detail,needsReview,periods,click,saveLimit,totals} from "../overview.js";
import {startNextMonth,onControlSubmit} from "../control.js";

const now="2026-12-31",ref=parseLocalDate(now);
const salary=(date,amount=2000000)=>({type:"income",amount,date,id:"plan-"+date.slice(0,7)+"-inc",description:"Sueldo"});
const expense=(date,amount,category="Comida",id="ticket")=>({id,date,type:"expense",amount,category,description:"Cena"});
const setup=()=>normalizeState({
  movements:[salary(now),expense(now,30000.45)],
  settings:{currency:"ARS",incomeProfile:"salary",cards:[{id:"c",name:"Visa",close:22,due:5,cycles:{
    "2027-01":{closing:"2026-12-22",dueDate:"2027-01-05",total:20000000}}}],
    monthPlan:{currency:"ARS",rate:20,trackedMonth:"2026-12",entries:[
      {key:"inc",type:"income",label:"Sueldo",day:31,lastBusinessDay:true,cents:200000000},
      {key:"l",type:"expense",label:"Luz",day:10,cents:3300000},
      {key:"i",type:"expense",label:"Internet",day:5,cents:2400000}
    ]}}
});
const calc=(s,d=ref)=>getPrediction(s.movements,s.settings,d).margin;
const fake=s=>({state:s,ui:{modal:"review24"},margin:()=>calc(s),updateSettings(p){Object.assign(s.settings,p);}});
const check=f=>assert.equal(Math.round(100*f.recorded)-Math.round(100*f.reserve)-f.items.reduce((v,r)=>v+Math.round(100*r.amount),0),Math.round(100*f.free));
const answer=(app,id,action="prior24")=>click(app,{dataset:{action,id}});
const allow=t=>{const c=globalThis.confirm;t.after(()=>{globalThis.confirm=c;});globalThis.confirm=()=>true;};

test("Luz e internet de diciembre se resuelven por vencimiento y no afectan enero",t=>{
  allow(t);
  const s=setup(),app=fake(s),ms=structuredClone(s.movements);
  let f=calc(s);
  assert.equal(f.target,"2027-01-29");assert.equal(f.free,1255999.55);check(f);
  const old=needsReview(s,f);assert.equal(old.length,2);
  globalThis.confirm=()=>false;answer(app,old[0].id);assert.equal(calc(s).free,f.free);
  globalThis.confirm=()=>true;
  for(const row of old){answer(app,row.id);answer(app,row.id);}
  f=calc(s);check(f);
  assert.equal(f.free,1312999.55);assert.equal(f.scheduled,257000);
  assert.deepEqual(s.movements,ms);
  assert.deepEqual(f.items.map(r=>r.date).sort(),["2027-01-05","2027-01-05","2027-01-10"]);
  assert.equal(book(s,"2026-12",now).omitted.length,2);
  const copy=normalizeState(JSON.parse(JSON.stringify(s)));
  const jan=parseLocalDate("2027-01-01");
  copy.settings.monthPlan=rollPlan(copy.movements,copy.settings,jan);
  assert.equal(calc(copy,jan).free,f.free);
  assert.equal(overview(copy,"current",false,jan).includes("Desde tu cobro"),true);
});

test("Lo debo mantiene la reserva. Al pagarlo desaparece solo la deuda anterior",()=>{
  const s=setup(),app=fake(s),f=calc(s),id="plan-2026-12-l";
  answer(app,id,"debt24");
  assert.equal(needsReview(s,calc(s)).length,1);assert.equal(calc(s).free,f.free);
  assert.match(detail(s,calc(s)),/Vencidos/);
  assert.ok(applyPayment(s,{period:"2026-12",id,cents:3300000,date:now},now));
  assert.equal(calc(s).free,f.free);assert.equal(calc(s).items.filter(r=>r.label==="Luz").length,1);
  assert.equal(periods(s,calc(s)).current.spent,6300045);
});

test("El corte excluye el día del próximo cobro y las entradas que aún no llegaron",()=>{
  const s=setup(),f=calc(s);
  s.movements.push(salary(f.target,7000000),expense(f.target,300000,"Servicios","later"));
  s.settings.monthPlan.entries.push({type:"expense",key:"new",day:29,starts:"2027-01",cents:1230000,label:"Cable"});
  assert.equal(calc(s).free,f.free);assert.equal(periods(s,calc(s)).current.received,200000000);
  s.movements.push(expense("2027-01-28",300,"Salidas","within"));
  assert.equal(calc(s).free,f.free-300);check(calc(s));
});

test("El ciclo anterior y el actual se separan por la fecha real, sin confundir ahorro con consumo",()=>{
  const s=setup();
  s.movements.push(salary("2026-11-27"),expense("2026-12-29",200,"Servicios","old"),
    expense(now,12000.29,"Ahorro","saving"),expense("2025-12-31",1,"Otros","ancient"));
  const f=calc(s),r=periods(s,f);
  assert.equal(r.last.from,"2026-11-27");assert.equal(r.last.to,"2026-12-30");
  assert.equal(r.last.spent,20000);assert.equal(r.current.spent,3000045);
  assert.equal(r.current.saved,1200029);assert.equal(r.year.from,"2026-01-01");
  assert.equal(r.year.spent,3020045);assert.equal(r.current.categories.length,1);
  assert.match(detail(s,f),/Saldo anterior/);assert.match(detail(s,f),/Ya transferido/);check(f);
});

test("El independiente usa mes calendario. El mixto incluye extras una sola vez",()=>{
  const s=setup();
  s.movements.push({type:"income",description:"Diseño",date:"2026-12-12",id:"fee",amount:100000.05});
  s.settings.incomeProfile="independent";
  let f=calc(s);
  assert.equal(f.target,undefined);assert.equal(f.scheduled,57000);assert.equal(f.items.length,2);
  assert.equal(periods(s,f).current.received,210000005);check(f);
  s.settings.incomeProfile="mixed";s.movements.at(-1).date=now;
  f=calc(s);assert.equal(f.savings.base,210000005);assert.equal(periods(s,f).current.received,210000005);check(f);
});

test("Sin sueldo el detalle concilia tarjeta, recurrentes, ahorro e importes futuros",()=>{
  const s=setup();s.settings.incomeProfile="independent";
  s.movements.push({...expense("2026-12-30",250.40,"Transporte","bus"),recurring:{enabled:true,frequency:"daily"}},
    expense("2027-01-14",50.35,"Otros","future"),expense("2027-01-01",500,"Ahorro","s"));
  const d=parseLocalDate("2027-01-03");s.settings.monthPlan=rollPlan(s.movements,s.settings,d);
  const f=calc(s,d);check(f);
  assert.ok(f.items.some(r=>r.amount===50.35));assert.ok(f.items.some(r=>r.amount===200000));
  assert.equal(f.scheduled,Math.round((getPrediction(s.movements,s.settings,d).recurringPendingTotal+50.35)*100)/100);
  assert.equal(needsReview(s,f).length,2);
});

test("Alta de gasto mensual ya pagado evita generar un débito y ajusta febrero",t=>{
  const row={exactDate:"2028-01-31",day:31,cents:42000,label:"Gas",key:"g",type:"expense"};
  assert.ok(startNextMonth(row,"2028-01-31"));assert.equal(row.starts,"2028-02");assert.ok(!row.exactDate);
  const s=setup(),app=fake(s);
  const old=Object.fromEntries(["Date","FormData","window","history","alert"].map(k=>[k,globalThis[k]]));
  t.after(()=>Object.assign(globalThis,old));
  globalThis.Date=class extends old.Date{constructor(...a){super(...(a.length?a:[2028,0,31,12]));}};
  globalThis.window={scrollTo(){}};globalThis.history={replaceState(){}};
  globalThis.alert=message=>{throw Error(message);};
  globalThis.FormData=class extends Map{constructor(f){super(Object.entries(f.values));}};
  const values={provider:"Gas",amount:"420",frequency:"variable",status:"next",date:"2028-01-31"};
  onControlSubmit(app,{values,dataset:{form:"bill22"}});
  assert.equal(s.movements.length,2);
  assert.equal(book(s,"2028-01").pending.some(r=>r.label==="Gas"),false);
  assert.equal(book(s,"2028-02").pending.find(r=>r.label==="Gas").date,"2028-02-29");
  assert.throws(()=>onControlSubmit(app,{values:{...values,provider:"Otro",frequency:"once"},dataset:{form:"bill22"}}));
});

test("Los límites son opcionales e independientes. Se respetan centavos, moneda y rubros previos",()=>{
  const s=setup(),app=fake(s);s.settings.categoryBudgets={Ropa:15000};
  const form={elements:{scope:{value:""},amount:{value:"400.000,75"}}};
  const before=calc(s).free;
  saveLimit(app,form);form.elements.scope.value="Comida";form.elements.amount.value="20.000,50";
  saveLimit(app,form);assert.equal(s.settings.monthlyBudget,400000.75);assert.equal(s.settings.categoryBudgets.Comida,20000.50);
  assert.match(overview(s,"current",false,ref),/Te pasaste/);
  saveLimit(app,form,true);assert.equal(s.settings.categoryBudgets.Comida,0);
  assert.equal(s.settings.categoryBudgets.Ropa,15000);assert.equal(calc(s).free,before);
});

test("Las vistas de consulta no cambian datos ni insertan HTML de movimientos o proveedores",()=>{
  const s=setup();
  s.movements[1].description='<img src="prueba">';s.settings.monthPlan.entries[1].provider="<i>Luz</i>";
  const original=structuredClone(s);
  const f=calc(s);
  for(const html of [detail(s,f),...["current","last","year"].map(k=>overview(s,k,false,ref))])
    assert.doesNotMatch(html,/<img|<i>Luz|NaN|undefined|Invalid Date/);
  assert.deepEqual(s,original);
  assert.equal(totals([],now,now).spent,0);
});
