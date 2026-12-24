/**
 * What the sources page shows of a dataset: each value written out for
 * reading, and the links between values, assumptions and sources, both ways.
 * Kept apart from the page so it can be tested without drawing it.
 */
import {
  type Assumption,
  type Basis,
  BASES,
  type Citation,
  type Dataset,
  type Group,
  type JsonValue,
  type Source,
  type Value,
  valueKey,
} from "@rtn/data";

/** What each basis means, as the page explains it. */
export const BASIS_NAMES: Readonly<Record<Basis, string>> = {
  sourced: "Sourced",
  derived: "Derived",
  placeholder: "Placeholder",
  choice: "Choice",
  estimate: "Estimate",
};

export const BASIS_DESCRIPTIONS: Readonly<Record<Basis, string>> = {
  sourced: "Taken from a published source, named beside it.",
  derived: "Worked out from published figures, as its note explains.",
  placeholder: "Illustrative only, until real data replaces it.",
  choice: "An option to turn on or off, or pick from. Its note says why the default is what it is.",
  estimate: "A judgement where no published figure settles it, as its note explains.",
};

/** A value written out for reading: plain text, a series to draw, or tariff bands. */
export type ValueView =
  | { readonly kind: "text"; readonly text: string }
  | {
      readonly kind: "series";
      readonly values: readonly number[];
      /** Its lowest and highest values, in the order the line drawn reaches them. */
      readonly range: readonly [number, number];
    }
  | { readonly kind: "bands"; readonly bands: readonly Band[] };

export interface Band {
  readonly start: string;
  readonly pencePerKWh: number;
}

/** A series longer than this is drawn, not listed. */
const LONGEST_LISTED = 4;

const numberFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 5 });

export const formatNumber = (value: number): string => numberFormat.format(value);

/** Units written before the number, as money is: £6,000, not 6,000 £. */
const CURRENCY_SYMBOLS: ReadonlySet<string> = new Set(["£", "€", "$"]);

const isCurrency = (unit: string | undefined): unit is string =>
  unit !== undefined && CURRENCY_SYMBOLS.has(unit);

/** A 0 to 1 share, such as "share" or "share a year", which is shown as a percentage. */
const SHARE = /^share\b\s*/;
const isShare = (unit: string | undefined): boolean => unit !== undefined && SHARE.test(unit);

/**
 * A number with its currency symbol before it, as a percentage if it is a
 * share, or alone for any other unit: see unitAfter.
 */
export const formatAmount = (value: number, unit: string | undefined): string => {
  if (isCurrency(unit)) return `${unit}${formatNumber(value)}`;
  return isShare(unit) ? `${formatNumber(value * 100)}%` : formatNumber(value);
};

/** What to write after a number from formatAmount: "kWh", or "a year" for "share a year". */
export function unitAfter(unit: string | undefined): string | undefined {
  const words = unit?.replace(SHARE, "");
  return words === "" || isCurrency(unit) ? undefined : words;
}

const isBand = (value: JsonValue): value is JsonValue & Band =>
  typeof value === "object" &&
  !Array.isArray(value) &&
  typeof (value as Partial<Band>).start === "string" &&
  typeof (value as Partial<Band>).pencePerKWh === "number";

/**
 * How to show a value. A whole number with no unit is a calendar year or a
 * plain count, so it has no thousands separator: "2024", not "2,024".
 */
export function viewValue(value: JsonValue, unit?: string): ValueView {
  if (typeof value === "number")
    return {
      kind: "text",
      text:
        unit === undefined && Number.isInteger(value) ? String(value) : formatAmount(value, unit),
    };
  if (typeof value === "boolean") return { kind: "text", text: value ? "Yes" : "No" };
  if (typeof value === "string") return { kind: "text", text: value };
  if (Array.isArray(value)) {
    const items: readonly JsonValue[] = value;
    if (items.length > 0 && items.every((item) => typeof item === "number")) {
      const numbers = items as readonly number[];
      if (numbers.length <= LONGEST_LISTED)
        return { kind: "text", text: numbers.map((each) => formatAmount(each, unit)).join(", ") };
      const min = Math.min(...numbers);
      const max = Math.max(...numbers);
      const falls = numbers.indexOf(max) < numbers.indexOf(min);
      return { kind: "series", values: numbers, range: falls ? [max, min] : [min, max] };
    }
    if (items.length > 0 && items.every(isBand))
      return {
        kind: "bands",
        bands: items.map(({ start, pencePerKWh }) => ({ start, pencePerKWh })),
      };
  }
  return { kind: "text", text: JSON.stringify(value) };
}

