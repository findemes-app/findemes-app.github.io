import { App } from "./App.js?v=25";

const root = document.querySelector("#app");
const app = new App(root);
app.start();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=25", { updateViaCache: "none" }).catch((error) => console.warn("Service worker no disponible", error));
  });
}
