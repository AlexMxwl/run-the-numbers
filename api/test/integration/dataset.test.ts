import { BUNDLED_DATASET, readDataset } from "@rtn/data";
import { describe, expect, it } from "vite-plus/test";
import { BUNDLED_DEFAULTS, readDefaults } from "#src/defaults.ts";

describe("the bundled dataset", () => {
  it("has no value that the defaults do not read", () => {
    const reader = readDataset(BUNDLED_DATASET);
    readDefaults(reader);
    expect(reader.unread()).toEqual([]);
  });

  it("gives the same defaults read from the dataset or from a reader of it", () => {
    expect(readDefaults(BUNDLED_DATASET)).toEqual(BUNDLED_DEFAULTS);
  });
});
