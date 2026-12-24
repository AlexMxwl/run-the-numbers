import type { Version } from "@rtn/data";
import { useId } from "react";
import { releaseChoices } from "./release-choices.ts";
import type { ShownRelease } from "./use-release.ts";

interface ReleasePickerProps {
  /** The release that ships with the app. */
  readonly current: Version;
  /** The release the simulation uses: the current one, unless another was chosen on the home page. */
  readonly simulated: Version;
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
  simulated,
  asked,
  shown,
  status,
  published,
  onChange,
}: ReleasePickerProps) {
  const id = useId();
  return (
    <div className="release-picker">
      <label htmlFor={id}>Dataset release</label>
      <select id={id} value={asked} onChange={(event) => onChange(event.target.value as Version)}>
        {releaseChoices(current, asked, published).map(({ version, label }) => (
          <option key={version} value={version}>
            {label}
          </option>
        ))}
      </select>
      <p role="status">
        {status === "loading" && `Loading release ${asked}\u2026`}
        {status === "failed" && `Release ${asked} could not be loaded. This is release ${shown}.`}
        {status === "ready" &&
          shown !== simulated &&
          `You are looking at release ${shown}. The simulation uses release ${simulated}.`}
      </p>
    </div>
  );
}
