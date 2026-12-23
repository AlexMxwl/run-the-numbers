import { bundledDatasetProvider, readDefaults } from "@rtn/api";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App.tsx";
import { applyTheme, loadPreferences } from "./preferences/preferences.ts";

// Before the first render, so a saved dark theme does not flash light.
applyTheme(loadPreferences().theme);

// The dataset of defaults the settings start from. The bundled one is ready at once; a
// releaseDatasetProvider can fetch a published release, or one tailored to a household, instead.
const defaults = readDefaults(await bundledDatasetProvider().getDataset());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App defaults={defaults} />
  </StrictMode>,
);
