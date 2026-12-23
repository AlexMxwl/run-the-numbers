import { BASES, BUNDLED_DATASET, type Dataset, valueKey } from "@rtn/data";
import { describe, expect, it } from "vite-plus/test";
import {
  assumptionNumbers,
  assumptionsByArea,
  basisCounts,
  formatAmount,
  groupsWithBasis,
  indexDataset,
  nameOf,
  ieeeCitations,
  ieeeDate,
  ieeeReference,
  sourceNumbers,
  sourcesInCitationOrder,
  sortedSources,
  valueCount,
  viewValue,
} from "#src/sources/sources.ts";

const dataset: Dataset = BUNDLED_DATASET;

describe("formatAmount", () => {
  it("puts a currency symbol before the number", () => {
    expect(formatAmount(6800, "£")).toBe("£6,800");
  });

  it("leaves any other unit to follow the number", () => {
    expect(formatAmount(6800, "kWh")).toBe("6,800");
    expect(formatAmount(24.5, "p/kWh")).toBe("24.5");
    expect(formatAmount(3, undefined)).toBe("3");
  });
});

describe("viewValue", () => {
  it("writes numbers, yes or no and words as text", () => {
    expect(viewValue(2700, "kWh")).toEqual({ kind: "text", text: "2,700" });
    expect(viewValue(-0.004)).toEqual({ kind: "text", text: "-0.004" });
    expect(viewValue(0.18231)).toEqual({ kind: "text", text: "0.18231" });
    expect(viewValue(true)).toEqual({ kind: "text", text: "Yes" });
    expect(viewValue("outright")).toEqual({ kind: "text", text: "outright" });
  });

  it("writes a year without a thousands separator", () => {
    expect(viewValue(2024)).toEqual({ kind: "text", text: "2024" });
  });

  it("lists a few numbers, and draws a longer series", () => {
    expect(viewValue([152, 243])).toEqual({ kind: "text", text: "152, 243" });
    expect(viewValue([3, 1, 4, 1, 5])).toEqual({
      kind: "series",
      values: [3, 1, 4, 1, 5],
      min: 1,
      max: 5,
    });
  });

  it("gives tariff bands as bands", () => {
    const bands = [
      { start: "00:00", pencePerKWh: 13.9 },
      { start: "07:00", pencePerKWh: 32.1 },
    ];
    expect(viewValue(bands)).toEqual({ kind: "bands", bands });
  });

  it("has a view for every value in the bundled dataset, none of it raw JSON", () => {
    for (const group of dataset.groups)
      for (const value of Object.values(group.values)) {
        const view = viewValue(value.value, value.unit);
        if (view.kind === "text") expect(view.text).not.toMatch(/^[[{]/);
      }
  });
});

describe("indexDataset", () => {
  const index = indexDataset(dataset);

  it("names every group and value by its key", () => {
    for (const group of dataset.groups) {
      expect(nameOf(index.keys.get(group.key)!)).toBe(group.title);
      for (const [name, value] of Object.entries(group.values))
        expect(nameOf(index.keys.get(valueKey(group, name))!)).toBe(
          `${group.title}: ${value.label}`,
        );
    }
  });

  it("finds every key an assumption applies to", () => {
    for (const assumption of dataset.assumptions)
      for (const key of assumption.appliesTo ?? []) {
        expect(index.keys.has(key)).toBe(true);
        expect(index.assumptions.get(key)).toContain(assumption);
      }
  });

  it("finds every citation of a source, from groups and from values", () => {
    const citations = dataset.groups.flatMap((group) => [
      ...(group.sources ?? []),
      ...Object.values(group.values).flatMap((value) => value.sources ?? []),
    ]);
    const uses = [...index.uses.values()].flat();
    expect(uses.map((use) => use.citation)).toEqual(expect.arrayContaining(citations));
    expect(uses).toHaveLength(citations.length);
    expect([...index.uses.keys()].sort()).toEqual(Object.keys(dataset.sources).sort());
  });
});

describe("filtering by basis", () => {
  it("counts every value once", () => {
    const counts = basisCounts(dataset);
    expect(BASES.reduce((total, basis) => total + counts[basis], 0)).toBe(valueCount(dataset));
  });

  it("shows every group with no basis picked", () => {
    expect(groupsWithBasis(dataset.groups, undefined).map(({ group }) => group)).toEqual(
      dataset.groups,
    );
  });

  it("keeps only the values of the basis picked, and the groups that have one", () => {
    for (const basis of BASES) {
      const shown = groupsWithBasis(dataset.groups, basis);
      const names = shown.flatMap(({ group, names }) => names.map((name) => group.values[name]!));
      expect(names.every((value) => value.basis === basis)).toBe(true);
      expect(names).toHaveLength(basisCounts(dataset)[basis]);
      expect(shown.every(({ names }) => names.length > 0)).toBe(true);
    }
  });
});

describe("assumptions and sources", () => {
  it("groups assumptions by area, the areas A to Z, each area's in the dataset's order", () => {
    const areas = assumptionsByArea(dataset.assumptions);
    expect(areas.flatMap(([, list]) => list)).toHaveLength(dataset.assumptions.length);
    expect(areas.map(([area]) => area)).toEqual(
      [...new Set(dataset.assumptions.map((a) => a.area))].sort(),
    );
    for (const [area, list] of areas)
      expect(list).toEqual(dataset.assumptions.filter((a) => a.area === area));
  });

  it("numbers the assumptions from 1, down the page", () => {
    const areas = assumptionsByArea(dataset.assumptions);
    const numbers = assumptionNumbers(areas);
    const inOrder = areas.flatMap(([, list]) => list.map((a) => numbers.get(a.id)));
    expect(inOrder).toEqual(dataset.assumptions.map((_, i) => i + 1));
  });

  it("sorts sources by publisher, then title", () => {
    const sorted = sortedSources({
      b: { title: "Zeta", publisher: "Ofgem" },
      a: { title: "Alpha", publisher: "Ofgem" },
      c: { title: "Beta", publisher: "Energy Saving Trust" },
    });
    expect(sorted.map(([key]) => key)).toEqual(["c", "a", "b"]);
  });

  it("numbers the sources from 1, in the order they are listed", () => {
    const sorted = sortedSources(dataset.sources);
    const numbers = sourceNumbers(sorted);
    expect(sorted.map(([key]) => numbers.get(key))).toEqual(sorted.map((_, i) => i + 1));
    expect(numbers.size).toBe(Object.keys(dataset.sources).length);
  });

  it("renumbers the sources when one is added", () => {
    const more = { ...dataset.sources, "aaa-first": { title: "A", publisher: "AAA" } };
    const numbers = sourceNumbers(sortedSources(more));
    expect(numbers.get("aaa-first")).toBe(1);
    expect(Math.max(...numbers.values())).toBe(Object.keys(dataset.sources).length + 1);
  });

  it("orders sources by first citation, then any uncited ones by publisher", () => {
    const sources = {
      z: { title: "Zed", publisher: "Zeta" },
      a: { title: "Ay", publisher: "Alpha" },
      unused2: { title: "U2", publisher: "Yew" },
      unused1: { title: "U1", publisher: "Bee" },
    };
    const group = (key: string, cites: string[], valueCites: string[]) => ({
      key,
      title: key,
      usedFor: "",
      sources: cites.map((source) => ({ source })),
      values: {
        v: {
          label: "v",
          value: 1,
          basis: "sourced" as const,
          sources: valueCites.map((source) => ({ source })),
        },
      },
    });
    const order = sourcesInCitationOrder(sources, [
      group("g1", ["z"], ["a", "z"]),
      group("g2", [], ["a"]),
    ]);
    expect(order.map(([key]) => key)).toEqual(["z", "a", "unused1", "unused2"]);
  });

  it("writes dates the IEEE way, as precisely as they are known", () => {
    expect(ieeeDate("2026")).toBe("2026");
    expect(ieeeDate("2026-07")).toBe("Jul. 2026");
    expect(ieeeDate("2026-05")).toBe("May 2026");
    expect(ieeeDate("2026-11-07")).toBe("Nov. 7, 2026");
  });

  it("writes a source as an IEEE reference, the publisher as author", () => {
    expect(ieeeReference({ title: "Cap", publisher: "Ofgem", published: "2026-11-14" })).toEqual({
      text: "Ofgem, \u201cCap,\u201d Nov. 14, 2026.",
    });
    expect(ieeeReference({ title: "Cap", publisher: "Ofgem" })).toEqual({
      text: "Ofgem, \u201cCap.\u201d",
    });
    expect(
      ieeeReference({
        title: "FES",
        publisher: "NESO",
        published: "2025",
        accessed: "2026-12-01",
        url: "https://example.org/fes",
      }),
    ).toEqual({
      text: "NESO, \u201cFES,\u201d 2025. Accessed: Dec. 1, 2026.",
      url: "https://example.org/fes",
    });
  });
});

describe("ieeeCitations", () => {
  const numbers = new Map([
    ["a", 1],
    ["b", 2],
    ["c", 3],
    ["d", 5],
  ]);
  const texts = (citations: { source: string; locator?: string; figure?: string }[]) =>
    ieeeCitations(citations, numbers).map((mark) => mark.text);

  it("cites by number in brackets, in number order, each source once", () => {
    expect(texts([{ source: "d" }, { source: "a" }, { source: "d" }])).toEqual(["[1]", "[5]"]);
  });

  it("joins three or more numbers in a row into a range", () => {
    expect(texts([{ source: "c" }, { source: "a" }, { source: "b" }, { source: "d" }])).toEqual([
      "[1]\u2013[3]",
      "[5]",
    ]);
    expect(texts([{ source: "a" }, { source: "b" }])).toEqual(["[1]", "[2]"]);
  });

  it("keeps the place in the source out of the brackets, which hold the number alone", () => {
    expect(ieeeCitations([{ source: "b", locator: "Table ES1" }], numbers)).toEqual([
      { sources: ["b"], text: "[2]", locator: "Table ES1" },
    ]);
  });

  it("keeps what a source gives, outside the brackets", () => {
    expect(ieeeCitations([{ source: "a", figure: "£13,041" }], numbers)).toEqual([
      { sources: ["a"], text: "[1]", figure: "£13,041" },
    ]);
  });
});
