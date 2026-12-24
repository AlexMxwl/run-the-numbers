/**
 * The format of a dataset: every default value the simulation starts from,
 * where each one comes from, and the simplifying assumptions made in using
 * them. The same format is published as a read-only JSON release, so a page
 * of sources can be built from it, and a live API can later return one
 * tailored to a household in the same shape.
 */
import { noteParts } from "./notes.ts";
import { isVersion, type Version } from "./version.ts";

/** How a value was arrived at. */
export type Basis =
  /** Taken from a published source, named in its citations. */
  | "sourced"
  /** Worked out from sourced figures, as its note explains. */
  | "derived"
  /** Illustrative only, to be replaced by real data. */
  | "placeholder"
  /** An option rather than a figure, whose note and sources say why the default is set as it is. */
  | "choice"
  /**
   * A judgement where no published figure settles it, as its note explains.
   * Only in releases up to 0.4.0, which must still be read: every value has
   * another basis since.
   */
  | "estimate";

export const BASES: readonly Basis[] = ["sourced", "derived", "placeholder", "choice", "estimate"];

export type JsonValue = number | boolean | string | readonly JsonValue[] | JsonObject;
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

/** A publication, data table or web page that values are taken from. */
export interface Source {
  readonly title: string;
  readonly publisher: string;
  readonly url?: string;
  /** When it was published, as precisely as known: "2025", "2025-07" or "2025-07-14". */
  readonly published?: string;
  /** When it was last checked, "YYYY-MM-DD". */
  readonly accessed?: string;
}

/** Where in a source a value comes from. */
export interface Citation {
  /** The key of a source in the dataset's sources. */
  readonly source: string;
  /** The table, section or page within it. */
  readonly locator?: string;
}

export interface Value {
  readonly label: string;
  readonly unit?: string;
  readonly value: JsonValue;
  readonly basis: Basis;
  /**
   * What the value means, and how it was chosen or worked out, with the
   * figures its sources give. Marks where each source belongs: see notes.ts.
   */
  readonly note?: string;
  readonly sources?: readonly Citation[];
}

/** Values that describe one thing, such as a device or a tariff, and what the simulation uses them for. */
export interface Group {
  /** Prefix of every value's key in the group, such as "costs.heatPump". */
  readonly key: string;
  readonly title: string;
  /** What the simulation does with these values. */
  readonly usedFor: string;
  /** Applies to every value in the group. Marks its sources as a value's note does. */
  readonly note?: string;
  readonly sources?: readonly Citation[];
  readonly values: Readonly<Record<string, Value>>;
}

/** A simplification the model makes, on purpose, and what it is likely to do to the results. */
export interface Assumption {
  readonly id: string;
  /** The part of the model it belongs to, such as "Lifetime costs". */
  readonly area: string;
  readonly statement: string;
  readonly why?: string;
  readonly effect?: string;
  /** Keys of the groups or values it applies to most. */
  readonly appliesTo?: readonly string[];
}

/** Who a dataset was put together for. A tailored dataset narrows these. */
export interface Scope {
  /** "GB" for Great Britain. */
  readonly region: string;
}

export interface Release {
  /**
   * The release's semantic version, MAJOR.MINOR.PATCH: it goes up by a major
   * step for a breaking change, minor for something added or a value
   * changed, and patch for words only. See version.ts.
   */
  readonly version: Version;
  /** SHA-256 of the dataset's content (everything but the release), hex. */
  readonly contentHash: string;
}

/**
 * The version of the format, the contract between whatever serves a dataset
 * and the app that reads it. A whole number, raised by hand, with
 * parseDataset, when the format changes in a way an older reader cannot
 * handle; a new optional field needs none, as readers ignore fields they do
 * not know. 0 until the first versioned release of the whole system.
 */
export const SCHEMA_VERSION = 0;

export interface Dataset {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly release: Release;
  readonly scope: Scope;
  readonly sources: Readonly<Record<string, Source>>;
  readonly groups: readonly Group[];
  readonly assumptions: readonly Assumption[];
}

/** The part of a dataset its content hash covers, in a fixed order. */
export function datasetContent(dataset: Omit<Dataset, "release">): string {
  const { schemaVersion, scope, sources, groups, assumptions } = dataset;
  return JSON.stringify({ schemaVersion, scope, sources, groups, assumptions });
}

/** The full key of every value: its group's key, a dot, and its own name. */
export function valueKey(group: Group, name: string): string {
  return `${group.key}.${name}`;
}

