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

/** The release before the one shown, to say what has changed since. */
export type EarlierRelease =
  | { readonly status: "ready"; readonly dataset: Dataset }
  /** "none" when the release shown is the first. */
  | { readonly status: "loading" | "failed" | "none" };

const LOADING: EarlierRelease = { status: "loading" };

/** The last version published before this one, or undefined when it is the first. */
export function versionBefore(
  version: Version,
  published: readonly Version[],
): Version | undefined {
  return published
    .filter((each) => compareVersions(each, version) < 0)
    .sort(compareVersions)
    .at(-1);
}

/** The release published before this one, found and fetched from the archive. */
export function useEarlierRelease(version: Version, releases: ReleaseArchive): EarlierRelease {
  const [found, setFound] = useState<{ before: Version; earlier: EarlierRelease }>();
  useEffect(() => {
    let wanted = true;
    const load = async (): Promise<EarlierRelease> => {
      const earlier = versionBefore(version, await releases.getVersions());
      if (earlier === undefined) return { status: "none" };
      return { status: "ready", dataset: await releases.getRelease(earlier) };
    };
    load()
      .catch((): EarlierRelease => ({ status: "failed" }))
      .then(
        (earlier) => {
          if (wanted) setFound({ before: version, earlier });
        },
        () => {},
      );
    return () => {
      wanted = false;
    };
  }, [version, releases]);
  return found?.before === version ? found.earlier : LOADING;
}
