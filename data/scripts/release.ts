/**
 * Prepare a new release after changing anything in data/values: works out
 * the content hash, and with --bump also raises the version by one, then
 * writes both to data/values/release.json.
 *
 *   vp run data:release          # check the hash is up to date
 *   vp run data:release --bump   # record a new release
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { contentHash } from "./hash.ts";
import { DATASET_FILES } from "#src/files.ts";
import { type Dataset } from "#src/dataset.ts";

const files = DATASET_FILES as Dataset;
const hash = contentHash(files);
const { version, contentHash: recorded } = files.release;

if (!process.argv.includes("--bump")) {
  if (hash === recorded) {
    console.log(`Release ${version} is up to date.`);
  } else {
    console.error(`The data has changed since release ${version}. Run: vp run data:release --bump`);
    process.exitCode = 1;
  }
} else if (hash === recorded) {
  console.log(`Nothing has changed since release ${version}.`);
} else {
  const next = recorded === "" ? version : version + 1;
  const path = fileURLToPath(new URL("../values/release.json", import.meta.url));
  writeFileSync(path, `${JSON.stringify({ version: next, contentHash: hash })}\n`);
  console.log(`Recorded release ${next}, content hash ${hash.slice(0, 12)}.`);
}
