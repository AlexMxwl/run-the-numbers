import {
  type Assumption,
  type Basis,
  BASES,
  type Citation,
  type Dataset,
  type Source,
  type Version,
  isVersion,
  noteParts,
  sourcesInNote,
  valueKey,
} from "@rtn/data";
import type { ReleaseArchive } from "@rtn/api";
import { Fragment, useMemo } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import type { LayoutContext } from "#src/Layout.tsx";
import { useHashTarget } from "./use-hash-target.ts";
import { Glossed, acronymsIn } from "../Glossed.tsx";
import { Choice } from "../inputs/Choice.tsx";
import { PageOutline } from "./PageOutline.tsx";
import { ReleasePicker } from "./ReleasePicker.tsx";
import { areaAnchor, outline } from "./outline.ts";
import { inSections, sectionAnchor } from "./sections.ts";
import { usePageTitle } from "../use-page-title.ts";
import { usePublishedVersions, useRelease } from "./use-release.ts";
import {
  BASIS_DESCRIPTIONS,
  BASIS_NAMES,
  type Index,
  type ValueView,
  assumptionAnchor,
  assumptionNumbers,
  sourceNumbers,
  assumptionsByArea,
  basisCounts,
  ieeeReference,
  formatAmount,
  formatNumber,
  groupsWithBasis,
  indexDataset,
  keyAnchor,
  nameOf,
  sharedPlace,
  sourcesInCitationOrder,
  sourceAnchor,
  unitAfter,
  valueCount,
  viewValue,
} from "./sources.ts";

interface SourcesPageProps {
  /** The release that ships with the app, shown unless another is chosen. */
  readonly current: Dataset;
  readonly releases: ReleaseArchive;
}

const ALL = "all";
type BasisFilter = Basis | typeof ALL;

const isBasis = (value: string | null): value is Basis =>
  value !== null && (BASES as readonly string[]).includes(value);

/**
 * Every value the simulation starts from, how it was arrived at and where it
 * comes from, then the simplifications the model makes and the sources
 * themselves. Each links to the others, both ways. An earlier release of the
 * dataset can be chosen instead of the current one, to see what it said.
 */
