import { App } from "./App.js?v=13";

const root = document.querySelector("#app");
const app = new App(root);
app.start();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=13").catch((error) => console.warn("Service worker no disponible", error));
  });
}
