/**
 * Every release of the dataset, kept in data/releases as it was published,
 * one file per version. A release never changes once it is published: the
 * site serves them all, and the next release's version is worked out by
 * comparing the data with the last one. Reads files, so for Node only: the
 * build and scripts, not the browser.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { type Dataset, parseDataset } from "../src/dataset.ts";
import { compareVersions, isVersion, type Version } from "../src/version.ts";

const FOLDER = new URL("../releases/", import.meta.url);

const fileOf = (version: Version) => new URL(`${version}.json`, FOLDER);

/** The versions kept, oldest first. */
export function releaseVersions(): Version[] {
  return readdirSync(FOLDER)
    .map((name) => name.replace(/\.json$/, ""))
    .filter(isVersion)
    .sort(compareVersions);
}

/**
 * The version of the current release, as data/values/release.json gives it,
 * read afresh each time, so a long-running process such as the dev server
 * sees a new release without restarting.
 */
export function currentVersion(): Version {
  const { version } = JSON.parse(
    readFileSync(new URL("../values/release.json", import.meta.url), "utf8"),
  ) as { version: unknown };
  if (!isVersion(version)) throw new Error("data/values/release.json has no version");
  return version;
}

/** A release as it was published, checked. */
export function readRelease(version: Version): Dataset {
  const dataset = parseDataset(JSON.parse(readFileSync(fileOf(version), "utf8")));
  if (dataset.release.version !== version)
    throw new Error(`data/releases/${version}.json is release ${dataset.release.version}`);
  return dataset;
}

/** Keep a new release. */
export function writeRelease(dataset: Dataset): void {
  writeFileSync(fileOf(dataset.release.version), `${JSON.stringify(dataset, null, 2)}\n`);
}
