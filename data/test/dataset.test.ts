import { describe, expect, it } from "vite-plus/test";
import { BUNDLED_DATASET } from "#src/bundled.ts";
import { type Dataset, parseDataset } from "#src/dataset.ts";
import { readDataset } from "#src/reader.ts";
import { contentHash } from "../scripts/hash.ts";

/** A small dataset that parses, to break one way at a time. */
function sample(): Dataset {
  return {
    schemaVersion: 1,
    release: { version: 1, contentHash: "x" },
    scope: { region: "GB" },
    sources: { ofgem: { title: "Price cap", publisher: "Ofgem" } },
    groups: [
      {
        key: "tariff",
        title: "Tariff",
        usedFor: "Prices electricity.",
        values: {
          price: {
            label: "Price",
            unit: "p/kWh",
            value: 30,
            basis: "sourced",
            sources: [{ source: "ofgem" }],
          },
          on: { label: "On", value: true, basis: "choice" },
          bands: {
            label: "Bands",
            value: [{ start: "00:00", pencePerKWh: 10 }],
            basis: "placeholder",
          },
        },
      },
    ],
    assumptions: [
      { id: "flat", area: "Tariffs", statement: "One price.", appliesTo: ["tariff.price"] },
    ],
  };
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The sample with one change, as plain data. */
function broken(change: (dataset: Record<string, any>) => void): unknown {
  const dataset = clone(sample()) as Record<string, any>;
  change(dataset);
  return dataset;
}

describe("the bundled dataset", () => {
  it("parses", () => {
    expect(BUNDLED_DATASET.groups.length).toBeGreaterThan(0);
  });

  it("records the release of its current content", () => {
    // If this fails, the data changed: run `vp run data:release --bump` to record a new release.
    expect(BUNDLED_DATASET.release.contentHash).toBe(contentHash(BUNDLED_DATASET));
  });

  it("cites every source it lists", () => {
    const cited = new Set(
      BUNDLED_DATASET.groups
        .flatMap((group) => [
          ...(group.sources ?? []),
          ...Object.values(group.values).flatMap((value) => value.sources ?? []),
        ])
        .map((citation) => citation.source),
    );
    expect(Object.keys(BUNDLED_DATASET.sources).filter((key) => !cited.has(key))).toEqual([]);
  });
});

describe("parseDataset", () => {
  it("accepts a well-formed dataset", () => {
    expect(parseDataset(sample())).toEqual(sample());
  });

  it.each([
    [
      "a citation of an unknown source",
      (d: any) => (d.groups[0].values.price.sources = [{ source: "nobody" }]),
      /not a source/,
    ],
    [
      "a sourced value without a source",
      (d: any) => delete d.groups[0].values.price.sources,
      /cites no source/,
    ],
    ["an unknown basis", (d: any) => (d.groups[0].values.on.basis = "guess"), /basis should be/],
    [
      "a value that is not plain data",
      (d: any) => (d.groups[0].values.on.value = null),
      /not a plain one/,
    ],
    ["the same key twice", (d: any) => d.groups.push(clone(d.groups[0])), /defined twice/],
    [
      "an assumption about an unknown value",
      (d: any) => (d.assumptions[0].appliesTo = ["tariff.cost"]),
      /not a group or value/,
    ],
    ["another schema version", (d: any) => (d.schemaVersion = 2), /schema version/],
  ])("rejects %s", (_, change, message) => {
    expect(() => parseDataset(broken(change))).toThrow(message);
  });
});

describe("readDataset", () => {
  it("reads values by their group's key and their name", () => {
    const reader = readDataset(sample());
    expect(reader.number("tariff.price")).toBe(30);
    expect(reader.boolean("tariff.on")).toBe(true);
    expect(reader.bands("tariff.bands")).toEqual([{ start: "00:00", pencePerKWh: 10 }]);
  });

  it("fails loudly on a missing key or the wrong kind of value", () => {
    const reader = readDataset(sample());
    expect(() => reader.number("tariff.cost")).toThrow(/no value "tariff.cost"/);
    expect(() => reader.number("tariff.on")).toThrow(/should be a number/);
    expect(() => reader.oneOf("tariff.price", [0, 5, 20])).toThrow(/one of 0, 5, 20/);
  });

  it("keeps track of the values not read yet", () => {
    const reader = readDataset(sample());
    reader.number("tariff.price");
    expect(reader.unread()).toEqual(["tariff.on", "tariff.bands"]);
  });
});
