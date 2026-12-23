import { type Version, compareVersions } from "@rtn/data";
import { useId } from "react";
import type { ShownRelease } from "./use-release.ts";

interface ReleasePickerProps {
  /** The release the simulation uses. */
  readonly current: Version;
  /** The release asked for. */
  readonly asked: Version;
  /** The release on the page: the one asked for, unless it is loading or failed. */
  readonly shown: Version;
  readonly status: ShownRelease["status"];
  readonly published: readonly Version[];
  readonly onChange: (version: Version) => void;
}

/** A list of the dataset's releases to choose one from, newest first, and how the one shown stands. */
export function ReleasePicker({
  current,
  asked,
  shown,
  status,
  published,
  onChange,
}: ReleasePickerProps) {
  const id = useId();
  // The current and chosen releases are listed even before, or without, the published list.
  const versions = [...new Set([current, asked, ...published])].sort((a, b) =>
    compareVersions(b, a),
  );
  return (
    <div className="release-picker">
      <label htmlFor={id}>Dataset release</label>
      <select id={id} value={asked} onChange={(event) => onChange(event.target.value as Version)}>
        {versions.map((version) => (
          <option key={version} value={version}>
            {version === current ? `${version} (current)` : version}
          </option>
        ))}
      </select>
      <p role="status">
        {status === "loading" && `Loading release ${asked}\u2026`}
        {status === "failed" && `Release ${asked} could not be loaded. This is release ${shown}.`}
        {status === "ready" &&
          shown !== current &&
          `You are looking at release ${shown}. The simulation uses release ${current}.`}
      </p>
    </div>
  );
}
