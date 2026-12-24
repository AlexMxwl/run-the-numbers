import {
  type Defaults,
  type FilledValue,
  type ReleaseArchive,
  readReleaseDefaults,
} from "@rtn/api";
import type { Dataset, Version } from "@rtn/data";
import { useMemo, useState } from "react";
import { type ShownRelease, usePublishedVersions, useRelease } from "#src/sources/use-release.ts";

/** The dataset release the simulation runs on, and the means to choose another. */
export interface SimulatedRelease {
  /** The release that ships with the app. */
  readonly current: Version;
  /** The release asked for. */
  readonly asked: Version;
  /** The release in use: the one asked for, unless it is loading or failed. */
  readonly version: Version;
  readonly status: ShownRelease["status"];
  readonly published: readonly Version[];
  readonly defaults: Defaults;
  /** Values the release in use lacks, taken from the current one. */
  readonly filled: readonly FilledValue[];
  readonly choose: (version: Version) => void;
}

/**
 * Starts on the current release, and goes back to it when the page is loaded
 * again, so an old release is never in use without having just been chosen.
 */
export function useSimulatedRelease(current: Dataset, releases: ReleaseArchive): SimulatedRelease {
  const [asked, choose] = useState(current.release.version);
  const { dataset, status } = useRelease(current, asked, releases);
  const published = usePublishedVersions(releases);
  const { defaults, filled } = useMemo(
    () => readReleaseDefaults(dataset, current),
    [dataset, current],
  );
  return {
    current: current.release.version,
    asked,
    version: dataset.release.version,
    status,
    published,
    defaults,
    filled,
    choose,
  };
}
