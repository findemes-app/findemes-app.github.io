const CACHE_NAME = "findemes-v14";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "main.js?v=14",
  "App.js?v=14",
  "cloud.js?v=14",
  "styles.css?v=14",
  "icons.js?v=14",
  "AuthPanel.js?v=14",
  "Dashboard.js?v=14",
  "IndependentModePanel.js?v=14",
  "AddExpenseModal.js?v=14",
  "AddIncomeModal.js?v=14",
  "MovementsList.js?v=14",
  "BudgetPanel.js?v=14",
  "PredictionPanel.js?v=14",
  "MonthlyHistoryPanel.js?v=14",
  "CalculatorModal.js?v=14",
  "SettingsPanel.js?v=14",
  "CategoryManager.js?v=14",
  "RecurringExpensesPanel.js?v=14",
  "charts.js?v=14",
  "storage.js?v=14",
  "dateUtils.js?v=14",
  "calculations.js?v=14",
  "prediction.js?v=14",
  "budgetUtils.js?v=14",
  "independentMode.js?v=14",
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
