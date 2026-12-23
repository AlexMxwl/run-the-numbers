import {
  type Assumption,
  type Basis,
  BASES,
  type Citation,
  type Dataset,
  type Source,
  valueKey,
} from "@rtn/data";
import { Fragment, useMemo } from "react";
import { useSearchParams } from "react-router";
import { Subscripted } from "../Subscripted.tsx";
import { Choice } from "../inputs/Choice.tsx";
import { PageOutline } from "./PageOutline.tsx";
import { areaAnchor, outline } from "./outline.ts";
import { inSections, sectionAnchor } from "./sections.ts";
import { usePageTitle } from "../use-page-title.ts";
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
  ieeeCitations,
  ieeeReference,
  formatAmount,
  formatNumber,
  isCurrency,
  groupsWithBasis,
  indexDataset,
  keyAnchor,
  nameOf,
  sourcesInCitationOrder,
  sourceAnchor,
  valueCount,
  viewValue,
} from "./sources.ts";

interface SourcesPageProps {
  readonly dataset: Dataset;
}

const ALL = "all";
type BasisFilter = Basis | typeof ALL;

const isBasis = (value: string | null): value is Basis =>
  value !== null && (BASES as readonly string[]).includes(value);

/**
 * Every value the simulation starts from, how it was arrived at and where it
 * comes from, then the simplifications the model makes and the sources
 * themselves. Each links to the others, both ways.
 */
export function SourcesPage({ dataset }: SourcesPageProps) {
  usePageTitle("Data Sources and Assumptions");
  const index = useMemo(() => indexDataset(dataset), [dataset]);
  const counts = useMemo(() => basisCounts(dataset), [dataset]);
  const total = valueCount(dataset);

  // The basis shown is kept in the address, so a filtered list can be linked to.
  const [params, setParams] = useSearchParams();
  const asked = params.get("basis");
  const basis = isBasis(asked) ? asked : undefined;
  const setBasis = (next: BasisFilter) =>
    setParams(next === ALL ? {} : { basis: next }, { replace: true, preventScrollReset: true });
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
  const { version } = dataset.release;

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
        <p className="note">
          Dataset release {version}, for Great Britain ({dataset.scope.region}).{" "}
          <a
            href={`${import.meta.env.BASE_URL}data/v${version}.json`}
            target="_blank"
            rel="noopener noreferrer"
          >
            View it as JSON<span className="visually-hidden"> (opens in a new tab)</span>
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
                  ...BASES.map((each) => ({
                    value: each,
                    label: `${BASIS_NAMES[each]} (${counts[each]})`,
                  })),
                ]}
                value={basis ?? ALL}
                onChange={setBasis}
              />
              <dl className="basis-key">
                {(basis === undefined ? BASES : [basis]).map((each) => (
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
                      <Subscripted text={group.title} />
                    </h4>
                    <p className="used-for">
                      <Subscripted text={group.usedFor} />
                    </p>
                    {(group.note || group.sources) && (
                      <p className="note">
                        <NoteFrom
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
                                  <Subscripted text={value.label} />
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
                                      <NoteFrom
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
                        <Subscripted text={assumption.statement} />
                      </p>
                      <dl>
                        {assumption.why && (
                          <div>
                            <dt>Why</dt>
                            <dd>
                              <Subscripted text={assumption.why} />
                            </dd>
                          </div>
                        )}
                        {assumption.effect && (
                          <div>
                            <dt>Effect</dt>
                            <dd>
                              <Subscripted text={assumption.effect} />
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
                return (
                  <li key={key} id={sourceAnchor(key)}>
                    <p className="reference">
                      <span className="list-number">[{sourceNumber.get(key)}]</span>{" "}
                      <Reference source={source} />
                    </p>
                    {uses.length > 0 && (
                      <p className="note used-for-links">
                        Used for{" "}
                        <KeyLinks
                          keys={uses.map(({ group, name }) =>
                            name === undefined ? group.key : valueKey(group, name),
                          )}
                          index={index}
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
function Reference({ source }: { readonly source: Source }) {
  const { text, url } = ieeeReference(source);
  return (
    <>
      <Subscripted text={text} />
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
  // A currency symbol goes before the number instead, as part of it.
  const currency = isCurrency(unit);
  const unitText = unit && !currency && (
    <span className="unit">
      {" "}
      <Subscripted text={unit} />
    </span>
  );
  switch (view.kind) {
    case "text":
      return (
        <span className="value">
          {currency && unit}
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
              {view.values.length} values, {formatAmount(view.min, unit)} to{" "}
              {formatAmount(view.max, unit)}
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

/** A note with the citations it rests on at its end, in the same paragraph: "… the cap. From [28]." */
function NoteFrom({
  note,
  citations,
  dataset,
  numbers,
}: {
  readonly note?: string;
  readonly citations?: readonly Citation[];
  readonly dataset: Dataset;
  readonly numbers: ReadonlyMap<string, number>;
}) {
  return (
    <>
      {note && <Subscripted text={note} />}
      {note && citations && " "}
      {citations && (
        <>
          From <Citations citations={citations} dataset={dataset} numbers={numbers} />.
        </>
      )}
    </>
  );
}

/** Citations in IEEE style: "[5]" or "[2]–[4]", each linked to its reference, any detail after. */
function Citations({
  citations,
  dataset,
  numbers,
}: {
  readonly citations: readonly Citation[];
  readonly dataset: Dataset;
  readonly numbers: ReadonlyMap<string, number>;
}) {
  const link = (source: string, text: string) => (
    <a href={`#${sourceAnchor(source)}`} title={dataset.sources[source]?.title}>
      <Subscripted text={text} />
    </a>
  );
  return (
    <>
      {ieeeCitations(citations, numbers).map((mark, i) => {
        const [first, last] = mark.sources as [string, string?];
        return (
          <Fragment key={`${mark.text}-${i}`}>
            {i > 0 && ", "}
            {last === undefined ? (
              link(first, mark.text)
            ) : (
              <>
                {link(first, `[${numbers.get(first)}]`)}–{link(last, `[${numbers.get(last)}]`)}
              </>
            )}
            {(mark.locator || mark.figure) && (
              <>
                {" "}
                (
                <Subscripted
                  text={[mark.locator, mark.figure && `gives ${mark.figure}`]
                    .filter(Boolean)
                    .join(", ")}
                />
                )
              </>
            )}
          </Fragment>
        );
      })}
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
      <Subscripted text={assumption.statement} />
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

/** Links to groups and values by key, each once, named by title and label. */
function KeyLinks({ keys, index }: { readonly keys: readonly string[]; readonly index: Index }) {
  const unique = [...new Set(keys)];
  return (
    <>
      {unique.map((key, i) => {
        const named = index.keys.get(key);
        return (
          <Fragment key={key}>
            {i > 0 && ", "}
            {named ? (
              <a href={`#${keyAnchor(key)}`}>
                <Subscripted text={nameOf(named)} />
              </a>
            ) : (
              <code>{key}</code>
            )}
          </Fragment>
        );
      })}
    </>
  );
}
