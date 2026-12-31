import * as ui22 from "./control.js?v=22";
import {savingsFor, profileOf, isVariable, serviceKey, invoiceValue, centsOf, receivables} from "./finance.js?v=22";
import {profiles, collections, collect, registerGoal, invoiceFor, suggestBill} from "./planTools.js?v=22";
import { setupReceipt } from "./receipt.js?v=22";
import { amountValue, setupAmounts, setAmount } from "./amounts.js?v=1";
import * as payCalendar from "./prediction.js?v=22";
import { Dashboard, smallPurchases } from "./Dashboard.js?v=22";
import * as expenseUI from "./AddExpenseModal.js?v=22";
import { AddIncomeModal } from "./AddIncomeModal.js?v=22";
import * as historyUI from "./MovementsList.js?v=15";
import { BudgetPanel } from "./BudgetPanel.js?v=22";
import { PredictionPanel } from "./PredictionPanel.js?v=22";
import { SettingsPanel } from "./SettingsPanel.js?v=15";
import { CalculatorModal, getCalculatorResult } from "./CalculatorModal.js?v=22";
import { MonthlyHistoryPanel } from "./MonthlyHistoryPanel.js?v=21";
import { AuthPanel } from "./AuthPanel.js?v=15";
import { IndependentModePanel } from "./IndependentModePanel.js?v=21";
import { icon } from "./icons.js?v=15";
import { getDashboardMetrics, money } from "./calculations.js?v=21";
import { getPrediction, comparePurchase, installments, firstDue } from "./prediction.js?v=22";
import { parseLocalDate, formatDate, todayISO } from "./dateUtils.js?v=15";
import { exportCSV, exportJSON, loadState, normalizeState, resetState, saveState } from "./storage.js?v=15";
import { normalizeIndependentMode } from "./independentMode.js?v=21";
import {
  CLOUD_CONFIG, cloudSignIn,
  cloudSignOut,
  cloudSignUp,
  fetchRemoteState,
  isCloudConfigured,
  loadCloudSession, saveCloudSession, renewSession,
  saveRemoteState
} from "./cloud.js?v=15";

function weeklyPulse(data,today){
  const groups=new Map(),totals=[0,0],counts=[0,0];
  for(const m of data?.movements||[]){
    if(m.type!=="expense"||m.category==="Ahorro"||m.recurring?.enabled||/^(plan-|cuota-)/.test(m.id)||!(m.amount>0))continue;
    const age=(Date.parse(today)-Date.parse(m.date))/86400000;
    if(!(age>=1&&age<=14))continue;
    const i=age<=7?0:1;
    totals[i]+=Number(m.amount);counts[i]++;
    if(!i&&m.category)groups.set(m.category,(groups.get(m.category)||0)+Number(m.amount));
  }
  if(counts[0]<3)return null;
  const change=Math.round((totals[0]/totals[1]-1)*100);
  if(counts[1]>=3&&totals[1]>0&&Math.abs(change)>=20)
    return "En los últimos 7 días completos registraste "+Math.abs(change)+"% "+(change>0?"más":"menos")+" en gastos puntuales que en los 7 anteriores.";
  const top=[...groups].sort((a,b)=>b[1]-a[1])[0];
  if(top&&top[1]>=totals[0]*0.4)return top[0]+" representó el "+Math.round(top[1]/totals[0]*100)+"% de tus gastos puntuales en los últimos 7 días completos.";
  return null;
}

export class App {
  constructor(root) {
    this.root = root;
    this.state = normalizeState(null);
    this.ui = {
      view: this.viewFromHash(),
      modal: null,
      editingId: null,
      toast: "",
      showAuth: true,
      localOnly: false,
      cloudSession: null,
      cloudSync: "idle",
      auth: { mode: "signin", login: "" },
      filters: { period: "month", from: todayISO(), to: todayISO(), category: "", paymentMethod: "" },
      calculator: { tab: "quick" },
      installEvent: null,
      saving: false
    };
  }

  start() {
    this.bindInstallPrompt();
    navigator.serviceWorker?.addEventListener("controllerchange",()=>{this.syncPulse();if(!this.ui.showAuth)ui22.syncNotices(this);});
    navigator.serviceWorker?.addEventListener("message",e=>{
      if(["radar","month","movements","dashboard"].includes(e.data?.fdView)){
        if(!this.ui.showAuth&&!this.ui.modal&&!this.ui.guide)this.navigate(e.data.fdView);
        return;
      }
      if(e.data!=="fd-plan"||this.ui.showAuth||this.ui.modal||this.ui.guide)return;
      this.ui.view="dashboard";
      history.pushState({view:"dashboard"},"","#dashboard");
      this.render();
      if(!this.root.querySelector('[data-action="fixed-open"]')){window.scrollTo(0,0);return;}this.navigate("month");const d=this.root.querySelector("#monthly-pending");
      if(d){d.open=true;d.scrollIntoView({block:"center"});}
    });
    let currentMonth=todayISO();
    const roll=()=>{
      const next=todayISO();
      if(next!==currentMonth && !this.ui.modal && !this.ui.guide && ["dashboard","month"].includes(this.ui.view)){
        currentMonth=next; this.trackPlan(); this.render();
      }
    };
    window.addEventListener("focus",()=>{roll();this.refreshBenefits();});
    window.setInterval(()=>{if(!document.hidden&&this.root.querySelector("#benefit-status"))this.refreshBenefits();},60000);
    window.setInterval(roll,60000);
    window.addEventListener("popstate", () => this.applyHistoryState());
    window.addEventListener("online",()=>this.retryPending());
    window.addEventListener("focus",()=>this.retryPending());
    window.setInterval(()=>this.retryPending(),60000);
    const token=loadCloudSession();
    if(token) this.restoreCloudSession(token);
    document.title="Fin de Mes 2.2";
    this.render();
    this.root.addEventListener("click", (event) => this.handleClick(event));
    this.root.addEventListener("toggle",event=>{
      if(event.target.id==="financing") event.target.querySelector("fieldset").disabled=!event.target.open;
    },true);
    this.root.addEventListener("keydown",event=>{
      if(event.target.name==="quick"&&event.key==="Enter"&&!event.isComposing){
        event.preventDefault();
        event.target.blur();
        event.target.form.querySelector('button[type="submit"]').scrollIntoView({block:"nearest"});
      }
    });
    this.root.addEventListener("submit", (event) => this.handleSubmit(event));
    this.root.addEventListener("change", (event) => this.handleChange(event));
    this.root.addEventListener("input", (event) => this.handleInput(event));
  }

  viewFromHash() {
    const view = window.location.hash.replace("#", "");
    return ["calendar","bill","month","collections","salary","week","directory", "radar", "simulate", "cards", "dashboard", "movements", "budget", "prediction", "history", "settings"].includes(view) ? view : "dashboard";
  }

  applyHistoryState() {
    this.ui.guide=null;
    if (this.ui.modal) {
      this.ui.modal = null;
      this.ui.editingId = null;
    }
    this.ui.view = this.viewFromHash();
    this.render();
    ui22.restoreDraft(this);
  }

  navigate(view) {
    this.ui.guide=null;
    this.ui.weekAmount=undefined;
    this.trackPlan();
    ui22.saveDraft(this);
    const from=this.ui.view;
    this.ui.view = view;
    if(view==="calendar")this.ui.calOffset=0;
    window.scrollTo(0,0);
    this.ui.modal = null;
    if (window.location.hash !== `#${view}`) {
      history.pushState({ view,from }, "", `#${view}`);
    }
    this.render();
    ui22.restoreDraft(this);
  }

  async restoreCloudSession(token) {
    this.ui.cloudSync="syncing";
    try {
      const session=await renewSession(token);
      const remote=await fetchRemoteState(session);
      this.state=normalizeState(remote);
      this.ui.cloudSession=session;
      this.ui.showAuth=false;
      this.ui.cloudSync="synced";
      this.resumePending(session);
      this.offerPlan();
    } catch {
      this.ui.cloudSync="error";
      this.toast("No se pudo recuperar la sesión. Volvé a entrar.");
      this.render();
    }
  }

