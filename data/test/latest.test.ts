import { describe, expect, it } from "vite-plus/test";
import { BUNDLED_DATASET } from "#src/bundled.ts";
import { SCHEMA_VERSION } from "#src/dataset.ts";
import { latestRelease, publishedVersions } from "#src/latest.ts";

describe("latestRelease", () => {
  it("names the release, its file and the schema it is written in", () => {
    const { version } = BUNDLED_DATASET.release;
    expect(latestRelease(BUNDLED_DATASET)).toEqual({
      schemaVersion: SCHEMA_VERSION,
      version,
      path: `v${version}.json`,
    });
  });
});

describe("publishedVersions", () => {
  it("lists the versions newest first, by number rather than by letter", () => {
    expect(publishedVersions(["0.2.0", "0.10.0", "0.9.0"])).toEqual({
      schemaVersion: SCHEMA_VERSION,
      versions: ["0.10.0", "0.9.0", "0.2.0"],
    });
  });
});
