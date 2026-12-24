/**
 * Prepare a new release after changing anything in data/values. Compares the
 * data with the last release, kept in data/releases, says what changed and
 * so which version comes next, and with --bump records it: the version and
 * content hash in data/values/release.json, and a copy of the release in
 * data/releases/<version>.json, which then never changes.
 *
 *   vp run data:release                # say what has changed, if anything
 *   vp run data:release --bump         # record the next release
 *   vp run data:release --bump=major   # at least a major release, for a change
 *                                      # the comparison cannot see, such as a
 *                                      # value that now means something else
 *
 * A major release is for a breaking change, a minor one for something added
 * or a value changed, and a patch for words only: see data/src/version.ts.
 * While the version is 0.x, a pre-release, a breaking change is a minor
 * release, and 1.0.0 is reached with --bump=major.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { contentHash } from "./hash.ts";
import { changeLevel, changeText, datasetChanges } from "#src/changes.ts";
import { type Dataset, parseDataset } from "#src/dataset.ts";
import { DATASET_FILES } from "#src/files.ts";
import { readRelease, writeRelease } from "./releases.ts";
import { bumpLevel, bumpVersion, higherLevel, type Level, LEVELS } from "#src/version.ts";

const bump = process.argv.find((arg) => arg === "--bump" || arg.startsWith("--bump="));
const atLeast = bump?.split("=")[1] as Level | undefined;
if (atLeast !== undefined && !LEVELS.includes(atLeast)) {
  console.error(`--bump= takes one of ${LEVELS.join(", ")}`);
  process.exit(1);
}

const files = DATASET_FILES as Dataset;
const { version } = files.release;
const last = readRelease(version);
const changes = datasetChanges(last, files);
const found = changeLevel(changes);
const hash = contentHash(files);

if (found === undefined && hash !== last.release.contentHash)
  // Only something the comparison does not look at changed, such as the order of the values.
  changes.push({
    item: "dataset",
    key: "",
    kind: "changed",
    level: "patch",
    field: "the content, in a way not listed",
  });
const level = changeLevel(changes);

if (level === undefined && atLeast === undefined) {
  console.log(`Release ${version} is up to date.`);
} else {
  // Before 1.0.0 a breaking change goes up a minor step; --bump=major still reaches 1.0.0.
  const step = level && bumpLevel(version, level);
  const next = bumpVersion(
    version,
    atLeast && step ? higherLevel(atLeast, step) : (atLeast ?? step)!,
  );
  if (changes.length > 0) {
    console.log(`Changes since release ${version}:`);
    for (const change of changes) console.log(`  ${change.level.padEnd(5)}  ${changeText(change)}`);
  }
  if (!bump) {
    console.error(`\nThe next release is ${next}. Record it with: vp run data:release --bump`);
    process.exitCode = 1;
  } else {
    const release = { version: next, contentHash: hash };
    const path = fileURLToPath(new URL("../values/release.json", import.meta.url));
    writeFileSync(path, `${JSON.stringify(release)}\n`);
    writeRelease(parseDataset({ ...files, release }));
    console.log(`\nRecorded release ${next}, content hash ${hash.slice(0, 12)}.`);
  }
}
