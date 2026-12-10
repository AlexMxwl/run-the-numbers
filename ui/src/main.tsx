import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App.tsx";
import { applyTheme, loadPreferences } from "./preferences/preferences.ts";

// Before the first render, so a saved dark theme does not flash light.
applyTheme(loadPreferences().theme);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
