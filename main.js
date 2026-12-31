import { App } from "./App.js?v=23";

const root = document.querySelector("#app");
const app = new App(root);
app.start();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=23", { updateViaCache: "none" }).catch((error) => console.warn("Service worker no disponible", error));
  });
}
