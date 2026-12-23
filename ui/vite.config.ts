import { defineConfig, type Plugin } from "vite-plus";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { BUNDLED_DATASET } from "@rtn/data";

/**
 * Publish the dataset the app was built with as a read-only JSON release:
 * data/v<version>.json never changes once published, and data/latest.json
 * says which version is current. A live API can later serve the same format.
 */
function datasetRelease(): Plugin {
  const { version } = BUNDLED_DATASET.release;
  return {
    name: "dataset-release",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: `data/v${version}.json`,
        source: JSON.stringify(BUNDLED_DATASET),
      });
      this.emitFile({
        type: "asset",
        fileName: "data/latest.json",
        source: JSON.stringify({ version, path: `v${version}.json` }),
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // The path the app is served from. Local dev and builds use the site root. The GitHub Pages
  // workflow sets BASE_PATH to "/run-the-numbers/" while the site is a project page on
  // github.io, and to "/" once a custom domain points at it.
  base: process.env.BASE_PATH || "/",
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), datasetRelease()],
});
