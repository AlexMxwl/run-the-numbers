/**
 * What changed in a release since an earlier one, arranged for the sources
 * page: what to mark on each value, group, assumption and source, and what
 * has gone. The comparison itself is @rtn/data's, which the release script
 * uses too. A change to a figure is kept apart from one to its details, such
 * as its note or basis, as only a figure can move the results.
 */
import {
  type Assumption,
  type Change,
  type Citation,
  type Dataset,
  type Source,
  type Value,
  type Version,
  datasetChanges,
  isFigureChange,
  noteParts,
} from "@rtn/data";
import { BASIS_NAMES, type Index, type Named, ieeeDate, indexDataset, nameOf } from "./sources.ts";

/** Something about an entry that changed, and what it said before, if anything. */
export interface Detail {
  readonly name: string;
  readonly was?: string;
}

/** How an entry differs from the earlier release. */
export interface Mark {
  readonly added: boolean;
  /** The value as it was, when its figure changed. */
  readonly was?: Value;
  /** What else changed about it: its words, basis and sources. */
  readonly details: readonly Detail[];
}

type Marks = ReadonlyMap<string, Mark>;

/** How many entries of one kind changed. An entry is counted once, under the first that fits. */
export interface Tally {
  readonly changed: number;
  readonly added: number;
  readonly removed: number;
  /** Only its details changed. */
  readonly details: number;
}

export interface ReleaseChanges {
  /** The release compared with. */
  readonly since: Version;
  readonly groups: Marks;
  readonly values: Marks;
  readonly assumptions: Marks;
  readonly sources: Marks;
  readonly removed: {
    readonly values: readonly (Named & { readonly value: Value })[];
    readonly assumptions: readonly Assumption[];
    readonly sources: readonly (readonly [key: string, source: Source])[];
  };
  readonly tallies: Readonly<Record<"values" | "groups" | "assumptions" | "sources", Tally>>;
}

/** What the page calls each field of an entry; any other is called what the comparison calls it. */
const FIELD_NAMES: Readonly<Record<string, string>> = {
  label: "name",
  usedFor: "use",
  accessed: "date checked",
  published: "date published",
  url: "address",
  why: "reason",
};

/** A note as plain words, without its marks for sources. */
const plainNote = (note: string): string =>
  noteParts(note)
    .map((part) => ("text" in part ? part.text : "link" in part ? part.link : ""))
    .join("")
    .replace(/ +([.,;:)])/g, "$1")
    .trim();

/** What a field said before, in words. */
function wordsBefore(change: Change, before: Dataset, index: Index): string | undefined {
  const entry = change.before as Partial<Record<string, unknown>> | undefined;
  switch (change.field) {
    case "basis":
      return BASIS_NAMES[(entry as unknown as Value).basis];
    case "sources cited":
    case "citation details":
      return ((entry?.sources ?? []) as readonly Citation[])
        .map(({ source, locator }) => {
          const title = before.sources[source]?.title ?? source;
          return locator ? `${title} (${locator})` : title;
        })
        .join("; ");
    case "what it applies to":
      return ((entry?.appliesTo ?? []) as readonly string[])
        .map((key) => {
          const named = index.keys.get(key);
          return named ? nameOf(named) : key;
        })
        .join("; ");
    default: {
      const words = entry?.[change.field ?? ""];
      if (typeof words !== "string") return undefined;
      if (change.field === "note") return plainNote(words);
      return change.field === "accessed" || change.field === "published" ? ieeeDate(words) : words;
    }
  }
}

function marksOf(changes: readonly Change[], before: Dataset, index: Index): Marks {
  const marks = new Map<string, Mark>();
  for (const change of changes) {
    if (change.kind === "removed") continue;
    const mark = marks.get(change.key) ?? { added: false, details: [] };
    if (change.kind === "added") marks.set(change.key, { ...mark, added: true });
    else if (change.item === "value" && isFigureChange(change))
      marks.set(change.key, { ...mark, was: change.before });
    else {
      const field = change.field ?? "";
      const was = wordsBefore(change, before, index);
      const detail: Detail = { name: FIELD_NAMES[field] ?? field, ...(was && { was }) };
      marks.set(change.key, { ...mark, details: [...mark.details, detail] });
    }
  }
  return marks;
}

function tally(marks: Marks, removed: number): Tally {
  const all = [...marks.values()];
  return {
    changed: all.filter((mark) => mark.was !== undefined).length,
    added: all.filter((mark) => mark.added).length,
    removed,
    details: all.filter((mark) => !stands(mark)).length,
  };
}

/** Whether a mark is for more than details: a new entry, or a changed figure. */
const stands = (mark: Mark): boolean => mark.added || mark.was !== undefined;

/** Whether an entry changed, counting a change to its details only if asked to. */
export const hasChanged = (mark: Mark | undefined, details: boolean): boolean =>
  mark !== undefined && (details || stands(mark));

export function releaseChanges(before: Dataset, after: Dataset): ReleaseChanges {
  const changes = datasetChanges(before, after);
  const index = indexDataset(before);
  const of = (item: Change["item"]) => changes.filter((change) => change.item === item);
  const [groups, values, assumptions, sources] = (
    ["group", "value", "assumption", "source"] as const
  ).map((item) => marksOf(of(item), before, index)) as [Marks, Marks, Marks, Marks];

  const gone = (item: Change["item"]) =>
    new Set(
      of(item)
        .filter(({ kind }) => kind === "removed")
        .map(({ key }) => key),
    );
  const [goneValues, goneAssumptions, goneSources] = [
    gone("value"),
    gone("assumption"),
    gone("source"),
  ];
  const removed: ReleaseChanges["removed"] = {
    values: [...index.keys.values()].flatMap((named) =>
      named.value && goneValues.has(named.key) ? [{ ...named, value: named.value }] : [],
    ),
    assumptions: before.assumptions.filter(({ id }) => goneAssumptions.has(id)),
    sources: Object.entries(before.sources).filter(([key]) => goneSources.has(key)),
  };
  return {
    since: before.release.version,
    groups,
    values,
    assumptions,
    sources,
    removed,
    tallies: {
      values: tally(values, removed.values.length),
      groups: tally(groups, gone("group").size),
      assumptions: tally(assumptions, removed.assumptions.length),
      sources: tally(sources, removed.sources.length),
    },
  };
}

/** A tally in words, such as "52 changed, 4 added", or undefined when it is all zeros. */
export function tallyText({ changed, added, removed, details }: Tally): string | undefined {
  const parts = [
    [changed, "changed"],
    [added, "added"],
    [removed, "removed"],
    [details, "with only details changed"],
  ] as const;
  const counted = parts.filter(([count]) => count > 0).map(([count, what]) => `${count} ${what}`);
  return counted.length > 0 ? counted.join(", ") : undefined;
}

/** The class that colours a new entry or a changed figure; none for a change to details. */
export function changeClass(mark: Mark | undefined): string | undefined {
  if (mark?.added) return "change-added";
  return mark?.was && "change-changed";
}
