import { Glossed } from "#src/Glossed.tsx";
import type { SimulatedRelease } from "./use-simulated-release.ts";

type ReleaseNoticeProps = {
  readonly release: Pick<SimulatedRelease, "current" | "asked" | "version" | "status" | "filled">;
};

/** Says when the simulation is not on the current dataset release, and which values that release lacks. */
export function ReleaseNotice({ release }: ReleaseNoticeProps) {
  const { current, asked, version, status, filled } = release;
  return (
    <div className="release-notice">
      <p role="status">
        {status === "loading" && `Loading dataset release ${asked}\u2026`}
        {status === "failed" &&
          `Dataset release ${asked} could not be loaded. The simulation still uses release ${version}.`}
        {status === "ready" &&
          version !== current &&
          `The simulation uses dataset release ${version}, not the current ${current}.`}
      </p>
      {version !== current && filled.length > 0 && (
        <details>
          <summary>
            {filled.length === 1 ? "1 value is" : `${filled.length} values are`} not in release{" "}
            {version}, so {filled.length === 1 ? "it comes" : "they come"} from release {current}
          </summary>
          <ul>
            {filled.map(({ key, group, label }) => (
              <li key={key}>
                <Glossed>{`${group}: ${label}`}</Glossed>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