class DatasetError extends Error {
  override name = "DatasetError";
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

function isJsonValue(x: unknown): x is JsonValue {
  if (typeof x === "number") return Number.isFinite(x);
  if (typeof x === "boolean" || typeof x === "string") return true;
  if (Array.isArray(x)) return x.every(isJsonValue);
  return isObject(x) && Object.values(x).every(isJsonValue);
}

function expectString(x: unknown, where: string, optional = false): void {
  if (x === undefined && optional) return;
  if (typeof x !== "string" || x.length === 0)
    throw new DatasetError(`${where} should be a non-empty string`);
}

function checkCitations(x: unknown, where: string, sources: Record<string, unknown>): void {
  if (x === undefined) return;
  if (!Array.isArray(x)) throw new DatasetError(`${where} should be a list of citations`);
  x.forEach((citation: unknown, i) => {
    const at = `${where}[${i}]`;
    if (!isObject(citation)) throw new DatasetError(`${at} should be an object`);
    expectString(citation.source, `${at}.source`);
    if (!Object.hasOwn(sources, citation.source as string))
      throw new DatasetError(`${at} cites "${String(citation.source)}", which is not a source`);
    expectString(citation.locator, `${at}.locator`, true);
  });
}

/** A note should be words, and mark only the sources cited beside it. Its links are checked by checkLinks. */
function checkNote(note: unknown, where: string, citations: unknown): void {
  expectString(note, where, true);
  if (note === undefined) return;
  const cited = new Set(((citations ?? []) as Citation[]).map((citation) => citation.source));
  for (const part of noteParts(note as string)) {
    if ("source" in part) {
      if (!cited.has(part.source))
        throw new DatasetError(`${where} marks "${part.source}", which it does not cite`);
    } else if ("text" in part && /[{}]/.test(part.text))
      throw new DatasetError(`${where} has a brace that is not part of a source marker`);
  }
}

/** Every link in a note should be to a value or group in the dataset. */
function checkLinks(groups: readonly Group[]): void {
  const keys = new Set(
    groups.flatMap((group) => [
      group.key,
      ...Object.keys(group.values).map((name) => valueKey(group, name)),
    ]),
  );
  const check = (note: string | undefined, where: string) => {
    for (const part of noteParts(note ?? ""))
      if ("key" in part && !keys.has(part.key))
        throw new DatasetError(`${where} note links to "${part.key}", which is not in the dataset`);
  };
  for (const group of groups) {
    check(group.note, `Group "${group.key}"`);
    for (const [name, value] of Object.entries(group.values))
      check(value.note, valueKey(group, name));
  }
}

/**
 * Check that something read from a file or an API is a dataset, and return
 * it as one. Throws a DatasetError saying what is wrong otherwise.
 */
export function parseDataset(x: unknown): Dataset {
  if (!isObject(x)) throw new DatasetError("A dataset should be an object");
  if (x.schemaVersion !== SCHEMA_VERSION)
    throw new DatasetError(
      `Expected schema version ${SCHEMA_VERSION}, got ${String(x.schemaVersion)}`,
    );

  const { release, scope, sources, groups, assumptions } = x;
  if (!isObject(release) || !isVersion(release.version))
    throw new DatasetError("release.version should be a version such as 1.2.3");
  expectString(release.contentHash, "release.contentHash");
  if (!isObject(scope)) throw new DatasetError("scope should be an object");
  expectString(scope.region, "scope.region");

  if (!isObject(sources)) throw new DatasetError("sources should be an object");
  for (const [key, source] of Object.entries(sources)) {
    if (!isObject(source)) throw new DatasetError(`sources.${key} should be an object`);
    expectString(source.title, `sources.${key}.title`);
    expectString(source.publisher, `sources.${key}.publisher`);
    expectString(source.url, `sources.${key}.url`, true);
    expectString(source.published, `sources.${key}.published`, true);
    expectString(source.accessed, `sources.${key}.accessed`, true);
  }

  if (!Array.isArray(groups)) throw new DatasetError("groups should be a list");
  const keys = new Set<string>();
  for (const group of groups as unknown[]) {
    if (!isObject(group)) throw new DatasetError("Every group should be an object");
    expectString(group.key, "A group's key");
    const at = `Group "${String(group.key)}"`;
    expectString(group.title, `${at} title`);
    expectString(group.usedFor, `${at} usedFor`);
    checkCitations(group.sources, `${at} sources`, sources);
    checkNote(group.note, `${at} note`, group.sources);
    if (!isObject(group.values)) throw new DatasetError(`${at} values should be an object`);
    for (const [name, value] of Object.entries(group.values)) {
      const key = `${String(group.key)}.${name}`;
      if (keys.has(key)) throw new DatasetError(`${key} is defined twice`);
      keys.add(key);
      if (!isObject(value)) throw new DatasetError(`${key} should be an object`);
      expectString(value.label, `${key} label`);
      expectString(value.unit, `${key} unit`, true);
      if (!isJsonValue(value.value))
        throw new DatasetError(`${key} has no value, or not a plain one`);
      if (!BASES.includes(value.basis as Basis))
        throw new DatasetError(`${key} basis should be one of ${BASES.join(", ")}`);
      checkCitations(value.sources, `${key} sources`, sources);
      checkNote(value.note, `${key} note`, value.sources);
      if (value.basis === "sourced" && value.sources === undefined && group.sources === undefined)
        throw new DatasetError(`${key} is sourced but cites no source`);
    }
  }
  checkLinks(groups as readonly Group[]);

  if (!Array.isArray(assumptions)) throw new DatasetError("assumptions should be a list");
  const ids = new Set<string>();
  for (const assumption of assumptions as unknown[]) {
    if (!isObject(assumption)) throw new DatasetError("Every assumption should be an object");
    expectString(assumption.id, "An assumption's id");
    const at = `Assumption "${String(assumption.id)}"`;
    if (ids.has(assumption.id as string)) throw new DatasetError(`${at} is defined twice`);
    ids.add(assumption.id as string);
    expectString(assumption.area, `${at} area`);
    expectString(assumption.statement, `${at} statement`);
    expectString(assumption.why, `${at} why`, true);
    expectString(assumption.effect, `${at} effect`, true);
    const appliesTo = assumption.appliesTo;
    if (appliesTo !== undefined) {
      if (!Array.isArray(appliesTo)) throw new DatasetError(`${at} appliesTo should be a list`);
      for (const key of appliesTo as unknown[]) {
        const known =
          typeof key === "string" &&
          (keys.has(key) || (groups as { key: string }[]).some((group) => group.key === key));
        if (!known)
          throw new DatasetError(
            `${at} applies to "${String(key)}", which is not a group or value`,
          );
      }
    }
  }

  return x as unknown as Dataset;
}
