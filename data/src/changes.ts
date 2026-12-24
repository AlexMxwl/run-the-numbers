/**
 * What changed between two releases of the dataset, and so how far the
 * version has to go up: see version.ts for what each level means.
 */
import { type Citation, type Dataset, type Group, type JsonValue, valueKey } from "./dataset.ts";
import { higherLevel, type Level } from "./version.ts";

export interface Change {
  readonly level: Level;
  /** What changed, such as "costs.solar.pricePounds: value". */
  readonly what: string;
}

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

/** Citations: which sources is data; where in them is words. */
function citationChanges(
  at: string,
  before: readonly Citation[] = [],
  after: readonly Citation[] = [],
): Change[] {
  if (
    !same(
      before.map((c) => c.source),
      after.map((c) => c.source),
    )
  )
    return [{ level: "minor", what: `${at}: sources cited` }];
  return same(before, after) ? [] : [{ level: "patch", what: `${at}: citation details` }];
}

/** Changes to the words of something: each field named that differs. */
function wordChanges<T extends object>(at: string, before: T, after: T, fields: (keyof T)[]) {
  return fields
    .filter((field) => !same(before[field], after[field]))
    .map((field): Change => ({ level: "patch", what: `${at}: ${String(field)}` }));
}

function groupChanges(before: Group, after: Group): Change[] {
  const changes = [
    ...wordChanges(after.key, before, after, ["title", "usedFor", "note"]),
    ...citationChanges(after.key, before.sources, after.sources),
  ];
  for (const [name, old] of Object.entries(before.values)) {
    const key = valueKey(after, name);
    const now = after.values[name];
    if (now === undefined) {
      changes.push({ level: "major", what: `${key}: taken away` });
      continue;
    }
    if (old.unit !== now.unit) changes.push({ level: "major", what: `${key}: unit` });
    else if (valueShape(old.value) !== valueShape(now.value))
      changes.push({ level: "major", what: `${key}: shape of the value` });
    else if (!same(old.value, now.value)) changes.push({ level: "minor", what: `${key}: value` });
    if (old.basis !== now.basis) changes.push({ level: "minor", what: `${key}: basis` });
    changes.push(
      ...wordChanges(key, old, now, ["label", "note"]),
      ...citationChanges(key, old.sources, now.sources),
    );
  }
  for (const name of Object.keys(after.values))
    if (!Object.hasOwn(before.values, name))
      changes.push({ level: "minor", what: `${valueKey(after, name)}: added` });
  return changes;
}

/** Everything that changed from one release's content to the next, each with its level. */
export function datasetChanges(
  before: Omit<Dataset, "release">,
  after: Omit<Dataset, "release">,
): Change[] {
  const changes: Change[] = [];
  if (before.schemaVersion !== after.schemaVersion)
    changes.push({ level: "major", what: "schema version" });
  if (!same(before.scope, after.scope)) changes.push({ level: "major", what: "scope" });

  const groupsAfter = new Map(after.groups.map((group) => [group.key, group]));
  for (const group of before.groups) {
    const now = groupsAfter.get(group.key);
    if (now === undefined) changes.push({ level: "major", what: `${group.key}: taken away` });
    else changes.push(...groupChanges(group, now));
  }
  const keysBefore = new Set(before.groups.map((group) => group.key));
  for (const group of after.groups)
    if (!keysBefore.has(group.key)) changes.push({ level: "minor", what: `${group.key}: added` });
  const order = (groups: readonly Group[]) =>
    groups.map((group) => group.key).filter((key) => keysBefore.has(key) && groupsAfter.has(key));
  if (!same(order(before.groups), order(after.groups)))
    changes.push({ level: "patch", what: "order of the groups" });

  for (const [key, source] of Object.entries(before.sources)) {
    const now = after.sources[key];
    if (now === undefined) changes.push({ level: "minor", what: `sources.${key}: taken away` });
    else
      changes.push(
        ...wordChanges(`sources.${key}`, source, now, [
          "title",
          "publisher",
          "published",
          "accessed",
          "url",
        ]),
      );
  }
  for (const key of Object.keys(after.sources))
    if (!Object.hasOwn(before.sources, key))
      changes.push({ level: "minor", what: `sources.${key}: added` });

  const assumptionsAfter = new Map(after.assumptions.map((a) => [a.id, a]));
  for (const assumption of before.assumptions) {
    const at = `assumptions.${assumption.id}`;
    const now = assumptionsAfter.get(assumption.id);
    if (now === undefined) {
      changes.push({ level: "minor", what: `${at}: taken away` });
      continue;
    }
    if (!same(assumption.appliesTo, now.appliesTo))
      changes.push({ level: "minor", what: `${at}: what it applies to` });
    changes.push(...wordChanges(at, assumption, now, ["area", "statement", "why", "effect"]));
  }
  const idsBefore = new Set(before.assumptions.map((a) => a.id));
  for (const assumption of after.assumptions)
    if (!idsBefore.has(assumption.id))
      changes.push({ level: "minor", what: `assumptions.${assumption.id}: added` });
  return changes;
}

/** The level of the biggest change, or undefined when nothing changed. */
export function changeLevel(changes: readonly Change[]): Level | undefined {
  return changes.reduce<Level | undefined>(
    (level, change) => (level ? higherLevel(level, change.level) : change.level),
    undefined,
  );
}
