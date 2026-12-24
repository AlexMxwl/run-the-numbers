import { describe, expect, it } from "vite-plus/test";
import { BUNDLED_DATASET } from "#src/bundled.ts";
import { type Dataset, parseDataset, SCHEMA_VERSION, valueKey } from "#src/dataset.ts";
import { sourcesInNote } from "#src/notes.ts";
import { readDataset } from "#src/reader.ts";
import { currentVersion, readRelease } from "../scripts/releases.ts";
import { contentHash } from "../scripts/hash.ts";

/** A small dataset that parses, to break one way at a time. */
function sample(): Dataset {
  return {
    schemaVersion: SCHEMA_VERSION,
    release: { version: "0.1.0", contentHash: "x" },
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

  it("is the release data/values/release.json names, read from the file", () => {
    expect(currentVersion()).toBe(BUNDLED_DATASET.release.version);
  });

  it("is kept in data/releases as it is", () => {
    // If this fails, run `vp run data:release --bump`, which keeps a copy of the release.
    expect(readRelease(BUNDLED_DATASET.release.version)).toEqual(BUNDLED_DATASET);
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

  it("explains every value with a note", () => {
    const unexplained = BUNDLED_DATASET.groups.flatMap((group) =>
      Object.entries(group.values)
        .filter(([, value]) => !value.note)
        .map(([name]) => valueKey(group, name)),
    );
    expect(unexplained).toEqual([]);
  });

  it("says why each assumption is made and what effect it has", () => {
    const unexplained = BUNDLED_DATASET.assumptions
      .filter(({ why, effect }) => !why || !effect)
      .map(({ id }) => id);
    expect(unexplained).toEqual([]);
  });

  it("marks in each note where its sources belong, in the order it cites them", () => {
    for (const group of BUNDLED_DATASET.groups)
      for (const [key, { note, sources }] of [
        [group.key, group] as const,
        ...Object.entries(group.values).map(([name, v]) => [valueKey(group, name), v] as const),
      ])
        expect(sourcesInNote(note ?? ""), key).toEqual((sources ?? []).map((c) => c.source));
  });

  it("cites a source for every value but the placeholders", () => {
    for (const group of BUNDLED_DATASET.groups)
      for (const [name, { basis, sources }] of Object.entries(group.values))
        if (basis !== "placeholder")
          expect(sources ?? group.sources, valueKey(group, name)).toBeDefined();
  });

  it("has no estimates, which only older releases have", () => {
    const estimates = BUNDLED_DATASET.groups.flatMap((group) =>
      Object.entries(group.values)
        .filter(([, { basis }]) => basis === "estimate")
        .map(([name]) => valueKey(group, name)),
    );
    expect(estimates).toEqual([]);
  });

  it("links to every source, and says when it was last checked", () => {
    const incomplete = Object.entries(BUNDLED_DATASET.sources)
      .filter(([, source]) => !source.url || !source.accessed)
      .map(([key]) => key);
    expect(incomplete).toEqual([]);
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
    [
      "a note that marks a source it does not cite",
      (d: any) => (d.groups[0].values.on.note = "On by default {ofgem}."),
      /marks "ofgem", which it does not cite/,
    ],
    [
      "a note with a stray brace",
      (d: any) => (d.groups[0].values.price.note = "The cap {Ofgem}."),
      /brace that is not part of a source marker/,
    ],
    [
      "a note that links to an unknown value",
      (d: any) => (d.groups[0].values.on.note = "See [the cost](tariff.cost)."),
      /links to "tariff.cost", which is not in the dataset/,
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
    [
      "another schema version",
      (d: any) => (d.schemaVersion = SCHEMA_VERSION + 1),
      /schema version/,
    ],
    [
      "a release numbered the old way",
      (d: any) => (d.release.version = 1),
      /version such as 1.2.3/,
    ],
    ["a version with a part missing", (d: any) => (d.release.version = "1.0"), /version such as/],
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
