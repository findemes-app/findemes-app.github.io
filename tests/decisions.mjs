import test from "node:test";
import assert from "node:assert/strict";
import {normalizeState} from "../storage.js";
import {eventList,confirmedPayment,dueForPurchase} from "../agenda.js";
import {getPrediction,monthlyPlan,installments,recurringLedger} from "../prediction.js";
import {book,applyPayment,detachPayment} from "../payments.js";
import {receivables} from "../finance.js";
import {onControlSubmit,syncNotices} from "../control.js";
import {documentFields} from "../receiptParser.js";
import {assess,panel,suggestions} from "../advisor.js";

const ref=new Date(2027,0,1,12),now="2027-01-01";
const cycle={closing:"2026-12-23",dueDate:"2027-01-05",total:112100075};
const card=()=>({id:"v",name:"Visa Macro",last4:"1234",close:23,due:5,cycles:{"2027-01":{...cycle}}});
const fixture=()=>normalizeState({settings:{currency:"ARS",cards:[card()],monthPlan:{currency:"ARS",trackedMonth:"2027-01",rate:20,
  entries:[{type:"income",key:"inc",label:"Sueldo",day:30,cents:300000000},{type:"expense",key:"net",label:"Internet",day:5,cents:11500000}]}},
  movements:[{id:"plan-2026-12-inc",date:"2026-12-30",type:"income",amount:3000000,description:"Sueldo"}]});
