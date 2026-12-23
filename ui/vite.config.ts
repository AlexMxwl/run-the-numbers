import { defineConfig, type Plugin } from "vite-plus";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { BUNDLED_DATASET } from "@rtn/data";
import { PAGE_PATHS } from "./src/pages.ts";

/**
 * Publish the dataset the app was built with as a read-only JSON release:
 * data/v<version>.json never changes once published, and data/latest.json
 * says which version is current. A live API can later serve the same format.
 * The dev server serves both too, so the sources page's JSON link works.
 */
function datasetRelease(): Plugin {
  const { version } = BUNDLED_DATASET.release;
  const files: Record<string, string> = {
    [`data/v${version}.json`]: JSON.stringify(BUNDLED_DATASET),
    "data/latest.json": JSON.stringify({ version, path: `v${version}.json` }),
  };
  return {
    name: "dataset-release",
    configureServer(server) {
      const base = server.config.base;
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0];
        const file = path?.startsWith(base) ? files[path.slice(base.length)] : undefined;
        if (file === undefined) return next();
        response.setHeader("Content-Type", "application/json");
        response.end(file);
      });
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(files))
        this.emitFile({ type: "asset", fileName, source });
    },
  };
}

/**
 * Serve the app at every page's path on a static host. GitHub Pages has no
 * fallback to index.html, so each page gets a copy at <path>/index.html, and
 * 404.html is one too, so a path with no page shows the app's own "not
 * found" page. Assets are linked from the site's base, so the copies work.
 */
function pageCopies(): Plugin {
  return {
    name: "page-copies",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") throw new Error("index.html is missing from the build");
      for (const fileName of [...PAGE_PATHS.map((path) => `${path}/index.html`), "404.html"])
        this.emitFile({ type: "asset", fileName, source: index.source });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // The path the app is served from. Local dev and builds use the site root. The GitHub Pages
  // workflow sets BASE_PATH to "/run-the-numbers/" while the site is a project page on
  // github.io, and to "/" once a custom domain points at it.
  base: process.env.BASE_PATH || "/",
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), datasetRelease(), pageCopies()],
});
