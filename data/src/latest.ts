/**
 * latest.json, published beside the releases: which release is current, and
 * the file it is in. It carries the schema version too, so the one number
 * covers the whole contract between whatever serves the data and the app
 * that reads it: a reader built for another schema stops at latest.json,
 * before it fetches a dataset it cannot read.
 */
import { type Dataset, SCHEMA_VERSION } from "./dataset.ts";
import { type Version } from "./version.ts";

export interface LatestRelease {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly version: Version;
  /** The release's file, relative to latest.json unless absolute. */
  readonly path: string;
}

/** What latest.json says when the given dataset is the current release. */
export function latestRelease(dataset: Dataset): LatestRelease {
  const { version } = dataset.release;
  return { schemaVersion: dataset.schemaVersion, version, path: `v${version}.json` };
}
