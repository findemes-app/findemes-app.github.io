import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {App} from "../App.js";
import {normalizeState} from "../storage.js";
import {getDashboardMetrics} from "../calculations.js";
import {documentFields} from "../receiptParser.js";
import {dateIn,shift,protectionLog,eventList,cardName} from "../agenda.js";
import {monthlyPlan,getPrediction,installments,firstDue,recurringLedger,comparePurchase} from "../prediction.js";
import {receivables} from "../finance.js";
import {getCalculatorResult} from "../CalculatorModal.js";
import {keepGoal,onControlSubmit,saveDates,agenda,breakdown} from "../control.js";
const jan=new Date(2027,0,10,12);
const months=(s,day="2027-01-01")=>eventList(s,day,2,{monthlyPlan,installments,recurringLedger,receivables});
const income=(month="01",amount=1000000)=>({id:"plan-2027-"+month+"-income",description:"Sueldo",type:"income",date:"2027-"+month+"-10",amount});
const expense=(amount,id="mov",date="2027-01-11")=>({id,date,description:"Gasto",category:"Otros",type:"expense",amount});
const user=()=>normalizeState({movements:[income()],settings:{currency:"ARS",monthPlan:{currency:"ARS",rate:20,trackedMonth:"2027-01",entries:[{key:"income",type:"income",label:"Sueldo",day:10,cents:100000000}]}}});
const margin=(s,date=jan)=>getPrediction(s.movements,s.settings,date).margin;
const card=()=>({id:"v",name:"Visa Macro",last4:"4321",close:22,due:2,cycles:{"2027-02":{closing:"2027-01-22",dueDate:"2027-02-02",total:18500000}}});
const withCard=()=>{let s=user();s.settings.cards=[card()];s.settings.plans=[{id:"p",card:"v",label:"Heladera",cents:12000000,count:3,first:"2027-02-02",purchase:"2027-01-10",day:2}];return s;};
test("El caso de Inicio se concilia al centavo y permite identificar el pago pendiente",()=>{
 const s=user();s.movements=[income("01",3125000),expense(27350.40,"ticket","2027-01-10")];
 s.settings.monthPlan.entries.push({label:"Servicios",key:"serv",type:"expense",day:15,cents:20000000});
 const f=margin(s);assert.equal(f.free,2272649.60);assert.equal(f.protected.remaining,62500000);
 assert.match(breakdown(s,f),/Servicios/);
});
test("Reserva completa, riesgo por vencimientos y consumo efectivo se distinguen",()=>{
 const s=user();const initial=margin(s);
 assert.equal(initial.protected.percent,100);
 s.settings.monthPlan.entries.push({label:"Luz",key:"Luz",type:"expense",cents:83000000,day:20});
 assert.equal(margin(s).protected.risk,3000000);assert.equal(margin(s).protected.used,0);
 s.movements.push(expense(830000,"plan-2027-01-Luz","2027-01-10"));
 const f=margin(s);assert.equal(f.protected.risk,0);assert.equal(f.protected.used,3000000);assert.equal(f.protected.percent,85);
});
test("La reserva retenida se conserva al cobrar sin volver a restar depósitos o transferencias",()=>{
 for(const n of [0,30000,80000]){
  const s=user();s.settings.pilotDeposits={"ARS-2027-01-10":n*100};
  s.movements.push({...expense(20000,"ah","2027-01-10"),category:"Ahorro"});
  s.settings.protection={ARS:protectionLog(s.settings,margin(s).savings)};
  assert.equal(margin(s).free,800000);
  s.movements.push(income("02"));const f=margin(s,new Date(2027,1,10));
  assert.equal(f.free,1600000);assert.equal(f.protected.history[0].kept,20000000);
 }
});
test("El ahorro gastado no vuelve en el próximo período",()=>{
 const s=user();s.settings.protection={ARS:{"2027-01-10":20000000}};
 s.movements.push(expense(900000),income("02"));
 assert.equal(margin(s,new Date(2027,1,10)).free,800000);
 assert.equal(margin(s,new Date(2027,1,10)).protected.older,10000000);
});
test("El resumen reemplaza cuotas y se cancela una sola vez",()=>{
 const s=withCard();assert.equal(margin(s).scheduled,185000);
 assert.equal(installments(s.settings,s.movements).filter(r=>!r.paid).length,3);
 s.movements.push(expense(185000,"resumen-v-2027-02","2027-01-10"));
 assert.equal(margin(s).free,615000);assert.equal(margin(s).scheduled,0);
 assert.equal(months(s).filter(e=>e.kind==="card").length,0);
 s.movements.pop();assert.equal(margin(s).scheduled,185000);
});
test("Pagos parciales anteriores y compras posteriores al cierre",()=>{
 const s=withCard(),c=s.settings.cards[0];
 s.movements.push(expense(40000,"cuota-p-0","2027-01-10"));
 assert.equal(margin(s).scheduled,145000);
 assert.equal(firstDue("2027-01-22",c),"2027-02-02");
 assert.equal(firstDue("2027-01-23",c),"","Sin fecha confirmada después del cierre");
 c.cycles["2027-02"].dueDate="2027-02-05";
 assert.equal(firstDue("2027-01-20",c),"2027-02-05");
 assert.equal(cardName(c),"Visa Macro · 4321");
});
test("¿Me alcanza? proyecta el resumen y luego las cuotas restantes",()=>{
 const s=withCard(),m=comparePurchase(s,{cash:100000,financed:120000,count:3,first:"2027-02-02",day:2,free:25000000},jan);
 assert.equal(m.months[1].existing,18500000);assert.equal(m.months[2].existing,4000000);
});
test("El día 31 se ajusta a febrero y una fecha confirmada rige solo para su mes",()=>{
 const s=user(),p=s.settings.monthPlan;
 const r={type:"expense",day:31,key:"G",label:"Gas",cents:100000,exactDate:"2027-01-28"};
 p.entries.push(r);saveDates(p,r,"2027-01-10");
 assert.deepEqual(months(s).filter(x=>x.label==="Gas").map(e=>[e.date,e.estimated]),[["2027-01-28",false],["2027-02-28",true]]);
 p.ignored={"plan-2027-01-G":true};assert.equal(months(s).filter(e=>e.label==="Gas").length,1);
 assert.equal(dateIn("2028-01-31",1,31),"2028-02-29");
 assert.equal(shift("2027-01-01",-1),"2026-12-31");
});
test("Factura con emisión, vencimiento, total y período",()=>{
 const b=documentFields("EDENOR\nFactura\nEmisión 20/12/26\nPeríodo 12/2026\nVto 05/01/2027\nTotal a pagar $ 32.500,80\nCAE Vencimiento 31/12/26","bill","2026-12-30");
 assert.equal(b.date,"2026-12-20");assert.equal(b.due,"2027-01-05");assert.equal(b.cents,3250080);assert.equal(b.period,"12/2026");
});
test("Solo alias y últimos cuatro. No se captura el mínimo ni datos reservados",()=>{
 const r=documentFields("VISA MACRO\n0000 1111 2222 3333\nCOD 555\nCierre 22/01/27\nVencimiento 02/02/2027\nPago mínimo $ 45.000\nTotal del resumen $ 185.000\nCuota 1/3 $ 20.000","card","2027-01-30");
 assert.deepEqual(r,{name:"Visa Macro",last4:"3333",closing:"2027-01-22",due:"2027-02-02",cents:18500000,quotas:[{number:1,count:3,cents:2000000}]});
 assert.equal(documentFields("Saldo actual $ 120.000\nUSD 20","card","2026-12-30").cents,null);
});
test("Cliente y transferencia se diferencian de gastos",()=>{
 assert.equal(documentFields("Factura C\nCliente: Estudio Sur\nImporte total $ 25.000","income","2026-12-30").name,"Estudio Sur");
 assert.equal(documentFields("Transferencia\nDestinatario: Juan\nMonto $14.200","expense","2026-12-30").name,"Juan");
});
test("Calculadora local, operadores, porcentaje, precedencia y división por cero",()=>{
 const calc=expression=>getCalculatorResult({expression},"ARS").replace(/\s/g,"");
 assert.equal(calc("25.000+1.200,50*2"),"$27.401");
 assert.equal(calc("100*20%"),"$20");assert.equal(calc("(800-300)/2"),"$250");assert.match(calc("3/0"),/Revis/);
});
test("El gasto común no se convierte en una compra de tarjeta por un selector oculto",()=>{
 const form={dataset:{form:"expense"},elements:{creditCard:{}},querySelector:()=>({disabled:true})};
 assert.equal(onControlSubmit({},form),false);
});
test("Vista completa y edición de perfiles con estado 2.1 sin migración",t=>{
 const prior=globalThis.window;globalThis.window={location:{hash:""}};
 t.after(()=>{globalThis.window=prior;});
 const app=new App({});app.state=withCard();app.ui.showAuth=false;app.ui.localOnly=true;
 const encoded=JSON.stringify(app.state);
 for(const view of ["dashboard","settings","cards","month","calendar","bill","history","budget","simulate","prediction","collections","movements","week"]){
  app.ui.view=view;
  const html=app.renderView({...app.state,metrics:getDashboardMetrics(app.state.movements,app.state.settings),filters:app.ui.filters});
  assert.ok(html.length>100,view);assert.doesNotMatch(html,/NaN|undefined|Invalid Date/);
 }
 for(const modal of ["expense","calculator","income"]){app.ui.modal=modal;assert.match(app.renderModal(),/<form /);}
 assert.equal(JSON.stringify(app.state),encoded);
});
test("El aviso anticipado usa un envío existente y el siguiente no repite ni muestra montos",async()=>{
 const cache=new Map(),listeners={};
 const scope={self:{addEventListener:(kind,fn)=>listeners[kind]=fn},caches:{open:async()=>({match:async k=>cache.get(k)?.clone(),put:(k,val)=>cache.set(k,val)})},Response,Intl,Date};
 vm.runInNewContext(readFileSync(new URL("../sw.js",import.meta.url),"utf8"),scope);
 const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(new Date());
 cache.set("./__reminders",new Response(JSON.stringify({notices:{[date]:[{subject:"Edenor",advance:true}]}})));
 assert.match(await scope.reminder22({}),/Mañana vence Edenor/);
 assert.equal(await scope.reminder22({}),undefined);
});


