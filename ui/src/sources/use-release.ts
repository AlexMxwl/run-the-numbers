import type { ReleaseArchive } from "@rtn/api";
import { type Dataset, type Version, compareVersions } from "@rtn/data";
import { useEffect, useState } from "react";

export interface ShownRelease {
  /** The release to show: the one asked for, or the last one shown until it arrives. */
  readonly dataset: Dataset;
  /** Whether the release asked for is on its way, or could not be had. */
  readonly status: "ready" | "loading" | "failed";
}

/** The release asked for, fetched from the archive unless it is the current one, which is at hand. */
export function useRelease(
  current: Dataset,
  version: Version,
  releases: ReleaseArchive,
): ShownRelease {
  const [dataset, setDataset] = useState(current);
  const [failed, setFailed] = useState<Version>();
  useEffect(() => {
    let wanted = true;
    const release =
      version === current.release.version ? Promise.resolve(current) : releases.getRelease(version);
    release.then(
      (found) => {
        if (!wanted) return;
        setDataset(found);
        setFailed(undefined);
      },
      () => {
        if (wanted) setFailed(version);
      },
    );
    return () => {
      wanted = false;
    };
  }, [current, version, releases]);
  if (dataset.release.version === version) return { dataset, status: "ready" };
  return { dataset, status: failed === version ? "failed" : "loading" };
}

/** The versions published, newest first, or none until they are known. */
export function usePublishedVersions(releases: ReleaseArchive): readonly Version[] {
  const [versions, setVersions] = useState<readonly Version[]>([]);
  useEffect(() => {
    let wanted = true;
    releases.getVersions().then(
      (found) => {
        if (wanted) setVersions(found);
      },
      // Without the list, the current release is still there to show.
      () => {},
    );
    return () => {
      wanted = false;
    };
  }, [releases]);
  return versions;
}

/** The release that the one shown is compared with, to say what has changed since. */
export type EarlierRelease =
  | { readonly status: "ready"; readonly dataset: Dataset }
  /** "off" when no comparison is asked for, and "none" when the release shown is the first. */
  | { readonly status: "off" | "loading" | "failed" | "none" };

/** What to compare a release with: an earlier version, or the one just before it, whichever that is. */
export type Compared = Version | "previous";

const OFF: EarlierRelease = { status: "off" };
const LOADING: EarlierRelease = { status: "loading" };

/** The versions published before this one, newest first. */
export const versionsBefore = (version: Version, published: readonly Version[]): Version[] =>
  published
    .filter((each) => compareVersions(each, version) < 0)
    .sort((a, b) => compareVersions(b, a));

/**
 * The earlier version that a comparison comes to, or undefined when there is
 * none. One that is not earlier than the release shown, as after choosing an
 * older release to show, gives way to the one just before it.
 */
export function comparedVersion(
  version: Version,
  compared: Compared,
  published: readonly Version[],
): Version | undefined {
  if (compared !== "previous" && compareVersions(compared, version) < 0) return compared;
  return versionsBefore(version, published)[0];
}

/** The earlier release to compare this one with, if any, fetched from the archive. */
export function useEarlierRelease(
  version: Version,
  compared: Compared | undefined,
  releases: ReleaseArchive,
): EarlierRelease {
  const [found, setFound] = useState<{
    version: Version;
    compared: Compared;
    earlier: EarlierRelease;
  }>();
  useEffect(() => {
    if (compared === undefined) return;
    let wanted = true;
    const load = async (): Promise<EarlierRelease> => {
      const earlier = comparedVersion(version, compared, await releases.getVersions());
      if (earlier === undefined) return { status: "none" };
      return { status: "ready", dataset: await releases.getRelease(earlier) };
    };
    load()
      .catch((): EarlierRelease => ({ status: "failed" }))
      .then(
        (earlier) => {
          if (wanted) setFound({ version, compared, earlier });
        },
        () => {},
      );
    return () => {
      wanted = false;
    };
  }, [version, compared, releases]);
  if (compared === undefined) return OFF;
  return found?.version === version && found.compared === compared ? found.earlier : LOADING;
}
