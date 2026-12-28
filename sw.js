const CACHE_NAME = "findemes-v22";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "main.js?v=15",
  "App.js?v=15",
  "cloud.js?v=15",
  "styles.css?v=15",
  "icons.js?v=15",
  "AuthPanel.js?v=15",
  "Dashboard.js?v=15",
  "IndependentModePanel.js?v=15",
  "AddExpenseModal.js?v=15",
  "AddIncomeModal.js?v=15",
  "MovementsList.js?v=15",
  "BudgetPanel.js?v=15",
  "PredictionPanel.js?v=15",
  "MonthlyHistoryPanel.js?v=15",
  "CalculatorModal.js?v=15",
  "SettingsPanel.js?v=15",
  "CategoryManager.js?v=15",
  "RecurringExpensesPanel.js?v=15",
  "charts.js?v=15",
  "storage.js?v=15",
  "dateUtils.js?v=15",
  "calculations.js?v=15",
  "prediction.js?v=15",
  "budgetUtils.js?v=15",
  "independentMode.js?v=15",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache=await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(url=>new Request(url,{cache:"reload"})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith("findemes-") && k!==CACHE_NAME).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event=>{
  const req=event.request;
  if(req.method!=="GET" || new URL(req.url).origin!==self.location.origin) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    try {
      const response=await fetch(req,{cache:"no-cache"});
      if(response.ok && await cache.match(req)) await cache.put(req,response.clone());
      return response;
    } catch {
      return await cache.match(req) || (req.mode==="navigate" ? await cache.match("./index.html") : Response.error());
    }
  })());
});

self.addEventListener("message",e=>{
  if(e.data==="pulse-check")e.ports[0]?.postMessage("pulse-ready");
});
self.addEventListener("push",event=>{
  event.waitUntil(self.registration.showNotification("Fin de Mes",{
    body:"Tenés una novedad en tu resumen. Abrí Fin de Mes para verla.",
    tag:"fd-vencimientos",icon:"./icon-192.png"
  }));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const url=new URL("./#dashboard",self.registration.scope);
    const windows=await self.clients.matchAll({type:"window"});
    const app=windows.find(w=>new URL(w.url).pathname===url.pathname);
    if(!app)return self.clients.openWindow(url.href);
    await app.focus();
    app.postMessage("fd-plan");
  })());
});
