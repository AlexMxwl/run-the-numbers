/**
 * What changed between two releases of the dataset, and so how far the
 * version has to go up: see version.ts for what each level means. The release
 * script lists the changes as text, and the sources page marks them.
 */
import {
  type Assumption,
  type Citation,
  type Dataset,
  type Group,
  type JsonValue,
  type Source,
  type Value,
  valueKey,
} from "./dataset.ts";
import { higherLevel, type Level } from "./version.ts";

type DatasetContent = Omit<Dataset, "release">;

/** One part of a dataset, as it was before, unless it was added, and is after, unless it was removed. */
interface Compared<Item extends string, T> {
  readonly item: Item;
  /** Its key, or an assumption's id; empty for the dataset as a whole. */
  readonly key: string;
  readonly before?: T;
  readonly after?: T;
}

type Part =
  | Compared<"dataset", DatasetContent>
  | Compared<"group", Group>
  | Compared<"value", Value>
  | Compared<"source", Source>
  | Compared<"assumption", Assumption>;

export type Change = Part & {
  readonly level: Level;
  readonly kind: "added" | "removed" | "changed";
  /** What about it changed, such as "value" or "note", when it was neither added nor removed. */
  readonly field?: string;
};

const KEY_PREFIX: Readonly<Record<Part["item"], string>> = {
  dataset: "",
  group: "",
  value: "",
  source: "sources.",
  assumption: "assumptions.",
};

/** A change in words, such as "costs.solar.pricePounds: value". */
export function changeText({ item, key, kind, field }: Change): string {
  if (item === "dataset") return field ?? kind;
  const what = kind === "removed" ? "taken away" : kind === "added" ? "added" : field;
  return `${KEY_PREFIX[item]}${key}: ${what}`;
}

/** The fields of a value that make its figure, rather than describe it. */
const FIGURE_FIELDS: ReadonlySet<string | undefined> = new Set([
  "value",
  "unit",
  "shape of the value",
]);

/** Whether a change is to a value's figure: the number itself, its unit or its form. */
export const isFigureChange = (change: Change): boolean =>
  change.item === "value" && change.kind === "changed" && FIGURE_FIELDS.has(change.field);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The shape of a value, which something reading it relies on: its kind, the
 * keys of an object and the shape of an array's items. Not a list's length
 * or the numbers in it, which are data.
 */
