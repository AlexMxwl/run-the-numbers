import { bundledDatasetProvider, readDefaults } from "@rtn/api";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router";
import "./index.css";
import { appRoutes } from "./routes.tsx";
import { applyTheme, loadPreferences } from "./preferences/preferences.ts";

// Before the first render, so a saved dark theme does not flash light.
applyTheme(loadPreferences().theme);

// The dataset of defaults the settings start from. The bundled one is ready at once; a
// releaseDatasetProvider can fetch a published release, or one tailored to a household, instead.
const dataset = await bundledDatasetProvider().getDataset();
const defaults = readDefaults(dataset);

// Paths are under the site's base, "/run-the-numbers/" on a github.io project page.
const router = createBrowserRouter(appRoutes(dataset, defaults), {
  basename: import.meta.env.BASE_URL,
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
