import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    // Markdown tables in the docs are left unpadded so they wrap on narrow screens.
    ignorePatterns: ["docs/**/*.md"],
  },
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    include: ["{data,domain,api,worker,ui}/test/**/*.test.{ts,tsx}"],
  },
});