/** The id of a group's or a value's place on the page, which assumptions and sources link to. */
export const keyAnchor = (key: string): string => `value-${key}`;
export const sourceAnchor = (sourceKey: string): string => `source-${sourceKey}`;
export const assumptionAnchor = (id: string): string => `assumption-${id}`;

/** Where a source is cited: a whole group, or one value in it. */
export interface Use {
  readonly group: Group;
  /** The value's name in the group, or none when the group as a whole cites it. */
  readonly name?: string;
  readonly citation: Citation;
}

/** What a group or value key names, for a link to it. */
export interface Named {
  readonly key: string;
  readonly group: Group;
  readonly value?: Value;
}

/** The links in a dataset that the page follows both ways. */
export interface Index {
  /** Every group and value by its key. */
  readonly keys: ReadonlyMap<string, Named>;
  /** For each source, every group and value that cites it, in the dataset's order. */
  readonly uses: ReadonlyMap<string, readonly Use[]>;
  /** For each group or value key, the assumptions that apply to it. */
  readonly assumptions: ReadonlyMap<string, readonly Assumption[]>;
}

export function indexDataset(dataset: Dataset): Index {
  const keys = new Map<string, Named>();
  const uses = new Map<string, Use[]>(Object.keys(dataset.sources).map((key) => [key, []]));
  const cite = (use: Use) => uses.get(use.citation.source)?.push(use);
  for (const group of dataset.groups) {
    keys.set(group.key, { key: group.key, group });
    for (const citation of group.sources ?? []) cite({ group, citation });
    for (const [name, value] of Object.entries(group.values)) {
      keys.set(valueKey(group, name), { key: valueKey(group, name), group, value });
      for (const citation of value.sources ?? []) cite({ group, name, citation });
    }
  }
  const assumptions = new Map<string, Assumption[]>();
  for (const assumption of dataset.assumptions)
    for (const key of assumption.appliesTo ?? []) {
      const list = assumptions.get(key) ?? [];
      list.push(assumption);
      assumptions.set(key, list);
    }
  return { keys, uses, assumptions };
}

/** How a key reads in a link: the group's title, and the value's label after it. */
export function nameOf(named: Named): string {
  return named.value ? `${named.group.title}: ${named.value.label}` : named.group.title;
}

/** How many values have each basis. */
export function basisCounts(dataset: Dataset): Record<Basis, number> {
  const counts = Object.fromEntries(BASES.map((basis) => [basis, 0])) as Record<Basis, number>;
  for (const group of dataset.groups)
    for (const value of Object.values(group.values)) counts[value.basis] += 1;
  return counts;
}

export const valueCount = (dataset: Dataset): number =>
  dataset.groups.reduce((total, group) => total + Object.keys(group.values).length, 0);

/** The groups with a value of this basis, showing only those values; every group for none. */
export function groupsWithBasis(
  groups: readonly Group[],
  basis: Basis | undefined,
): { readonly group: Group; readonly names: readonly string[] }[] {
  return groups.flatMap((group) => {
    const names = Object.keys(group.values).filter(
      (name) => basis === undefined || group.values[name]!.basis === basis,
    );
    return names.length > 0 ? [{ group, names }] : [];
  });
}

/** Assumptions by the part of the model they belong to, the areas A to Z, each area's in the dataset's order. */
export function assumptionsByArea(
  assumptions: readonly Assumption[],
): [area: string, assumptions: Assumption[]][] {
  const areas = new Map<string, Assumption[]>();
  for (const assumption of assumptions) {
    const list = areas.get(assumption.area) ?? [];
    list.push(assumption);
    areas.set(assumption.area, list);
  }
  return [...areas].sort(([a], [b]) => a.localeCompare(b, "en-GB"));
}