const events=s=>eventList(s,"2026-12-01",4,{monthlyPlan,installments,receivables,recurringLedger});
const margin=s=>getPrediction(s.movements,s.settings,ref).margin;
const read=(t,currency)=>documentFields(t,"card",now,currency);
const commit=(s,amount)=>applyPayment(s,{period:"2027-01",id:"resumen-v-2027-01",date:now,cents:amount},now);
const plan={id:"q",label:"Compra",card:"v",cents:12000001,first:"2027-01-05",day:5,purchase:"2026-12-17",count:3};
test("23/12 a 5/1 no inventa un 23/1 ni un 5/2",()=>{
 const s=fixture();
 assert.deepEqual(events(s).filter(e=>["card","close"].includes(e.kind)).map(e=>e.date),["2026-12-23","2027-01-05"]);
 assert.equal(dueForPurchase("2026-12-24",card()),"");
 assert.equal(dueForPurchase(now,{id:"v"}),"");
 s.settings.cards[0].nextClosing="2027-01-22";
 assert.ok(events(s).some(e=>e.kind==="close"&&e.date==="2027-01-22"));
});
test("Una cuota sin día se reserva, no se agenda. La fecha confirmada sustituye la proyección",()=>{
 const s=fixture();s.settings.plans=[plan];
 assert.equal(margin(s).free,1163999.25);
 assert.equal(events(s).filter(e=>e.kind==="card").length,1);
 const view=book(s,"2027-02",now);
 assert.ok(view.pending.find(r=>r.kind==="quota").undated);
 assert.equal(view.scheduled,15500000);
 s.settings.cards[0].cycles["2027-02"]={closing:"",dueDate:"2027-02-08",total:5000000};
 assert.equal(book(s,"2027-02",now).scheduled,16500000);
 assert.ok(events(s).some(e=>e.kind==="card"&&e.date==="2027-02-08"&&e.amount===5000000));
 assert.ok(installments(s.settings,s.movements).filter(r=>r.statement).every(r=>confirmedPayment(r,s.settings)));
});
test("Simular y pagar el resumen dejan el disponible intacto al centavo",()=>{
 const s=fixture(),copy=structuredClone(s);
 const r=assess(s,30000001,3,ref,'2027-01-15');
 assert.equal(r.first,10000001);assert.equal(r.left,106399924);assert.equal(r.after,36689);
 assert.equal(r.history,undefined);assert.deepEqual(s,copy);
 assert.ok(commit(s,100000));assert.equal(margin(s).free,1163999.25);
 assert.ok(commit(s,112000075));assert.equal(margin(s).free,1163999.25);
 assert.ok(!commit(s,1));
 assert.equal(events(s).some(e=>e.kind==="card"),false);
 const copy2=normalizeState(JSON.parse(JSON.stringify(s)));
 assert.equal(book(copy2,"2027-01",now).paid.length,2);
 detachPayment(copy2,copy2.movements[0].id,false,now);
 assert.equal(book(copy2,"2027-01",now).pending.find(e=>e.kind==="card").cents,112000075);
});
test("Al contado no se requiere tarjeta, fecha ni excedente. Protege el ahorro y respeta el presupuesto",()=>{
 assert.doesNotMatch(panel(),/name="(?:free|first|source|card)"/);
 const s=fixture();s.settings.cards=[];
 const a=assess(s,230000000,1,ref);assert.equal(a.left,-1500000);assert.equal(a.reserve,60000000);assert.equal(a.after,0);
 s.settings.monthlyBudget=300000;
 const b=assess(s,20000000,1,ref);assert.ok(b.limited);assert.equal(b.after,0);
 assert.equal(assess(s,1,3,ref),null);assert.equal(assess(s,-10,1,ref),null);
 assert.equal(assess(s,100000000,121,ref),null);
 assert.ok(assess(normalizeState(null),1,1,ref).uncertain);
});
test("El historial usa el ciclo anterior y detecta un mes futuro muy cargado",()=>{
 const s=fixture();
 s.movements.push({id:"plan-2026-11-inc",date:"2026-11-30",amount:3000000,description:"Sueldo",type:"income"});
 for(const d of [4,11,23])s.movements.push({id:"compra"+d,date:"2026-12-"+String(d).padStart(2,"0"),amount:200000,category:"Comida",type:"expense"});
 const a=assess(s,30000000,3,ref,'2027-02');assert.ok(a.history.worst>0);
 s.settings.cards[0].cycles["2027-02"]={total:200000000,dueDate:"2027-02-09",closing:""};
 const b=assess(s,30000000,3,ref,'2027-02');
 assert.equal(b.peak.amount,200000000);assert.ok(b.history.worst<0);
 assert.equal(b.left,a.left);
});
test("Un resumen sin total se muestra y no habilita una recomendación optimista",()=>{
 const s=fixture();s.settings.cards[0].cycles["2027-01"].total=0;
 assert.equal(book(s,"2027-01",now).pending.find(r=>r.kind==="empty").date,"2027-01-05");
 assert.equal(assess(s,50000,3,ref).uncertain,"cards");
 assert.ok(margin(s).review);
});
test("Alta solo con alias y después resumen sin cierre. No se guardan campos bancarios adicionales",t=>{
 const prev={FormData:globalThis.FormData,alert:globalThis.alert};
 t.after(()=>Object.assign(globalThis,prev));
 globalThis.FormData=class extends Map{constructor(f){super(Object.entries(f.values));}};
 globalThis.alert=msg=>{throw Error(msg);};
 const s=fixture();s.settings.cards=[];
 const app={state:s,updateSettings(p){Object.assign(s.settings,p);}};
 const save=(i,v)=>onControlSubmit(app,{dataset:{form:"card22",index:String(i)},values:{alias:"Visa Macro",...v},querySelectorAll:()=>[]});
 save(-1,{number:"1111222233334444",cvv:"123"});
 assert.deepEqual(s.settings.cards[0].cycles,{});
 assert.doesNotMatch(JSON.stringify(s.settings.cards),/11112222|cvv/);
 save(0,{total:"1121000.75",due:"2027-01-05"});
 assert.equal(margin(s).free,1163999.25);
 assert.throws(()=>save(0,{alias:"Visa 1234 5678"}));
 assert.throws(()=>save(0,{close:"2027-01-07",due:"2027-01-05",total:"10"}));
 assert.throws(()=>save(0,{total:"1000"}));
 s.settings.cards[0].nextClosing="2027-01-24";
 save(0,{total:"1000",due:"2027-02-06",close:"2027-01-24",nextClose:"2027-01-24"});
 assert.equal(s.settings.cards[0].cycles["2027-02"].closing,"2027-01-24");
 assert.equal(s.settings.cards[0].nextClosing,"");
});
test("Avisos de tarjeta sin números ni importes y sin fechas supuestas",t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,"navigator"),ls=globalThis.localStorage,Real=Date;
 t.after(()=>{Object.defineProperty(globalThis,"navigator",previous);globalThis.Date=Real;globalThis.localStorage=ls;});
 globalThis.Date=class extends Real {constructor(...args){super(...(args.length?args:[2027,0,1,12]));}};
 let data;
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{serviceWorker:{controller:{postMessage(v){data=v.agenda22;}}}}});
 globalThis.localStorage={getItem:k=>k==="fd-device"?"fake":null};
 const s=fixture();s.settings.plans=[plan];
 const app={ui:{cloudSession:{user:{id:"fake"}}},state:s,margin:()=>margin(s)};
 syncNotices(app);
 assert.ok(data.notices["2027-01-04"].some(e=>e.subject==="tu tarjeta"&&e.advance));
 assert.doesNotMatch(JSON.stringify(data),/Visa|Macro|1234|112100075/);
 assert.ok(!data.notices["2027-02-04"]?.some(e=>e.subject==="tu tarjeta"));
 commit(s,cycle.total);syncNotices(app);
 assert.ok(!data.notices["2027-01-04"]?.some(e=>e.subject==="tu tarjeta"));
});
test("Columnas del banco, fechas de ambos ciclos y cuotas futuras",()=>{
 const a=read("VISA MACRO **** 0001\nCierre 23DIC26 Vencimiento 05 ENE 27\nPróximo cierre 22/01/2027 Próximo vto 04/02/27\nSaldo anterior $ 40.000\nPago mínimo $ 80.000\nTotal a pagar\n$ 1.121.000,75 USD 13,50\nCuota 1/3 $ 20.000");
 assert.equal(a.cents,112100075);assert.equal(a.usd,1350);assert.equal(a.due,"2027-01-05");assert.equal(a.closing,"2026-12-23");
 assert.equal(a.nextDue,"2027-02-04");assert.equal(a.nextClosing,"2027-01-22");
 assert.deepEqual(a.quotas,[{number:1,count:3,cents:2000000}]);
 assert.ok(!read("Próximo vencimiento 02/02/27").due);
});
for(const [text,expected] of [
 ["Pago mínimo $ 44.000\nSaldo anterior $ 999.999\nConsumos $ 32.000",null],
 ["TOTAL A PAGAR $ 250.000,02 PAGO MÍNIMO $ 25.000",25000002],
 ["Saldo actual Pesos Dólares\n1.256.111,20 15,83",125611120],
 ["SALDO ACTUAL PAGO MÍNIMO\n125.000,10 15.000,80",12500010],
 ["Total del resumen\n$ 185.000,25",18500025],
 ["Total a pagar $ 185.000\nTotal a pagar $ 120.000",null],
 ["Total a pagar $ 100.000 a favor",null],
 ["Total a pagar -$ 80.000",null],
 ["Saldo actual 185.000,00 33,25",null],
 ["Total a pagar USD 150,30",null],
 ["Total en pesos 32.450,90\nTotal en dólares 153,29",3245090],
 ["Importe total de consumos $ 89.200,00",null],
 ["Saldo actual $ 100.500\nPago mínimo $ 50.000",10050000]
])test("Resumen · "+text.split("\n")[0],()=>assert.equal(read(text).cents,expected));
test("No mezclar USD y ARS ni recuperar datos de baja confianza",()=>{
 assert.equal(read("Total en pesos 32.450,90\nTotal en dólares 153,29","USD").cents,15329);
 assert.equal(read([{text:"Total a pagar $ 500.000",quality:40}]).cents,null);
 assert.equal(read("Total a pagar $ 200.000","BRL").cents,null);
 assert.equal(read("Vto 31/02/27").due,"");
});

