import { defineConfig } from "vite-plus";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";

// https://vite.dev/config/
export default defineConfig({
  // The path the app is served from. Local dev and builds use the site root. The GitHub Pages
  // workflow sets BASE_PATH to "/run-the-numbers/" while the site is a project page on
  // github.io, and to "/" once a custom domain points at it.
  base: process.env.BASE_PATH || "/",
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
});