export function SourcesPage({ current, releases }: SourcesPageProps) {
  usePageTitle("Data Sources and Assumptions");

  // The release and the basis shown are kept in the address, so what is shown can be linked to.
  const [params, setParams] = useSearchParams();
  const setParam = (name: string, value: string | undefined) =>
    setParams(
      (before) => {
        const after = new URLSearchParams(before);
        if (value === undefined) after.delete(name);
        else after.set(name, value);
        return after;
      },
      { replace: true, preventScrollReset: true },
    );

  const currentVersion = current.release.version;
  const askedVersion = params.get("release");
  const version = isVersion(askedVersion) ? askedVersion : currentVersion;
  const setVersion = (next: Version) =>
    setParam("release", next === currentVersion ? undefined : next);
  const { dataset, status } = useRelease(current, version, releases);
  const published = usePublishedVersions(releases);
  const simulated = useOutletContext<LayoutContext | null>()?.simulated ?? currentVersion;

  const index = useMemo(() => indexDataset(dataset), [dataset]);
  const counts = useMemo(() => basisCounts(dataset), [dataset]);
  const total = valueCount(dataset);
  const places = useMemo(() => new Set([...index.keys.keys()].map(keyAnchor)), [index]);

  const asked = params.get("basis");
  const basis = isBasis(asked) ? asked : undefined;
  // Only older releases have estimates, so a basis is offered where the release has a value of it.
  const offered = BASES.filter((each) => counts[each] > 0 || each === basis);
  const setBasis = (next: BasisFilter) => setParam("basis", next === ALL ? undefined : next);
  useHashTarget(dataset, (id) => basis !== undefined && places.has(id), "basis");
  // The groups with a value to show, under the home page's sections.
  const sections = inSections(groupsWithBasis(dataset.groups, basis), ({ group }) => group);
  // Sources numbered in the order the values cite them, all the values whatever is shown, so a
  // source keeps its number when the values are filtered.
  const sources = sourcesInCitationOrder(
    dataset.sources,
    inSections(dataset.groups, (group) => group).flatMap(({ items }) => items),
  );
  const areas = assumptionsByArea(dataset.assumptions);
  const numbers = assumptionNumbers(areas);
  const sourceNumber = sourceNumbers(sources);
  const headings = outline(
    sections.map(({ title, items }) => ({ title, items: items.map(({ group }) => group) })),
    areas.map(([area]) => area),
    { values: total, assumptions: dataset.assumptions.length, sources: sources.length },
  );
  return (
    <main className="sources-page">
      <header className="docs-header">
        <h1>Data Sources and Assumptions</h1>
        <p className="lead">
          Every value the simulation starts from, how it was arrived at, and where it comes from.
          The settings on the home page start from these values, and you can change most of them
          there. After the values come the simplifications the model makes on purpose, and the
          publications the values are taken from.
        </p>
        <ReleasePicker
          current={currentVersion}
          simulated={simulated}
          asked={version}
          shown={dataset.release.version}
          status={status}
          published={published}
          onChange={setVersion}
        />
        <p className="note">
          Release {dataset.release.version} is for Great Britain (
          <Glossed>{dataset.scope.region}</Glossed>).{" "}
          <a
            href={`${import.meta.env.BASE_URL}data/v${dataset.release.version}.json`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Glossed>View it as JSON</Glossed>
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          .
        </p>
      </header>

      {/* The outline and the page's sections side by side, below the full-width introduction. */}
      <div className="docs-layout">
        <PageOutline headings={headings} />
        <div className="docs-content">
          <section id="values" className="panel" aria-labelledby="values-heading">
            <h2 id="values-heading">Default Values</h2>
            <div className="basis-filter">
              <Choice<BasisFilter>
                label="Show values that are"
                options={[
                  { value: ALL, label: `Any (${total})` },
                  ...offered.map((each) => ({
                    value: each,
                    label: `${BASIS_NAMES[each]} (${counts[each]})`,
                  })),
                ]}
                value={basis ?? ALL}
                onChange={setBasis}
              />
              <dl className="basis-key">
                {(basis === undefined ? offered : [basis]).map((each) => (
                  <div key={each}>
                    <dt>
                      <BasisBadge basis={each} />
                    </dt>
                    <dd>{BASIS_DESCRIPTIONS[each]}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {sections.map((section) => (
              <section
                key={section.title}
                id={sectionAnchor(section.title)}
                className="values-section"
                aria-labelledby={`${sectionAnchor(section.title)}-heading`}
              >
                <h3 id={`${sectionAnchor(section.title)}-heading`}>{section.title}</h3>
                {section.items.map(({ group, names }) => (
                  <section
                    key={group.key}
                    id={keyAnchor(group.key)}
                    className="source-group"
                    aria-labelledby={`${keyAnchor(group.key)}-heading`}
                  >
                    <h4 id={`${keyAnchor(group.key)}-heading`}>
                      <Glossed>{group.title}</Glossed>
                    </h4>
                    <p className="used-for">
                      <Glossed>{group.usedFor}</Glossed>
                    </p>
                    {(group.note || group.sources) && (
                      <p className="note">
                        <CitedNote
                          note={group.note}
                          citations={group.sources}
                          dataset={dataset}
                          numbers={sourceNumber}
                        />
                      </p>
                    )}
                    <AssumptionLinks
                      assumptions={index.assumptions.get(group.key)}
                      numbers={numbers}
                    />
                    <div className="table-scroll">
                      <table className="values-table">
                        <thead>
                          <tr>
                            <th scope="col">Value</th>
                            <th scope="col">Default</th>
                            <th scope="col">Basis</th>
                            <th scope="col">Notes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {names.map((name) => {
                            const value = group.values[name]!;
                            const key = valueKey(group, name);
                            return (
                              <tr key={name} id={keyAnchor(key)}>
                                <th scope="row">
                                  <Glossed>{value.label}</Glossed>
                                  <code className="value-key">{key}</code>
                                </th>
                                <td>
                                  <ValueCell
                                    view={viewValue(value.value, value.unit)}
                                    unit={value.unit}
                                  />
                                </td>
                                <td>
                                  <BasisBadge basis={value.basis} />
                                </td>
                                <td>
                                  {(value.note || value.sources) && (
                                    <p>
                                      <CitedNote
                                        note={value.note}
                                        citations={value.sources}
                                        dataset={dataset}
                                        numbers={sourceNumber}
                                      />
                                    </p>
                                  )}
                                  <AssumptionLinks
                                    assumptions={index.assumptions.get(key)}
                                    numbers={numbers}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ))}
              </section>
            ))}
          </section>

          <section id="assumptions" className="panel" aria-labelledby="assumptions-heading">
            <h2 id="assumptions-heading">Assumptions</h2>
            <p className="note">
              Simplifications the model makes on purpose, why, and what they are likely to do to the
              results.
            </p>
            {areas.map(([area, assumptions]) => (
              <Fragment key={area}>
                <h3 id={areaAnchor(area)}>{area}</h3>
                <ol className="assumptions" start={numbers.get(assumptions[0]!.id)}>
                  {assumptions.map((assumption) => (
                    <li key={assumption.id} id={assumptionAnchor(assumption.id)}>
                      <p className="statement">
                        <span className="list-number">{numbers.get(assumption.id)}.</span>{" "}
                        <Glossed>{assumption.statement}</Glossed>
                      </p>
                      <dl>
                        {assumption.why && (
                          <div>
                            <dt>Why</dt>
                            <dd>
                              <Glossed>{assumption.why}</Glossed>
                            </dd>
                          </div>
                        )}
                        {assumption.effect && (
                          <div>
                            <dt>Effect</dt>
                            <dd>
                              <Glossed>{assumption.effect}</Glossed>
                            </dd>
                          </div>
                        )}
                        {assumption.appliesTo && (
                          <div>
                            <dt>Applies to</dt>
                            <dd>
                              <KeyLinks keys={assumption.appliesTo} index={index} />
                            </dd>
                          </div>
                        )}
                      </dl>
                    </li>
                  ))}
                </ol>
              </Fragment>
            ))}
          </section>

          <section id="sources" className="panel" aria-labelledby="sources-heading">
            <h2 id="sources-heading">Sources</h2>
            <ol className="sources">
              {sources.map(([key, source]) => {
                const uses = index.uses.get(key) ?? [];
                // The place cited goes in the reference, or after each use where they differ.
                const place = sharedPlace(uses);
                const placeOfUse = new Map(
                  uses.map(({ group, name, citation }) => [
                    name === undefined ? group.key : valueKey(group, name),
                    place === undefined ? citation.locator : undefined,
                  ]),
                );
                return (
                  <li key={key} id={sourceAnchor(key)}>
                    <p className="reference">
                      <span className="list-number">[{sourceNumber.get(key)}]</span>{" "}
                      <Reference source={source} place={place} />
                    </p>
                    {uses.length > 0 && (
                      <p className="note used-for-links">
                        Used for{" "}
                        <KeyLinks
                          keys={[...placeOfUse.keys()]}
                          index={index}
                          placeOf={(used) => placeOfUse.get(used)}
                        />
                        .
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </main>
  );
}

/** A source as an IEEE reference, its address linked to open in a new tab. */
function Reference({ source, place }: { readonly source: Source; readonly place?: string }) {
  const { text, url } = ieeeReference(source, place);
  return (
    <>
      <Glossed>{text}</Glossed>
      {url && (
        <>
          {" "}
          [Online]. Available:{" "}
          <a href={url} target="_blank" rel="noopener noreferrer">
            {url}
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </>
      )}
    </>
  );
}

function BasisBadge({ basis }: { readonly basis: Basis }) {
  return <span className={`basis basis-${basis}`}>{BASIS_NAMES[basis]}</span>;
}

function ValueCell({ view, unit }: { readonly view: ValueView; readonly unit?: string }) {
  const after = unitAfter(unit);
  const unitText = after && (
    <span className="unit">
      {" "}
      <Glossed>{after}</Glossed>
    </span>
  );
  switch (view.kind) {
    case "text":
      return (
        <span className="value">
          {view.text}
          {unitText}
        </span>
      );
    case "series":
      return (
        <details className="series">
          <summary>
            <Sparkline values={view.values} />
            <span>
              {view.values.length} values, {formatAmount(view.range[0], unit)} to{" "}
              {formatAmount(view.range[1], unit)}
              {unitText}
            </span>
          </summary>
          <p className="series-values">
            {view.values.map((value) => formatAmount(value, unit)).join(", ")}
          </p>
        </details>
      );
    case "bands":
      return (
        <table className="bands">
          <caption className="visually-hidden">Rates from each time of day{unitText}</caption>
          <tbody>
            {view.bands.map((band) => (
              <tr key={band.start}>
                <th scope="row">From {band.start}</th>
                <td className="number">
                  {formatNumber(band.pencePerKWh)}
                  {unitText}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
  }
}

const SPARK_WIDTH = 96;
const SPARK_HEIGHT = 24;

/** A series' shape at a glance; the numbers themselves are in the list it opens. */
function Sparkline({ values }: { readonly values: readonly number[] }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values
    .map((value, i) => {
      const x = (i / Math.max(1, values.length - 1)) * SPARK_WIDTH;
      const y = SPARK_HEIGHT - 2 - ((value - min) / span) * (SPARK_HEIGHT - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      className="sparkline"
      width={SPARK_WIDTH}
      height={SPARK_HEIGHT}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
      aria-hidden="true"
    >
      <polyline points={points} />
    </svg>
  );
}

/**
 * A note with its citations in IEEE style where it marks them, "… for
 * 4.5 kWp [2], scaled …", each linked to its reference, which says where in
 * the source to look. Any it does not
 * mark follow at its end. Its links to other values go to their places on the page.
 */
function CitedNote({
  note = "",
  citations = [],
  dataset,
  numbers,
}: {
  readonly note?: string;
  readonly citations?: readonly Citation[];
  readonly dataset: Dataset;
  readonly numbers: ReadonlyMap<string, number>;
}) {
  const cite = (citation: Citation) => (
    <a href={`#${sourceAnchor(citation.source)}`} title={dataset.sources[citation.source]?.title}>
      [{numbers.get(citation.source)}]
    </a>
  );
  const marked = new Set(sourcesInNote(note));
  const unmarked = citations.filter((citation) => !marked.has(citation.source));
  const parts = noteParts(note);
  /** The acronyms in the note before one of its parts: only the first use of each is marked. */
  const markedBefore = (index: number) =>
    acronymsIn(
      parts
        .slice(0, index)
        .map((part) => ("text" in part ? part.text : "link" in part ? part.link : ""))
        .join(" "),
    );
  return (
    <>
      {parts.map((part, i) => {
        if ("text" in part)
          return (
            <Glossed key={i} marked={markedBefore(i)}>
              {part.text}
            </Glossed>
          );
        if ("link" in part)
          return (
            <a key={i} className="value-link" href={`#${keyAnchor(part.key)}`}>
              <Glossed marked={markedBefore(i)}>{part.link}</Glossed>
            </a>
          );
        const citation = citations.find(({ source }) => source === part.source);
        return citation && <Fragment key={i}>{cite(citation)}</Fragment>;
      })}
      {unmarked.map((citation, i) => (
        <Fragment key={citation.source}>
          {i > 0 ? ", " : note && " "}
          {cite(citation)}
        </Fragment>
      ))}
    </>
  );
}

/**
 * The assumptions that apply most to a group or value: one in the line, or two
 * or more as a list, in the order of their numbers.
 */
function AssumptionLinks({
  assumptions,
  numbers,
}: {
  readonly assumptions?: readonly Assumption[];
  readonly numbers: ReadonlyMap<string, number>;
}) {
  if (!assumptions || assumptions.length === 0) return null;
  const numberOf = (assumption: Assumption) => numbers.get(assumption.id) ?? 0;
  const link = (assumption: Assumption) => (
    <a href={`#${assumptionAnchor(assumption.id)}`}>
      <Glossed>{assumption.statement}</Glossed>
    </a>
  );
  if (assumptions.length === 1) {
    const [only] = assumptions as [Assumption];
    return (
      <p className="note assumption-links">
        Assumption {numberOf(only)}: {link(only)}
      </p>
    );
  }
  const inOrder = [...assumptions].sort((a, b) => numberOf(a) - numberOf(b));
  return (
    <div className="note assumption-links">
      <p>Assumptions:</p>
      <ol>
        {inOrder.map((assumption) => (
          <li key={assumption.id}>
            <span className="list-number">{numberOf(assumption)}.</span> {link(assumption)}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Links to groups and values by key, each once, named by title and label, with any place given for it after it. */
function KeyLinks({
  keys,
  index,
  placeOf,
}: {
  readonly keys: readonly string[];
  readonly index: Index;
  readonly placeOf?: (key: string) => string | undefined;
}) {
  const unique = [...new Set(keys)];
  return (
    <>
      {unique.map((key, i) => {
        const named = index.keys.get(key);
        const place = placeOf?.(key);
        return (
          <Fragment key={key}>
            {i > 0 && ", "}
            {named ? (
              <a href={`#${keyAnchor(key)}`}>
                <Glossed>{nameOf(named)}</Glossed>
              </a>
            ) : (
              <code>{key}</code>
            )}
            {place && (
              <>
                {" "}
                (<Glossed>{place}</Glossed>)
              </>
            )}
          </Fragment>
        );
      })}
    </>
  );
}
