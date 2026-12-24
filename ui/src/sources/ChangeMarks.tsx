/** How the sources page shows what changed in the release on it since an earlier one. */
import type { Value, Version } from "@rtn/data";
import { type ReactNode, useId } from "react";
import { Glossed } from "../Glossed.tsx";
import { Choice } from "../inputs/Choice.tsx";
import { ValueCell } from "./ValueCell.tsx";
import { type Mark, type ReleaseChanges, changeClass, tallyText } from "./release-changes.ts";
import { viewValue } from "./sources.ts";
import {
  type Compared,
  type EarlierRelease,
  comparedVersion,
  versionsBefore,
} from "./use-release.ts";

interface ComparePickerProps {
  /** The release on the page. */
  readonly version: Version;
  /** What it is compared with, or undefined while changes are not shown. */
  readonly compared: Compared | undefined;
  readonly published: readonly Version[];
  readonly onChange: (compared: Compared | undefined) => void;
}

/** Whether to show what changed, and a list of the earlier releases to compare with. */
export function ComparePicker({ version, compared, published, onChange }: ComparePickerProps) {
  const id = useId();
  const before = versionsBefore(version, published);
  const chosen = compared && comparedVersion(version, compared, published);
  // The one chosen is offered even before, or without, the list of those published.
  const offered = chosen && !before.includes(chosen) ? [chosen, ...before] : before;
  return (
    <div className="compare-picker">
      <label>
        <input
          type="checkbox"
          checked={compared !== undefined}
          onChange={(event) => onChange(event.target.checked ? "previous" : undefined)}
        />
        Show changes since previous version
      </label>
      {chosen && (
        <span>
          <label htmlFor={id}>Compare with</label>
          <select
            id={id}
            value={chosen}
            onChange={(event) => {
              const next = event.target.value as Version;
              // The one just before stays that when another release is shown.
              onChange(next === before[0] ? "previous" : next);
            }}
          >
            {offered.map((each) => (
              <option key={each}>{each}</option>
            ))}
          </select>
        </span>
      )}
    </div>
  );
}

interface ChangeSummaryProps {
  /** The release on the page. */
  readonly version: Version;
  readonly earlier: EarlierRelease;
  /** What changed since the earlier release, once it is known. */
  readonly changes: ReleaseChanges | undefined;
}

/** How much changed since the earlier release, or why that cannot be said. Empty while changes are not shown. */
export function ChangeSummary({ version, earlier, changes }: ChangeSummaryProps) {
  return (
    <div className="change-summary">
      {/* Always there, so that a screen reader hears it change. */}
      <p role="status" className={changes ? undefined : "unmarked"}>
        {earlier.status === "loading" && "Comparing with the earlier release\u2026"}
        {earlier.status === "none" &&
          `Release ${version} is the first, so there are no changes to show.`}
        {earlier.status === "failed" &&
          "The earlier release could not be loaded, so what has changed cannot be shown."}
        {changes &&
          `${valuesChanged(changes.tallies.values.changed)} since release ${changes.since}.`}
      </p>
      {changes && (
        <dl>
          <TallyRow name="Values" id="removed-values" tally={changes.tallies.values} />
          <TallyRow name="Groups of values" tally={changes.tallies.groups} />
          <TallyRow
            name="Assumptions"
            id="removed-assumptions"
            tally={changes.tallies.assumptions}
          />
          <TallyRow name="Sources" id="removed-sources" tally={changes.tallies.sources} />
        </dl>
      )}
    </div>
  );
}

const valuesChanged = (count: number) =>
  count === 0 ? "No values changed" : `${count} ${count === 1 ? "value" : "values"} changed`;

function TallyRow({
  name,
  id,
  tally,
}: {
  readonly name: string;
  /** The id of the list of those removed. */
  readonly id?: string;
  readonly tally: ReleaseChanges["tallies"]["values"];
}) {
  const text = tallyText(tally);
  if (text === undefined) return null;
  return (
    <>
      <dt>{name}</dt>
      <dd>
        {text}
        {id && tally.removed > 0 && (
          <>
            {" "}
            (<a href={`#${id}`}>see {name.toLowerCase()} removed</a>)
          </>
        )}
      </dd>
    </>
  );
}

interface ChangeFilterProps {
  /** The release compared with, once it is known. */
  readonly since: Version | undefined;
  readonly onlyChanged: boolean;
  readonly withDetails: boolean;
  readonly onOnlyChanged: (only: boolean) => void;
  readonly onWithDetails: (show: boolean) => void;
}

/** Whether to hide what has not changed, and whether changes to details count. */
export function ChangeFilter({
  since,
  onlyChanged,
  withDetails,
  onOnlyChanged,
  onWithDetails,
}: ChangeFilterProps) {
  return (
    <div className="change-filter">
      <Choice<"all" | "only">
        label="Show values, assumptions and sources"
        options={[
          { value: "all", label: "Everything" },
          { value: "only", label: `Changed since ${since ?? "the earlier release"}` },
        ]}
        value={onlyChanged ? "only" : "all"}
        onChange={(next) => onOnlyChanged(next === "only")}
      />
      <label>
        <input
          type="checkbox"
          checked={withDetails}
          onChange={(event) => onWithDetails(event.target.checked)}
        />
        Include changes to details, such as notes, basis and sources
      </label>
    </div>
  );
}

/** Says that an entry is new, or its figure changed. Nothing for a change to its details. */
export function ChangeBadge({ mark }: { readonly mark: Mark | undefined }) {
  const className = changeClass(mark);
  if (className === undefined) return null;
  return (
    <>
      {" "}
      <span className={`change-badge ${className}`}>{mark?.added ? "Added" : "Changed"}</span>
    </>
  );
}

/** What a value was in the earlier release: beside the new one, or to open if it is long. */
export function PreviousValue({ value }: { readonly value: Value }) {
  const view = viewValue(value.value, value.unit);
  if (view.kind === "text")
    return (
      <span className="previous-value">
        was <ValueCell view={view} unit={value.unit} />
      </span>
    );
  return (
    <details className="previous-value">
      <summary>Show what it was</summary>
      <ValueCell view={view} unit={value.unit} />
    </details>
  );
}

/** What changed about an entry besides its figure, which opens to what each part said before. */
export function DetailsChanged({ mark }: { readonly mark: Mark | undefined }) {
  if (!mark || mark.details.length === 0) return null;
  return (
    <details className="details-changed">
      <summary>Details changed: {mark.details.map(({ name }) => name).join(", ")}</summary>
      <dl>
        {mark.details.map(({ name, was }) => (
          <div key={name}>
            <dt>Previous {name}:</dt>{" "}
            <dd>
              <Glossed>{was ?? "none"}</Glossed>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

interface RemovedProps {
  readonly id: string;
  /** What they are, such as "Values". */
  readonly what: string;
  readonly since: Version | undefined;
  readonly items: readonly { readonly key: string; readonly content: ReactNode }[] | undefined;
}

/** What the earlier release had and this one does not, which has no place of its own on the page. */
export function Removed({ id, what, since, items = [] }: RemovedProps) {
  if (items.length === 0) return null;
  return (
    <section id={id} className="removed" aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`}>
        {what} Removed Since Release {since}
      </h3>
      <ul>
        {items.map(({ key, content }) => (
          <li key={key}>{content}</li>
        ))}
      </ul>
    </section>
  );
}
