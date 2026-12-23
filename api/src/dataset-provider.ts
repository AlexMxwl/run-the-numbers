/**
 * Where the dataset of defaults comes from. The bundled provider hands back
 * the dataset built into the app; the release provider fetches a published
 * release, the format a live API will serve, tailored to a household. Either
 * way the page gets a checked dataset, so the rest of the system does not
 * change when the source does.
 */
import {
  BUNDLED_DATASET,
  type Dataset,
  isVersion,
  type LatestRelease,
  parseDataset,
  type PublishedVersions,
  SCHEMA_VERSION,
  type Version,
} from "@rtn/data";

export interface DatasetProvider {
  getDataset(): Promise<Dataset>;
}

/** The dataset built into the app. */
export function bundledDatasetProvider(): DatasetProvider {
  return { getDataset: () => Promise.resolve(BUNDLED_DATASET) };
}

/** The parts of a fetch response a release provider uses. */
export interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}

/** Fetches a URL, such as the browser's fetch. */
export type Fetch = (url: string) => Promise<FetchResponse>;

class ReleaseError extends Error {
  override name = "ReleaseError";
}

async function getJson(fetch: Fetch, url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new ReleaseError(`Fetching ${url} failed with status ${response.status}`);
  return response.json();
}

/** A file's fields, not yet checked, once it is known to be for the schema this app reads. */
function readable<T extends object>(x: unknown, url: string): Partial<Record<keyof T, unknown>> {
  if (typeof x !== "object" || x === null) throw new ReleaseError(`${url} should be an object`);
  // Checked first: under another schema, nothing else in the file can be relied on.
  const { schemaVersion } = x as { schemaVersion?: unknown };
  if (schemaVersion !== SCHEMA_VERSION)
    throw new ReleaseError(
      `${url} is for schema version ${String(schemaVersion)}, but this app reads version ${SCHEMA_VERSION}`,
    );
  return x;
}

function parseLatest(x: unknown, url: string): LatestRelease {
  const latest = readable<LatestRelease>(x, url);
  if (!isVersion(latest.version) || typeof latest.path !== "string")
    throw new ReleaseError(`${url} should give a version and a path`);
  return latest as LatestRelease;
}

/** A path relative to the folder a URL is in, unless it is absolute already. */
function resolve(base: string, path: string): string {
  if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(path)) return path;
  return base.slice(0, base.lastIndexOf("/") + 1) + path;
}

/**
 * A published release: `latestUrl` names the current one (data/latest.json
 * in the site's build), and the dataset it points to is fetched and checked.
 * The dataset is fetched once and kept.
 */
export function releaseDatasetProvider(latestUrl: string, fetch: Fetch): DatasetProvider {
  let dataset: Promise<Dataset> | undefined;
  const load = async () => {
    const latest = parseLatest(await getJson(fetch, latestUrl), latestUrl);
    const url = resolve(latestUrl, latest.path);
    const found = parseDataset(await getJson(fetch, url));
    if (found.release.version !== latest.version)
      throw new ReleaseError(
        `${latestUrl} names release ${latest.version}, but ${url} is release ${found.release.version}`,
      );
    return found;
  };
  return {
    getDataset() {
      dataset ??= load().catch((error: unknown) => {
        // Let a later call try again after a failure.
        dataset = undefined;
        throw error;
      });
      return dataset;
    },
  };
}

/** Every published release, to look back at any of them. */
export interface ReleaseArchive {
  /** The versions published, newest first. */
  getVersions(): Promise<readonly Version[]>;
  getRelease(version: Version): Promise<Dataset>;
}

/**
 * The releases published in a folder (data/ in the site's build), whose URL
 * ends in a slash: versions.json lists them and each is in v<version>.json.
 * A release never changes once published, so each is fetched once and kept.
 */
export function releaseArchive(folderUrl: string, fetch: Fetch): ReleaseArchive {
  const releases = new Map<Version, Promise<Dataset>>();
  const load = async (version: Version) => {
    const url = `${folderUrl}v${version}.json`;
    const found = parseDataset(await getJson(fetch, url));
    if (found.release.version !== version)
      throw new ReleaseError(`${url} is release ${found.release.version}`);
    return found;
  };
  return {
    async getVersions() {
      const url = `${folderUrl}versions.json`;
      const { versions } = readable<PublishedVersions>(await getJson(fetch, url), url);
      if (!Array.isArray(versions) || !versions.every(isVersion))
        throw new ReleaseError(`${url} should list versions`);
      return versions;
    },
    getRelease(version) {
      const kept = releases.get(version);
      if (kept) return kept;
      const release = load(version).catch((error: unknown) => {
        // Let a later call try again after a failure.
        releases.delete(version);
        throw error;
      });
      releases.set(version, release);
      return release;
    },
  };
}
