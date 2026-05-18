const CACHE_NAME = "findemes-v11";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "main.js?v=11",
  "App.js?v=11",
  "cloud.js?v=11",
  "styles.css",
  "icons.js",
  "AuthPanel.js",
  "Dashboard.js",
  "AddExpenseModal.js",
  "AddIncomeModal.js",
  "MovementsList.js",
  "BudgetPanel.js",
  "PredictionPanel.js",
  "MonthlyHistoryPanel.js",
  "CalculatorModal.js",
  "SettingsPanel.js",
  "CategoryManager.js",
  "RecurringExpensesPanel.js",
  "charts.js",
  "storage.js",
  "dateUtils.js",
  "calculations.js",
  "prediction.js",
  "budgetUtils.js",
  "./icon.svg"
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
