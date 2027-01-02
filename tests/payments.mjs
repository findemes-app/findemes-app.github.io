import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {normalizeState} from "../storage.js";
import {getPrediction,rollPlan,monthlyPlan,installments,recurringLedger} from "../prediction.js";
import {receivables} from "../finance.js";
import {eventList} from "../agenda.js";
import {book,applyPayment,detachPayment,previousBill,monthlyServices,compatibleBills} from "../payments.js";
import {agenda,breakdown,onControlSubmit,syncNotices} from "../control.js";
import {parseLocalDate} from "../dateUtils.js";

const today="2027-01-11",p="2027-01",gas="plan-2027-01-g";
const seed=()=>normalizeState({
  movements:[{type:"income",id:"plan-2027-01-income",date:"2027-01-05",amount:1000000,description:"Sueldo"}],
  settings:{currency:"ARS",monthPlan:{currency:"ARS",rate:20,trackedMonth:p,entries:[
    {key:"income",type:"income",day:5,label:"Sueldo",cents:100000000},
    {key:"g",type:"expense",label:"Gas",provider:"Naturgy",variable:true,cents:3200000,day:18}
  ],dates:{[gas]:"2027-01-18"}}}
});
const credit=()=>{
  const a=seed();a.settings.monthPlan.entries.pop();
  a.settings.cards=[{name:"Visa",last4:"1234",id:"c",due:19,close:30,cycles:{[p]:{closing:"2026-12-30",dueDate:"2027-01-19",total:18500000}}}];
  a.settings.plans=[{id:"q",card:"c",day:19,count:3,cents:12000000,first:"2027-01-19",purchase:"2026-12-09",label:"Compra",settled:[]}];
  return a;
};
const view=(a,month=p,day=today)=>book(a,month,day);
const margin=a=>getPrediction(a.movements,a.settings,parseLocalDate(today)).margin;
const pay=(a,more={},day=today)=>applyPayment(a,{period:p,id:gas,cents:3200000,date:day,...more},day);
const debit=(id,amount=32000)=>({id,type:"expense",category:"Servicios",description:"Gas",amount,date:"2027-01-10"});
const events=a=>eventList(a,p+"-01",1,{installments,recurringLedger,receivables,monthlyPlan});
const summary="resumen-c-2027-01";
const atJan=t=>{
  const old=globalThis.Date;
  t.after(()=>{globalThis.Date=old;});
  globalThis.Date=class extends old{constructor(...args){super(...(args.length?args:[2027,0,11,12]));}};
};
test("Gas sale de pendientes, queda una vez en Movimientos y conserva el disponible",()=>{
  const a=seed(),before=margin(a);assert.equal(before.free,768000);
  assert.ok(pay(a));assert.ok(!pay(a));assert.equal(a.movements.length,2);
  const b=view(a);assert.equal(b.scheduled,0);assert.equal(b.spent,3200000);
  assert.equal(margin(a).free,before.free);assert.equal(margin(a).scheduled,0);
  assert.equal(events(a).filter(e=>e.kind==="bill").length,0);
  assert.doesNotMatch(breakdown(a,margin(a)),/Naturgy/);
  const clone=normalizeState(JSON.parse(JSON.stringify(a)));
  assert.equal(view(clone).paid[0].date,today);
  detachPayment(clone,gas,false,today);
  assert.equal(view(clone).pending[0].id,gas);assert.equal(margin(clone).free,before.free);
});
test("Se distingue el gas del mes próximo que cae antes de cobrar",()=>{
  const a=seed();a.settings.monthPlan.entries[1].day=2;
  assert.ok(pay(a,{cents:2934532}));
  const f=margin(a);
  assert.deepEqual(f.items.map(r=>[r.date,r.estimated,r.amount]),[["2027-02-02",true,29345.32]]);
  assert.match(breakdown(a,f),/feb/);assert.equal(view(a).pending.length,0);
  assert.equal(previousBill(a,view(a,"2027-02").pending[0]),2934532);
});
test("Pago anticipado se registra en enero y cancela febrero, sin imputar a enero",()=>{
  const a=seed();assert.ok(pay(a,{id:"plan-2027-02-g",period:"2027-02"}));
  assert.equal(view(a).paid.length,1);assert.equal(view(a).pending.length,1);
  assert.equal(view(a,"2027-02").pending.length,0);
});
test("Vincular y desvincular una importación no borra el gasto bancario",()=>{
  const a=seed(),m=debit("banco",34872.74);a.movements.push(m);
  assert.equal(view(a).pending[0].possible.id,"banco");
  assert.ok(pay(a,{link:m.id}));assert.equal(a.movements.length,2);
  assert.equal(view(a).paid[0].linked,true);assert.equal(view(a).spent,3487274);
  detachPayment(a,m.id,true,today);assert.ok(a.movements.includes(m));
  assert.equal(view(a).pending[0].possible,null);
});
test("Un movimiento no puede cancelar dos pagos de distintos meses",()=>{
  const a=seed();a.movements.push(debit("bank"));
  assert.ok(pay(a,{link:"bank"}));
  assert.equal(pay(a,{period:"2027-02",id:"plan-2027-02-g",link:"bank"}),false);
});
test("No se aceptan pagos futuros, fechas inexistentes, importes inválidos ni pantallas vencidas",()=>{
  const a=seed(),copy=structuredClone(a);
  for(const bad of [{cents:NaN},{cents:-1},{cents:0},{date:"2027-01-12"},{date:"2026-02-31"},{expected:1},{id:"otro"},{link:"otro"}])assert.ok(!pay(a,bad));
  assert.deepEqual(a,copy);
});
test("Atrasados y deshacer después del cambio de mes",()=>{
  const a=seed();pay(a);
  const feb="2027-02-05";a.settings.monthPlan=rollPlan(a.movements,a.settings,parseLocalDate(feb));
  assert.equal(view(a,"2027-02",feb).pending.length,1);
  detachPayment(a,gas,false,feb);
  assert.equal(view(a,"2027-02",feb).pending.length,2);
  assert.equal(view(a,p,feb).pending.length,1);
  assert.ok(pay(a,{period:"2027-02"},feb));
  assert.equal(view(a,"2027-02",feb).paid[0].month,p);
  assert.equal(view(a,"2027-02",feb).pending.length,1);
});
test("Dos abonos no descuentan las cuotas contenidas en el resumen",()=>{
  const a=credit(),initial=margin(a).free;
  assert.equal(view(a).scheduled,18500000);
  assert.ok(pay(a,{id:summary,cents:4000050,expected:18500000}));
  assert.ok(!pay(a,{id:summary,cents:4000050,expected:18500000}));
  assert.equal(view(a).scheduled,14499950);assert.equal(margin(a).free,initial);
  assert.ok(!pay(a,{id:summary,cents:14500000}));
  assert.ok(pay(a,{id:summary,cents:14499950}));assert.equal(view(a).pending.length,0);
  assert.equal(view(a).spent,18500000);assert.equal(margin(a).free,initial);
  assert.equal(view(a,"2027-02").scheduled,4000000);
  const clone=normalizeState(JSON.parse(JSON.stringify(a)));
  detachPayment(clone,clone.movements[1].id,false,today);
  assert.equal(view(clone).scheduled,4000050);assert.equal(margin(clone).free,initial);
  assert.ok(pay(clone,{id:summary,cents:4000050}));assert.equal(view(clone).scheduled,0);
});
test("Un resumen permite vincular un pago bancario y deshacerlo",()=>{
  const a=credit();a.movements.push(debit("bank",65000));
  assert.ok(pay(a,{id:summary,link:"bank"}));assert.equal(view(a).scheduled,12000000);
  detachPayment(a,"bank",true,today);assert.equal(view(a).scheduled,18500000);
  assert.equal(a.movements.length,2);assert.equal(view(a).paid.length,0);
});
test("Una cuota previamente abonada descuenta solo su valor del total",()=>{
  const a=credit();a.movements.push(debit("cuota-q-0",40000));
  assert.equal(view(a).scheduled,14500000);assert.equal(view(a).spent,4000000);
  assert.ok(pay(a,{id:summary,cents:14500000}));assert.equal(view(a).spent,18500000);
  detachPayment(a,"cuota-q-0",false,today);assert.equal(view(a).scheduled,4000000);
});
test("Servicio a crédito figura en la tarjeta sin duplicar la salida de caja",()=>{
  const a=credit();a.settings.monthPlan=seed().settings.monthPlan;
  a.settings.plans[0].billId=gas;a.settings.plans[0].purchase=today;
  assert.equal(view(a).transfers.length,1);assert.equal(view(a).spent,0);
  assert.equal(view(a).scheduled,18500000);
});
test("Cuota suelta no admite pagos parciales, saldo en blanco pide resumen",()=>{
  const a=credit();a.settings.cards[0].cycles[p].total=0;
  assert.ok(!pay(a,{id:"cuota-q-0",cents:1}));assert.ok(pay(a,{id:"cuota-q-0",cents:4000000}));
  assert.equal(view(a).pending.length,0);
  a.settings.plans=[];assert.equal(view(a).pending[0].kind,"empty");
});
test("Se preservan los pagos y omisiones anteriores de 2.2",()=>{
  const a=seed();a.movements.push(debit(gas));
  assert.equal(view(a).spent,3200000);assert.equal(view(a).pending.length,0);
  const b=seed();b.settings.monthPlan.ignored={[gas]:true};
  assert.equal(view(b).spent,0);assert.equal(view(b).omitted.length,1);
});
test("Gastos recurrentes, vinculación automática y desvinculación",()=>{
  const a=seed();a.settings.monthPlan.entries.pop();
  a.movements.push({...debit("src"),date:"2026-12-10",recurring:{enabled:true,frequency:"monthly"}},debit("bank"));
  assert.equal(view(a).spent,3200000);assert.equal(view(a).pending.length,0);
  detachPayment(a,"bank",true,today);
  const r=view(a).pending[0];assert.equal(r.kind,"rec");assert.equal(view(a).spent,0);
  assert.ok(pay(a,{id:r.id}));assert.equal(view(a).paid.length,1);
});
test("Calendario filtra el día y cambia de vencimiento a pago real",t=>{
  atJan(t);const a=seed();let html=agenda(a,0,"2027-01-18");
  assert.equal(html.match(/data-action="select23" aria-pressed/g).length,31);
  assert.match(html,/Marcar pagado/);assert.match(html,/Naturgy/);
  assert.doesNotMatch(agenda(a,0,"2027-01-04"),/Naturgy/);
  pay(a);assert.doesNotMatch(agenda(a,0,"2027-01-18"),/Naturgy/);
  assert.match(agenda(a,0,today),/Pagado el/);
  assert.equal(agenda(a,1).match(/data-action="select23" aria-pressed/g).length,28);
});
test("El calendario lista todos los eventos de un mismo día",t=>{
  atJan(t);const a=credit();a.settings.monthPlan=seed().settings.monthPlan;
  a.settings.monthPlan.dates[gas]="2027-01-19";
  const html=agenda(a,0,"2027-01-19");assert.match(html,/Naturgy/);assert.match(html,/Visa/);
  assert.equal(html.match(/data-action="pay23"/g).length,2);
});
test("Un gasto sin fecha queda pendiente, sin inventar un vencimiento",t=>{
  atJan(t);const a=seed();a.settings.monthPlan.dates={};a.settings.monthPlan.entries[1].day=0;
  assert.ok(view(a).pending[0].undated);assert.doesNotMatch(agenda(a,0),/Naturgy/);
});
test("Avisos del dispositivo descartan un vencimiento ya pagado",t=>{
  atJan(t);const a=seed();let result;
  const before=Object.getOwnPropertyDescriptor(globalThis,"navigator"),prior=globalThis.localStorage;
  t.after(()=>{if(before)Object.defineProperty(globalThis,"navigator",before);else delete globalThis.navigator;globalThis.localStorage=prior;});
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{serviceWorker:{controller:{postMessage(data){result=data.agenda22.notices;}}}}});
  globalThis.localStorage={getItem:k=>k==="fd-device"?"demo":null};
  const app={state:a,ui:{cloudSession:{user:{id:"demo"}}},margin:()=>margin(a)};
  syncNotices(app);assert.ok(result["2027-01-17"][0].advance);assert.ok(result["2027-01-18"]);
  pay(a);syncNotices(app);assert.ok(!result["2027-01-17"]);assert.ok(!result["2027-01-18"]);assert.ok(result["2027-02-17"]);
});
function fixture(t){
  atJan(t);
  const old=Object.fromEntries(["history","window","confirm","alert","FormData"].map(k=>[k,globalThis[k]]));
  t.after(()=>Object.assign(globalThis,old));
  const app={state:seed(),ui:{},updateSettings(v){Object.assign(this.state.settings,v)}};
  globalThis.alert=msg=>{throw Error(msg);};
  globalThis.confirm=()=>true;globalThis.window={scrollTo(){}};globalThis.history={replaceState(){}};
  globalThis.FormData=class extends Map{constructor(f){super(Object.entries(f.values))}};
  app.save=values=>onControlSubmit(app,{dataset:{form:"bill22"},values:{provider:"Naturgy",amount:"36200.50",date:"2027-01-18",status:"pending",frequency:"variable",notify:"on",...values}});
  return app;
}
test("Gas y Naturgy permiten actualizar la misma factura con su fecha real de pago",t=>{
  const app=fixture(t);delete app.state.settings.monthPlan.entries[1].provider;
  assert.equal(compatibleBills(app.state.settings.monthPlan.entries,"Naturgy",p).length,1);
  app.save({status:"paid",paidOn:"2027-01-09"});
  assert.equal(app.state.movements[0].date,"2027-01-09");assert.equal(view(app.state).spent,3620050);
  assert.equal(view(app.state).pending.length,0);assert.equal(app.ui.bookTab,"paid");
  assert.equal(monthlyServices(app.state,p).length,1);
  assert.throws(()=>app.save({status:"paid"}));assert.equal(app.state.movements.length,2);
});
test("Una factura puntual no reaparece y una fija repite su valor al mes siguiente",t=>{
  const app=fixture(t);app.save({provider:"Reparación",frequency:"once"});
  app.save({provider:"Alquiler",frequency:"fixed",amount:400000});
  assert.equal(view(app.state).pending.length,3);
  assert.deepEqual(view(app.state,"2027-02").pending.map(r=>r.label).sort(),["Alquiler","Naturgy"]);
  assert.equal(monthlyServices(app.state,p).length,2);
});
test("Una factura futura no cambia la fecha o el monto del mes en curso",t=>{
  const app=fixture(t);app.state.settings.monthPlan.dates={};
  app.save({existing:"g",date:"2027-02-04",amount:"65000.30"});
  const now=view(app.state).pending[0],next=view(app.state,"2027-02").pending[0];
  assert.ok(now.estimated);assert.equal(now.date,"2027-01-18");assert.equal(now.cents,3200000);
  assert.equal(next.cents,6500030);assert.equal(next.date,"2027-02-04");
});
test("Una cancelación no muta los datos guardados",t=>{
  const app=fixture(t);globalThis.confirm=()=>false;
  const original=structuredClone(app.state);app.save({status:"paid"});
  assert.deepEqual(app.state,original);
});
test("El caché de la app cubre todos los módulos estáticos y dinámicos",()=>{
  const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
  const sw=read("sw.js"),handlers={};
  const ctx={self:{addEventListener:(name,fn)=>handlers[name]=fn},URL,Response,Request,Intl,Date};
  vm.runInNewContext(sw,ctx);
  const shell=vm.runInNewContext("APP_SHELL",ctx);
  const seen=new Set(),visit=url=>{
    if(seen.has(url))return;
    seen.add(url);assert.ok(shell.includes(url),url);
    const src=read(url.split("?")[0]);
    for(const [,ref] of src.matchAll(/(?:from\s*|import\s*\(\s*)["']\.\/([^"']+\.js\?v=\d+)["']/g))visit(ref);
  };
  for(const [,ref] of read("index.html").matchAll(/(?:href|src)="([^"]+\?v=\d+)"/g))visit(ref);
  assert.ok(seen.has("notebook.js?v=25")&&seen.has("payments.js?v=25"));
});


test("El service worker guarda los módulos nuevos, los sirve sin red y los renueva al reconectar",async()=>{
  const handler={},memory=new Map(),origin="https://ejemplo.test";
  const url=x=>new URL(x.url||x,origin).href;
  class LocalRequest extends Request{constructor(path,init){super(url(path),init);}}
  const cache={
    addAll:requests=>requests.forEach(req=>memory.set(req.url,new Response("guardado "+req.url))),
    match:req=>memory.get(url(req))?.clone(),put:(req,r)=>memory.set(url(req),r.clone())
  };
  let online=false;
  const ctx={self:{location:{origin},skipWaiting(){},addEventListener:(name,fn)=>handler[name]=fn},
    caches:{open:async()=>cache},URL,Response,Request:LocalRequest,Intl,Date,
    fetch:async()=>{if(!online)throw Error("Sin red");return new Response("renovado");}};
  vm.runInNewContext(readFileSync(new URL("../sw.js",import.meta.url),"utf8"),ctx);
  let result;
  handler.install({waitUntil:p=>result=p});await result;
  const request=async file=>{
    handler.fetch({request:new LocalRequest(file),respondWith:p=>result=p});
    return (await result).text();
  };
  for(const path of ["advisor.js?v=251","statement.js?v=25","notebook.js?v=25","payments.js?v=25","styles.css?v=29","index.html"])
    assert.equal(await request(path),"guardado "+origin+"/"+path);
  online=true;assert.equal(await request("payments.js?v=25"),"renovado");
  online=false;assert.equal(await request("payments.js?v=25"),"renovado");
});

test("La actualización conserva el lector local y no retira la versión anterior si falla la instalación",async()=>{
  const events={}, keys=new Set(["findemes-v32","fd-reader-v1","otra-app"]);
  let fail=true,ready=false,claimed=false,task;
  const ctx={self:{skipWaiting(){ready=true;},clients:{claim(){claimed=true;}},
      addEventListener:(name,fn)=>events[name]=fn},
    caches:{keys:async()=>[...keys],delete:k=>keys.delete(k),
      open:async k=>{keys.add(k);return {async addAll(){if(fail)throw Error("Sin red");}};}},
    Request:class {},Intl,Date};
  vm.runInNewContext(readFileSync(new URL("../sw.js",import.meta.url),"utf8"),ctx);
  const run=name=>{events[name]({waitUntil:p=>task=p});return task;};
  await assert.rejects(run("install"),/Sin red/);
  assert.ok(keys.has("findemes-v32")&&!ready&&!claimed);
  fail=false;await run("install");assert.ok(ready&&keys.has("findemes-v32"));
  await run("activate");assert.ok(claimed);
  assert.deepEqual([...keys],["fd-reader-v1","otra-app","findemes-v33"]);
});

test("El banco de humor cubre cada posición sin repetir remates entre días ni usar los descartados",()=>{
  const ctx={self:{addEventListener(){}},URL,Response,Request,Intl,Date};
  vm.runInNewContext(readFileSync(new URL("../sw.js",import.meta.url),"utf8"),ctx);
  const bank=vm.runInNewContext("humor",ctx);
  assert.deepEqual(Array.from(bank,a=>a.length),[32,32,32,32,32,32,4,4]);
  const days=new Map();
  for(const [group,items] of bank.entries())for(const [i,text] of items.entries()){
    assert.equal(typeof text,"string");
    assert.ok(text.trim().length>=20&&text.length<=155,text);
    const slot=group<6?Math.floor(group/3)*36+i:(group-6)*36+32+i;
    if(days.has(text))assert.equal(days.get(text),slot);
    days.set(text,slot);
  }
  const all=[...days.keys()].join("\n");
  for(const excerpt of ["jueves porque tengo reintegro","Mi viejo me enseñó","abajo dice cuánto gasté","ocho meses","tu versión de junio",
    "Mis gastos se enteraron","El viernes hago excepciones","vacaciones según el clima","tiene más constancia","qué lento pasa el mes",
    "viajo al supermercado","varias empresas entran en crisis","tener gustos todos los días","me lo merezco","Mercado Libre aburrido","el restaurante por la comida","Hoy traje vianda"])
    assert.ok(all.includes(excerpt),excerpt);
  assert.doesNotMatch(all,/también me miraron|problemas de permanencia|son correspondencia|sueldo ejecutivo|mi relación más estable|por kilo y no|aument[oó] de sueldo/i);
});
