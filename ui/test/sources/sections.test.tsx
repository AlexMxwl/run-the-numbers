import { BUNDLED_DEFAULTS } from "@rtn/api";
import { BUNDLED_DATASET, type Group } from "@rtn/data";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { InputsPanel } from "#src/inputs/InputsPanel.tsx";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { OTHER_SECTION, SECTIONS, inSections, sectionAnchor } from "#src/sources/sections.ts";

const byGroup = (group: Group) => group;

describe("SECTIONS", () => {
  it("has the home page's settings sections, in the same order", () => {
    const html = renderToStaticMarkup(
      <InputsPanel inputs={defaultInputs(BUNDLED_DEFAULTS)} onChange={() => {}} />,
    );
    const homePage = [...html.matchAll(/class="settings-heading">([^<]+)</g)].map((m) => m[1]);
    expect(SECTIONS.map((section) => section.title)).toEqual(homePage);
  });

  it("places every group in the bundled dataset once", () => {
    const placed = SECTIONS.flatMap((section) => section.groups);
    expect(new Set(placed).size).toBe(placed.length);
    expect([...placed].sort()).toEqual(BUNDLED_DATASET.groups.map((g) => g.key).sort());
  });
});

describe("inSections", () => {
  it("sorts groups into the sections, in the sections' order", () => {
    const sections = inSections(BUNDLED_DATASET.groups, byGroup);
    expect(sections.map((s) => s.title)).toEqual(SECTIONS.map((s) => s.title));
    expect(sections.flatMap((s) => s.items.map((g) => g.key))).toEqual(
      SECTIONS.flatMap((s) => s.groups),
    );
  });

  it("leaves out a section with nothing in it", () => {
    const solar = BUNDLED_DATASET.groups.filter((g) => g.key === "solar");
    expect(inSections(solar, byGroup).map((s) => s.title)).toEqual(["Solar and Battery"]);
  });

  it("puts a group no section names last, under Other", () => {
    const stray: Group = { key: "new.thing", title: "New thing", usedFor: "", values: {} };
    const sections = inSections([stray, ...BUNDLED_DATASET.groups], byGroup);
    expect(sections.at(-1)).toEqual({ title: OTHER_SECTION, items: [stray] });
  });

  it("makes an id of a section's title", () => {
    expect(sectionAnchor("Payback and Lifetime Savings")).toBe(
      "values-payback-and-lifetime-savings",
    );
  });
});
