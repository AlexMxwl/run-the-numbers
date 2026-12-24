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
import { Fragment, type ReactNode, useMemo } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import type { LayoutContext } from "#src/Layout.tsx";
import { useHashTarget } from "./use-hash-target.ts";
import { Glossed, acronymsIn } from "../Glossed.tsx";
import { Choice } from "../inputs/Choice.tsx";
import {
  ChangeBadge,
  ChangeFilter,
  ChangeSummary,
  ComparePicker,
  DetailsChanged,
  PreviousValue,
  Removed,
} from "./ChangeMarks.tsx";
import { PageOutline } from "./PageOutline.tsx";
import { ReleasePicker } from "./ReleasePicker.tsx";
import { ValueCell } from "./ValueCell.tsx";
import { areaAnchor, outline } from "./outline.ts";
import { type Mark, changeClass, hasChanged, releaseChanges } from "./release-changes.ts";
import { inSections, sectionAnchor } from "./sections.ts";
import { usePageTitle } from "../use-page-title.ts";
import {
  type EarlierRelease,
  useEarlierRelease,
  usePublishedVersions,
  useRelease,
} from "./use-release.ts";
import {
  BASIS_DESCRIPTIONS,
  BASIS_NAMES,
  type Index,
  assumptionAnchor,
  assumptionNumbers,
  sourceNumbers,
  assumptionsByArea,
  basisCounts,
  ieeeReference,
  groupsWithBasis,
  indexDataset,
  keyAnchor,
  nameOf,
  sharedPlace,
  sourcesInCitationOrder,
  sourceAnchor,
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
 * dataset can be chosen instead of the current one, to see what it said, and
 * the one shown can be compared with one before it, to mark what changed.
 */
export function SourcesPage({ current, releases }: SourcesPageProps) {
  usePageTitle("Data Sources and Assumptions");

  const [params, setParam] = usePageParams();
  const currentVersion = current.release.version;
  const askedVersion = params.get("release");
  const version = isVersion(askedVersion) ? askedVersion : currentVersion;
  const setVersion = (next: Version) =>
    setParam("release", next === currentVersion ? undefined : next);
  const { dataset, status } = useRelease(current, version, releases);
  const published = usePublishedVersions(releases);
  const simulated = useOutletContext<LayoutContext | null>()?.simulated ?? currentVersion;
  const askedCompared = params.get("compare");
  const compared =
    askedCompared === "previous" || isVersion(askedCompared) ? askedCompared : undefined;
  const earlier = useEarlierRelease(dataset.release.version, compared, releases);

  return (
    <ReleaseContents
      dataset={dataset}
      earlier={earlier}
      picker={
        <ReleasePicker
          current={currentVersion}
          simulated={simulated}
          asked={version}
          shown={dataset.release.version}
          status={status}
          published={published}
          onChange={setVersion}
        />
      }
      comparePicker={
        <ComparePicker
          version={dataset.release.version}
          compared={compared}
          published={published}
          onChange={(next) => setParam("compare", next)}
        />
      }
    />
  );
}

/**
 * The page's address: what it shows is kept there, so it can be linked to.
 * That is the release, the basis, the earlier release to compare with, if
 * any, and then whether to show only what changed, and changes to details.
 */
function usePageParams() {
  const [params, setParams] = useSearchParams();
  const setParam = (name: string, value: string | undefined) =>
    setParams(
      () => {
        // From the address itself: the router's copy waits for the page to be drawn again, so a
        // second change made before that would undo the first.
        const after = new URLSearchParams(window.location.search);
        if (value === undefined) after.delete(name);
        else after.set(name, value);
        return after;
      },
      { replace: true, preventScrollReset: true },
    );
  return [params, setParam] as const;
}

interface ReleaseContentsProps {
  /** The release to show. */
  readonly dataset: Dataset;
  /** The one it is compared with, to mark what has changed since. */
  readonly earlier: EarlierRelease;
  /** The list to choose another release from. */
  readonly picker: ReactNode;
  /** Whether to compare it with an earlier one, and which. */
  readonly comparePicker: ReactNode;
}

/** The page for one release: everything in it, and what changed since an earlier one, if asked for. */
export function ReleaseContents({ dataset, earlier, picker, comparePicker }: ReleaseContentsProps) {
  const [params, setParam] = usePageParams();
  const index = useMemo(() => indexDataset(dataset), [dataset]);
  const counts = useMemo(() => basisCounts(dataset), [dataset]);
  const total = valueCount(dataset);
  const places = useMemo(() => new Set([...index.keys.keys()].map(keyAnchor)), [index]);
  const otherPlaces = useMemo(
    () =>
      new Set([
        ...dataset.assumptions.map(({ id }) => assumptionAnchor(id)),
        ...Object.keys(dataset.sources).map(sourceAnchor),
      ]),
    [dataset],
  );

  const changes = useMemo(
    () => (earlier.status === "ready" ? releaseChanges(earlier.dataset, dataset) : undefined),
    [earlier, dataset],
  );
  const comparable = earlier.status === "ready" || earlier.status === "loading";
  // Until the earlier release arrives nothing is known to have changed, so nothing is shown.
  const onlyChanged = comparable && params.get("changes") === "only";
  const withDetails = params.get("details") === "shown";
  const isShown = (mark: Mark | undefined) => !onlyChanged || hasChanged(mark, withDetails);

  const asked = params.get("basis");
  const basis = isBasis(asked) ? asked : undefined;
  // Only older releases have estimates, so a basis is offered where the release has a value of it.
  const offered = BASES.filter((each) => counts[each] > 0 || each === basis);
  const setBasis = (next: BasisFilter) => setParam("basis", next === ALL ? undefined : next);
  const hiddenBy = (id: string): string[] => {
    // What the filter for changes hides is not known until the earlier release arrives.
    if (onlyChanged && changes === undefined) return [];
    const isValue = places.has(id);
    return [
      ...(isValue && basis !== undefined ? ["basis"] : []),
      ...((isValue || otherPlaces.has(id)) && onlyChanged ? ["changes"] : []),
    ];
  };
  const shown = useMemo(() => ({ dataset, earlier }), [dataset, earlier]);
  useHashTarget(shown, hiddenBy);
  // The groups with a value to show, under the home page's sections. With no basis chosen, a
  // group is there for a change of its own too.
  const sections = inSections(
    groupsWithBasis(dataset.groups, basis)
      .map(({ group, names }) => ({
        group,
        names: names.filter((name) => isShown(changes?.values.get(valueKey(group, name)))),
      }))
      .filter(
        ({ group, names }) =>
          names.length > 0 || (basis === undefined && isShown(changes?.groups.get(group.key))),
      ),
    ({ group }) => group,
  );
  // Sources numbered in the order the values cite them, all the values whatever is shown, so a
  // source keeps its number when the values are filtered.
  const sources = sourcesInCitationOrder(
    dataset.sources,
    inSections(dataset.groups, (group) => group).flatMap(({ items }) => items),
  );
  const areas = assumptionsByArea(dataset.assumptions);
  const numbers = assumptionNumbers(areas);
  // Numbered before they are filtered too.
  const shownAreas = areas
    .map(([area, assumptions]) => ({
      area,
      assumptions: assumptions.filter(({ id }) => isShown(changes?.assumptions.get(id))),
    }))
    .filter(({ assumptions }) => assumptions.length > 0);
  const sourceNumber = sourceNumbers(sources);
  const shownSources = sources.filter(([key]) => isShown(changes?.sources.get(key)));
  const nothing = changes
    ? `Nothing to show here has changed since release ${changes.since}.`
    : "Comparing with the earlier release\u2026";
  const headings = outline(
    sections.map(({ title, items }) => ({ title, items: items.map(({ group }) => group) })),
    shownAreas.map(({ area }) => area),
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
        {picker}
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
        <div className="change-controls">
          {comparePicker}
          {comparable && (
            <ChangeFilter
              since={changes?.since}
              onlyChanged={onlyChanged}
              withDetails={withDetails}
              onOnlyChanged={(only) => setParam("changes", only ? "only" : undefined)}
              onWithDetails={(show) => setParam("details", show ? "shown" : undefined)}
            />
          )}
          <ChangeSummary version={dataset.release.version} earlier={earlier} changes={changes} />
        </div>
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

            {onlyChanged && sections.length === 0 && <p className="note">{nothing}</p>}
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
                      <ChangeBadge mark={changes?.groups.get(group.key)} />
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
                    {withDetails && <DetailsChanged mark={changes?.groups.get(group.key)} />}
                    {names.length > 0 && (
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
                              const mark = changes?.values.get(key);
                              return (
                                <tr key={name} id={keyAnchor(key)} className={changeClass(mark)}>
                                  <th scope="row">
                                    <Glossed>{value.label}</Glossed>
                                    <ChangeBadge mark={mark} />
                                    <code className="value-key">{key}</code>
                                  </th>
                                  <td>
                                    <ValueCell
                                      view={viewValue(value.value, value.unit)}
                                      unit={value.unit}
                                    />
                                    {mark?.was && <PreviousValue value={mark.was} />}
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
                                    {withDetails && <DetailsChanged mark={mark} />}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                ))}
              </section>
            ))}
            <Removed
              id="removed-values"
              what="Values"
              since={changes?.since}
              items={changes?.removed.values.map((named) => ({
                key: named.key,
                content: (
                  <>
                    <Glossed>{nameOf(named)}</Glossed>
                    <code className="value-key">{named.key}</code>
                    <PreviousValue value={named.value} />
                  </>
                ),
              }))}
            />
          </section>

          <section id="assumptions" className="panel" aria-labelledby="assumptions-heading">
            <h2 id="assumptions-heading">Assumptions</h2>
            <p className="note">
              Simplifications the model makes on purpose, why, and what they are likely to do to the
              results.
            </p>
            {onlyChanged && shownAreas.length === 0 && <p className="note">{nothing}</p>}
            {shownAreas.map(({ area, assumptions }) => (
              <Fragment key={area}>
                <h3 id={areaAnchor(area)}>{area}</h3>
                <ol className="assumptions" start={numbers.get(assumptions[0]!.id)}>
                  {assumptions.map((assumption) => (
                    <li key={assumption.id} id={assumptionAnchor(assumption.id)}>
                      <p className="statement">
                        <span className="list-number">{numbers.get(assumption.id)}.</span>{" "}
                        <Glossed>{assumption.statement}</Glossed>
                        <ChangeBadge mark={changes?.assumptions.get(assumption.id)} />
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
                      {withDetails && (
                        <DetailsChanged mark={changes?.assumptions.get(assumption.id)} />
                      )}
                    </li>
                  ))}
                </ol>
              </Fragment>
            ))}
            <Removed
              id="removed-assumptions"
              what="Assumptions"
              since={changes?.since}
              items={changes?.removed.assumptions.map(({ id, statement }) => ({
                key: id,
                content: <Glossed>{statement}</Glossed>,
              }))}
            />
          </section>

          <section id="sources" className="panel" aria-labelledby="sources-heading">
            <h2 id="sources-heading">Sources</h2>
            {onlyChanged && shownSources.length === 0 && <p className="note">{nothing}</p>}
            <ol className="sources">
              {shownSources.map(([key, source]) => {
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
                      <ChangeBadge mark={changes?.sources.get(key)} />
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
                    {withDetails && <DetailsChanged mark={changes?.sources.get(key)} />}
                  </li>
                );
              })}
            </ol>
            <Removed
              id="removed-sources"
              what="Sources"
              since={changes?.since}
              items={changes?.removed.sources.map(([key, source]) => ({
                key,
                content: <Reference source={source} />,
              }))}
            />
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