test("Guardar servicios, resumen y compra con el flujo de la app, sin pagar hasta confirmar",t=>{
 const saved=Object.fromEntries(["window","history","FormData","confirm","Date"].map(k=>[k,globalThis[k]]));
 t.after(()=>Object.assign(globalThis,saved));
 globalThis.Date=class extends saved.Date{constructor(...a){super(...(a.length?a:[2027,0,10,12]));}};
 globalThis.window={location:{hash:""},scrollTo(){}};
 globalThis.history={replaceState(){}};
 globalThis.confirm=()=>true;
 globalThis.FormData=class extends Map{constructor(x){super(Object.entries(x.values))}};
 const app=new App({querySelector:()=>null});app.state=user();app.ui.showAuth=false;app.ui.localOnly=true;
 app.render=()=>{};app.persist=()=>keepGoal(app);
 function submit(type,values,index="-1"){
   return app.handleSubmit({preventDefault(){},target:{values,dataset:{form:type,index},querySelectorAll:()=>[]}});
 }
 submit("bill22",{amount:30000,provider:"Edenor",mode:"exact",date:"2027-01-12",repeat:"on",notify:"on",status:"pending"});
 assert.equal(app.state.movements.length,1);assert.equal(app.margin().free,770000);
 assert.equal(months(app.state).filter(e=>e.label==="Edenor").length,2);
 submit("card22",{alias:"Visa",last4:"4321",close:"2027-01-22",due:"2027-02-03",total:"35000"});
 assert.equal(app.margin().free,735000);
 app.recordCardPurchase({card:"0",label:"Edenor",total:30000,count:1,first:"2027-02-03",purchase:"2027-01-10"});
 assert.equal(app.margin().free,765000);
 assert.equal(months(app.state).filter(e=>e.label==="Edenor"&&e.date.startsWith("2027-01")).length,0);
 const rows=installments(app.state.settings,app.state.movements);
 const index=rows.findIndex(r=>r.statement);
 app.cardAction("pay-card",index);app.cardAction("pay-card",index);
 assert.equal(app.margin().free,765000);
 assert.equal(app.state.movements.length,2);
 const copy=normalizeState(JSON.parse(JSON.stringify(app.state)));
 assert.equal(getPrediction(copy.movements,copy.settings).margin.free,765000);
});
test("Una factura ya pagada desaparece de los avisos. La estimación sigue el próximo mes",()=>{
 const s=user(),plan=s.settings.monthPlan;
 plan.entries.push({label:"Luz",provider:"Edenor",key:"abc",day:15,type:"expense",cents:3200000,variable:true});
 plan.invoices={"plan-2027-01-abc":3800000};
 const entry=months(s).find(x=>x.kind==="bill");
 assert.equal(entry.amount,3800000);
 s.movements.push(expense(38000,"plan-2027-01-abc"));
 const bills=months(s).filter(x=>x.kind==="bill");
 assert.equal(bills.length,1);assert.equal(bills[0].date,"2027-02-15");assert.equal(bills[0].amount,3800000);
});

