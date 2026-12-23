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
  SCHEMA_VERSION,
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

function parseLatest(x: unknown, url: string): LatestRelease {
  const latest = x as Partial<Record<keyof LatestRelease, unknown>> | null;
  if (typeof latest !== "object" || latest === null)
    throw new ReleaseError(`${url} should be an object`);
  // Checked first: under another schema, nothing else in the file can be relied on.
  if (latest.schemaVersion !== SCHEMA_VERSION)
    throw new ReleaseError(
      `${url} is for schema version ${String(latest.schemaVersion)}, but this app reads version ${SCHEMA_VERSION}`,
    );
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
