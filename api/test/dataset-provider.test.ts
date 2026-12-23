import { BUNDLED_DATASET } from "@rtn/data";
import { describe, expect, it } from "vite-plus/test";
import {
  type Fetch,
  bundledDatasetProvider,
  releaseDatasetProvider,
} from "#src/dataset-provider.ts";

/** A fetch that serves these files, and records what was asked for. */
function fakeFetch(files: Record<string, unknown>) {
  const requested: string[] = [];
  const fetch: Fetch = (url) => {
    requested.push(url);
    const found = Object.hasOwn(files, url);
    return Promise.resolve({
      ok: found,
      status: found ? 200 : 404,
      json: () => Promise.resolve(files[url]),
    });
  };
  return { fetch, requested };
}

const { version } = BUNDLED_DATASET.release;

describe("bundledDatasetProvider", () => {
  it("gives the dataset built into the app", async () => {
    expect(await bundledDatasetProvider().getDataset()).toBe(BUNDLED_DATASET);
  });
});

describe("releaseDatasetProvider", () => {
  it("fetches the release that latest.json names, from the same folder", async () => {
    const { fetch, requested } = fakeFetch({
      "/base/data/latest.json": { version, path: `v${version}.json` },
      [`/base/data/v${version}.json`]: BUNDLED_DATASET,
    });
    const dataset = await releaseDatasetProvider("/base/data/latest.json", fetch).getDataset();
    expect(dataset).toEqual(BUNDLED_DATASET);
    expect(requested).toEqual(["/base/data/latest.json", `/base/data/v${version}.json`]);
  });

  it("fetches once, however often it is asked", async () => {
    const { fetch, requested } = fakeFetch({
      "https://example.test/latest.json": { version, path: "https://example.test/release.json" },
      "https://example.test/release.json": BUNDLED_DATASET,
    });
    const provider = releaseDatasetProvider("https://example.test/latest.json", fetch);
    await Promise.all([provider.getDataset(), provider.getDataset()]);
    await provider.getDataset();
    expect(requested).toHaveLength(2);
  });

  it("rejects a file that is not a dataset", async () => {
    const { fetch } = fakeFetch({
      "latest.json": { version, path: "v.json" },
      "v.json": { schemaVersion: 1, groups: [] },
    });
    await expect(releaseDatasetProvider("latest.json", fetch).getDataset()).rejects.toThrow(
      /release.version/,
    );
  });

  it("rejects a release other than the one latest.json names", async () => {
    const { fetch } = fakeFetch({
      "latest.json": { version: version + 1, path: "v.json" },
      "v.json": BUNDLED_DATASET,
    });
    await expect(releaseDatasetProvider("latest.json", fetch).getDataset()).rejects.toThrow(
      `names release ${version + 1}`,
    );
  });

  it("says which file it could not fetch, and tries again next time", async () => {
    const files: Record<string, unknown> = {};
    const { fetch } = fakeFetch(files);
    const provider = releaseDatasetProvider("latest.json", fetch);
    await expect(provider.getDataset()).rejects.toThrow(
      "Fetching latest.json failed with status 404",
    );
    files["latest.json"] = { version, path: "v.json" };
    files["v.json"] = BUNDLED_DATASET;
    expect(await provider.getDataset()).toEqual(BUNDLED_DATASET);
  });
});
