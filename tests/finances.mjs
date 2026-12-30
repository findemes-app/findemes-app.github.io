// Ejecutar con Node >= 22.7: node --test tests/*.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {monthlyPlan,getPrediction,salaryDate,installments,rollPlan,recurringLedger} from "../prediction.js";
import {savingsFor,receivables,serviceKey} from "../finance.js";
import {invoiceFor} from "../planTools.js";
import {getDashboardMetrics,monthlySummaries} from "../calculations.js";
import {normalizeState} from "../storage.js";
import {parseReceipt} from "../receiptParser.js";
import {IndependentModePanel} from "../IndependentModePanel.js";
import {todayISO} from "../dateUtils.js";
import {saveRemoteState} from "../cloud.js";
const jan=new Date(2027,0,10,12),feb=new Date(2027,1,10,12);
const payment=(id,amount,description="Edesur",date="2027-01-10",category="Servicios")=>({id,amount,date,description,category,type:"expense"});
const income=(amount=2500000,date="2027-01-10",id="plan-2027-01-income")=>({id,type:"income",amount,description:"Sueldo",date});
const make=(rate=20,pay=10,due=20,amount=32500)=>normalizeState({movements:[income(2500000,"2027-01-"+String(pay).padStart(2,"0"))],settings:{
  currency:"ARS",salaryPlan:{currency:"ARS",income:250000000,fixed:amount*100},
  monthPlan:{trackedMonth:"2027-01",currency:"ARS",links:{},rate,entries:[
    {key:"income",label:"Sueldo",type:"income",day:pay,cents:250000000},
    {key:"Luz",label:"Luz",type:"expense",day:due,cents:amount*100}
  ]}
}});
const cash=(s,ref=jan)=>getPrediction(s.movements,s.settings,ref).margin;
const light="plan-2027-01-Luz";

