/**
 * Semantic versions for dataset releases, MAJOR.MINOR.PATCH:
 *
 * - major: a breaking change, one that could stop something that reads the
 *   dataset from working: a group or value taken away, a unit or the shape
 *   of a value changed, a new schema.
 * - minor: something added, or a value, basis or citation changed.
 * - patch: words only: notes, labels, titles and statements, and the details
 *   of sources.
 *
 * Before 1.0.0 the data is a pre-release, still settling, so a breaking
 * change goes up a minor step instead, as is usual for 0.x versions, and
 * 1.0.0 comes only when it is chosen: see bumpLevel.
 */
export type Version = `${number}.${number}.${number}`;

export const LEVELS = ["patch", "minor", "major"] as const;
export type Level = (typeof LEVELS)[number];

const PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const isVersion = (x: unknown): x is Version => typeof x === "string" && PATTERN.test(x);

function parts(version: Version): [major: number, minor: number, patch: number] {
  const match = PATTERN.exec(version);
  if (!match) throw new Error(`"${version}" is not a version such as 1.2.3`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** The next version after a change of the given level. */
export function bumpVersion(version: Version, level: Level): Version {
  const [major, minor, patch] = parts(version);
  if (level === "major") return `${major + 1}.0.0`;
  if (level === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/**
 * How far a change takes the version up from the one given: as far as the
 * change's level, except that a breaking change to a 0.x version goes up a
 * minor step, not to 1.0.0.
 */
export function bumpLevel(version: Version, level: Level): Level {
  return level === "major" && parts(version)[0] === 0 ? "minor" : level;
}

/** Negative if a comes before b, positive if after, 0 if the same. */
export function compareVersions(a: Version, b: Version): number {
  const [x, y] = [parts(a), parts(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The higher of two levels. */
export const higherLevel = (a: Level, b: Level): Level =>
  LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b;
