import { BUNDLED_DATASET, bumpVersion } from "@rtn/data";
import { describe, expect, it } from "vite-plus/test";
import {
  type Fetch,
  bundledDatasetProvider,
  releaseArchive,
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
const { schemaVersion } = BUNDLED_DATASET;

describe("bundledDatasetProvider", () => {
  it("gives the dataset built into the app", async () => {
    expect(await bundledDatasetProvider().getDataset()).toBe(BUNDLED_DATASET);
  });
});

describe("releaseDatasetProvider", () => {
  it("fetches the release that latest.json names, from the same folder", async () => {
    const { fetch, requested } = fakeFetch({
      "/base/data/latest.json": { schemaVersion, version, path: `v${version}.json` },
      [`/base/data/v${version}.json`]: BUNDLED_DATASET,
    });
    const dataset = await releaseDatasetProvider("/base/data/latest.json", fetch).getDataset();
    expect(dataset).toEqual(BUNDLED_DATASET);
    expect(requested).toEqual(["/base/data/latest.json", `/base/data/v${version}.json`]);
  });

  it("fetches once, however often it is asked", async () => {
    const { fetch, requested } = fakeFetch({
      "https://example.test/latest.json": {
        schemaVersion,
        version,
        path: "https://example.test/release.json",
      },
      "https://example.test/release.json": BUNDLED_DATASET,
    });
    const provider = releaseDatasetProvider("https://example.test/latest.json", fetch);
    await Promise.all([provider.getDataset(), provider.getDataset()]);
    await provider.getDataset();
    expect(requested).toHaveLength(2);
  });

  it("rejects a file that is not a dataset", async () => {
    const { fetch } = fakeFetch({
      "latest.json": { schemaVersion, version, path: "v.json" },
      "v.json": { schemaVersion, groups: [] },
    });
    await expect(releaseDatasetProvider("latest.json", fetch).getDataset()).rejects.toThrow(
      /release.version/,
    );
  });

  it("stops at a latest.json for another schema, before fetching the dataset", async () => {
    const { fetch, requested } = fakeFetch({
      "latest.json": { schemaVersion: schemaVersion + 1, version, path: "v.json" },
      "v.json": BUNDLED_DATASET,
    });
    await expect(releaseDatasetProvider("latest.json", fetch).getDataset()).rejects.toThrow(
      `latest.json is for schema version ${schemaVersion + 1}, but this app reads version ${schemaVersion}`,
    );
    expect(requested).toEqual(["latest.json"]);
  });

  it("rejects a latest.json with no schema version, as written before it had one", async () => {
    const { fetch } = fakeFetch({ "latest.json": { version: 1, path: "v1.json" } });
    await expect(releaseDatasetProvider("latest.json", fetch).getDataset()).rejects.toThrow(
      "is for schema version undefined",
    );
  });

  it("rejects a release other than the one latest.json names", async () => {
    const { fetch } = fakeFetch({
      "latest.json": { schemaVersion, version: bumpVersion(version, "patch"), path: "v.json" },
      "v.json": BUNDLED_DATASET,
    });
    await expect(releaseDatasetProvider("latest.json", fetch).getDataset()).rejects.toThrow(
      `names release ${bumpVersion(version, "patch")}`,
    );
  });

  it("says which file it could not fetch, and tries again next time", async () => {
    const files: Record<string, unknown> = {};
    const { fetch } = fakeFetch(files);
    const provider = releaseDatasetProvider("latest.json", fetch);
    await expect(provider.getDataset()).rejects.toThrow(
      "Fetching latest.json failed with status 404",
    );
    files["latest.json"] = { schemaVersion, version, path: "v.json" };
    files["v.json"] = BUNDLED_DATASET;
    expect(await provider.getDataset()).toEqual(BUNDLED_DATASET);
  });
});

describe("releaseArchive", () => {
  const release = `/data/v${version}.json`;

  it("lists the versions published", async () => {
    const versions = [version, "0.0.1"];
    const { fetch } = fakeFetch({ "/data/versions.json": { schemaVersion, versions } });
    expect(await releaseArchive("/data/", fetch).getVersions()).toEqual(versions);
  });

  it("rejects a list for another schema, or of anything but versions", async () => {
    const list = (file: unknown) =>
      releaseArchive("/data/", fakeFetch({ "/data/versions.json": file }).fetch).getVersions();
    await expect(list({ schemaVersion: schemaVersion + 1, versions: [version] })).rejects.toThrow(
      `is for schema version ${schemaVersion + 1}`,
    );
    await expect(list({ schemaVersion, versions: ["latest"] })).rejects.toThrow(
      "should list versions",
    );
  });

  it("fetches a release once, however often it is asked", async () => {
    const { fetch, requested } = fakeFetch({ [release]: BUNDLED_DATASET });
    const archive = releaseArchive("/data/", fetch);
    expect(await archive.getRelease(version)).toEqual(BUNDLED_DATASET);
    await archive.getRelease(version);
    expect(requested).toEqual([release]);
  });

  it("rejects a file that holds another release", async () => {
    const { fetch } = fakeFetch({ "/data/v0.0.1.json": BUNDLED_DATASET });
    await expect(releaseArchive("/data/", fetch).getRelease("0.0.1")).rejects.toThrow(
      `/data/v0.0.1.json is release ${version}`,
    );
  });

  it("tries again after a failure", async () => {
    const files: Record<string, unknown> = {};
    const archive = releaseArchive("/data/", fakeFetch(files).fetch);
    await expect(archive.getRelease(version)).rejects.toThrow("failed with status 404");
    files[release] = BUNDLED_DATASET;
    expect(await archive.getRelease(version)).toEqual(BUNDLED_DATASET);
  });
});
