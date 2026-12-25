import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import GlobalSelectEnhancer from "./GlobalSelectEnhancer.jsx";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
    <GlobalSelectEnhancer />
  </React.StrictMode>
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    if (import.meta.env.PROD) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => console.log("Service Worker registered successfully:", reg.scope))
        .catch((err) => console.error("Service Worker registration failed:", err));
    } else {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => reg.unregister());
      });
      if (window.caches) {
        caches.keys().then((keys) => {
          keys.filter((k) => k.startsWith("jk-erms-")).forEach((k) => caches.delete(k));
        });
      }
    }
  });
}