test("Sin vencimiento se informa la cuota, sin tocar saldo ni emitir recomendación",()=>{
 const s=fixture(),copy=structuredClone(s),r=assess(s,24000000,3,ref);
 assert.equal(r.need,"start");assert.equal(r.first,8000000);assert.equal(r.impact,undefined);
 assert.equal(r.left,undefined);assert.equal(r.history,undefined);assert.deepEqual(s,copy);
 for(const bad of ["2026-12","2026-12-30","2027-02-29","2027-13","2027-04-31","2027-01-00","2029-08-01","hoy"])
   assert.equal(assess(s,24000000,3,ref,bad),null,bad);
});
test("El mes de cobro pide precisión. El mismo día inicia otro ciclo y advierte del débito",()=>{
 const s=fixture(),f=margin(s),calc=start=>assess(s,24000000,3,ref,start);
 assert.equal(f.target,"2027-01-30");assert.equal(calc("2027-01").need,"day");
 assert.equal(calc("2027-01-29").impact,8000000);assert.equal(calc("2027-01-30").sameDay,true);
 for(const day of ["2027-01-30","2027-01-31","2027-02","2027-03-07"]){
   const r=calc(day);assert.equal(r.impact,0);assert.equal(r.left,116399925);assert.equal(r.before,r.after);
 }
});
test("Primer pago diferido respeta el límite mensual, las fechas y el redondeo a centavos",()=>{
 const s=fixture();s.settings.monthlyBudget=1200000;
 const r=assess(s,30000001,3,ref,"2027-02");
 assert.ok(!r.limited);assert.equal(r.after,r.before);
 assert.deepEqual(r.schedule.map(q=>q.period),["2027-02","2027-03","2027-04"]);
 assert.deepEqual(r.schedule.map(q=>q.cents),[10000001,10000000,10000000]);
 const y=assess(s,100,3,ref,"2027-12-31");
 assert.deepEqual(y.schedule.map(q=>q.period),["2027-12","2028-01","2028-02"]);
 assert.equal(y.schedule.reduce((a,b)=>a+b.cents,0),100);
});
test("Un resumen sin total sólo impide evaluar los meses de la compra que lo incluyen",()=>{
 const s=fixture();s.settings.cards[0].cycles["2027-04"]={total:0,dueDate:"2027-04-03"};
 const a=assess(s,24000000,3,ref,"2027-01-19"),b=assess(s,24000000,3,ref,"2027-02");
 assert.ok(!a.futureMissing);assert.ok(b.futureMissing);assert.equal(b.history,undefined);
});
test("Cuando el próximo cobro es el mes siguiente, importa el día de ese mes",()=>{
 const s=fixture(),d=new Date(2027,0,30,12);
 s.movements.push({id:"plan-2027-01-inc",date:"2027-01-30",type:"income",amount:3000000,description:"Sueldo"});
 const calc=date=>assess(s,24000000,3,d,date);
 assert.equal(calc("2027-02").need,"day");assert.equal(calc("2027-02-05").impact,8000000);
 assert.equal(calc("2027-02-28").impact,0);assert.equal(calc("2027-01").impact,8000000);
 assert.equal(calc("2027-01").possible,8000000);
});
test("Independiente y último día hábil respetan los cortes de Inicio",()=>{
 const s=fixture();s.settings.monthPlan.entries[0].lastBusinessDay=true;
 assert.equal(assess(s,24000000,3,ref,"2027-01-29").sameDay,true);
 s.settings.incomeProfile="independent";
 assert.equal(assess(s,24000000,3,ref,"2027-01").impact,8000000);
 assert.equal(assess(s,24000000,3,ref,"2027-02").impact,0);
});
test("Las sugerencias requieren cierre y vencimiento válidos en el mismo resumen",()=>{
 const c=card();assert.deepEqual(suggestions([c],now),[]);
 c.cycles["2027-02"]={closing:"2027-01-23",dueDate:"2027-02-05",total:0};
 assert.deepEqual(suggestions([c],now),[{due:"2027-02-05",label:"Visa Macro · 1234"}]);
 assert.deepEqual(suggestions([c],"2027-01-23"),[]);
 c.cycles["2027-02"].settled=true;assert.deepEqual(suggestions([c],now),[]);
 c.cycles["2027-02"]={closing:"",dueDate:"2027-02-05",total:0};
 assert.deepEqual(suggestions([c],now),[]);
});
test("Las cuotas terminadas no agrandan los compromisos futuros y una compra lejana sí los considera",()=>{
 const s=fixture();s.settings.cards[0].cycles["2027-05"]={closing:"",dueDate:"2027-05-05",total:17000000};
 assert.ok(!assess(s,24000000,3,ref,"2027-02").peak);
 assert.equal(assess(s,24000000,3,ref,"2027-03").peak.amount,17000000);
});
