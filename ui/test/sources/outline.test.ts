import { BUNDLED_DATASET, type Group } from "@rtn/data";
import { describe, expect, it } from "vite-plus/test";
import {
  areaAnchor,
  contains,
  currentHeading,
  outline,
  outlineIds,
  trail,
} from "#src/sources/outline.ts";
import { type Section, sectionAnchor } from "#src/sources/sections.ts";
import { keyAnchor } from "#src/sources/sources.ts";

const group = (key: string) => BUNDLED_DATASET.groups.find((g) => g.key === key)!;
const sections: Section<Group>[] = [
  { title: "Household", items: [group("applianceLoad")] },
  { title: "Solar and Battery", items: [group("solar"), group("battery")] },
];
const headings = outline(sections, ["Lifetime costs", "Baseline"], {
  values: 10,
  assumptions: 4,
  sources: 3,
});

describe("outline", () => {
  it("lists the values, assumptions and sources, always open", () => {
    expect(headings.map((h) => h.label)).toEqual([
      "Default Values (10)",
      "Assumptions (4)",
      "Sources (3)",
    ]);
    expect(headings.some((h) => h.collapsible)).toBe(false);
  });

  it("puts the values under the home page's sections, which open as they are read", () => {
    const [household, solarAndBattery] = headings[0]!.children;
    expect([household!.id, solarAndBattery!.id]).toEqual([
      sectionAnchor("Household"),
      sectionAnchor("Solar and Battery"),
    ]);
    expect(solarAndBattery!.collapsible).toBe(true);
    expect(solarAndBattery!.children.map((h) => h.id)).toEqual([
      keyAnchor("solar"),
      keyAnchor("battery"),
    ]);
  });

  it("lists the assumptions by area", () => {
    expect(headings[1]!.children.map((h) => h.id)).toEqual([
      "assumptions-lifetime-costs",
      "assumptions-baseline",
    ]);
  });

  it("gives every id in page order, each heading before those under it", () => {
    expect(outlineIds(headings)).toEqual([
      "values",
      "values-household",
      keyAnchor("applianceLoad"),
      "values-solar-and-battery",
      keyAnchor("solar"),
      keyAnchor("battery"),
      "assumptions",
      "assumptions-lifetime-costs",
      "assumptions-baseline",
      "sources",
    ]);
  });

  it("makes an id of an area's name", () => {
    expect(areaAnchor("Lifetime costs")).toBe("assumptions-lifetime-costs");
    expect(areaAnchor(" Grid & pathways! ")).toBe("assumptions-grid-pathways");
  });
});

describe("contains and trail", () => {
  const values = headings[0]!;

  it("finds a heading however deep it is", () => {
    expect(contains(values, keyAnchor("battery"))).toBe(true);
    expect(contains(values, "assumptions-baseline")).toBe(false);
    expect(contains(values, undefined)).toBe(false);
  });

  it("gives the labels down to a heading", () => {
    expect(trail(headings, keyAnchor("battery"))).toEqual([
      "Default Values (10)",
      "Solar and Battery",
      "Home battery",
    ]);
    expect(trail(headings, "sources")).toEqual(["Sources (3)"]);
    expect(trail(headings, undefined)).toEqual([]);
  });
});

describe("currentHeading", () => {
  const tops = [
    ["a", -500],
    ["b", -20],
    ["c", 90],
    ["d", 400],
  ] as const;

  it("is the last heading to have scrolled past the reading line", () => {
    expect(currentHeading(tops, 96)).toBe("c");
    expect(currentHeading(tops, 50)).toBe("b");
  });

  it("is none above the first heading", () => {
    expect(currentHeading([["a", 300]], 96)).toBeUndefined();
  });
});
