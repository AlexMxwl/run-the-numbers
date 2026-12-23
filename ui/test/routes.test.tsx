import { BUNDLED_DATASET } from "@rtn/data";
import { BUNDLED_DEFAULTS, releaseArchive } from "@rtn/api";
import { matchRoutes } from "react-router";
import { describe, expect, it } from "vite-plus/test";
import { scrollKey } from "#src/Layout.tsx";
import { PAGE_PATHS } from "#src/pages.ts";
import { appRoutes } from "#src/routes.tsx";

const routes = appRoutes(
  BUNDLED_DATASET,
  BUNDLED_DEFAULTS,
  releaseArchive("/data/", () => Promise.reject(new Error("No network"))),
);
const leaf = (path: string) => matchRoutes(routes, path)?.at(-1)?.route;

describe("appRoutes", () => {
  it("has a route for every page the build writes a copy of index.html for", () => {
    for (const path of PAGE_PATHS) expect(leaf(`/${path}`)?.path).toBe(path);
  });

  it("draws the planner at the root and sends any other path to the not found page", () => {
    expect(leaf("/")?.index).toBe(true);
    expect(leaf("/no-such-page")?.path).toBe("*");
  });
});

describe("scrollKey", () => {
  const at = (pathname: string, key: string) =>
    ({ pathname, key, search: "", hash: "", state: null }) as const;

  it("keeps one scroll position for the planner, however it is reached", () => {
    expect(scrollKey(at("/", "a"))).toBe(scrollKey(at("/", "default")));
  });

  it("keeps one for each visit to another page, apart from every other page", () => {
    expect(scrollKey(at("/data-sources", "a"))).not.toBe(scrollKey(at("/data-sources", "b")));
    expect(scrollKey(at("/data-sources", "default"))).not.toBe(scrollKey(at("/other", "default")));
  });
});
