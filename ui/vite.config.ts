import { defineConfig, type Plugin } from "vite-plus";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { latestRelease, publishedVersions } from "@rtn/data";
import { currentVersion, readRelease, releaseVersions } from "@rtn/data/releases";
import { PAGE_PATHS } from "./src/pages.ts";

/**
 * Every release of the dataset as read-only JSON: data/v<version>.json for
 * each one kept in data/releases, which never changes once published,
 * data/versions.json listing them, and data/latest.json saying which is
 * current. A live API can later serve the
 * same format. Read from the files each time, not from @rtn/data's bundled
 * dataset, which a running dev server keeps as it was when it started.
 */
function releaseFiles(): Record<string, string> {
  const current = currentVersion();
  const versions = releaseVersions();
  if (!versions.includes(current))
    throw new Error(
      `Release ${current} is not kept in data/releases: run vp run data:release --bump`,
    );
  return {
    ...Object.fromEntries(
      versions.map((each) => [`data/v${each}.json`, JSON.stringify(readRelease(each))]),
    ),
    "data/versions.json": JSON.stringify(publishedVersions(versions)),
    "data/latest.json": JSON.stringify(latestRelease(readRelease(current))),
  };
}

/**
 * Publish the releases with the build, and serve them from the dev server
 * too, so the sources page can show and link to them there.
 */
function datasetRelease(): Plugin {
  return {
    name: "dataset-release",
    configureServer(server) {
      const base = server.config.base;
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0];
        if (!path?.startsWith(`${base}data/`) || !path.endsWith(".json")) return next();
        const file = releaseFiles()[path.slice(base.length)];
        if (file === undefined) {
          response.statusCode = 404;
          response.end(`No release at ${path}`);
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.end(file);
      });
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(releaseFiles()))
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