/**
 * Numbers for things listed down the page, counting from 1 in the order
 * given. They are worked out afresh each time, so they follow any change to
 * the list: a number names a place on the page, not the thing for good.
 */
function numberInOrder(ids: readonly string[]): Map<string, number> {
  return new Map(ids.map((id, i) => [id, i + 1]));
}

/** Each assumption's number, down the page: area by area, in each area's order. */
export function assumptionNumbers(
  areas: readonly (readonly [area: string, assumptions: readonly Assumption[]])[],
): Map<string, number> {
  return numberInOrder(
    areas.flatMap(([, assumptions]) => assumptions.map((assumption) => assumption.id)),
  );
}

/** Each source's number, by its key, down the page in reading order. */
export function sourceNumbers(sorted: readonly (readonly [key: string, source: Source])[]) {
  return numberInOrder(sorted.map(([key]) => key));
}

/**
 * Sources in the order the page first cites them, reading down it: group by
 * group in the order given, each group's own citations before its values'.
 * Any source nothing cites comes last, by publisher and then title.
 */
export function sourcesInCitationOrder(
  sources: Dataset["sources"],
  groups: readonly Group[],
): [key: string, source: Source][] {
  const cited = new Set<string>();
  for (const group of groups)
    for (const citation of [
      ...(group.sources ?? []),
      ...Object.values(group.values).flatMap((value) => value.sources ?? []),
    ])
      if (Object.hasOwn(sources, citation.source)) cited.add(citation.source);
  const uncited = sortedSources(sources).filter(([key]) => !cited.has(key));
  return [...[...cited].map((key): [string, Source] => [key, sources[key]!]), ...uncited];
}

/** Sources in reading order: by publisher, then title. */
export function sortedSources(sources: Dataset["sources"]): [key: string, source: Source][] {
  return Object.entries(sources).sort(
    ([, a], [, b]) => a.publisher.localeCompare(b.publisher) || a.title.localeCompare(b.title),
  );
}

/** IEEE's abbreviations for the months. */
const IEEE_MONTHS = [
  "Jan.",
  "Feb.",
  "Mar.",
  "Apr.",
  "May",
  "Jun.",
  "Jul.",
  "Aug.",
  "Sep.",
  "Oct.",
  "Nov.",
  "Dec.",
];

/** A date as IEEE writes it, as precisely as known: "2026", "Jul. 2026" or "Nov. 17, 2026". */
export function ieeeDate(date: string): string {
  const [year, month, day] = date.split("-");
  if (month === undefined) return year!;
  const name = IEEE_MONTHS[Number(month) - 1]!;
  return day === undefined ? `${name} ${year}` : `${name} ${Number(day)}, ${year}`;
}

/**
 * A source as an IEEE reference, less its number: the publisher stands as
 * the author, the title in quotation marks, then when it came out, the place
 * in it that is cited, and when it was checked. Its address, if it has one,
 * follows as "[Online]. Available:", given apart so the page can link it.
 */
export function ieeeReference(
  source: Source,
  place?: string,
): { readonly text: string; readonly url?: string } {
  const after = [source.published && ieeeDate(source.published), place].filter(Boolean).join(", ");
  const published = after
    ? `${source.publisher}, \u201c${source.title},\u201d ${after}.`
    : `${source.publisher}, \u201c${source.title}.\u201d`;
  const accessed = source.accessed ? ` Accessed: ${ieeeDate(source.accessed)}.` : "";
  return source.url
    ? { text: `${published}${accessed}`, url: source.url }
    : { text: published + accessed };
}

/** The place in a source that everything citing it points to, such as "Table 1, p. 7"; undefined if they differ. */
export function sharedPlace(uses: readonly Use[]): string | undefined {
  const [first, ...others] = uses.map(({ citation }) => citation.locator);
  return others.every((place) => place === first) ? first : undefined;
}