  bindInstallPrompt() {
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      this.ui.installEvent = event;
      this.render();
    });
  }

  render() {
    this.stopReceipt?.();
    const metrics = getDashboardMetrics(this.state.movements, this.state.settings);
    const viewState = {
      ...this.state,
      metrics,
      filters: this.ui.filters,
      calculator: this.ui.calculator
    };
    document.documentElement.dataset.theme = this.state.settings.theme;
    const prefsOpen=this.root.querySelector(".fd-prefs")?.open;
    this.root.innerHTML = `
      <main class="app-shell fd-app ${this.ui.showAuth?"fd-login":""}" data-screen="${this.ui.view}">
        <header class="topbar">
          ${!this.ui.showAuth&&(this.ui.guide||this.ui.view!=="dashboard")?'<button class="back22" data-action="back22" aria-label="Volver">‹ Volver</button>':""}
          <div class="fd-brand">
            <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true"><rect width="40" height="40" rx="13" fill="#00664e"/><path d="M10 29V16a6 6 0 0 1 6-6h15l-4 6H16v4h9l-4 6h-5v3Z" fill="#d2ffad"/><circle cx="28" cy="27" r="3.3" fill="white"/></svg>
            <strong>Fin de Mes</strong>
          </div>
          ${this.ui.showAuth||this.ui.guide?"":`<button class="icon-btn" data-action="open-calculator" aria-label="Calculadora">${icon("calculator")}</button>`}
        </header>
        <div class="content">
          ${
            this.ui.showAuth && !this.ui.localOnly
              ? this.ui.cloudSync==="syncing" ? '<p role="status">Entrando…</p>' : AuthPanel({
                  auth: {
                    ...this.ui.auth,
                    cloudReady: isCloudConfigured()
                  }
                })
              : `${this.ui.paydayNotice&&!this.ui.guide?this.paydayNotice():""}<div id="fd-sync" style="display:contents">${this.syncStatus()}</div>${this.renderCloudBar()}
                ${this.renderView(viewState)}`
          }
        </div>
        ${(this.ui.showAuth && !this.ui.localOnly)||this.ui.guide ? "" : this.renderBottomNav()}
        ${this.renderModal()}
        ${this.ui.toast ? `<div class="toast" style="pointer-events:none">${this.ui.toast}</div>` : ""}
      </main>
    `;
    setupAmounts(this.root);
    this.stopReceipt=setupReceipt(this.root,this.state);
    this.root.querySelectorAll(".service22 input").forEach(input=>input.addEventListener("invalid",()=>{input.closest("details").open=true;}));
    if(!this.ui.showAuth)ui22.syncNotices(this);
    if(prefsOpen&&this.root.querySelector(".fd-prefs")) this.root.querySelector(".fd-prefs").open=true;
    this.root.querySelector(".auth-submit")?.insertAdjacentHTML("beforebegin",
      '<label style="display:flex;align-items:center;gap:10px"><input type="checkbox" name="remember" style="width:20px;height:20px;min-height:0">Recordarme en este dispositivo</label>');
    if(this.ui.view==="radar" && this.ui.radarDraft && this.root.querySelector("#radar-amount")){
      const {amount,method}=this.ui.radarDraft;
      setAmount(this.root.querySelector("#radar-amount"), amount);
      this.root.querySelector("#radar-method").value=method;
      this.root.querySelector("#radar-results").innerHTML=this.radarResults(amountValue(this.root.querySelector("#radar-amount")),method);
    }
    const panel=this.root.querySelector("#radar-live");
    if(panel) this.loadRadarLinks(panel);
    if(this.root.querySelector("#benefit-status"))this.refreshBenefits();
  }

  renderCloudBar() {
    const connected = Boolean(this.ui.cloudSession && isCloudConfigured());
    const failed = connected && this.ui.cloudSync === "error";

    if (this.ui.view !== "settings") {
      return "";
    }
    const label = connected
      ? this.ui.cloudSync === "syncing"
        ? "Sincronizando..."
        : this.ui.cloudSync === "error"
          ? "Cambios sin sincronizar"
          : `Cuenta: ${String(this.ui.cloudSession.email).replace(/@findemes\.local$/i,"").replaceAll("&","&amp;").replaceAll("<","&lt;")}`
      : "Modo local";
    return `
      <div class="page-head"><h1>Perfil</h1></div>
      <section class="cloud-bar ${connected ? "connected" : "local"}">
        <span>${icon(failed ? "alert" : connected ? "check" : "home")} ${label}</span>
        ${
          connected
            ? `<button class="ghost-btn small" data-action="sync-now">Sincronizar</button><button class="ghost-btn small" data-action="sign-out">Salir</button>`
            : `<button class="ghost-btn small" data-action="show-auth">Conectar</button>`
        }
      </section>
      ${connected?this.pushPanel():""}
    `;
  }

  savingsPilot(){
    const {settings:s,movements:all}=this.state;
    const today=todayISO(),month=today.slice(0,7),currency=s.currency;
    const key=currency+"-"+today;
    const entries=Object.entries(s.pilotDeposits||{}).filter(([id,n])=>/^[A-Z]{3}$/.test(currency)&&id.startsWith(currency+"-")&&/^\d{4}-\d{2}-\d{2}$/.test(id.slice(currency.length+1))&&Number.isSafeInteger(n)&&n>0).sort(([a],[b])=>b.localeCompare(a));
    const total=entries.reduce((v,[,n])=>v+n,0);
    const current=entries.reduce((v,[id,n])=>id.startsWith(currency+"-"+month)?v+n:v,0);
    const goal=savingsFor(all,s);
    const target=goal.remaining;
    const reserved=goal.reserve/100;
    const p=getPrediction(all,s),m=getDashboardMetrics(all,s);
    const future=all.reduce((v,x)=>v+(x.type==="income"&&x.date>today?x.amount:0),0);
    const next=new Date();next.setDate(1);next.setMonth(next.getMonth()+1);
    const nextPlan=getPrediction(all,s,next).planRows;
    const payday=nextPlan.find(e=>e.type==="income"&&e.day)?.date;
    let bridge=0;
    if(payday){
      bridge=nextPlan.filter(e=>e.type==="expense"&&!e.done&&!e.possible&&e.date<payday).reduce((v,e)=>v+e.amount,0);
      bridge+=installments(s,all).filter(e=>!e.paid&&e.date.slice(0,7)>month&&e.date<payday).reduce((v,e)=>v+e.cents/100,0);
      bridge+=p.blendedDaily*(Number(payday.slice(-2))-1);
    }
    const margin=Math.min(m.balance-future-reserved-(p.projected-p.accumulated)-bridge,
      m.monthlyIncome-m.spentMonth-p.recurringPendingTotal-(current+target)/100,
      p.budget?p.difference:Infinity);
    const sample=all.filter(x=>x.type==="expense"&&x.date.startsWith(month)&&x.date<=today);
    const summary=this.margin();
    const ready=!summary?.review&&!summary?.pending&&/^[A-Z]{3}$/.test(currency)&&sample.length>=3&&all.some(x=>x.type==="income"&&x.date.startsWith(month)&&x.date<=today)&&
      !all.some(x=>x.date>today&&x.type==="income")&&!s.pilotDeposits?.[key]&&s.pilotSkip!==key;
    const unit=currency==="ARS"?100:1;
    const proposed=ready?Math.floor(Math.max(0,Math.min(margin*.1,m.monthlyIncome*.01,(summary?.purchase??Infinity)*.1))/unit)*unit*100:0;
    const amount=goal.rate?Math.min(goal.remaining,proposed):proposed;
    return {entries,total,current,amount,key,reserved,sample};
  }

  pilotAction(button){
    const p=this.savingsPilot(),s=this.state.settings;
    const pilotDeposits={...s.pilotDeposits};
    if(button.dataset.action==="pilot-undo"){
      const id=button.dataset.key;
      if(!p.entries.some(([k])=>k===id))return;
      delete pilotDeposits[id];
      return this.updateSettings({pilotDeposits},"Disponible actualizado");
    }
    if(p.key!==button.dataset.key||p.amount!==Number(button.dataset.amount)||!p.amount)return this.render();
    if(button.dataset.action==="pilot-skip")return this.updateSettings({pilotSkip:p.key},"Por hoy, listo");
    pilotDeposits[p.key]=p.amount;
    this.updateSettings({pilotDeposits},"Ahorro registrado");
  }

  pilotPanel(p,pulse){
    const {settings:s,movements}=this.state;
    const fmt=c=>money(c/100,s.currency);
    const promos=movements.reduce((v,m)=>{
      const n=s.pilotSavings?.[m.id];
      return v+(m.type==="expense"&&m.category==="Supermercado"&&m.date<=todayISO()&&Number.isSafeInteger(n)&&n>0&&n<=Math.round(m.amount*100)?n:0);
    },0);
    const offer=p.amount&&!pulse.includes('data-action="push"');
    const small=smallPurchases(movements,s);
    const previous=new Date();previous.setDate(1);previous.setMonth(previous.getMonth()-1);
    const prev=previous.getFullYear()+"-"+String(previous.getMonth()+1).padStart(2,"0");
    const name=m=>String(m.description||"").trim().toLowerCase();
    let increase="";
    for(const m of p.sample){
      if(!name(m)||!(m.recurring?.enabled||/suscrip|streaming|netflix|spotify|youtube|disney|prime video/i.test(name(m)+" "+m.category)))continue;
      const last=movements.filter(x=>x.type==="expense"&&x.date.startsWith(prev)&&name(x)===name(m)&&x.category===m.category);
      if(last.length!==1||p.sample.filter(x=>name(x)===name(m)).length!==1||last[0].amount>=m.amount)continue;
      increase=String(m.description).replaceAll("&","&amp;").replaceAll("<","&lt;")+" · pagaste "+fmt(Math.round((m.amount-last[0].amount)*100))+" más que el mes pasado.";
      break;
    }
    const tip=increase||(small?"Compras chicas · "+fmt(small.total)+" este mes.":"");
    if(!offer&&!p.total&&!promos&&!tip)return pulse;
    const summary=`<details style="grid-column:1/-1"><summary style="cursor:pointer;padding:10px 0;font-weight:650">${p.total?"Separaste "+fmt(p.total)+" con Fin de Mes":tip||"Descuentos confirmados · "+fmt(promos)}</summary>
      ${p.total?`<p>Separado este mes · ${fmt(p.current)}</p>`:""}
      ${promos?`<p>Descuentos confirmados · ${fmt(promos)}</p>`:""}
      ${tip&&p.total?`<p>${tip}</p>`:""}
      ${small&&increase?`<p>Compras chicas · ${fmt(small.total)}</p>`:""}
      ${p.entries.map(([id,n])=>`<div class="fd-row"><span>${formatDate(id.slice(-10))} · ${fmt(n)}</span><button data-action="pilot-undo" data-key="${id}">Deshacer</button></div>`).join("")}
      ${offer?pulse:""}<button data-nav="week">Ver mi semana →</button></details>`;
    if(!offer)return pulse?`<div>${pulse}<details><summary>Mi ahorro</summary>${summary}</details></div>`:summary;
    const attrs=`data-key="${p.key}" data-amount="${p.amount}"`;
    return `<section class="fd-box" style="grid-column:1/-1"><strong>Hoy podrías separar ${fmt(p.amount)}</strong>
      <div class="fd-pair"><button style="background:#075543;color:white;border-radius:14px" data-action="pilot-save" ${attrs}>Ya los separé</button><button data-action="pilot-skip" ${attrs}>Ahora no</button></div>
      ${p.total||promos||tip?summary:pulse?'<details><summary>Pulso financiero</summary>'+pulse+'</details>':""}</section>`;
  }

  pulseCard(){
    const s=this.ui.cloudSession;
    if(s&&"PushManager" in window&&"Notification" in window&&"serviceWorker" in navigator&&
      Notification.permission!=="denied"&&localStorage.getItem("fd-device")!==s.user.id&&!localStorage.getItem("fd-skip-"+s.user.id)){
      return `<section class="card" style="padding:16px"><strong>¿Activamos las notificaciones?</strong>
      <div class="fd-pair"><button class="primary-btn" data-action="push" ${this.pushBusy?"disabled":""}>Activar avisos</button><button class="ghost-btn" data-action="skip-push">Ahora no</button></div>
      ${this.pushMessage||""}</section>`;
    }
    const text=weeklyPulse(this.state,todayISO());
    if(!text)return "";
    const safe=text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    return `<button data-pulse-card class="card" style="grid-column:1/-1;text-align:left;display:grid;gap:6px;padding:16px;overflow-wrap:anywhere;color:inherit" data-nav="movements"><strong>Pulso financiero →</strong><span>${safe}</span></button>`;
  }

  async syncPulse(manual=false){
    const s=this.ui.cloudSession;
    if(!s||localStorage.getItem("fd-device")!==s.user.id||!("Notification" in window)||Notification.permission!=="granted")return;
    const key="fd-quiet-"+s.user.id;
    const on=manual?!!localStorage.getItem(key):!localStorage.getItem(key);
    try{
      const reg=await navigator.serviceWorker.getRegistration();
      const sub=await reg?.pushManager?.getSubscription();
      if(!sub){localStorage.removeItem("fd-device");return;}
      let fd_keys;
      if(on){
        const modern=await new Promise(resolve=>{
          const ch=new MessageChannel();
          ch.port1.onmessage=e=>resolve(e.data==="ready");
          reg.active?.postMessage("fd-v24",[ch.port2]);
          setTimeout(()=>resolve(false),1800);
        });
        if(!modern){reg.update().catch(()=>{});return;}
        fd_keys=sub.toJSON().keys;
      }
      if(this.ui.cloudSession!==s)return;
      const url=new URL(CLOUD_CONFIG.supabaseUrl+"/rest/v1/fd_push_devices");
      url.searchParams.set("endpoint","eq."+sub.endpoint);
      url.searchParams.set("select","endpoint,pulse");
      const r=await fetch(url,{method:"PATCH",headers:{apikey:CLOUD_CONFIG.supabaseAnonKey,Authorization:"Bearer "+s.access_token,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({pulse:on,fd_keys:on?fd_keys:null}),signal:AbortSignal.timeout(8000)});
      if(!r.ok||!(await r.json()).length)throw Error();
      if(on)localStorage.removeItem(key);else localStorage.setItem(key,"1");
      if(manual)this.pushMessage="";
    }catch{
      this.pushMessage="No se pudieron actualizar los avisos.";
    }
    if(manual&&this.ui.cloudSession===s)this.render();
  }

  pushPanel(){
    const supported="PushManager" in window && "Notification" in window && "serviceWorker" in navigator;
    if(!supported) return '<p>Abrí la app instalada para activar avisos.</p>';
    const active=localStorage.getItem("fd-device")===this.ui.cloudSession.user.id && Notification.permission==="granted";
    const quiet=!!localStorage.getItem("fd-quiet-"+this.ui.cloudSession.user.id);
    const toggle=(action,label,checked)=>`<button type="button" role="switch" aria-checked="${checked}" data-action="${action}"
      ${this.pushBusy?"disabled":""} style="display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:0;background:transparent;border:0;color:var(--text);font-size:1rem;font-weight:600;text-align:left">
      ${label}<span aria-hidden="true" style="flex:none;display:flex;justify-content:${checked?"flex-end":"flex-start"};width:46px;height:27px;padding:3px;border-radius:20px;background:${checked?"#008260":"#78827f"}">
        <span style="width:21px;height:21px;border-radius:50%;background:white"></span></span>
    </button>`;
    return `<section class="card" style="padding:4px 16px;gap:0">
      ${toggle("push","Notificaciones",active)}
      ${active?`<div style="border-top:1px solid var(--line)">${toggle("pulse-toggle","Solo vencimientos",quiet)}</div>`:""}
      ${this.pushMessage?`<p role="status">${this.pushMessage}</p>`:""}</section>`;
  }

  async pushRecord(session,endpoint,remove){
    const url=new URL(CLOUD_CONFIG.supabaseUrl+"/rest/v1/fd_push_devices");
    if(remove)url.searchParams.set("endpoint","eq."+endpoint);
    const r=await fetch(url,{method:remove?"DELETE":"POST",signal:AbortSignal.timeout(10000),
      headers:{apikey:CLOUD_CONFIG.supabaseAnonKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json",Prefer:"return=minimal"},
      body:remove?undefined:JSON.stringify({endpoint})});
    if(!r.ok)throw Error();
  }

  async stopPush(session){
    ui22.clearNotices();
    localStorage.removeItem("fd-device");
    const reg=await navigator.serviceWorker.getRegistration();
    const sub=await reg?.pushManager?.getSubscription();
    if(!sub)return;
    const cleanup=this.pushRecord(session,sub.endpoint,true).then(()=>true,()=>false);
    if(!await sub.unsubscribe() && !await cleanup) throw Error();
  }

  async togglePush(){
    const s=this.ui.cloudSession;
    if(!s||this.pushBusy)return;
    this.pushBusy=true;
    this.pushMessage="";
    const active=localStorage.getItem("fd-device")===s.user.id && Notification.permission==="granted";
    let sub;
    try{
      if(active){
        localStorage.setItem("fd-skip-"+s.user.id,"1");
        await this.stopPush(s);
        this.pushMessage="";
      }else{
        const permission=await Notification.requestPermission();
        if(permission!=="granted"){this.pushMessage="Habilitá las notificaciones en los ajustes del dispositivo.";return;}
        this.render();
        const reg=await navigator.serviceWorker.getRegistration();
        if(!reg?.active) throw Error();
        const r=await fetch(CLOUD_CONFIG.supabaseUrl+"/functions/v1/fd-reminders",{signal:AbortSignal.timeout(10000)});
        const {key}=await r.json();
        if(!key||this.ui.cloudSession!==s)throw Error();
        const old=await reg.pushManager.getSubscription();
        if(old) await old.unsubscribe();
        sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(key.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0))});
        if(this.ui.cloudSession!==s)throw Error();
        await this.pushRecord(s,sub.endpoint,false);
        if(this.ui.cloudSession!==s)throw Error();
        localStorage.setItem("fd-device",s.user.id);
        localStorage.removeItem("fd-skip-"+s.user.id);
        this.pushMessage="";
        this.syncPulse();
        reg.showNotification("Fin de Mes",{body:"Listo, ya podés recibir avisos.",tag:"fd-test",icon:"./icon-192.png"}).catch(()=>{});
      }
    }catch{
      if(sub)await sub.unsubscribe().catch(()=>{});
      this.pushMessage="No se pudo completar. Volvé a entrar y probá de nuevo.";
    }finally{
      this.pushBusy=false;
      if(this.ui.cloudSession===s)this.render();
      else this.pushMessage="";
    }
  }

  cardsPanel() {
    const {settings, movements} = this.state;
    const cards = settings.cards || [];
    const rows = installments(settings, movements);
    const pending = rows.filter(r => !r.paid);
    const escape = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
    const fmt = cents => (cents/100).toLocaleString("es-AR",{style:"currency",currency:settings.currency});
    const total = list => fmt(list.reduce((sum,r)=>sum+r.cents,0));
    const months = [...new Set(pending.map(r=>r.date.slice(0,7)))];
    return `
      <div class="page-head"><h1>Tarjetas y cuotas</h1><button class="ghost-btn small" data-nav="dashboard">Inicio</button></div>
      <div class="overview">
        <section class="balance">
          <span>Total pendiente</span><h1>${total(pending)}</h1>
          <span>${pending.length ? (pending[0].date < todayISO() ? "Vencimiento atrasado" : "Próximo vencimiento") + " · " + formatDate(pending[0].date) + " · " + total(pending.filter(r=>r.date===pending[0].date)) : "Sin cuotas pendientes"}</span>
        </section>
        <section class="fd-box">
          <h2>Mis tarjetas</h2>
          ${cards.map((c,i)=>ui22.cardSummary(c,i,rows,settings)).join("")}
          ${ui22.cardForms({},cards.length?-2:-1)}
        </section>
        ${cards.length?`<section class="fd-box"><h2>Registrar compra</h2>
          
          <form class="form-stack" data-form="plan">
            <label>Tarjeta<select name="card">${cards.map((c,i)=>`<option value="${i}">${escape(c.name+(c.last4?" · "+c.last4:""))}</option>`).join("")}</select></label>
            <label>Concepto<input required maxlength="46" name="label" placeholder="Heladera"></label>
            <label>Importe total (incluí intereses si hay)<input type="number" name="total" min="0.01" step="0.01" required></label>
            <label>Cuotas<input type="number" name="count" min="1" max="120" value="3" required></label>
            <label>Fecha de compra<input type="date" name="purchase" required max="${todayISO()}" value="${todayISO()}"></label>
            <label>Primer vencimiento<input type="date" name="first" required value="${firstDue(todayISO(),cards[0])}"></label>
            
            <output aria-live="polite"></output>
            <button type="submit">Guardar compra</button>
          </form></section>`:""}
        ${cards.length?`<section class="fd-box"><h2>Compromisos por mes</h2>
          ${months.map(key=>{
            const group=pending.filter(r=>r.date.startsWith(key));
            return `<details ${key===months[0]?"open":""}><summary>${parseLocalDate(key+"-01").toLocaleDateString("es-AR",{month:"long",year:"numeric"})} · <b>${total(group)}</b></summary>
            ${group.map(r=>`<article style="border-top:1px solid var(--line);padding:14px 0">
              <b>${r.statement?"Resumen":escape(r.plan.label)} · ${fmt(r.cents)}</b><br>
              <span>${escape(cards.find(c=>c.id===r.plan.card)?.name)} · ${r.number}/${r.plan.count} · ${formatDate(r.date)}</span>
              <div class="fd-row"><button data-action="pay-card" data-index="${rows.indexOf(r)}">Registrar pago</button>
              <button data-action="settle-card" data-index="${rows.indexOf(r)}">Ya lo cargué</button></div>
            </article>`).join("")}</details>`;
          }).join("") || "<p>Sin compromisos pendientes.</p>"}
          </section>`:""}
        ${rows.length?`<section class="fd-box outlook"><h2>Compras</h2>
          ${(settings.plans||[]).map((plan,i)=>`<details><summary>${escape(plan.label)} · ${fmt(plan.cents)} · ${formatDate(plan.purchase)}</summary>
          ${rows.filter(r=>r.plan===plan).map(r=>`<div class="fd-row"><span>${r.number}/${plan.count} · ${formatDate(r.date)} · ${fmt(r.cents)} · ${r.covered?"Incluida en resumen":r.paid?"Pagada":"Pendiente"}</span>
          ${plan.settled?.includes(r.number-1)?`<button data-action="undo-card" data-index="${rows.indexOf(r)}">Reabrir</button>`:""}</div>`).join("")}
          <button data-action="remove-plan" data-index="${i}">Quitar plan</button></details>`).join("")}</section>`:""}
      </div>`;
  }

  saveCardForm(form) {
    this.recordCardPurchase(Object.fromEntries(new FormData(form)));
  }

  recordCardPurchase(data,modal=false) {
    const cards=this.state.settings.cards||[];
    const c=cards[data.card], cents=Math.round(+data.total*100), count=+data.count;
    if(!c||!Number.isInteger(count)||count<1||count>120||!data.label.trim() || !Number.isSafeInteger(cents) || cents<count || data.first<data.purchase){
      return alert("Revisá el concepto, el monto y las fechas.");
    }
    const plan={id:crypto.randomUUID(),card:c.id,label:data.label.trim(),purchase:data.purchase,
      first:data.first,day:c.due,count,cents,settled:[]};
    const plans=this.state.settings.plans||[];
    if(plans.some(p=>["card","label","purchase","count","cents"].every(k=>p[k]===plan[k])) &&
       !confirm("Ya hay una compra igual. ¿Agregar otra?")) return;
    const s=this.state.settings;
    const label=serviceKey(plan.label);
    const rows=payCalendar.monthlyPlan(this.state.movements,s,parseLocalDate(plan.purchase)).filter(r=>
      r.type==="expense"&&!r.done&&!r.possible&&!r.overdue&&((label&&label===serviceKey(r.label))||r.label.toLowerCase()===plan.label.toLowerCase()));
    if(rows.length===1&&confirm("¿Es el pago de "+rows[0].label+" de ese mes? Al vincularlo se reserva solo en la tarjeta.")){
      plan.billId=rows[0].id;
    }
    if(modal){this.ui.modal=null;this.ui.editingId=null;}
    this.updateSettings({plans:[...plans,plan]},"Compra registrada en Tarjetas");
  }

  cardAction(action, index) {
    const {settings,movements}=this.state;
    if(action==="remove-card"){
      if(confirm("¿Quitar esta tarjeta?")) this.updateSettings({cards:settings.cards.filter((_,i)=>i!==index)},"Tarjeta eliminada");
      return;
    }
    if(action==="remove-plan"){
      if(confirm("¿Quitar el plan y sus compromisos? Los gastos ya registrados se conservan.")) this.updateSettings({plans:settings.plans.filter((_,i)=>i!==index)},"Plan eliminado");
      return;
    }
    const row=installments(settings,movements)[index];
    if(!row) return;
    const {plan,number,cents,id,paid}=row;
    if(row.statement){
      if(paid)return;
      if(action==="settle-card"){
        if(!confirm("¿Ya pagaste este resumen y registraste el gasto?"))return;
        row.cycle.settled=true;
      }else if(action==="pay-card"){
        if(!confirm("¿Registrar "+money(cents/100,settings.currency)+" por el resumen? Si ya lo cargaste elegí «Ya lo cargué»."))return;
        const time=new Date().toISOString();
        movements.unshift({id,type:"expense",category:"Tarjeta",description:"Resumen "+plan.label,amount:cents/100,date:todayISO(),paymentMethod:"Pago de tarjeta",recurring:{enabled:false},createdAt:time,updatedAt:time});
      }else return;
      this.updateSettings({cards:settings.cards},"Resumen actualizado");return;
    }
    if(action==="undo-card") plan.settled=plan.settled.filter(i=>i!==number-1);
    else if(paid) return;
    else if(action==="settle-card"){
      if(!confirm("¿Marcar como pagada sin agregar un gasto?")) return;
      plan.settled.push(number-1);
    } else if(action==="pay-card"){
      if(!confirm("¿Registrar hoy un gasto de "+(cents/100).toLocaleString("es-AR",{style:"currency",currency:settings.currency})+"? Si ya cargaste el resumen, cancelá y elegí «Ya lo cargué».")) return;
      const time=new Date().toISOString();
      movements.unshift({id,type:"expense",category:"Tarjeta",description:"Cuota "+number+"/"+plan.count+" · "+plan.label.replace(/[<>&"']/g,""),amount:cents/100,
        date:todayISO(),paymentMethod:"Pago de tarjeta",recurring:{enabled:false},createdAt:time,updatedAt:time});
    } else return;
    this.updateSettings({plans:settings.plans},"Cuotas actualizadas");
  }

  purchasePanel() {
    const cards = this.state.settings.cards || [];
    const today = todayISO();
    const initial = cards.length ? firstDue(today,cards[0]) : today;
    const number = (label,name,min,step="0.01",value="") => `<label>${label}
      <input name="${name}" type="number" inputmode="${step==="1"?"numeric":"decimal"}" required min="${min}" max="${name==="terms"?120:99999999999}" step="${step}" value="${value}" placeholder="0"></label>`;
    return `<div class="page-head"><h1 style="font-size:clamp(1.35rem,5vw,2rem)">¿Me lo puedo comprar?</h1>
      <button class="ghost-btn small" data-nav="dashboard">Inicio</button></div>
      <div class="overview" style="width:min(100%,560px);margin:auto;grid-template-columns:minmax(0,1fr)">
        <section class="fd-box">
          <form class="form-stack" data-form="simulate">
            ${number("¿Cuánto cuesta al contado?","cash","0.01")}
            <div id="quick-answer" aria-live="polite"></div>
            <details id="financing">
            <summary style="padding:14px;cursor:pointer;font-weight:700;color:var(--primary);background:var(--surface-soft);border-radius:14px">Comparar con cuotas</summary>
            <fieldset disabled style="display:grid;gap:14px;padding:16px 0 0;border:0;min-width:0;margin:0">
            ${number("Total en cuotas, con intereses","financed","0.01")}
            ${number("Cantidad de cuotas","terms","1","1",3)}
            <label>Tarjeta<select name="source">
              ${cards.map((c,i)=>`<option value="${i}">${String(c.name).replaceAll("&","&amp;").replaceAll("<","&lt;")}</option>`).join("")}
              <option value="manual">Ingresar fecha manualmente</option>
            </select></label>
            <label>Primer vencimiento estimado<input type="date" name="first" required min="${today}" value="${initial}"></label>
            
            ${number("¿Cuánto te sobra por mes antes de pagar cuotas?","free","0")}
            
            <button type="submit" style="background:#076751;color:white;border-radius:14px;min-height:48px">Comparar opciones</button>
            </fieldset>
            <div id="comparison" style="display:grid;gap:12px;scroll-margin-top:85px" tabindex="-1" aria-live="polite"></div>
            </details>
          </form>
        </section>
      </div>`;
  }

  quickPurchase(form) {
    const field=form.elements.cash;
    const output=form.querySelector("#quick-answer");
    if(!field.value || !field.validity.valid) {
      output.innerHTML="<small>Ingresá un precio válido.</small>";
      return;
    }
    const {settings,movements}=this.state;
    if(!movements.length&&settings.monthPlan?.entries?.some(e=>e.type==="income")){output.innerHTML='<button type="button" data-action="fixed-open">Confirmar el sueldo para calcular →</button>';return;}
    if(!movements.length){
      output.innerHTML='<p>Falta tu saldo para hacer la cuenta.</p><button type="button" data-action="open-income">Registrar ingreso</button>';
      return;
    }
    const p=getPrediction(movements,settings);
    const window=this.margin();
    if(window?.review||window?.pending){
      output.innerHTML='<button type="button" data-action="fixed-open">Revisar el plan antes de calcular →</button>';return;
    }
    const balance=getDashboardMetrics(movements,settings).balance;
    const remaining=balance-this.savingsPilot().reserved-(p.projected-p.accumulated);
    const limited=window?window.purchaseLimited:p.budget>0 && p.difference<remaining;
    const available=Math.round(100*(window?.purchase??(limited?p.difference:remaining)));
    const delta=available-Math.round(Number(amountValue(field))*100);
    const fmt=n=>(n/100).toLocaleString("es-AR",{style:"currency",currency:settings.currency,minimumFractionDigits:n%100?2:0});
    const title=delta<0 ? "Te faltarían" : delta===0 ? "Llegás justo" : "Te quedarían";
    output.innerHTML=`<div style="padding:22px;border-radius:18px;background:${delta<0?"#713332":"#075543"};color:white">
      <b>${title}</b><div style="font-size:clamp(1.6rem,6vw,2.3rem);font-weight:750;margin:6px 0">${fmt(Math.abs(delta))}</div>
      ${limited?(delta<0?"para no pasarte del presupuesto":"de tu presupuesto mensual"):window?.target?"hasta el "+formatDate(window.target)+(window.pace?", según tu ritmo de gasto":""):"hasta fin de mes"}
      </div>
      `;
  }

  compareForm(form) {
    this.quickPurchase(form);
    if(!form.querySelector("#financing").open) return;
    const f=Object.fromEntries(new FormData(form));
    const cents=n=>Math.round(Number(n)*100);
    const card=this.state.settings.cards?.[f.source];
    const result=this.root.querySelector("#comparison");
    const cash=cents(f.cash), financed=cents(f.financed);
    const moneyOf=n=>(n/100).toLocaleString("es-AR",{style:"currency",currency:this.state.settings.currency});
    const label=r=>parseLocalDate(r.key+"-01").toLocaleDateString("es-AR",{month:"long",year:"numeric"});
    let data;
    try {
      const margin=this.margin();
      if(margin?.pending||margin?.review){result.textContent="Revisá primero el cobro y los pagos pendientes.";return;}
      data=comparePurchase(this.state,{cashWindow:margin?cents(margin.purchase):undefined,target:margin?.target,reserved:this.savingsPilot().reserved,cash,financed,count:Number(f.terms),first:f.first,
        day:card?.due || parseLocalDate(f.first).getDate(),free:cents(f.free)});
    } catch(error) {
      result.textContent=error.message;
      result.focus();
      return;
    }
    const {months,extra}=data;
    const worst=k=>months.reduce((a,b)=>a[k]<=b[k]?a:b);
    const a=worst("cash"), b=worst("credit");
    const verdict=a.cash<0 && b.credit<0 ? "Hay déficit con ambas opciones" :
      a.cash<0 ? "En cuotas llegás. Al contado te faltaría plata." :
      b.credit<0 ? "Al contado llegás. En cuotas te faltaría plata." : "Ambas opciones entran en tu margen";
    const verdictLine=(title,r,k)=>`<div><b>${title}</b><br>
      <span>${label(r)} · ${r[k]<0?"Faltarían":"Quedarían"} ${moneyOf(Math.abs(r[k]))}</span></div>`;
    result.innerHTML=`<h2>${verdict}</h2>
      <p>${extra===0?"El precio total es el mismo.": "En cuotas pagarías "+moneyOf(Math.abs(extra))+(extra>0?" más.":" menos.")}</p>
      <details><summary style="cursor:pointer">Ver detalle mes a mes</summary><p>Menor margen en cada opción</p>
      ${verdictLine("Contado",a,"cash")}${verdictLine("Cuotas",b,"credit")}
      
      <h2>Margen por mes</h2>
      ${months.map(r=>`<article style="border-top:1px solid var(--line);padding-top:12px">
        <strong>${label(r)}</strong><br><small>Cuotas previas: ${moneyOf(r.existing)}</small><br>
        <small>${r.payment?formatDate(r.payment.date)+" · cuota "+r.payment.number+" de "+f.terms+" · "+moneyOf(r.payment.cents):"Sin cuota nueva"}</small>
        <div class="fd-pair">${["cash","credit"].map(k=>`<div><span>${k==="cash"?"Contado":"Cuotas"}</span><strong class="${r[k]<0?"over":""}">${moneyOf(r[k])}</strong></div>`).join("")}</div>
      </article>`).join("")}
      </details>`;
    result.focus({preventScroll:true});
    result.scrollIntoView({block:"start"});
  }

  modoDirectory(today,live) {
    const key="findemes-modo-public-v1";
    let snapshot={"date": "2026-12-28", "rows": [["Jumbo", "jumbo-noviembre26", "2027-03-28"], ["ChangoMás", "changomas-noviembre26", "2027-03-31"], ["DIA", "superdia-noviembre26", "2027-03-28"], ["Makro", "makro-noviembre26", "2027-03-28"], ["Transporte", "transportevqrinterior-nov26", "2027-01-31"], ["Disco", "disco-noviembre26", "2027-03-31"], ["La Anónima", "laanonima-noviembre26", "2027-04-30"], ["COTO", "coto-noviembre26", "2027-02-28"], ["Mayorista Nini", "mayoristanini-nov26", "2027-03-31"], ["MasGo", "masgo-nov26", "2027-03-31"], ["Farmacias", "10off-farmacias-jubilados-tdbna-abr24", "2027-02-20"], ["Transporte", "20-transportevqr-macro-jun26", "2027-03-31"], ["Arredo", "arredo-usuariosinterior-dic26", "2026-12-31"], ["Combustibles WICO", "combustibles-wico-nov26", "2027-07-31"], ["Diarco Pueblo", "diarcopueblo-pdv-nov26", "2027-02-28"], ["EXTY", "exty-sep26", "2027-07-30"], ["Mercado Municipal", "25-mercado-municipal-idt-supervielle-dic26", "2027-05-31"], ["Supermercados", "30-corrientes-supermercados-ene26", "2027-03-31"], ["Mercado Municipal", "20-mercado-municipal-rm-supervielle-dic26", "2027-05-31"], ["Supermercados Almacor", "almacor-nov26", "2027-02-28"], ["Americars", "americars-jun26", "2027-03-31"], ["47 Street", "47street-nov26", "2027-07-31"], ["Plataforma10", "plataforma10-dic26", "2027-03-31"], ["Farmacias Vilela", "farmacia-vilela-oct26", "2027-03-31"], ["Mizuno", "mizuno-dic26", "2027-03-31"], ["BedTime", "bedtime-dic26", "2027-04-04"], ["Openfarma", "openfarma-dic26", "2027-03-31"], ["Under Armour", "underarmour-dic26", "2027-03-31"], ["Vacalin", "vacalin-nov26", "2027-04-28"], ["Viaja+", "6csi-vuelos-viajes-bna-viajes-jul26", "2026-12-30"], ["Farmacity", "3-farmacity-bna-dic26", "2027-01-31"], ["Tienda Credicoop", "18-tiendacredicoop-credicoop-dic26", "2026-12-31"], ["Farmacity", "6-farmacity-bna-dic26", "2027-01-31"], ["Frávega", "9-fravega-icbc-jul26", "2027-03-31"], ["Viaja+", "3csi-vuelos-bna-viajes-jul26", "2026-12-30"], ["Viaja+", "9csi-vuelos-viajes-bna-viajes-jul26", "2026-12-30"], ["Viaja+", "9csi-vuelos-bna-viajes-jul26", "2026-12-30"], ["Viaja+", "3csi-vuelos-viajes-bna-viajes-jul26", "2026-12-30"], ["Prestigio", "9csi-supervielle-prestigio-dic26", "2027-06-30"], ["Tienda Nova", "30off-tiendanova-comafi-unico-nov26", "2027-04-30"], ["Granja Benedetti", "granja-benedetti-nov26", "2027-03-31"], ["Paco Garcia", "pacogarcia-dic26", "2026-12-31"], ["Showsport", "showsport-nov26", "2027-03-31"], ["YPF", "30off-ypf4-macroselecta-jun26", "2027-04-30"], ["Farmacity", "10off-farmacity-macro-nov26", "2027-05-31"]]};
    try {
      const previous=JSON.parse(localStorage.getItem(key)||"null");
      if(previous?.date>snapshot.date && previous.date<=today && Array.isArray(previous.rows)) snapshot=previous;
    } catch {}
    if(live?.rows.length) {
      try {localStorage.setItem(key,JSON.stringify(live));} catch {}
      snapshot=live;
    }
    const age=Date.parse(today)-Date.parse(snapshot.date);
    if(!Number.isFinite(age)||age<0||age>7*86400000) return [];
    return snapshot.rows.filter(row=>Array.isArray(row)&&typeof row[0]==="string"&&
      /^[a-zA-Z0-9_-]+$/.test(row[1])&&row[2]>=today).map(([name,slug,end])=>({
      name,url:"https://www.modo.com.ar/promos/"+slug,end,source:"MODO",date:snapshot.date
    }));
  }

  async loadRadarLinks(panel) {
    try {
      await this.fetchRadar();
      const feed=this.radarFeed()||{updated:null,candidates:[],failed:["MODO","Cuenta DNI"]};
      if(!panel.isConnected) return;
      const {updated,candidates,failed}=feed;
      const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(new Date());
      const modeRows=candidates.filter(r=>r.source==="MODO" && typeof r.name==="string" &&
        /^https:\/\/www\.modo\.com\.ar\/promos\/[a-zA-Z0-9_-]+$/.test(r.url) && r.end>=today);
      const offline=failed.includes("MODO") || !modeRows.length;
      const directory=this.modoDirectory(today,offline?null:{
        date:new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(new Date(updated)),
        rows:modeRows.map(r=>[r.name,r.url.split("/").pop(),r.end])
      });
      const links=[...directory,...candidates.filter(r=>r.source==="Cuenta DNI")];
      const norm=v=>String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
      const recent=this.state.movements.filter(m=>m.type==="expense").sort((a,b)=>b.date.localeCompare(a.date)).slice(0,80).map(m=>norm(m.description));
      const affinity=r=>recent.filter(t=>norm(r.name).length>=3&&t.includes(norm(r.name))).length;
      links.sort((a,b)=>affinity(b)-affinity(a));
      const list=document.createElement("div");
      const sources=["MODO","Cuenta DNI"];
      let count=0;
      for(const source of sources){
        const group=document.createElement("details");
        const title=document.createElement("summary");
        group.append(title);
        let size=0;
        for(const row of links.slice(0,150)){
          if(row.source!==source || typeof row.name!=="string" || !row.name.trim()) continue;
          const allowed=source==="MODO"
            ? /^https:\/\/www\.modo\.com\.ar\/promos\/[a-zA-Z0-9_-]+$/
            : /^https:\/\/www\.bancoprovincia\.com\.ar\/cuentadni\/contenidos\/cdniBeneficios\/detalle\/[a-z0-9_]+$/;
          if(!allowed.test(row.url)|| (row.end && row.end<today)) continue;
          const link=document.createElement("a");
          link.textContent=row.name.slice(0,100)+(affinity(row)?" · Frecuente":"")+" ↗";
          link.href=row.url;
          link.target="_blank";
          link.rel="noopener noreferrer";
          link.style.cssText="display:block;padding:9px;color:var(--primary)";
          group.append(link);
          size++;
        }
        title.style.cssText="cursor:pointer;padding:12px 0;font-weight:650";
        title.textContent=source+" · "+(failed.includes(source)?"Sin actualizar":size+" enlaces");
        if(source==="MODO" && offline && size) {
          title.textContent="MODO · "+size+" enlaces del "+formatDate(directory[0].date);
          const warning=document.createElement("p");
          warning.textContent="Sin actualización diaria. Estos enlaces pueden haber cambiado.";
          title.after(warning);
        }
        if(this.state.settings.pilotMethod==="modo"&&source==="MODO")group.open=true;
        count+=size;
        list.append(group);
      }
      const note=document.createElement("small");
      note.textContent="Consulta del "+new Date(updated).toLocaleDateString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})+".";
      const search=document.createElement("input");
      search.type="search";
      search.placeholder="Buscar comercio";
      search.setAttribute("aria-label","Buscar comercio");
      const empty=document.createElement("small");
      const normalize=text=>text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
      search.addEventListener("input",()=>{
        const term=normalize(search.value.trim());
        let found=0;
        for(const group of list.children) {
          let matches=0;
          for(const link of group.querySelectorAll("a")) {
            const visible=normalize(link.textContent).includes(term);
            link.style.display=visible?"block":"none";
            if(visible) matches++;
          }
          group.hidden=!!term && !matches;
          group.open=!!term && !!matches;
          found+=matches;
        }
        empty.textContent=term && !found?"Sin coincidencias.":"";
      });
      if(!updated) note.textContent="Sin conexión al catálogo diario. Verificá las condiciones en la fuente oficial.";
      panel.replaceChildren(note,search,empty,list);
    } catch {
      panel.textContent="No hay un catálogo reciente. Consultá las fuentes oficiales.";
    }
  }

  radarPanel() {
    const methods=this.radarMethods();
    const preferred=this.state.settings.pilotMethod;
    return `<div class="page-head"><h1>Beneficios</h1>
      <button class="ghost-btn small" data-nav="week">Tu semana →</button></div>
      <div class="overview" style="grid-template-columns:minmax(0,1fr);max-width:660px;width:100%;margin:auto">
        <section class="fd-box">
          <label>Compra en el súper · ARS
            <input id="radar-amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="999999999" placeholder="Importe elegible"></label>
          <label>¿Cómo pagás?
            <select id="radar-method">${Object.entries(methods).map(([key,name])=>`<option value="${key}" ${key===preferred?"selected":""}>${name}</option>`).join("")}
            </select></label>
          <div id="radar-results" aria-live="polite" style="display:grid;gap:14px">Consultando…</div>
          <small id="benefit-status"></small>
          
          <button data-action="open-directory">Buscar comercios →</button>
        </section>
      </div>`;
  }

  directoryPanel() {
    return `<div class="page-head"><h1>Comercios</h1>
        <button class="ghost-btn small" data-action="back-radar">← Volver</button></div>
      <div class="overview" style="grid-template-columns:minmax(0,1fr)">
        <section class="fd-box">
          <div id="radar-live" aria-live="polite">Buscando enlaces recientes…</div>
          <div class="fd-row">
            <a style="color:var(--primary)" href="https://www.modo.com.ar/promos" target="_blank" rel="noopener noreferrer">Ver MODO ↗</a>
            <a style="color:var(--primary)" href="https://www.bancoprovincia.com.ar/cuentadni/" target="_blank" rel="noopener noreferrer">Ver Cuenta DNI ↗</a>
          </div>
        </section>
      </div>`;
  }

  radarResults(value="",method="",now=new Date()) {
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(now);
    const amount=Math.round(Number(value)*100);
    if(value!=="" && (!Number.isSafeInteger(amount)||amount<=0||amount>99999999900)) return "<p>Revisá el importe.</p>";
    const fmt=n=>(n/100).toLocaleString("es-AR",{style:"currency",currency:"ARS",minimumFractionDigits:n%100?2:0});
    if(method==="modo")return this.modoAccess();
    const matches=this.rankedOffers(amount,method,today);
    if(!matches.length)return '<p>Sin descuentos verificados para los próximos 7 días.</p><a style="color:var(--primary)" href="https://www.bancoprovincia.com.ar/" target="_blank" rel="noopener noreferrer">Consultar Banco Provincia ↗</a>';
    const eligible=matches.filter(o=>!amount||o.saving);
    const shown=eligible.length?eligible:matches.sort((a,b)=>a.min-b.min).slice(0,1);
    const offers=shown.map((o,i)=>{
      const when=o.date===today?"Hoy":parseLocalDate(o.date).toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"short"});
      const title=!amount?o.rate+"% de ahorro":!o.saving?"Mínimo "+fmt(o.min*100):"Podrías ahorrar "+fmt(o.saving);
      return `<article style="border:1px solid var(--line);border-radius:18px;overflow:hidden">
        <div style="padding:16px;background:${i===0?"#075543;color:white":"var(--surface-soft)"}">
          <div style="text-transform:capitalize">${when} · ${o.name}${o.visits>=2?" · Frecuente":""}</div>
          <strong style="display:block;font-size:1.22rem;margin:6px 0">${title}</strong>
          <div style="font-size:.84rem">${o.medium}${amount?" · "+o.rate+"%":""}${o.limit?" · Tope "+fmt(o.limit*100):""}</div>
        </div>
        <details style="padding:14px"><summary>Cómo aprovecharlo</summary>
          ${o.saving?`<b>Costo estimado: ${fmt(amount-o.saving)}</b>`:""}
          <p>${o.how} Calculado sobre productos incluidos y con el tope disponible.</p>
          <small>${o.limit?"Tope por persona ese día: "+fmt(o.limit*100)+".":""} ${o.min?"Desde "+fmt(o.min*100)+".":""}</small>
          <a style="color:var(--primary)" href="${o.url}" target="_blank" rel="noopener noreferrer">Condiciones ↗</a>
        </details></article>`;
    });
    return offers[0]+(offers.length>1?`<details><summary style="padding:12px 0;cursor:pointer">Ver otras opciones (${offers.length-1})</summary><div style="display:grid;gap:12px">${offers.slice(1).join("")}</div></details>`:"");
  }

  radarMethods(){
    const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
    return {"":"Comparar todos",dni:"Cuenta DNI · dinero en cuenta",...ios?{}:{nfc:"Cuenta DNI · Visa NFC en Android"},credit:"Crédito Banco Provincia",modo:"MODO · consultar comercios"};
  }

  radarFeed(){
    const feed=this.radarCache?.data;
    const age=Date.now()-Date.parse(feed?.updated);
    return age>=-300000&&age<=36*3600000&&Array.isArray(feed?.candidates)&&Array.isArray(feed?.failed)?feed:null;
  }

  async fetchRadar(){
    if(this.radarFeed()&&Date.now()-this.radarCache.at<600000)return;
    if(this.radarRequest)return this.radarRequest;
    this.radarRequest=(async()=>{
      try{
        const r=await fetch("https://raw.githubusercontent.com/findemes-app/findemes-app.github.io/radar-data/radar.json",{
          cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12000)
        });
        if(!r.ok)throw Error();
        const data=await r.json();
        this.radarCache={at:Date.now(),data};
      }catch{this.radarCache=null;}
      finally{this.radarRequest=null;}
    })();
    return this.radarRequest;
  }

  async refreshBenefits(){
    const input=this.root.querySelector("#radar-amount,#week-amount");
    if(!input)return;
    await this.fetchRadar();
    if(!input.isConnected)return;
    const status=this.root.querySelector("#benefit-status");
    const feed=this.radarFeed();
    if(status)status.textContent=!feed?"Sin catálogo reciente. Consultá los enlaces oficiales.":
      "Actualizado "+new Date(feed.updated).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+
      (feed.failed.length?" · Sin actualizar: "+feed.failed.join(", "):"")+(feed.review?.length?" · Hay condiciones en revisión":"");
    this.handleInput({target:input});
  }

  rankedOffers(amount,method,today){
    const feed=this.radarFeed();
    if(!Array.isArray(feed?.offers)||feed.failed.includes("Cuenta DNI"))return [];
    const end=new Date(Date.parse(today)+6*86400000).toISOString().slice(0,10);
    const methods=this.radarMethods();
    const esc=v=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
    const normalize=v=>String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
    const recent=this.state.movements.filter(m=>m.type==="expense"&&m.category==="Supermercado"&&m.date<=today&&Date.parse(today)-Date.parse(m.date)<=90*86400000).map(m=>normalize(m.description));
    const visits=o=>recent.filter(v=>normalize(o.name).length>=3&&v.includes(normalize(o.name))).length;
    const matches=feed.offers.filter(o=>o&&typeof o.name==="string"&&typeof o.how==="string"&&
      typeof o.url==="string"&&/^https:\/\/www\.bancoprovincia\.com\.ar\/cuentadni\/contenidos\/cdniBeneficios\/detalle\/[a-z0-9_]+$/.test(o.url)&&
      typeof o.date==="string"&&/^\d{4}-\d\d-\d\d$/.test(o.date)&&o.date>=today&&o.date<=end&&
      [o.rate,o.limit,o.min].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999)&&o.rate>0&&o.rate<=100&&
      Array.isArray(o.methods)&&o.methods.length===1&&["nfc","dni","credit"].includes(o.methods[0])&&Object.hasOwn(methods,o.methods[0])&&(!method||o.methods.includes(method)))
      .map(o=>({...o,name:esc(o.name),visits:visits(o),how:esc(o.how),medium:methods[o.methods[0]],saving:amount<o.min*100?0:Math.min(Math.round(amount*o.rate/100),o.limit?o.limit*100:Infinity)}))
      .sort((a,b)=>amount?b.saving-a.saving||b.visits-a.visits||a.date.localeCompare(b.date):a.date.localeCompare(b.date)||b.visits-a.visits||b.rate-a.rate);
    const grouped=new Map();
    for(const row of matches){
      const id=[row.date,row.url,row.rate,row.limit,row.min].join("|");
      const first=grouped.get(id);
      if(!first)grouped.set(id,row);
      else if(first.medium!==row.medium){first.medium+=" o "+row.medium;first.how+=" "+row.how;}
    }
    return [...grouped.values()];
  }

  modoAccess(){
    return '<p>MODO · Verificá tu banco, el día y el tope en la promoción.</p><a style="color:var(--primary)" href="https://www.modo.com.ar/promos" target="_blank" rel="noopener noreferrer">Abrir MODO ↗</a>';
  }

  weeklyPlan(now=new Date()){
    const {movements,settings}=this.state;
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(now);
    const offset=n=>new Date(Date.parse(today)+86400000*n).toISOString().slice(0,10);
    const end=offset(6);
    const shops=movements.filter(m=>m.type==="expense" && m.category==="Supermercado" && m.amount>0 && m.date<=today);
    const sample=shops.filter(m=>m.date>=offset(-89)).map(m=>Math.round(m.amount*100)).sort((a,b)=>a-b);
    const mid=Math.floor(sample.length/2);
    const typical=settings.currency==="ARS" && sample.length>=3 ?
      Math.round((sample[mid]+sample[Math.floor((sample.length-1)/2)])/2) : 0;
    const due=installments(settings,movements).filter(r=>!r.paid && r.date<=end);
    const receipts=shops.filter(m=>m.date>=offset(-6)).sort((a,b)=>b.date.localeCompare(a.date));
    const saved=m=>{
      const n=settings.pilotSavings?.[m.id];
      return Number.isSafeInteger(n) && n>0 && n<=Math.round(m.amount*100)?n:0;
    };
    return {today,end,due,typical,receipts,saved,confirmed:receipts.reduce((v,m)=>v+saved(m),0)};
  }

  weeklyTip(plan,amount,method){
    const fmt=n=>(n/100).toLocaleString("es-AR",{style:"currency",currency:"ARS",minimumFractionDigits:n%100?2:0});
    if(method==="modo")return this.modoAccess();
    const options=this.rankedOffers(amount,method,plan.today).filter(o=>o.date<=plan.end);
    if(!options.length) return "<p>Sin ofertas verificadas para este medio esta semana.</p>";
    if(!amount) return "<p>Ingresá un monto para comparar.</p>";
    const best=options[0];
    if(!best.saving) return "<p>La compra no alcanza el mínimo de las promociones disponibles.</p>";
    const when=best.date===plan.today?"Hoy":parseLocalDate(best.date).toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"short"});
    return `<div style="padding:18px;border-radius:18px;background:#075543;color:white">
      <div>Podrías ahorrar</div><strong style="display:block;font-size:1.9rem;margin:5px 0">${fmt(best.saving)}</strong>
      <div style="margin-bottom:6px">En una compra de ${fmt(amount)}</div>
      <b style="text-transform:capitalize">${when}</b> · ${best.name}
      <div>${best.medium}</div><div style="margin-top:8px">${best.rate}% · Costo estimado ${fmt(amount-best.saving)}</div>
      </div><p>${best.how} ${best.limit?"Tope por día y persona: "+fmt(best.limit*100)+".":""} Estimado sobre productos incluidos y con el tope disponible.</p>
      <a href="${best.url}" target="_blank" rel="noopener noreferrer" style="color:var(--primary)">Ver condiciones del banco ↗</a>`;
  }

  weeklyPanel(){
    const plan=this.weeklyPlan();
    const {settings}=this.state;
    const fmt=n=>(n/100).toLocaleString("es-AR",{style:"currency",currency:settings.currency,minimumFractionDigits:n%100?2:0});
    const sum=rows=>rows.reduce((v,r)=>v+r.cents,0);
    const late=plan.due.filter(r=>r.date<plan.today);
    const upcoming=plan.due.filter(r=>r.date>=plan.today);
    const estimate=this.ui.weekAmount ?? plan.typical;
    const methods=this.radarMethods();
    const method=Object.hasOwn(methods,settings.pilotMethod)?settings.pilotMethod:"";
    const escape=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
    return `<div class="page-head"><h1>Tu semana</h1><button class="ghost-btn small" data-nav="dashboard">Inicio</button></div>
    <div class="overview" style="grid-template-columns:minmax(0,1fr);width:min(100%,620px);margin:auto">
      <section class="fd-box">
        <div class="fd-row"><h2>Cuotas de los próximos 7 días</h2><button data-nav="cards">Ver tarjetas →</button></div>
        ${late.length?`<b class="over">Vencidas sin registrar · ${fmt(sum(late))}</b>`:""}
        ${upcoming.length?`<strong>Reservá ${fmt(sum(upcoming))}</strong>`:"<p>Sin vencimientos.</p>"}
        ${plan.due.map(r=>`<div class="fd-row"><span>${formatDate(r.date)} · ${escape(r.plan.label)} · ${r.number}/${r.plan.count}</span><b>${fmt(r.cents)}</b></div>`).join("")}
      </section>
      <section class="fd-box">
        <h2>¿Cuándo te conviene ir al súper?</h2>
        <div id="week-tip" aria-live="polite" style="display:grid;gap:10px">${this.weeklyTip(plan,estimate,method)}</div>
        <small id="benefit-status"></small>
        <details ${estimate?"":"open"}><summary style="cursor:pointer;color:var(--primary);font-weight:650;padding:8px 0">${estimate?"Cambiar importe o medio de pago":"Configurar compra"}</summary>
        <label>Compra prevista en pesos
          <input id="week-amount" type="number" min="0.01" max="999999999" step="0.01" inputmode="decimal" placeholder="Importe elegible" value="${estimate?estimate/100:""}"></label>
        
        <label>Medio de pago
          <select id="week-method">${Object.entries(methods).map(([key,name])=>`<option value="${key}" ${key===method?"selected":""}>${name}</option>`).join("")}</select></label>
        </details>
        
        <button data-nav="radar">Ver otras opciones →</button>
      </section>
      <section class="fd-box">
        <h2>Ahorro confirmado · últimos 7 días</h2><strong style="font-size:1.7rem">${fmt(plan.confirmed)}</strong>
        
        ${plan.receipts.length?plan.receipts.map((m,i)=>`<details><summary style="cursor:pointer;padding:10px 0">${formatDate(m.date)} · ${escape(m.description||"Supermercado")} · ${fmt(Math.round(m.amount*100))} · ${plan.saved(m)?fmt(plan.saved(m))+" ahorrados":"Confirmar"}</summary>
          <form class="form-stack" data-form="week-save" data-id="${escape(m.id)}">
            <label>Ahorro recibido (0 para quitar)<input type="number" required name="saving" inputmode="decimal" min="0" max="${Math.round(m.amount*100)/100}" step="0.01" value="${plan.saved(m)/100||""}"></label>
            <button type="submit">Guardar ahorro</button>
          </form></details>`).join(""):"<p>Sin compras de súper en los últimos 7 días.</p>"}
      </section>
    </div>`;
  }

  salaryPanel(){
    const {settings,movements}=this.state;
    const cur=settings.currency;
    const fmt=n=>money(n/100,cur);
    const now=parseLocalDate(todayISO());
    const saved=settings.salaryPlan?.currency===cur?settings.salaryPlan:{};
    const income=saved.income||0, fixed=saved.fixed||0;
    const goal=Math.round(income*(settings.monthPlan?.rate||0)/100);
    const pending=installments(settings,movements).filter(r=>!r.paid);
    const months=Array.from({length:7},(_,i)=>{
      const d=new Date(now.getFullYear(),now.getMonth()+i,1);
      const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
      const dues=pending.filter(r=>r.date.startsWith(key));
      const cards=dues.reduce((a,r)=>a+r.cents,0);
      const rows=payCalendar.monthlyPlan(movements,settings,d).filter(r=>r.type==="expense");
      const costs=rows.length?rows.reduce((a,r)=>a+r.cents,0):fixed;
      return {name:d.toLocaleDateString("es-AR",{month:"long",year:"numeric"}),dues,cards,costs,missing:rows.some(r=>!r.cents),free:income-costs-cards-goal};
    });
    const form=settings.monthPlan?.currency===cur?'<button class="ghost-btn" data-action="plan-start">Editar mi plan mensual</button>':`<form class="form-stack" data-form="salary">
      <label>Sueldo neto mensual<input required name="income" inputmode="decimal" type="number" min="0.01" step="0.01" max="99999999999" placeholder="0" value="${income/100||""}"></label>
      <label>Gastos fijos sin cuotas<input name="fixed" inputmode="decimal" type="number" min="0" max="99999999999" step="0.01" placeholder="0" value="${fixed/100||""}"></label>
      <button type="submit" class="primary-btn" style="background:#076751;color:white;padding:14px;border-radius:15px">Ver mis próximos 6 meses</button></form>`;
    return `<div class="page-head"><h1 style="font-size:1.55rem">Tu sueldo futuro</h1><button class="ghost-btn small" data-nav="dashboard">Inicio</button></div>
      <div class="overview" style="display:flex;flex-direction:column;width:min(100%,620px);margin:auto">
      ${!income?`<section class="fd-box">${form}</section>`:`
      <details class="card"><summary style="cursor:pointer">Sueldo ${fmt(income)}${goal?" · Ahorro "+fmt(goal):""} · Editar</summary>${form}</details>
      ${months.slice(1).map((m,i)=>{
        const change=i?months[i].cards-m.cards:0;
        const percent=Math.round((m.costs+m.cards+goal)*100/income);
        return `<section class="${i?"fd-box":"balance"}" style="gap:9px">
          <div class="fd-row"><b style="text-transform:capitalize">${m.name}</b><span>${percent}% comprometido</span></div>
          <strong style="font-size:1.5rem;${m.free<0?'color:'+(i?'var(--danger)':'#ffccbb'):''}">${m.missing?"Falta estimar gastos":(m.free<0?"Te faltan ":"Te quedan ")+fmt(Math.abs(m.free))}</strong>
          <div style="background:#92ad9e42;border-radius:10px;overflow:hidden"><div style="height:8px;width:${Math.min(100,percent)}%;background:${m.free<0?"#ed735d":i?"#159c76":"#ccfa99"}"></div></div>
          ${change>0?`<b>Se liberan ${fmt(change)}</b>`:""}
          ${m.dues.length?`<details><summary>Cuotas · ${fmt(m.cards)}</summary>${m.dues.map(r=>`<div class="fd-row"><span>${String(r.plan.label).replaceAll("&","&amp;").replaceAll("<","&lt;")} · ${r.number}/${r.plan.count}</span><b>${fmt(r.cents)}</b></div>`).join("")}</details>`:"<span>Sin cuotas cargadas</span>"}
        </section>`;
      }).join("")}`}
      <button class="ghost-btn" data-nav="cards">Mis tarjetas →</button></div>`;
  }

  paydayFields(rule){
    const checked=!!rule.lastBusinessDay;
    const date=payCalendar.salaryDate({lastBusinessDay:true});
    return `<fieldset style="border:0;padding:0;margin:0;min-width:0;display:grid;gap:12px">
      <legend style="padding:0 0 12px;font-weight:650">¿Cuándo cobrás?</legend>
      <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="lastBusinessDay" style="min-height:21px;width:21px;height:21px;accent-color:#00664e" ${checked?"checked":""}>Último día hábil del mes</label>
      <small data-estimated ${checked?"":"hidden"}>Este mes · ${formatDate(date)} (estimado)</small>
      <label data-fixed-day style="display:${checked?"none":"grid"}">Día fijo del mes<input name="payday" type="number" min="1" max="31" inputmode="numeric" placeholder="Ej. 5" value="${Number(rule.day)||""}" ${checked?"disabled":"required"}></label>
    </fieldset>`;
  }

  paydayNotice(){
    const s=this.state.settings;
    const salary=s.monthPlan?.currency===s.currency?s.monthPlan.entries.find(e=>e.type==="income"):null;
    return `<section class="card" style="padding:18px;max-width:520px;width:100%;margin:auto">
      <form class="form-stack" data-form="payday-update">
        <span class="eyebrow">Nuevo · Fecha de cobro</span>
        ${this.paydayFields(salary||s.paySchedule||{})}
        <button class="primary-btn" type="submit">Guardar fecha</button>
        <button class="ghost-btn" type="button" data-action="payday-dismiss">${salary?"Mantener mi fecha":"Ahora no"}</button>
      </form></section>`;
  }

  savePayday(form){
    const s=this.state.settings;
    const lastBusinessDay=form.elements.lastBusinessDay.checked;
    const day=Number(form.elements.payday.value)||31;
    if(!lastBusinessDay&&(!Number.isInteger(day)||day<1||day>31))return;
    const paySchedule={day,lastBusinessDay};
    const patch={paySchedule,paydayReviewed:true};
    if(s.monthPlan?.currency===s.currency){
      patch.monthPlan={...s.monthPlan,entries:s.monthPlan.entries.map(e=>e.type==="income"?{...e,...paySchedule}:e)};
    }
    this.ui.paydayNotice=false;
    this.updateSettings(patch,"Fecha de cobro guardada");
  }

  planStart() {
    const {settings,movements}=this.state;
    const plan=settings.monthPlan?.currency===settings.currency?settings.monthPlan:null;
    const old=settings.salaryPlan?.currency===settings.currency?settings.salaryPlan:{};
    const salary=plan?.entries.find(e=>e.type==="income");
    const recent=movements.filter(m=>m.type==="income" && /sueldo|salario/i.test(m.description)).sort((a,b)=>b.date.localeCompare(a.date))[0];
    const items=plan?.entries.filter(e=>e.type==="expense").map(e=>({...e})) || [];
    for(const e of items){
      e.variable=isVariable(e);
      const period=todayISO().slice(0,7);
      e.exactDate=plan.dates?.["plan-"+(e.starts>period?e.starts:period)+"-"+e.key]||"";
      const current=invoiceValue(plan,e,period,movements);
      if(e.variable&&current)e.cents=current.cents;
    }
    if(!plan && old.fixed) items.push({label:"Otros fijos",key:"previous",cents:old.fixed,day:0,type:"expense"});
    this.ui.paydayNotice=false;
    this.ui.guide={step:1,profile:profileOf(settings),income:salary?.cents??old.income??Math.round((recent?.amount||0)*100),
      lastBusinessDay:salary?.lastBusinessDay??settings.paySchedule?.lastBusinessDay??false,
      day:salary?.day||settings.paySchedule?.day||Number(recent?.date.slice(-2))||1,items,rate:plan?.rate||0};
    this.render();
  }

  planGuide(){
    const d=this.ui.guide;
    const tags=["Alquiler","Expensas","Luz","Gas","Agua","Internet","Celular","Seguro","Gimnasio","Streaming","Prepaga","Educación",...(d.profile==="salary"?[]:["Monotributo","Ingresos Brutos"]),"Otros fijos"];
    const escape=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
    const field=(name,value)=>`<input name="${name}" type="number" inputmode="decimal" min="0" max="99999999999" step="0.01" placeholder="Importe" value="${value/100||""}">`;
    const total=d.items.reduce((v,i)=>v+(i.paidBefore?0:i.cents),0);
    const fmt=c=>money(c/100,this.state.settings.currency);
    const salary=d.profile!=="independent";
    const reserved=Math.round(d.income*d.rate/100);
    return `<div class="card" style="max-width:520px;width:100%;margin:auto">
      <div class="section-head"><strong>Tu plan · ${d.step}/3</strong><button class="ghost-btn small" data-action="plan-skip">Ahora no</button></div>
      <progress style="width:100%;accent-color:#087156" max="3" value="${d.step}"></progress>
      <form class="form-stack" data-form="plan-guide">
      ${d.step===1?`${profiles(d.profile)}
        ${salary?`<label>Sueldo neto mensual${field("income",d.income)}</label>
        ${this.paydayFields(d)}`:""}`:
        d.step===2?ui22.guideServices(d,tags,field,fmt):
        `<h2>¿Cuánto querés ahorrar?</h2>
        <div class="chip-row">${[0,5,10,20].map(n=>`<button type="button" class="chip" data-action="plan-rate" data-rate="${n}" style="${d.rate===n?"background:#075543;color:white":""}">${n?n+"%":"Por ahora nada"}</button>`).join("")}</div>
        <label>Porcentaje<input type="number" name="rate" min="0" max="100" required value="${d.rate}"></label>
        <div style="background:#075543;color:white;border-radius:18px;padding:20px">${salary?"Después de gastos y ahorro":"Gastos previstos"}
          <h2 id="plan-out" style="color:white">${fmt(salary?d.income-total-reserved:total)}</h2>${!salary?"Ahorro sobre cobros recibidos":d.items.some(e=>!e.cents)?"Faltan importes por estimar":"Antes de cuotas y otros gastos"}</div>`}
        <button class="primary-btn" type="submit">${d.step===3?"Guardar mi plan":"Continuar"}</button>
        ${d.step>1?'<button class="ghost-btn" type="button" data-action="plan-prev">← Volver</button>':""}
      </form></div>`;
  }

  planRead(form){
    const d=this.ui.guide, data=new FormData(form);
    if(d.step===1){
      if(form.elements.payday){ d.income=Math.round(Number(data.get("income"))*100); d.lastBusinessDay=data.has("lastBusinessDay"); d.day=Number(form.elements.payday.value)||31; }
    }
    if(d.step===2) d.items.forEach((e,i)=>{e.variable=data.get("variable"+i)?data.get("variable"+i)==="variable":!!e.variable;
      if(e.newItem)e.paidBefore=data.has("prior"+i);
      const before=e.cents;
      e.cents=Math.round(Number(data.get("sum"+i))*100);if(e.cents!==before)e.estimateFrom=todayISO().slice(0,7);
      ui22.readDates(e,data,i);});
    if(d.step===3) d.rate=Number(data.get("rate"));
  }

  planNext(form){
    this.planRead(form);
    const d=this.ui.guide;
    if(d.step<3){d.step++;window.scrollTo(0,0);this.render();return;}
    this.trackPlan();
    const {settings}=this.state;
    const expenses=d.items.filter(i=>i.cents>0||i.variable).map(({paidBefore,newItem,...entry})=>entry);
    if(expenses.some(e=>e.exactDate&&e.exactDate.slice(0,7)<todayISO().slice(0,7)))return alert("Revisá la fecha de vencimiento. Para meses anteriores usá Mi mes.");
    const entries=d.income?[{key:"income",type:"income",label:"Sueldo",day:d.day,lastBusinessDay:d.lastBusinessDay,cents:d.income},...expenses]:expenses;
    const fixed=expenses.reduce((v,e)=>v+e.cents,0);
    const previous=settings.monthPlan?.currency===settings.currency?structuredClone(settings.monthPlan):{};
    const links=previous.links||{};
    const monthPlan={...previous,entries,rate:d.rate,currency:settings.currency,links,trackedMonth:todayISO().slice(0,7)};
    for(const e of expenses){
      const original=previous.entries?.find(r=>r.key===e.key);
      if(e.exactDate&&!original)e.starts=e.exactDate.slice(0,7);
      if(!e.exactDate)delete monthPlan.dates?.["plan-"+monthPlan.trackedMonth+"-"+e.key];
      ui22.saveDates(monthPlan,e,todayISO());
    }
    for(const e of d.items.filter(i=>i.newItem&&i.paidBefore)){
      (monthPlan.ignored||={})["plan-"+monthPlan.trackedMonth+"-"+e.key]=true;
    }
    this.ui.checkSalary=d.profile!=="independent"&&!!d.income&&!previous.entries?.some(e=>e.type==="income");
    this.ui.guide=null;
    this.ui.view="dashboard";
    history.replaceState({view:"dashboard"},"","#dashboard");
    this.updateSettings({incomeProfile:d.profile,paydayReviewed:true,paySchedule:d.income?{day:d.day,lastBusinessDay:d.lastBusinessDay}:previous.entries?.some(e=>e.type==="income")?null:settings.paySchedule,monthPlan,
      salaryPlan:{currency:settings.currency,income:d.income,fixed},guideSkipped:true},"Plan mensual guardado");
    window.scrollTo(0,0);
  }

  fixedCandidate(){
    const {settings:s,movements}=this.state;
    const plan=s.monthPlan;
    if(plan && plan.currency!==s.currency || !plan && s.salaryPlan?.fixed) return;
    const today=todayISO(), month=today.slice(0,7);
    if(s.fixedSkip===month) return;
    const skipped=s.fixedDismissed?.month===month?s.fixedDismissed.names:[];
    const index=date=>Number(date.slice(0,4))*12+Number(date.slice(5,7));
    const norm=x=>String(x||"").trim().toLowerCase().replace(/\s+/g," ");
    const blocked=new Set((plan?.entries||[]).map(e=>norm(e.label)));
    const inPlan=new Set([...blocked].map(serviceKey).filter(Boolean));
    const linked=new Set(Object.values(plan?.links||{}));
    const groups=new Map();
    for(const m of movements){
      if(m.type!=="expense") continue;
      const name=norm(m.description);
      if(m.recurring?.enabled || linked.has(m.id) || /^(plan-|cuota-)/.test(m.id)){
        blocked.add(name); continue;
      }
      const age=index(month)-index(m.date);
      if(age<0||age>2||name.length<3||name.length>56||/[<>&"']/.test(name)||
        name===norm(m.category)||/^(compra|pago|gasto|otros?|varios|cuota|supermercado|comida|nafta|uber|taxi|café|cafe|delivery|super)( |$)/.test(name)) continue;
      if(!groups.has(name)) groups.set(name,[[],[],[]]);
      groups.get(name)[age].push(m);
    }
    for(const [name,months] of groups){
      const i=months[0].length?0:1;
      if(skipped.includes(name)||blocked.has(name)||inPlan.has(serviceKey(name))||months[i].length!==1||months[i+1].length!==1) continue;
      const a=months[i][0],b=months[i+1][0];
      const day=Number(a.date.slice(-2)), prior=Number(b.date.slice(-2));
      if(a.date>today||a.category!==b.category||Math.abs(day-prior)>3||
        !(a.amount>0 && b.amount>0)||(!isVariable({label:name})&&Math.abs(a.amount-b.amount)>b.amount*.15)) continue;
      return {name,label:a.description.trim(),day:day>=28?Math.max(day,prior):day,cents:Math.round(a.amount*100),paid:i===0?a.id:null};
    }
  }

  fixedChoice(accept){
    const item=this.fixedCandidate();
    if(!item) return this.render();
    const month=todayISO().slice(0,7);
    const s=this.state.settings;
    if(!accept){
      const names=s.fixedDismissed?.month===month?s.fixedDismissed.names:[];
      return this.updateSettings({fixedDismissed:{month,names:[...names,item.name]}},"Listo");
    }
    const plan=structuredClone(s.monthPlan||{entries:[],currency:s.currency,rate:0,links:{}});
    const key="auto-"+crypto.randomUUID();
    const {label,day,cents,paid}=item;
    plan.trackedMonth ||= month;
    plan.entries.push({label,day,cents,key,type:"expense",variable:isVariable({label})});
    plan.links ||= {};
    if(paid) plan.links["plan-"+month+"-"+key]=paid;
    const fixed=plan.entries.reduce((v,e)=>v+(e.type==="expense"?e.cents:0),0);
    this.updateSettings({monthPlan:plan,salaryPlan:{...s.salaryPlan,currency:s.currency,income:s.salaryPlan?.income||0,fixed}},"Agendado cada mes");
  }

  fixedNotice(suggestionsOnly=false){
    const {settings,movements}=this.state;
    const today=todayISO();
    const due=!suggestionsOnly&&getPrediction(movements,settings).planRows.filter(e=>e.day&&e.type==="expense"&&!e.done&&!e.possible&&e.date>=today&&Number(e.date.slice(-2))-Number(today.slice(-2))<=3).sort((a,b)=>a.date.localeCompare(b.date))[0];
    const item=due||this.fixedCandidate();
    if(!item) return "";
    const label=String(item.label).replaceAll("&","&amp;").replaceAll("<","&lt;");
    const amount=item.cents?money(item.cents/100,settings.currency):"Sin estimar";
    if(due) return `<button class="ghost-btn wide" data-action="fixed-open">${label} · ${amount} · ${due.date===today?"Hoy":formatDate(due.date)} →</button>`;
    return `<section class="card" style="padding:16px;overflow-wrap:anywhere">
      <strong>¿Pagás ${label} todos los meses?</strong>
      <p>${amount} · Cada mes, cerca del ${item.day}</p>
      <div class="fd-pair"><button class="primary-btn" data-action="fixed-add">Sí, agendar</button>
      <button class="ghost-btn" data-action="fixed-skip">Ahora no</button></div></section>`;
  }

  trackPlan(){
    if(this.ui.showAuth)return;
    const {settings,movements}=this.state;
    const plan=payCalendar.rollPlan?.(movements,settings);
    if(plan){settings.monthPlan=plan;this.persist("");}
  }

  margin(){
    const {settings,movements}=this.state;
    return payCalendar.cashWindow?.(movements,settings,getDashboardMetrics(movements,settings));
  }

  recurringBox(){
    const {movements,settings}=this.state;
    if(!payCalendar.recurringLedger)return "";
    const {pending,available}=payCalendar.recurringLedger(movements,settings);
    if(!pending.length)return "";
    const escape=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
    const fmt=v=>money(v,settings.currency);
    const r=pending.find(x=>x.key===this.ui.recurringSelection)||pending[0];
    const options=available.filter(m=>m.date>=r.source.date&&m.date<=todayISO()).sort((a,b)=>b.date.localeCompare(a.date));
    return `<section class="fd-box" data-recurring-key="${escape(r.key)}">
      <small>Recurrentes por confirmar · ${pending.length}</small>
      ${pending.length>1?`<select data-recurring-choice aria-label="Elegir vencimiento" style="width:100%">${pending.map(x=>`<option value="${escape(x.key)}" ${x===r?"selected":""}>${escape(x.label)} · ${formatDate(x.date)}</option>`).join("")}</select>`:""}
      <div class="fd-row"><strong>${escape(r.label)} · ${fmt(r.amount)}</strong><span>${formatDate(r.date)}</span></div>
      <input type="number" name="amount" value="${r.amount}" min="0.01" step="0.01" inputmode="decimal" aria-label="Importe real del pago">
      <div class="fd-pair"><button data-action="rec-pay">Registrar pago</button><button data-action="rec-skip">Omitir esta vez</button></div>
      ${options.length?`<details><summary>Ya lo cargué</summary><select data-rec-payment aria-label="Elegir gasto ya registrado" style="max-width:100%">${options.map(m=>`<option value="${escape(m.id)}">${escape(m.description||m.category)} · ${fmt(m.amount)} · ${formatDate(m.date)}</option>`).join("")}</select><button data-action="rec-link">Vincular</button></details>`:""}
    </section>`;
  }

  resolveRecurring(button){
    const {settings,movements}=this.state;
    const section=button.closest("[data-recurring-key]");
    if(!payCalendar.recurringLedger)return "";
    const {pending,available}=payCalendar.recurringLedger(movements,settings);
    const row=pending.find(x=>x.key===section?.dataset.recurringKey);
    if(!row)return this.render();
    const {key,source,label,date}=row;
    const input=section.querySelector("input[name=amount]");
    const amount=button.dataset.action==="rec-pay"?Number(amountValue(input)):row.amount;
    if(!amount||amount<=0||!Number.isSafeInteger(centsOf(amount)))return alert("Revisá el importe.");
    const text=label+" · "+formatDate(date)+" · "+money(amount,settings.currency);
    const action=button.dataset.action;
    if(action==="rec-pay"){
      if(!confirm("¿Registrar hoy el pago de "+text+"? Si ya lo cargaste, usá «Ya lo cargué»."))return;
      const time=new Date().toISOString();
      movements.unshift({id:"rec-pay-"+key,type:"expense",amount,category:source.category,description:label,
        paymentMethod:source.paymentMethod,date:todayISO(),note:"",recurring:{enabled:false},createdAt:time,updatedAt:time});
    }else{
      const item=action==="rec-link"?available.find(m=>m.id===section.querySelector("[data-rec-payment]")?.value):null;
      if(action==="rec-link"&&!item)return;
      if(!confirm(item?"¿Vincular "+money(item.amount,settings.currency)+" a "+text+" sin volver a descontarlo?":
        "¿Omitir solo este vencimiento de "+text+" sin registrar un gasto?"))return;
      (settings.recurringResolved||={})[key]=item?.id||true;
    }
    this.persist("Pendiente actualizado");
    this.render();
  }

  planSummary(){
    const {settings:s,movements:ms}=this.state, plan=s.monthPlan;
    if(!plan||plan.currency!==s.currency)
      return '<button class="ghost-btn" data-action="plan-start">Organizar mi mes →</button>';
    const rows=getPrediction(ms,s).planRows;
    if(!rows.length)return '<button class="ghost-btn" data-action="plan-start">Editar mi plan →</button>';
    const next=rows.filter(e=>!e.done).sort((a,b)=>a.date.localeCompare(b.date));
    const missing=profileOf(s)==="independent"?[]:rows.filter(e=>e.type==="expense"&&!e.overdue&&!e.day&&!e.timing);
    const fmt=n=>money(n,s.currency);
    const esc=v=>String(v||"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    const btn=(e,a,t)=>`<button class="ghost-btn small" data-index="${rows.indexOf(e)}" data-action="plan-${a}" data-month="${todayISO().slice(0,7)}">${t}</button>`;
    const desc=m=>esc(m.description||m.category||"Movimiento")+" · "+fmt(m.amount)+" · "+formatDate(m.date);
    const renderRow=e=>{
      const options=e.options||[],when=e.overdue?e.month+" · pendiente":e.day?formatDate(e.date):"";
      return `<section data-payment style="display:grid;gap:8px;padding:14px 0;border-top:1px solid var(--line);overflow-wrap:anywhere;min-width:0">
        <strong>${esc(e.label)} · ${e.amount?fmt(e.amount):"Sin estimar"}${e.variable&&!e.invoiced&&e.amount?" estimado":""}</strong>
        ${!e.possible?`<div class="fd-bill-inputs">
          <input name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="99999999999" value="${e.amount||""}" placeholder="Importe" aria-label="Importe de ${esc(e.label)}">
          ${e.type==="expense"?btn(e,"invoice","Actualizar"):""}
        </div>`:""}
        ${when?"<small>"+when+(e.type==="expense"&&!e.exact?" · estimado":"")+"</small>":""}
        ${e.type==="expense"&&!e.overdue?`<button data-action="add-bill" data-key="${esc(e.key)}" class="ghost-btn small">${e.day?"Importar factura o cambiar fecha":"Agregar fecha o factura"}</button>`:""}
        ${e.possible?"¿Es este movimiento? "+desc(e.possible):""}
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${btn(e,"confirm",e.possible?"Vincular registro":e.type==="income"?"Ya cobré":e.overdue?"Pagar hoy":"Ya pagué")}
          ${e.possible?btn(e,"reject","Es otro"):""}${e.type==="expense"&&!e.possible?btn(e,"ignore",e.overdue?"Ya está resuelto":"Omitir este mes"):""}
        </div>
        ${options.length?`<details style="min-width:0"><summary>Elegir un movimiento ya cargado</summary>
        <select aria-label="Movimiento a vincular" style="max-width:100%">${options.map(m=>'<option value="'+ms.indexOf(m)+'">'+desc(m)+'</option>').join("")}</select>
        ${btn(e,"link","Vincular sin duplicar")}</details>`:""}
      </section>`;
    };
    return `<section class="card" style="padding:16px">
      <div class="section-head"><strong>Plan del mes</strong><button class="ghost-btn small" data-action="plan-start">Editar</button></div>
      <details id="monthly-pending" ${next.length&&next.length<=2?"open":""}><summary style="padding:10px 0">${next.length?next.length+" por confirmar":"Pagos confirmados"}${missing.length?" · "+missing.length+" sin fecha":""}</summary>
      ${next.map(renderRow).join("")}
      ${rows.filter(e=>plan.ignored?.[e.id]).map(e=>`<div class="fd-row">${esc(e.label)} · omitido ${btn(e,"restore","Restaurar")}</div>`).join("")}</details></section>`;
  }

  planConfirm(button){
    const {settings,movements}=this.state,plan=settings.monthPlan;
    const row=getPrediction(movements,settings).planRows[Number(button.dataset.index)];
    const a=button.dataset.action;
    if(!row||button.dataset.month!==todayISO().slice(0,7))return this.render();
    const input=button.closest?.("[data-payment]")?.querySelector("input[name=amount]");
    if(input&&(a==="plan-invoice"||a==="plan-confirm"&&!row.possible)){
      if(!input.reportValidity())return;
      const n=centsOf(amountValue(input));
      if(!Number.isSafeInteger(n)||n<=0)return alert("Ingresá el importe real.");
      row.amount=n/100;
      if(a==="plan-invoice"){
        if(!invoiceFor(this.state,row.id,n))return;
        this.updateSettings({monthPlan:plan},"Factura actualizada · queda pendiente de pago");
        const panel=this.root.querySelector("#monthly-pending");
        if(panel)panel.open=true;
        return;
      }
    }
    if(a==="plan-before"||a==="plan-after"){
      const entry=plan.entries.find(e=>e.key===row.key);
      if(!entry||entry.day)return;
      entry.timing=a==="plan-before"?"before":"after";
    }else if(a==="plan-restore"){
      if(!plan.ignored?.[row.id])return;
      delete plan.ignored[row.id];
    }else if(row.done)return;
    else if(a==="plan-ignore"){
      if(row.type!=="expense"||!confirm("¿Omitir solo este vencimiento sin registrar un gasto?"))return;
      (plan.ignored||={})[row.id]=true;
    }else if(a==="plan-reject"){
      if(!row.possible)return;
      ((plan.rejected||={})[row.id]||=[]).push(row.possible.id);
    }else if(a==="plan-link"||row.possible){
      const m=a==="plan-link"?movements[Number(button.closest("[data-payment]").querySelector("select").value)]:row.possible;
      if(!m||!(row.options||[row.possible]).includes(m)||!confirm("¿Vincular "+money(m.amount,settings.currency)+" del "+formatDate(m.date)+" sin volver a registrarlo?"))return;
      (plan.links||={})[row.id]=m.id;
    }else{
      if((row.options?.length||row.overdue)&&!confirm("¿Registrar un movimiento nuevo de "+money(row.amount,settings.currency)+"? Si ya lo cargaste, cancelá y vinculalo."))return;
      const time=new Date().toISOString();
      movements.unshift({id:row.id,type:row.type,amount:row.amount,category:row.type==="income"?"":isVariable(row)?"Servicios":row.label,
        description:row.label,date:todayISO(),paymentMethod:"",recurring:{enabled:false},createdAt:time,updatedAt:time});
    }
    this.ui.checkSalary=false;
    this.updateSettings({monthPlan:plan},"Plan actualizado");
    const pending=this.root.querySelector("#monthly-pending");
    if(pending)pending.open=true;
  }

  showPlan(){
    this.navigate("month");
    const panel=this.root.querySelector("#monthly-pending");
    if(panel){panel.open=true;panel.scrollIntoView({block:"center"});}
  }

  salaryPaid(){
    const rows=getPrediction(this.state.movements,this.state.settings).planRows;
    const i=rows.findIndex(r=>r.type==="income"&&!r.done);
    if(i<0)return this.render();
    if(rows[i].possible||rows[i].options?.length)return this.showPlan();
    if(confirm("¿Registrar el sueldo de "+money(rows[i].amount,this.state.settings.currency)+" como cobrado hoy?"))
      this.planConfirm({dataset:{index:i,month:todayISO().slice(0,7),action:"plan-confirm"}});
  }

  installmentNews(){
    const {movements,settings}=this.state;
    const today=todayISO(),month=today.slice(0,7);
    const last=installments(settings,movements).filter(r=>r.plan.count>1&&r.number===r.plan.count&&r.paid&&!r.covered&&r.date.startsWith(month)&&r.date<=today);
    if(!last.length)return "";
    const total=last.reduce((n,r)=>n+r.cents,0);
    return `<button class="fd-invite" data-nav="cards">Terminaste de pagar ${last.length===1?"una compra":last.length+" compras"}. El mes que viene liberás ${money(total/100,settings.currency)} →</button>`;
  }

  renderView(viewState) {
    if(this.ui.guide) return this.planGuide();
    if(this.ui.view==="calendar")return ui22.agenda(viewState,this.ui.calOffset||0);
    if(this.ui.view==="bill")return ui22.billView(this);
    if(this.ui.view==="collections"||this.ui.view==="salary"&&profileOf(viewState.settings)==="independent")return collections(viewState);
    if(this.ui.view==="salary") return this.salaryPanel();
    if(this.ui.view==="week") return this.weeklyPanel();
    if(this.ui.view==="directory") return this.directoryPanel();
    if(this.ui.view==="radar") return this.radarPanel();
    if (this.ui.view === "simulate") return this.purchasePanel();
    if (this.ui.view === "cards") return this.cardsPanel();
    if (this.ui.view === "movements") return historyUI.MovementsList({ state: viewState });
    if (this.ui.view === "budget") return BudgetPanel({ state: {...viewState,margin:this.margin()} });
    if (this.ui.view === "prediction") return PredictionPanel({ state: {...viewState,margin:this.margin()} });
    if (this.ui.view === "history") return MonthlyHistoryPanel({ state: viewState });
    if (this.ui.view === "settings") return `<div class="fd-profile">
      <button data-action="plan-start">${icon("target")} Mi plan y tipo de ingreso</button>
      <button data-nav="collections">${icon("wallet")} Mis cobros</button>
      ${profileOf(viewState.settings)==="independent"?"":`<button data-action="payday-edit">${icon("repeat")} Fecha de cobro</button>`}
      <button data-action="toggle-theme">${icon(this.state.settings.theme==="dark"?"sun":"moon")} Tema ${this.state.settings.theme==="dark"?"claro":"oscuro"}</button>
      <button data-action="open-calculator">${icon("calculator")} Calculadora</button></div>
      <details class="fd-prefs"><summary>Configuración y datos</summary>${SettingsPanel({state:viewState})}</details>`;
    const pilot=this.savingsPilot();
    const pulse=this.pulseCard();
    const fixed=this.fixedNotice();
    const saving=this.pilotPanel(pilot,pulse);
    if(this.ui.view==="month"){
      return `<div class="page-head"><h1>Mi mes</h1><button class="ghost-btn small" data-nav="dashboard">← Inicio</button></div>
        ${ui22.savingsBox(viewState,this.margin(),true)}
        <div class="fd-pair"><button data-nav="calendar" class="ghost-btn">Calendario</button><button data-nav="cards" class="ghost-btn">Tarjetas y cuotas</button></div>
        <button class="primary-btn" data-action="add-bill">+ Agregar factura</button>
        ${ui22.upcoming(viewState)}
        ${this.planSummary()}
        ${this.recurringBox()}
        ${profileOf(viewState.settings)!=="salary"||receivables(viewState.movements,viewState.settings).length?'<button class="ghost-btn wide" data-nav="collections">Mis cobros →</button>':""}
        <div class="fd-profile">
        ${[["week","repeat","Tu semana"],["budget","target","Presupuesto"],["salary","chart","Sueldo futuro"],["history","list","Historial mensual"],["prediction","chart","Proyección"]].filter(([view])=>view!=="salary"||profileOf(viewState.settings)!=="independent").map(([view,sym,label])=>`<button data-nav="${view}">${icon(sym)}${label}</button>`).join("")}
        </div>
        ${this.fixedNotice(true)}
        ${saving?`<div class="fd-feature">${saving}</div>`:""}
        ${Dashboard({state:{...viewState,showReport:true}})}`;
    }
    const focus=this.ui.paydayNotice?"":fixed.includes("fixed-open")?fixed:pulse.includes('data-action="push"')?pulse:fixed||this.installmentNews()||saving;
    const intro=!viewState.movements.length&&!viewState.settings.monthPlan?
      '<button data-action="plan-start" class="fd-invite">Organizá tu mes <span>Armar mi plan →</span></button>':"";
    return Dashboard({state:{...viewState,checkSalary:this.ui.checkSalary},extraReserve:pilot.total/100,highlight:focus||intro});
  }

  renderBottomNav() {
    const current=this.ui.view==="directory"?"radar":(["settings","movements","radar"].includes(this.ui.view)?this.ui.view:"dashboard");
    const custom=path=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const items=[
      ["dashboard",icon("home"),"Inicio"],
      ["movements",icon("list"),"Movimientos"],
      null,
      ["radar",custom('<path d="M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8z"/><circle cx="8" cy="8" r="1"/>'),"Beneficios"],
      ["settings",custom('<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>'),"Perfil"]
    ];
    return `<nav class="bottom-nav fd-dock" aria-label="Principal">${items.map(item=>item?
      `<button data-nav="${item[0]}" ${current===item[0]?'class="active" aria-current="page"':""}>${item[1]}<span>${item[2]}</span></button>`:
      `<button class="fd-add" aria-label="Agregar gasto" data-action="open-expense">${icon("plus")}<span>Gasto</span></button>`).join("")}</nav>`;
  }

  renderModal() {
    const movement = this.state.movements.find((item) => item.id === this.ui.editingId);
    if (this.ui.modal === "expense") return expenseUI.AddExpenseModal({ settings: this.state.settings, movement });
    if (this.ui.modal === "income") return AddIncomeModal({ movement,settings:this.state.settings });
    if (this.ui.modal === "calculator") return CalculatorModal({ settings: this.state.settings, calculator: this.ui.calculator });
    if (this.ui.modal === "independent") return IndependentModePanel({ state: this.state });
    if (this.ui.modal === "delete") return this.confirmModal("Eliminar movimiento", "Esta accion recalcula tus saldos y no se puede deshacer.", "delete-movement", "Eliminar");
    if (this.ui.modal === "reset") return this.confirmModal("Resetear datos", "Se borraran movimientos, presupuestos y categorias personalizadas.", "reset-data", "Resetear");
    if (this.ui.modal === "note") return this.noteModal(movement);
    return "";
  }

  confirmModal(title, message, action, label) {
    return `
      <div class="modal-shell" role="dialog" aria-modal="true">
        <div class="modal-card compact-modal">
          <div class="modal-head">
            <div><span class="eyebrow">${icon("alert")} Confirmacion</span><h2>${title}</h2></div>
            <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>
          </div>
          <p>${message}</p>
          <div class="button-grid two">
            <button class="ghost-btn" data-action="close-modal">Cancelar</button>
            <button class="primary-btn danger" data-action="${action}">${icon("trash")} ${label}</button>
          </div>
        </div>
      </div>
    `;
  }

  noteModal(movement) {
    return `
      <div class="modal-shell" role="dialog" aria-modal="true">
        <div class="modal-card compact-modal">
          <div class="modal-head">
            <div><span class="eyebrow">${icon("note")} Nota rapida</span><h2>${movement?.description || movement?.category || "Movimiento"}</h2></div>
            <button class="icon-btn" data-action="close-modal" aria-label="Cerrar">${icon("x")}</button>
          </div>
          <form class="form-stack" data-form="note" data-id="${movement?.id || ""}">
            <label>Nota
              <textarea name="note" rows="5" placeholder="Agrega un detalle util">${movement?.note || ""}</textarea>
            </label>
            <button class="primary-btn" type="submit">${icon("check")} Guardar nota</button>
          </form>
        </div>
      </div>
    `;
  }

  handleClick(event) {
    const button = event.target.closest("button, [data-action], [data-nav], [data-filter-period]");
    if (!button) return;

    if(["rec-pay","rec-skip","rec-link"].includes(button.dataset.action))return this.resolveRecurring(button);
    const nav = button.dataset.nav;
    if (nav) {
      this.navigate(nav);
      return;
    }

    if (button.dataset.filterPeriod) {
      this.ui.filters.period = button.dataset.filterPeriod;
      this.render();
      return;
    }

    const action = button.dataset.action;
    if (!action) return;
    if(ui22.onControlClick(this,button))return;
    if(action==="omit-collection"||action==="link-collection")return collect(this,button.form,action);
    if(action==="invoice-only"){
      const form=button.form, value=centsOf(amountValue(form.elements.amount));
      if(!form.elements.amount.reportValidity())return;
      if(!invoiceFor(this.state,form.elements.bill?.value,value))return alert("Revisá el gasto y el importe.");
      this.ui.modal=null;
      this.updateSettings({monthPlan:this.state.settings.monthPlan},"Factura actualizada · queda pendiente de pago");
      return;
    }
    if(["plan-restore","plan-invoice","plan-before","plan-after","plan-reject","plan-ignore","plan-link"].includes(action))return this.planConfirm(button);
    if(["pilot-save","pilot-undo","pilot-skip"].includes(action))return this.pilotAction(button);

    if (["pay-card","settle-card","remove-card","remove-plan","undo-card"].includes(action)) return this.cardAction(action,Number(button.dataset.index));
    const actions = {
      "pending-export":()=>this.pendingAction(false),
      "pending-clear":()=>this.pendingAction(true),
      "fixed-add":()=>this.fixedChoice(true),
      "fixed-skip":()=>this.fixedChoice(false),
      "show-all":()=>{this.ui.filters={...this.ui.filters,period:"all",category:"",paymentMethod:""};this.navigate("movements");},
      "salary-paid":()=>this.salaryPaid(),
      "salary-later":()=>{this.ui.checkSalary=false;this.render();},
      "view-month":()=>this.navigate("month"),
      "see-margin":()=>{this.navigate("month");const d=this.root.querySelector("#payday");if(d){d.querySelector("details").open=true;d.scrollIntoView({block:"center"});}},
      "fixed-open":()=>this.showPlan(),
      "payday-dismiss":()=>{this.ui.paydayNotice=false;this.updateSettings({paydayReviewed:true},"Listo");},
      "payday-edit":()=>{this.ui.paydayNotice=true;this.render();window.scrollTo(0,0);},
      "plan-start":()=>this.planStart(),
      "choose-profile":()=>{
        const field=button.form.elements.income;
        if(field?.value&&!field.reportValidity())return;
        this.planRead(button.form);
        this.ui.guide.profile=button.dataset.profile;
        this.render();
      },
      "plan-skip":()=>{this.ui.guide=null;this.updateSettings({guideSkipped:true,paydayReviewed:true});},
      "plan-prev":()=>{this.planRead(button.form);this.ui.guide.step--;this.render();},
      "plan-rate":()=>{this.ui.guide.rate=Number(button.dataset.rate);this.render();},
      "plan-confirm":()=>this.planConfirm(button),
      "plan-item":()=>{
        if([...button.form.querySelectorAll("[data-money]")].some(el=>el.value&&!el.reportValidity()))return;
        this.planRead(button.form);
        const items=this.ui.guide.items, label=button.dataset.label;
        const index=items.findIndex(e=>e.label===label);
        this.ui.guide.edit=index>=0?-1:items.length;
        if(index>=0) items.splice(index,1);
        else items.push({label,type:"expense",key:label,cents:0,day:0,newItem:true,variable:isVariable({label})});
        this.render();
      },
      "open-directory": () => {
        this.ui.radarDraft={amount:this.root.querySelector("#radar-amount").value,method:this.root.querySelector("#radar-method").value};
        this.navigate("directory");
      },
      "back-radar": () => {
        if(history.state?.view==="directory" && this.ui.radarDraft) history.back();
        else this.navigate("radar");
      },
      "import-statement":()=>this.startImport(),
      "open-expense": () => this.openModal("expense"),
      "open-income": () => this.openModal("income"),
      "open-calculator": () => this.openModal("calculator"),
      "open-independent-mode": () => this.openModal("independent"),
      "auth-mode": () => this.setAuthMode(button.dataset.mode),
      "use-local": () => this.useLocal(),
      "show-auth": () => this.showAuth(),
      "pulse-toggle":async()=>{
        if(this.pushBusy)return;
        button.disabled=true;
        try{await this.syncPulse(true);}
        finally{button.disabled=false;}
      },
      "skip-push":()=>{localStorage.setItem("fd-skip-"+this.ui.cloudSession.user.id,"1");this.render();},
      "push":()=>this.togglePush(),
      "sign-out": () => this.signOut(),
      "sync-now": () => this.syncNow(),
      "close-modal": () => this.openModal(null),
      "toggle-theme": () => this.updateSettings({ theme: this.state.settings.theme === "dark" ? "light" : "dark" }),
      "pick-category": () => this.pickCategory(button.dataset.category),
      "edit-movement": () => this.editMovement(button.dataset.id),
      "confirm-delete": () => this.confirmDelete(button.dataset.id),
      "delete-movement": () => this.deleteMovement(),
      "confirm-reset": () => this.openModal("reset"),
      "reset-data": () => this.resetData(),
      "save-budget": () => this.saveBudgetFromScreen(),
      "export-json": () => exportJSON(this.state),
      "export-csv": () => exportCSV(this.state.movements),
      "remove-category": () => this.removeCategory(button.dataset.category),
      "toggle-recurring": () => this.toggleRecurring(button.dataset.id),
      "open-note": () => this.openNote(button.dataset.id),
      "calculator-tab": () => this.setCalculatorTab(button.dataset.tab)
    };

    actions[action]?.();
  }

  handleSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const type = form.dataset.form;
    if(ui22.onControlSubmit(this,form))return;
    if(type==="payday-update")return this.savePayday(form);
    if(type==="plan-guide") return this.planNext(form);
    if(type==="collect"||type==="receivable")return collect(this,form,type);
    if(type==="separate")return registerGoal(this,form);
    if(type==="salary"){
      const cents=k=>Math.round(Number(amountValue(form.elements[k]))*100);
      this.updateSettings({salaryPlan:{currency:this.state.settings.currency,income:cents("income"),fixed:cents("fixed")}},"Guardado");
      window.scrollTo(0,0);
      return;
    }
    if(type==="week-save"){
      const m=this.weeklyPlan().receipts.find(x=>x.id===form.dataset.id);
      const n=Math.round(Number(amountValue(form.elements.saving))*100);
      if(!m || !Number.isSafeInteger(n) || n<0 || n>Math.round(m.amount*100)) return;
      const pilotSavings={...this.state.settings.pilotSavings,[m.id]:n};
      if(!n) delete pilotSavings[m.id];
      return this.updateSettings({pilotSavings},"Ahorro actualizado");
    }
    if (type === "simulate") return this.compareForm(form);
    if (type === "plan") return this.saveCardForm(form);
    if (type === "expense") this.saveMovement(form, "expense");
    if (type === "income") this.saveMovement(form, "income");
    if (type === "auth") this.submitAuth(form);
    if (type === "settings") this.saveSettings(form);
    if (type === "budget" || type === "category-budgets") this.saveBudgetFromScreen();
    if (type === "independent-mode") this.saveIndependentMode(form);
    if (type === "add-category") this.addCategory(form);
    if (type === "note") this.saveNote(form);
  }

  handleChange(event) {
    if(ui22.onControlChange(this,event.target))return;
    if(event.target.matches("[data-variable]")){
      const el=event.target;
      const invalid=[...el.form.querySelectorAll("[data-money]")].find(field=>field.value&&!field.validity.valid);
      if(invalid){el.value=this.ui.guide.items[el.dataset.variable].variable?"variable":"fixed";invalid.reportValidity();return;}
      this.ui.guide.edit=Number(el.dataset.variable);
      this.planRead(event.target.form);
      this.render();return;
    }
    if(event.target.matches("[data-recurring-choice]")){
      this.ui.recurringSelection=event.target.value;
      const box=event.target.closest("[data-recurring-key]");
      if(box){
        box.outerHTML=this.recurringBox();
        const replaced=this.root.querySelector("[data-recurring-key]");
        if(replaced)setupAmounts(replaced);
      }
      return;
    }
    if(event.target.name==="lastBusinessDay"){
      const {form,checked}=event.target;
      form.elements.payday.disabled=checked;
      form.elements.payday.required=!checked;
      form.querySelector("[data-fixed-day]").style.display=checked?"none":"grid";
      form.querySelector("[data-estimated]").hidden=!checked;
      return;
    }
    if(event.target.id==="radar-method"){
      this.ui.radarDraft={amount:this.root.querySelector("#radar-amount").value,method:event.target.value};
      this.state.settings.pilotMethod=event.target.value;
      this.handleInput(event);
      this.persist("Medio guardado");
      return;
    }
    if(event.target.id==="week-method"){
      if(this.ui.radarDraft)this.ui.radarDraft.method=event.target.value;
      this.state.settings.pilotMethod=event.target.value;
      const input=this.root.querySelector("#week-amount");
      const amount=input.value;
      this.persist("Medio de pago guardado");
      const fresh=this.root.querySelector("#week-amount");
      if(fresh!==input){setAmount(fresh, amount);this.handleInput({target:fresh});}
      return;
    }
    const target = event.target;
    if (target.form?.dataset.form==="simulate" && target.name==="source") {
      const card=this.state.settings.cards?.[target.value];
      target.form.elements.first.value=card?firstDue(todayISO(),card):todayISO();
    }
    if (target.form?.dataset.form==="plan" && ["purchase","card"].includes(target.name)) {
      const fields=target.form.elements;
      if(fields.purchase.value) fields.first.value=firstDue(fields.purchase.value,this.state.settings.cards[fields.card.value]);
    }
    if (target.dataset.filter) {
      this.ui.filters[target.dataset.filter] = target.value;
      this.render();
    }
    if (target.dataset.action === "import-json" && target.files?.[0]) {
      this.importBackup(target.files[0]);
      target.value="";
    }
  }

  handleInput(event) {
    if(event.target.form?.dataset.form==="expense"){
      const input=event.target;
      if(input.name==="quick"){
        expenseUI.fillQuickExpense(input);
        setAmount(input.form.elements.amount, input.form.elements.amount.value);
      }
      const fields=input.form.elements;
      const value=Number(amountValue(fields.amount));
      const label=input.form.querySelector("[data-fields] summary");
      const ready=value>0&&fields.amount.validity.valid;
      label.textContent=ready?[fields.category.value||fields.newCategory.value||"Elegí categoría",fields.paymentMethod.value||"Elegí medio",!fields.date.value?"Elegí fecha":fields.date.value===todayISO()?"Hoy":formatDate(fields.date.value),"Editar"].join(" · "):"Cargar a mano";
      input.form.querySelector("[type=submit]").textContent=ready?"Guardar "+value.toLocaleString("es-AR",{style:"currency",currency:this.state.settings.currency,minimumFractionDigits:Number.isInteger(value)?0:2}):"Guardar gasto";
      if(!ui22.updateCredit(input.form,this.state.settings,input.name))suggestBill(input.form,this.state);
      if(input.name==="newCategory")input.form.elements.category.required=!input.value.trim();
    }
    if(event.target.form?.dataset.form==="plan-guide"){
      if(event.target.name==="rate"){
        this.planRead(event.target.form);
        const d=this.ui.guide;
        if(d.profile==="independent")return;
        this.root.querySelector("#plan-out").textContent=money((d.income-Math.round(d.income*d.rate/100)-d.items.reduce((s,e)=>s+(e.paidBefore?0:e.cents),0))/100,this.state.settings.currency);
      }
      return;
    }
    if(["week-amount","week-method"].includes(event.target.id)){
      const input=this.root.querySelector("#week-amount");
      const method=this.root.querySelector("#week-method").value;
      this.ui.weekAmount=input.validity.valid?Math.round(Number(amountValue(input))*100):0;
      this.root.querySelector("#week-tip").innerHTML=input.validity.valid ?
        this.weeklyTip(this.weeklyPlan(),Math.round(Number(amountValue(input))*100),method):"<p>Revisá el importe.</p>";
      return;
    }
    if (["radar-amount","radar-method"].includes(event.target.id)) {
      const input=this.root.querySelector("#radar-amount");
      this.ui.radarDraft={amount:input.value,method:this.root.querySelector("#radar-method").value};
      this.root.querySelector("#radar-results").innerHTML=input.validity.valid
        ? this.radarResults(amountValue(input),this.root.querySelector("#radar-method").value)
        : "<p>Revisá el importe en pesos.</p>";
      return;
    }
    const target = event.target;
    if (target.form?.dataset.form==="plan") {
      const f=target.form.elements;
      const cents=Math.round(Number(amountValue(f.total))*100), count=Number(f.count.value);
      target.form.querySelector("output").textContent = cents>=count && count>0 && count<=120 && Number.isInteger(count)
        ? "Primera cuota · " + (Math.ceil(cents/count)/100).toLocaleString("es-AR",{style:"currency",currency:this.state.settings.currency}) : "";
    }
    if(target.form?.dataset.form==="simulate") {
      if(target.name==="cash") this.quickPurchase(target.form);
      this.root.querySelector("#comparison").textContent="";
    }
    if (target.dataset.calc !== undefined) {
      this.ui.calculator[target.name] = target.dataset.money?amountValue(target):target.value;
      target.form.querySelector(".result-box strong").textContent=target.form.checkValidity()?
        getCalculatorResult(this.ui.calculator,this.state.settings.currency):"Revisá el valor";
    }
  }

  setAuthMode(mode) {
    this.ui.auth.mode = mode || "signin";
    this.render();
  }

  useLocal() {
    this.ui.cloudSession=null;
    this.state = loadState();
    this.ui.localOnly = true;
    this.ui.showAuth = false;
    this.offerPlan();
  }

  offerPlan(){
    ui22.keepGoal(this);
    this.ui.checkSalary=false;
    this.trackPlan();
    this.ui.guide=null;
    this.syncPulse();
    const {settings,movements}=this.state;
    this.ui.paydayNotice=profileOf(settings)!=="independent"&&!settings.paydayReviewed&&!!(settings.monthPlan||settings.guideSkipped||settings.salaryPlan||settings.plans?.length||movements.length);
    if(!settings.monthPlan&&!settings.guideSkipped&&!settings.salaryPlan&&!settings.plans?.length&&!movements.length&&this.ui.view==="dashboard") return this.planStart();
    this.render();
  }

  showAuth() {
    this.ui.radarDraft=null;
    this.ui.guide=null;
    this.ui.weekAmount=undefined;
    this.ui.localOnly = false;
    this.ui.showAuth = true;
    this.render();
  }

  async submitAuth(form) {
    const data = Object.fromEntries(new FormData(form));
    if (!isCloudConfigured()) {
      this.toast("Primero hay que conectar Supabase para usar nube");
      return;
    }
    try {
      this.ui.cloudSync = "syncing";
      this.render();
      const action = this.ui.auth.mode === "signup" ? cloudSignUp : cloudSignIn;
      const session = await action({ login: data.login, password: data.password });
      const remote = await fetchRemoteState(session);
      if (remote) {
        this.state = normalizeState(remote);

      } else {
        this.state = normalizeState(null);

        await saveRemoteState(session, this.state);
      }
      const remembered=saveCloudSession(data.remember ? session : null);
      this.ui.cloudSession=session;
      this.ui.showAuth = false;
      this.ui.localOnly = false;
      this.ui.cloudSync = "synced";
      this.ui.toast = "";
      this.resumePending(session);
      this.offerPlan();
      if(!remembered) this.toast("No se pudo guardar el acceso en este dispositivo.");
    } catch (error) {
      this.ui.cloudSync = "error";
      this.toast(error.message || "No se pudo entrar");
      this.render();
    }
  }

  signOut() {
    this.drafts={};ui22.clearNotices();this.ui.billSeed=null;this.ui.billKey="";
    this.ui.guide=null;
    this.ui.weekAmount=undefined;
    this.pushMessage="";
    if(localStorage.getItem("fd-device")===this.ui.cloudSession?.user.id)
      this.stopPush(this.ui.cloudSession).catch(()=>{});
    cloudSignOut(this.ui.cloudSession);
    this.ui.radarDraft=null;
    this.ui.cloudSession = null;
    this.ui.cloudSync = "idle";
    this.ui.showAuth = true;
    this.ui.localOnly = false;
    this.state = normalizeState(null);
    this.toast("Sesion cerrada");
    this.render();
  }

  // A separate journal for each account and editing session. Never replay a
  // snapshot over a different server revision or silently combine two tabs.
  resumePending(session){
    const prefix="fd-pending-v1:"+session.user.id+":";
    session.journal=prefix+crypto.randomUUID();
    session.copies=[];
    try{
      for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
        const raw=localStorage.getItem(key);
        if(!raw) continue;
        const copy=JSON.parse(raw);
        if(copy.owner===session.user.id && Array.isArray(copy.data?.movements)&&copy.data.settings)
          session.copies.push({key,raw,copy});
      }
    }catch{session.readError=true;return;}
    const entry=session.copies[0];
    if(session.copies.length!==1 || entry.copy.base!==session.revision)return;
    session.copies=[];
    this.state=normalizeState(entry.copy.data);
    session.recovered=entry;
    this.persist("Cambios recuperados");
  }

  syncStatus(){
    const s=this.ui.cloudSession;
    if(!s)return "";
    let html=s.readError?'<p role="alert">No se pudo leer el respaldo local.</p>':"";
    if(s.copies?.length)html+='<section class="card"><strong>Hay otra versión en este dispositivo</strong><p>Estás viendo la versión de la nube.</p><div class="fd-pair"><button data-action="pending-export">Descargar copia local</button><button data-action="pending-clear">Descartar copia</button></div></section>';
    if(s.dirty && (this.ui.cloudSync==="error"||s.noBackup||!navigator.onLine)){
      const msg=s.noBackup?"Sin respaldo local. No cierres la app.":s.conflict?"Hay otra versión en la nube. Reabrí para revisar la copia local.":"Guardado acá · falta sincronizar";
      html+='<div class="fd-row" role="status"><span>'+msg+'</span>'+(s.conflict?'<button data-action="export-json">Exportar</button>':'<button data-action="sync-now">Reintentar</button>')+'</div>';
    }
    return html;
  }

  pendingAction(remove){
    const s=this.ui.cloudSession, entry=s?.copies?.[0];
    if(!entry)return;
    if(!remove)return exportJSON(entry.copy.data);
    if(!confirm("¿Descartar esta copia local sin sincronizar? No se puede deshacer."))return;
    if(localStorage.getItem(entry.key)===entry.raw)localStorage.removeItem(entry.key);
    s.copies.shift();
    this.render();
  }

  retryPending(){
    const s=this.ui.cloudSession;
    if(s?.dirty&&!s.conflict&&navigator.onLine&&this.ui.cloudSync!=="syncing")this.syncNow();
  }

  syncNow(){
    if(this.ui.cloudSession)return this.persist("Datos sincronizados");
  }

  async savePending(s,message){
    const version=s.dirty=crypto.randomUUID();
    this.ui.cloudSync="syncing";
    const refresh=()=>{
      const panel=this.root.querySelector("#fd-sync");
      if(panel)panel.innerHTML=this.syncStatus();
      const status=this.root.querySelector(".cloud-bar span");
      if(status)status.textContent=s.dirty?"Cambios sin sincronizar":"Sincronizado";
    };
    const backup=()=>{
      try{
        const raw=JSON.stringify({owner:s.user.id,base:s.revision,data:this.state});
        localStorage.setItem(s.journal,raw);
        s.noBackup=false;
        const old=s.recovered;
        if(old&&localStorage.getItem(old.key)===old.raw)localStorage.removeItem(old.key);
        delete s.recovered;
      }catch{s.noBackup=true;}
    };
    backup();
    refresh();
    try{
      if(!navigator.onLine||s.conflict)throw Error();
      await saveRemoteState(s,this.state);
      if(s.dirty!==version){
        if(this.ui.cloudSession===s&&s.dirty)backup();
        return;
      }
      try{localStorage.removeItem(s.journal);}catch{}
      s.dirty=null;
      if(this.ui.cloudSession!==s)return;
      this.ui.cloudSync="synced";
      this.toast(message);
    }catch(error){
      if(this.ui.cloudSession!==s||s.dirty!==version)return;
      if(error.message?.includes("cambios en la nube"))s.conflict=true;
      this.ui.cloudSync="error";
    }
    refresh();
  }

  openModal(modal) {
    if(modal)ui22.saveDraft(this);
    this.ui.modal = modal;
    this.ui.editingId = modal ? this.ui.editingId : null;
    if (modal) history.pushState({ view: this.ui.view, modal }, "", `#${this.ui.view}`);
    this.render();
    ui22.restoreDraft(this);
  }

  startImport(){
    const original=this.state,session=this.ui.cloudSession;
    const current=()=>this.state===original&&this.ui.cloudSession===session&&!this.ui.showAuth;
    historyUI.importStatement(original,async rows=>{
      if(!current()||!rows.length||this.ui.saving)throw Error();
      const time=new Date().toISOString();
      const added=rows.map(m=>({...m,id:crypto.randomUUID(),recurring:{enabled:false},createdAt:time,updatedAt:time}));
      const paymentMethods=[...new Set([...original.settings.paymentMethods,...rows.map(m=>m.paymentMethod)])];
      const next={...original,settings:{...original.settings,paymentMethods},movements:[...added,...original.movements]};
      if(session?.dirty)throw Error("Sincronizá los cambios antes de importar.");
      if(session)await saveRemoteState(session,next);
      else if(!saveState(next).ok)throw Error();
      if(!current())return;
      this.state=next;
      if(session)this.ui.cloudSync="synced";
      this.ui.filters={...this.ui.filters,period:"all",category:"",paymentMethod:""};
      this.toast(added.length+" movimientos importados");
      this.render();
    });
  }

  async saveMovement(form, type) {
    if (this.ui.saving) return;
    this.ui.saving = true;
    const data = Object.fromEntries(new FormData(form));
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      this.toast("Ingresa un monto valido");
      this.ui.saving = false;
      return;
    }

    const id = form.dataset.id || crypto.randomUUID();
    const s=this.state.settings;
    if(type==="expense"&&!form.dataset.id&&data.category==="Ahorro"&&
       this.margin().savings.confirmed>0&&!confirm("Si ya separaste esta plata en Mi ahorro, cancelá. ¿Es otro ahorro?")){
      this.ui.saving=false;return;
    }
    if(type==="expense"&&!form.dataset.id&&data.bill&&!data.recurringEnabled){
      const row=payCalendar.monthlyPlan(this.state.movements,s).find(e=>e.id===data.bill&&!e.done&&e.type==="expense");
      if(!row||!confirm("¿Registrar el pago de "+money(amount,s.currency)+" y vincularlo a "+row.label+" de "+row.month+"?")){
        this.ui.saving=false;
        return;
      }
      if(row.possible&&!confirm("Hay un registro parecido. Para vincularlo sin duplicar, cancelá y revisá Mi mes. ¿Registrar otro pago?")){
        this.ui.saving=false;return;
      }
      (s.monthPlan.links||={})[row.id]=id;
    }
    if(type==="income"&&data.goalPreference){
      // Conservar esta preferencia sin cambiar el formato histórico de los movimientos.
      if(data.includeGoal)delete s.excludeFromGoal?.[id];
      else(s.excludeFromGoal||={})[id]=true;
    }
    const existing = this.state.movements.find((item) => item.id === id);
    const newCategory = String(data.newCategory || "").trim();
    if (type === "expense" && newCategory) this.ensureCategory(newCategory);
    if(type==="expense" && ["Visa","Mastercard","Amex"].includes(data.paymentMethod) && !this.state.settings.paymentMethods.includes(data.paymentMethod))
      this.state.settings.paymentMethods=[...this.state.settings.paymentMethods,data.paymentMethod];

    const movement = {
      id,
      type,
      amount,
      category: type === "expense" ? newCategory || data.category : "",
      description: String(data.description || "").trim(),
      date: data.date || todayISO(),
      paymentMethod: type === "expense" ? data.paymentMethod : "",
      note: String(data.note || existing?.note || "").trim(),
      recurring: {
        enabled: data.recurringEnabled === "on",
        frequency: data.frequency || "monthly",
        paused: existing?.recurring?.paused || false
      },
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if(type==="expense" && movement.recurring.enabled &&
      (!existing?.recurring?.enabled||existing.recurring.frequency!==movement.recurring.frequency))
      (this.state.settings.recurringSince||={})[id]=todayISO();
    this.state.movements = existing
      ? this.state.movements.map((item) => (item.id === id ? movement : item))
      : [movement, ...this.state.movements];
    this.ui.modal = null;
    this.ui.editingId = null;
    this.ui.saving = false;
    await this.persist(`${type === "expense" ? "Gasto" : "Ingreso"} guardado`);
    this.render();
  }

  saveSettings(form) {
    const data = Object.fromEntries(new FormData(form));
    const {settings,movements}=this.state;
    if(data.currency!==settings.currency&&(Object.keys(settings.receivables||{}).length||movements.length||settings.monthPlan||settings.salaryPlan||settings.plans?.length||settings.monthlyBudget||Object.keys(settings.categoryBudgets||{}).length||Object.keys(settings.pilotDeposits||{}).length||Object.entries(settings.independentMode||{}).some(([key,v])=>key!=="attendanceRate"&&v>0))){
      form.elements.currency.value=settings.currency;
      alert("Ya tenés datos en "+settings.currency+". Cambiar la moneda alteraría los importes.");
      return;
    }
    this.updateSettings({
      currency: data.currency || "ARS",
      monthlyBudget: Number(data.monthlyBudget || 0),
      theme: data.darkMode === "on" ? "dark" : "light"
    });
  }

  saveBudgetFromScreen() {
    const budgetForm = this.root.querySelector('[data-form="budget"]');
    const categoryForm = this.root.querySelector('[data-form="category-budgets"]');
    if(!budgetForm?.reportValidity()||!categoryForm?.reportValidity())return;
    const monthlyBudget = budgetForm ? Number(new FormData(budgetForm).get("monthlyBudget") || 0) : this.state.settings.monthlyBudget;
    const categoryBudgets = { ...this.state.settings.categoryBudgets };
    if (categoryForm) {
      const data = Object.fromEntries(new FormData(categoryForm));
      Object.keys(data).forEach((category) => {
        categoryBudgets[category] = Number(data[category] || 0);
      });
    }
    this.updateSettings({ monthlyBudget, categoryBudgets }, "Presupuesto guardado");
  }

  saveIndependentMode(form) {
    const data = Object.fromEntries(new FormData(form));
    const hasNegative = Object.entries(data).some(([key, value]) => key !== "attendanceRate" && Number(value || 0) < 0);
    if (hasNegative || Number(data.attendanceRate || 100) < 0) {
      this.toast("Usa numeros positivos");
      return;
    }
    if (Number(data.attendanceRate || 100) > 100) {
      this.toast("El porcentaje no puede superar 100%");
      return;
    }
    this.updateSettings({ independentPeriod:todayISO().slice(0,7),independentMode: normalizeIndependentMode(data) }, "Simulación actualizada");
  }

  addCategory(form) {
    const data = Object.fromEntries(new FormData(form));
    const category = String(data.category || "").trim();
    if (!category) return;
    this.ensureCategory(category);
    this.persist("Categoria agregada");
    this.render();
  }

  removeCategory(category) {
    const inUse = this.state.movements.some((item) => item.category === category);
    if (inUse) {
      this.toast("No se puede eliminar una categoria en uso");
      return;
    }
    this.state.settings.categories = this.state.settings.categories.filter((item) => item !== category);
    delete this.state.settings.categoryBudgets[category];
    this.persist("Categoria eliminada");
    this.render();
  }

  editMovement(id) {
    const movement = this.state.movements.find((item) => item.id === id);
    if (!movement) return;
    this.ui.editingId = id;
    this.ui.modal = movement.type === "expense" ? "expense" : "income";
    this.render();
  }

  confirmDelete(id) {
    this.ui.editingId = id;
    this.ui.modal = "delete";
    this.render();
  }

  deleteMovement() {
    const s=this.state.settings;
    for(const map of [s.monthPlan?.links,s.recurringResolved,s.receivedFor]){
      for(const [key,id] of Object.entries(map||{}))if(id===this.ui.editingId)delete map[key];
    }
    delete s.excludeFromGoal?.[this.ui.editingId];
    this.state.movements = this.state.movements.filter((item) => item.id !== this.ui.editingId);
    this.persist("Movimiento eliminado");
    this.ui.modal = null;
    this.ui.editingId = null;
    this.render();
  }

  openNote(id) {
    this.ui.editingId = id;
    this.ui.modal = "note";
    this.render();
  }

  saveNote(form) {
    const id = form.dataset.id;
    const note = String(new FormData(form).get("note") || "").trim();
    this.state.movements = this.state.movements.map((item) => (item.id === id ? { ...item, note, updatedAt: new Date().toISOString() } : item));
    this.persist("Nota guardada");
    this.ui.modal = null;
    this.ui.editingId = null;
    this.render();
  }

  toggleRecurring(id) {
    if(this.state.movements.find(m=>m.id===id)?.recurring?.paused)
      (this.state.settings.recurringSince||={})[id]=todayISO();
    this.state.movements = this.state.movements.map((item) =>
      item.id === id ? { ...item, recurring: { ...item.recurring, paused: !item.recurring.paused } } : item
    );
    this.persist("Recurrente actualizado");
    this.render();
  }

  resetData() {
    this.state = this.ui.cloudSession ? normalizeState(null) : resetState();
    this.persist("Datos reseteados");
    this.ui.modal = null;
    this.render();
  }

  async importBackup(file) {
    try {
      const owner=this.state,session=this.ui.cloudSession;
      const text = await file.text();
      if(owner!==this.state||session!==this.ui.cloudSession||this.ui.showAuth)return;
      if(session?.dirty)return alert("Primero sincronizá los cambios pendientes.");
      const raw=JSON.parse(text);
      const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&new Date(d).toISOString().slice(0,10)===d;
      const cfg=raw?.settings;
      if(!Array.isArray(raw?.movements)||!["ARS","USD","BRL","CLP","EUR","UYU"].includes(cfg?.currency)||
        !Array.isArray(cfg.categories)||!cfg.categories.every(x=>typeof x==="string")||
        !Array.isArray(cfg.paymentMethods)||!cfg.paymentMethods.every(x=>typeof x==="string")||
        !raw.movements.every(m=>m&&typeof m.id==="string"&&m.id&&["expense","income"].includes(m.type)&&
          Number.isFinite(m.amount)&&m.amount>0&&validDate(m.date))||
        new Set(raw.movements.map(m=>m.id)).size!==raw.movements.length||
        (cfg.monthPlan&&!Array.isArray(cfg.monthPlan.entries))||
        (cfg.plans&&!Array.isArray(cfg.plans))||(cfg.cards&&!Array.isArray(cfg.cards)))throw Error();
      if(cfg.monthPlan&&!cfg.monthPlan.entries.every(x=>x&&["income","expense"].includes(x.type)&&
        typeof x.label==="string"&&Number.isSafeInteger(x.cents)&&x.cents>=0))throw Error();
      if(cfg.plans&&!cfg.plans.every(x=>x&&validDate(x.first)&&Number.isSafeInteger(x.cents)&&
        Number.isInteger(x.count)&&x.count>0&&x.count<=120&&x.cents>=x.count))throw Error();
      const next=normalizeState(raw);
      const rolled=payCalendar.rollPlan(next.movements,next.settings);
      if(rolled)next.settings.monthPlan=rolled;
      getPrediction(next.movements,next.settings);
      if(!confirm("¿Reemplazar los "+this.state.movements.length+" movimientos actuales y la configuración por la copia de "+next.movements.length+" movimientos en "+cfg.currency+"? Se descargará una copia previa."))return;
      exportJSON(this.state);
      const previous=this.state;
      try{
        this.state=next;
        this.render();
        if(session)await this.persist("Backup importado");
        else if(!saveState(next).ok)throw Error();
        else this.toast("Backup importado");
        this.render();
      }catch(error){this.state=previous;this.render();throw error;}
    } catch {
      alert("No se pudo importar. Revisá que sea una copia válida de Fin de Mes.");
    }
  }

  setCalculatorTab(tab) {
    this.ui.calculator = { tab };
    this.render();
  }

  pickCategory(category) {
    const select = this.root.querySelector('select[name="category"]');
    if (select) select.value = category;
  }

  ensureCategory(category) {
    if (!this.state.settings.categories.includes(category)) {
      this.state.settings.categories = [...this.state.settings.categories, category];
    }
  }

  updateSettings(settings, message = "Guardado") {
    this.state.settings = { ...this.state.settings, ...settings };
    this.persist(message);
    this.render();
  }

  async persist(message) {
    ui22.keepGoal(this);
    if(this.ui.cloudSession)return this.savePending(this.ui.cloudSession,message);
    this.toast(saveState(this.state).ok?message:"No se pudo guardar");
  }

  toast(message) {
    this.ui.toast = message;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.ui.toast = "";
      this.root.querySelector(".toast")?.remove();
    }, 2200);
  }

}
