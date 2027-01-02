/**
 * The values on the sources page, arranged as the home page arranges its
 * settings: the same sections, in the same order, each holding the groups of
 * values its settings start from.
 */
import type { Group } from "@rtn/data";

export interface SectionPlan {
  /** The section's title, as on the home page. */
  readonly title: string;
  /** The keys of the groups in it, in the order they come. */
  readonly groups: readonly string[];
}

/**
 * The home page's settings sections and the groups of values behind them.
 * A group used in more than one section, such as the gas and petrol prices,
 * comes under the first.
 */
export const SECTIONS: readonly SectionPlan[] = [
  { title: "Household", groups: ["applianceLoad", "cooking", "costs.cooking"] },
  {
    title: "Solar and Battery",
    groups: ["solar", "costs.solar", "site", "battery", "costs.battery"],
  },
  {
    title: "Heating",
    groups: [
      "heatPump",
      "costs.heatPump",
      "fossil.boiler",
      "fossil.prices",
      "fossil.carbon",
      "fossil.typical",
      "costs.avoided",
      "building",
      "hotWater",
    ],
  },
  { title: "Vehicles", groups: ["ev", "fossil.car", "costs.ev", "costs.charger"] },
  {
    title: "Electricity Tariffs",
    groups: [
      "tariffs.priceCap",
      "tariffs.export",
      "tariffs.economySeven",
      "tariffs.heatPump",
      "tariffs.ev",
      "tariffs.solar",
      "tariffs.dynamic",
    ],
  },
  {
    title: "Payback and Lifetime Savings",
    groups: ["costs", "embodied", "gridPathways", "marginalCarbon"],
  },
  {
    title: "Weather and Grid",
    groups: [
      "weather",
      "weather.extremes.heatWaves",
      "weather.extremes.coldSnaps",
      "weather.extremes.dullSpells",
      "weather.records",
      "carbon",
      "grid",
    ],
  },
];

/** Where a group goes that no section names, such as one a newer dataset adds. */
export const OTHER_SECTION = "Other Values";

export interface Section<T> {
  readonly title: string;
  readonly items: readonly T[];
}

/**
 * Sort things that each belong to a group, such as the groups themselves,
 * into the sections, in the sections' order. A section with nothing in it is
 * left out; anything in a group no section names comes last, under Other.
 */
export function inSections<T>(items: readonly T[], groupOf: (item: T) => Group): Section<T>[] {
  const byKey = new Map(items.map((item) => [groupOf(item).key, item]));
  const placed = new Set<string>();
  const sections: Section<T>[] = SECTIONS.map(({ title, groups }) => ({
    title,
    items: groups.flatMap((key) => {
      const item = byKey.get(key);
      if (item === undefined) return [];
      placed.add(key);
      return [item];
    }),
  }));
  const other = items.filter((item) => !placed.has(groupOf(item).key));
  return [...sections, { title: OTHER_SECTION, items: other }].filter(
    (section) => section.items.length > 0,
  );
}

/** The id of a section's heading among the values. */
export const sectionAnchor = (title: string): string =>
  `values-${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;
