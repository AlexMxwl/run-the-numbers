import { bundledDatasetProvider, readDefaults, releaseArchive } from "@rtn/api";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router";
import "./index.css";
import { keyHistoryEntries } from "./history-keys.ts";
import { appRoutes } from "./routes.tsx";
import { applyTheme, loadPreferences } from "./preferences/preferences.ts";

// Before the first render, so a saved dark theme does not flash light.
applyTheme(loadPreferences().theme);

// The dataset of defaults the settings start from. The bundled one is ready at once; a
// releaseDatasetProvider can fetch a published release, or one tailored to a household, instead.
const dataset = await bundledDatasetProvider().getDataset();
const defaults = readDefaults(dataset);

// Every release published with the site, for the sources page to look back at.
const releases = releaseArchive(`${import.meta.env.BASE_URL}data/`, (url) => fetch(url));

// Before the router reads the first entry: see keyHistoryEntries.
keyHistoryEntries(window);

// Paths are under the site's base, "/run-the-numbers/" on a github.io project page.
const router = createBrowserRouter(appRoutes(dataset, defaults, releases), {
  basename: import.meta.env.BASE_URL,
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
