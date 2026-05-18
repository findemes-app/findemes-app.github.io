const CACHE_NAME = "findemes-v13";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "main.js?v=13",
  "App.js?v=13",
  "cloud.js?v=13",
  "styles.css?v=13",
  "icons.js?v=13",
  "AuthPanel.js?v=13",
  "Dashboard.js?v=13",
  "AddExpenseModal.js?v=13",
  "AddIncomeModal.js?v=13",
  "MovementsList.js?v=13",
  "BudgetPanel.js?v=13",
  "PredictionPanel.js?v=13",
  "MonthlyHistoryPanel.js?v=13",
  "CalculatorModal.js?v=13",
  "SettingsPanel.js?v=13",
  "CategoryManager.js?v=13",
  "RecurringExpensesPanel.js?v=13",
  "charts.js?v=13",
  "storage.js?v=13",
  "dateUtils.js?v=13",
  "calculations.js?v=13",
  "prediction.js?v=13",
  "budgetUtils.js?v=13",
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
