const CACHE_NAME = "findemes-v15";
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

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() => caches.match("./index.html"));
    })
  );
});