test("El primer sueldo aún no cobrado no genera una reserva ni un ingreso",()=>{
  const s=make();s.settings.monthPlan.entries.pop();
  const f=cash(s,new Date(2027,0,8,12));
  assert.equal(f.reserve,0);assert.equal(f.free,0);assert.equal(f.recorded,0);
  assert.equal(monthlySummaries(s.movements,s.settings,new Date(2027,0,8)).length,0);
});
test("20% del sueldo efectivo. Registrar ahorro o separarlo en el piloto no lo descuenta dos veces",()=>{
  const s=make();
  assert.equal(cash(s).free,1967500);
  s.movements[0].amount=2000000;
  assert.equal(cash(s).reserve,400000);
  s.settings.pilotDeposits={"ARS-2027-01-10":10000000};
  assert.equal(cash(s).savings.remaining,30000000);
  assert.equal(cash(s).free,1567500);
  s.movements.push(payment("ah",300000,"Ahorro","2027-01-10","Ahorro"));
  assert.equal(cash(s).savings.remaining,0);
  assert.equal(cash(s).free,1567500);
  assert.equal(getDashboardMetrics(s.movements,s.settings,jan).spentMonth,0);
  s.settings.pilotDeposits["ARS-2027-01-10"]+=200000;
  assert.equal(cash(s).free,1565500);
});
test("El ahorro confirmado sigue protegido después del cambio de mes y del próximo cobro",()=>{
  const s=make();s.settings.monthPlan.entries.pop();
  s.settings.pilotDeposits={"ARS-2027-01-11":50000000};
  assert.equal(cash(s,new Date(2027,1,1)).reserve,500000);
  s.movements.push(income(2500000,"2027-02-10","plan-2027-02-income"));
  assert.equal(cash(s,feb).reserve,1000000);
  assert.equal(cash(s,feb).free,4000000);
});
test("Lectura de factura, actualización, pago y borrado sin duplicación",()=>{
  const r=parseReceipt("EDESUR\nEmisión 10/01/2027\nTotal a pagar $ 38.000","2027-01-10","ARS");
  assert.equal(serviceKey(r.description),"luz");
  const s=make();assert.ok(invoiceForForTest(s,r.cents));
  assert.equal(s.movements.length,1);
  assert.equal(cash(s).free,1962000);
  s.movements.push(payment(light,38000));
  assert.equal(cash(s).scheduled,0);
  assert.equal(cash(s).free,1962000);
  assert.equal(cash(s).purchase-1950000,12000);
  s.movements.pop();
  assert.equal(cash(s).scheduled,38000);
  assert.equal(invoiceForForTest(s,0),false);
});
function invoiceForForTest(s,n){
  const month=todayISO().slice(0,7);
  const copy=structuredClone(s);
  const key="plan-"+month+"-Luz";
  const ok=invoiceFor(copy,key,n);
  if(ok)s.settings.monthPlan.invoices={[light]:copy.settings.monthPlan.invoices[key]};
  return ok;
}
test("240 casos de servicios variables: el pago reemplaza la previsión y solo se reserva el próximo vencimiento si corresponde",()=>{
  let cases=0,bridges=0;
  for(const pay of [2,10,15,28,31])for(const due of [1,6,16,20,29,31])for(const rate of [0,5,20,35])
    for(const [est,actual] of [[32500,38000],[50000,48900.35]]){
      const s=make(rate,pay,due,est),ref=new Date(2027,0,pay,12);
      const next=due<Math.min(pay,28)?1:0;
      assert.equal(cash(s,ref).scheduled,est*(1+next));
      s.movements.push(payment("b",actual,"EDESUR",s.movements[0].date));
      const unlinked=cash(s,ref);
      assert.equal(unlinked.review,true);
      assert.ok(!unlinked.items.some(x=>x.date?.startsWith("2027-01")));
      s.settings.monthPlan.links[light]="b";
      const f=cash(s,ref);
      assert.equal(f.review,false);
      assert.equal(f.items.length,next);
      assert.equal(Math.round(f.free*100),2500000*(100-rate)-Math.round(actual*100)*(1+next));
      cases++;bridges+=next;
    }
  assert.equal(cases,240);assert.equal(bridges,104);
});
test("Servicio sin estimar, omisión mensual y vuelta a importe fijo",()=>{
  const s=make(20,10,20,0);
  assert.equal(cash(s).review,true);
  s.settings.monthPlan.ignored={[light]:true};
  assert.equal(cash(s).review,false);
  assert.equal(cash(s).free,2000000);
  const z=make();
  z.settings.monthPlan.entries[1].variable=false;
  z.movements.push(payment(light,34567));
  assert.equal(monthlyPlan(z.movements,z.settings,feb)[1].amount,32500);
});
test("El importe facturado se conserva en pendientes al pasar de mes",()=>{
  const s=make();
  s.settings.monthPlan.invoices={[light]:3800000};
  const p=rollPlan(s.movements,s.settings,feb);
  assert.equal(p.arrears[0].cents,3800000);
  assert.equal(rollPlan(s.movements,{...s.settings,monthPlan:p},feb),null);
});
test("Un movimiento ya relacionado a un recurrente no se usa como otro pago",()=>{
  const s=make();
  const gas={...payment("g",1000,"Gas","2026-12-01"),recurring:{enabled:true,frequency:"monthly"}};
  s.movements.push(gas,payment("p",1150,"Gas"));
  s.settings.recurringResolved={"g@2027-01-01":"p"};
  const ledger=recurringLedger(s.movements,s.settings,feb);
  assert.equal(ledger.pending.length,1);
  assert.equal(ledger.pending[0].amount,1150);
  assert.equal(monthlyPlan(s.movements,s.settings,jan)[1].options.length,0);
});
test("Mixto e independiente: solo entra lo cobrado y se conserva la configuración de sueldo",()=>{
  const s=make();
  s.settings.receivables={a:{label:"Trabajo",date:"2027-01-11",cents:20000000}};
  s.settings.incomeProfile="mixed";
  assert.equal(cash(s).free,1967500);
  s.movements.push({...income(200000,"2027-01-10","a1"),description:"Trabajo"});
  s.settings.receivedFor={a:"a1"};
  assert.equal(receivables(s.movements,s.settings,jan).length,0);
  assert.equal(cash(s).reserve,540000);
  s.settings.incomeProfile="independent";
  assert.equal(cash(s).target,undefined);
  assert.equal(cash(s).reserve,540000);
  assert.equal(cash(s).span,22);
  assert.equal(cash(s).free,2127500);
  s.settings.excludeFromGoal={a1:true};
  assert.equal(cash(s).reserve,500000);
  assert.equal(s.settings.monthPlan.entries.length,2);
  assert.equal(normalizeState(JSON.parse(JSON.stringify(s))).settings.receivedFor.a,"a1");
});
test("Un ingreso recurrente solo sugiere el cobro. Un turno futuro no figura cobrado",()=>{
  const m={...income(50000),description:"Honorarios",recurring:{enabled:true,frequency:"monthly"}};
  const s={incomeProfile:"independent",currency:"ARS",independentPeriod:todayISO().slice(0,7),independentMode:{expectedSessions:10,sessionValue:50000,fixedExpenses:400000}};
  assert.equal(receivables([m],s,feb).length,1);
  assert.equal(savingsFor([m],s,feb).base,0);
  const html=IndependentModePanel({state:{settings:s}});
  assert.match(html,/Si cobrás todo lo previsto/);
  assert.doesNotMatch(html,/ya atendiste|Ingresos confirmados/);
  s.independentPeriod="2025-11";
  assert.match(IndependentModePanel({state:{settings:s}}),/10 previstos/);
});
test("1860 fechas de sueldo y 480 planes de cuotas con centavos",()=>{
  for(let y=2027;y<=2031;y++)for(let m=0;m<12;m++)for(let d=1;d<=31;d++){
    assert.equal(salaryDate({day:d},new Date(y,m,15)),[y,String(m+1).padStart(2,"0"),String(Math.min(d,new Date(y,m+1,0).getDate())).padStart(2,"0")].join("-"));
  }
  for(const first of ["2027-01-31","2027-04-30","2027-02-28","2028-02-29"])for(let count=1;count<=120;count++){
    const cents=10000000+count*31+1, payments=installments({plans:[{id:"tar",first,count,day:31,cents}]},[]);
    assert.equal(payments.length,count);assert.equal(payments.reduce((n,m)=>n+m.cents,0),cents);
    assert.ok(payments.every(r=>new Date(r.date).toISOString().startsWith(r.date)));
  }
});
test("Guardar y volver a abrir conserva vínculos, importes y perfil. Los conflictos no se pisan",async t=>{
  const s=make();s.settings.monthPlan.invoices={[light]:3800000};
  s.settings.incomeProfile="mixed";
  s.settings.receivables={x:{label:"Diseño",cents:3000000}};
  let copy=normalizeState(s);
  for(let i=0;i<8;i++)copy=normalizeState(JSON.parse(JSON.stringify(copy)));
  assert.deepEqual(copy,normalizeState(s));
  const session={user:{id:"prueba"},expires:Date.now()+3600000,revision:"2026-01-01T12:00:00.000Z"};
  const calls=[];
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    const payload=JSON.parse(opts.body);
    calls.push([new URL(url).searchParams.get("updated_at"),payload.updated_at]);
    return Response.json(calls.length<=2?[{updated_at:payload.updated_at}]:[]);
  });
  await Promise.all([saveRemoteState(session,s),saveRemoteState(session,copy)]);
  assert.equal(calls[1][0],"eq."+calls[0][1]);
  await assert.rejects(()=>saveRemoteState(session,s),/cambios en la nube/);
});