export function valueShape(value: JsonValue): string {
  if (Array.isArray(value)) return `[${[...new Set(value.map(valueShape))].sort().join("|")}]`;
  if (typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${key}:${valueShape(item)}`)
      .join(",")}}`;
  return typeof value;
}

const added = (part: Part): Change => ({ ...part, level: "minor", kind: "added" });
const removed = (part: Part, level: Level): Change => ({ ...part, level, kind: "removed" });
const changed = (part: Part, field: string, level: Level): Change => ({
  ...part,
  level,
  kind: "changed",
  field,
});

/** Citations: which sources is data; where in them is words. */
function citationChanges(
  part: Part,
  before: readonly Citation[] = [],
  after: readonly Citation[] = [],
): Change[] {
  if (
    !same(
      before.map((c) => c.source),
      after.map((c) => c.source),
    )
  )
    return [changed(part, "sources cited", "minor")];
  return same(before, after) ? [] : [changed(part, "citation details", "patch")];
}

/** Changes to the words of something: each field named that differs. */
function wordChanges<T extends object>(
  part: Part,
  before: T,
  after: T,
  fields: (keyof T & string)[],
): Change[] {
  return fields
    .filter((field) => !same(before[field], after[field]))
    .map((field) => changed(part, field, "patch"));
}

const valueParts = (group: Group, side: "before" | "after"): Part[] =>
  Object.entries(group.values).map(([name, value]) => ({
    item: "value",
    key: valueKey(group, name),
    [side]: value,
  }));

function groupChanges(before: Group, after: Group): Change[] {
  const part: Part = { item: "group", key: after.key, before, after };
  const changes = [
    ...wordChanges(part, before, after, ["title", "usedFor", "note"]),
    ...citationChanges(part, before.sources, after.sources),
  ];
  for (const [name, old] of Object.entries(before.values)) {
    const now = after.values[name];
    const value: Part = {
      item: "value",
      key: valueKey(after, name),
      before: old,
      ...(now && { after: now }),
    };
    if (now === undefined) {
      changes.push(removed(value, "major"));
      continue;
    }
    if (old.unit !== now.unit) changes.push(changed(value, "unit", "major"));
    else if (valueShape(old.value) !== valueShape(now.value))
      changes.push(changed(value, "shape of the value", "major"));
    else if (!same(old.value, now.value)) changes.push(changed(value, "value", "minor"));
    if (old.basis !== now.basis) changes.push(changed(value, "basis", "minor"));
    changes.push(
      ...wordChanges(value, old, now, ["label", "note"]),
      ...citationChanges(value, old.sources, now.sources),
    );
  }
  for (const [name, now] of Object.entries(after.values))
    if (!Object.hasOwn(before.values, name))
      changes.push(added({ item: "value", key: valueKey(after, name), after: now }));
  return changes;
}

/**
 * Everything that changed from one release's content to the next, each with
 * its level. A group added or removed is listed with each of its values.
 */
export function datasetChanges(before: DatasetContent, after: DatasetContent): Change[] {
  const changes: Change[] = [];
  const whole: Part = { item: "dataset", key: "", before, after };
  if (before.schemaVersion !== after.schemaVersion)
    changes.push(changed(whole, "schema version", "major"));
  if (!same(before.scope, after.scope)) changes.push(changed(whole, "scope", "major"));

  const groupsAfter = new Map(after.groups.map((group) => [group.key, group]));
  for (const group of before.groups) {
    const now = groupsAfter.get(group.key);
    if (now === undefined)
      changes.push(
        removed({ item: "group", key: group.key, before: group }, "major"),
        ...valueParts(group, "before").map((part) => removed(part, "major")),
      );
    else changes.push(...groupChanges(group, now));
  }
  const keysBefore = new Set(before.groups.map((group) => group.key));
  for (const group of after.groups)
    if (!keysBefore.has(group.key))
      changes.push(
        added({ item: "group", key: group.key, after: group }),
        ...valueParts(group, "after").map(added),
      );
  const order = (groups: readonly Group[]) =>
    groups.map((group) => group.key).filter((key) => keysBefore.has(key) && groupsAfter.has(key));
  if (!same(order(before.groups), order(after.groups)))
    changes.push(changed(whole, "order of the groups", "patch"));

  for (const [key, source] of Object.entries(before.sources)) {
    const now = after.sources[key];
    if (now === undefined) changes.push(removed({ item: "source", key, before: source }, "minor"));
    else
      changes.push(
        ...wordChanges({ item: "source", key, before: source, after: now }, source, now, [
          "title",
          "publisher",
          "published",
          "accessed",
          "url",
        ]),
      );
  }
  for (const [key, source] of Object.entries(after.sources))
    if (!Object.hasOwn(before.sources, key))
      changes.push(added({ item: "source", key, after: source }));

  const assumptionsAfter = new Map(after.assumptions.map((a) => [a.id, a]));
  for (const assumption of before.assumptions) {
    const now = assumptionsAfter.get(assumption.id);
    if (now === undefined) {
      changes.push(
        removed({ item: "assumption", key: assumption.id, before: assumption }, "minor"),
      );
      continue;
    }
    const part: Part = { item: "assumption", key: assumption.id, before: assumption, after: now };
    if (!same(assumption.appliesTo, now.appliesTo))
      changes.push(changed(part, "what it applies to", "minor"));
    changes.push(...wordChanges(part, assumption, now, ["area", "statement", "why", "effect"]));
  }
  const idsBefore = new Set(before.assumptions.map((a) => a.id));
  for (const assumption of after.assumptions)
    if (!idsBefore.has(assumption.id))
      changes.push(added({ item: "assumption", key: assumption.id, after: assumption }));
  return changes;
}

/** The level of the biggest change, or undefined when nothing changed. */
export function changeLevel(changes: readonly Change[]): Level | undefined {
  return changes.reduce<Level | undefined>(
    (level, change) => (level ? higherLevel(level, change.level) : change.level),
    undefined,
  );
}
