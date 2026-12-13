import type { LifetimeCosts } from "@rtn/domain";
import { Fragment, type ReactNode, createContext, use, useState } from "react";
import { type ChartSet, Charts } from "#src/charts/Charts.tsx";
import {
  formatDecimal,
  formatPence,
  formatPercent,
  formatWhole,
  formatWholePounds,
} from "#src/format.ts";
import type { Inputs } from "#src/inputs/inputs.ts";
import { STRATEGY_NAMES, TARIFF_NAMES } from "#src/inputs/names.ts";
import { rankingKey } from "./permutations.ts";
import { recordDrawn, startStep } from "./render-cost.ts";
import {
  type Objective,
  type Parts,
  type RankedRow,
  type Sort,
  type SortDirection,
  type SortKey,
  bestPerDeviceSet,
  firstDirection,
  rebaseComparison,
  sortRows,
  isBaseline,
  weatherRange,
  withLifetimeCosts,
} from "./ranking.ts";
import type { Ranking } from "./use-ranking.ts";
import { Subscripted } from "#src/Subscripted.tsx";
import { useNarrow } from "#src/use-narrow.ts";

type Show = "all" | Objective;

interface Column {
  readonly key: SortKey;
  readonly label: string;
  readonly number?: boolean;
  readonly cell: (row: RankedRow) => string;
  /** What the cell shows, when it is more than the text from `cell`. */
  readonly render?: (row: RankedRow) => ReactNode;
  /** False for a column that only describes the row, so its heading does not sort. */
  readonly sortable?: boolean;
  /** For a saving: whether this row's value is a gain or a loss. */
  readonly tone?: (row: RankedRow) => number;
}

/**
 * Green above zero, red below. Savings are shown to the penny and the
 * kilogram, so anything that rounds to zero stays plain.
 */
function toneClass(value: number): string | undefined {
  if (value >= 0.5) return "gain";
  if (value <= -0.5) return "loss";
  return undefined;
}

const devicesOf = (row: RankedRow) => (isBaseline(row) ? "Baseline" : row.variant.deviceSet.label);
const tariffOf = (row: RankedRow) => TARIFF_NAMES[row.variant.tariff];
const strategyOf = (row: RankedRow) =>
  row.variant.strategy === null ? undefined : STRATEGY_NAMES[row.variant.strategy];

/** The devices, then the tariff and strategy named, since the two can share a name. */
function Setup({ row }: { readonly row: RankedRow }) {
  const strategy = strategyOf(row);
  return (
    <span className="setup">
      <span className="setup-devices">{devicesOf(row)}</span>
      <span className="setup-detail">Tariff: {tariffOf(row)}</span>
      {strategy !== undefined && <span className="setup-detail">Strategy: {strategy}</span>}
    </span>
  );
}

/** A year's figure for the home and for driving, then their total, so it is plain both count. */
/**
 * Whether figures are split into home and transport. Not when no EV was on
 * offer: driving is then left out altogether, so every figure is the home's.
 */
const SplitShown = createContext(true);

function SplitFigure({
  parts,
  total,
  format,
  unit,
}: {
  readonly parts: Parts;
  readonly total: number;
  readonly format: (value: number) => string;
  /** Shown once, on the total, so the column stays narrow enough to fit. */
  readonly unit?: string;
}) {
  const split = use(SplitShown);
  if (!split) {
    return (
      <span>
        {format(total)}
        {unit !== undefined && (
          <>
            {" "}
            <Subscripted text={unit} />
          </>
        )}
      </span>
    );
  }
  return (
    <span className="split">
      <span className="split-part">
        <span className="split-name">Home</span> {format(parts.home)}
      </span>
      <span className="split-part">
        <span className="split-name">Transport</span> <Subscripted text={format(parts.transport)} />
      </span>
      <span className="split-total">
        <span className="split-name">Total</span> {format(total)}
        {unit !== undefined && (
          <span className="split-unit">
            {" "}
            <Subscripted text={unit} />
          </span>
        )}
      </span>
    </span>
  );
}

/** Units go with the figures rather than the headings. */
const formatCarbon = (kg: number) => `${formatWhole(kg)} kgCO2e`;
const formatEnergy = (kWh: number) => `${formatWhole(kWh)} kWh`;

/** Rows shown before the list is opened up: the best ten, and the baseline wherever it ranks. */
const TOP_COUNT = 10;

/** The results are shown one priority at a time, each with its own columns. */
export type Priority = ChartSet;

const PRIORITIES: readonly { readonly value: Priority; readonly label: string }[] = [
  { value: "costs", label: "Costs" },
  { value: "emissions", label: "Emissions" },
  { value: "self-sufficiency", label: "Self-sufficiency" },
];

const SETUP_COLUMN: Column = {
  key: "deviceSet",
  label: "Setup",
  sortable: false,
  cell: (row) =>
    [devicesOf(row), tariffOf(row), strategyOf(row)]
      .filter((part) => part !== undefined)
      .join(", "),
  render: (row) => <Setup row={row} />,
};

/** "7.4 years", "Immediate", or why there is none, for a lifetime worked out from a yearly saving. */
function paybackOf(lifetime: LifetimeCosts, savingPence: number, periodYears: number): string {
  const years = lifetime.paybackYears;
  if (years === null) return savingPence > 0 ? `Over ${periodYears} years` : "Never";
  if (years === 0) return "Immediate";
  return `${formatDecimal(years)} years`;
}

function paybackText(row: RankedRow, periodYears: number): string {
  if (isBaseline(row) || row.lifetime === null) return "—";
  return paybackOf(row.lifetime, row.savingPence, periodYears);
}

/**
 * The best and worst of the years of weather, beneath the average year's
 * figure: "£980 to £1,320". Nothing with one year, or when the two are the same.
 */
function WeatherRange({ best, worst }: { readonly best: string; readonly worst: string }) {
  if (best === worst) return null;
  return (
    <span className="weather-range" title="The best and worst years of weather">
      {best} to {worst}
    </span>
  );
}

/** Running cost, cheapest year first. */
function CostRange({ row }: { readonly row: RankedRow }) {
  const range = weatherRange(row.yearlyCostPence);
  if (range === null) return null;
  return <WeatherRange best={formatPence(range.lowest)} worst={formatPence(range.highest)} />;
}

/** Payback had every year saved as much as the best year, then as little as the worst. */
function PaybackRange({
  row,
  periodYears,
}: {
  readonly row: RankedRow;
  readonly periodYears: number;
}) {
  const saving = weatherRange(row.yearlySavingPence);
  if (isBaseline(row) || row.lifetimeRange === null || saving === null) return null;
  const best = paybackOf(row.lifetimeRange.best, saving.highest, periodYears);
  const worst = paybackOf(row.lifetimeRange.worst, saving.lowest, periodYears);
  if (best === worst) return null;
  // "6.1 to 9.0 years" rather than "6.1 years to 9.0 years".
  const unit = " years";
  const shared = best.endsWith(unit) && worst.endsWith(unit) && !best.startsWith("Over");
  return (
    <WeatherRange
      best={shared ? best.slice(0, -unit.length) : best}
      worst={shared ? worst : worst.toLowerCase()}
    />
  );
}

/** The average year's figure, then the range over the years of weather beneath it. */
function WithRange({ figure, range }: { readonly figure: ReactNode; readonly range: ReactNode }) {
  return (
    <span className="with-range">
      {figure}
      {range}
    </span>
  );
}

function costColumns(periodYears: number): Column[] {
  return [
    {
      key: "upfrontPounds",
      label: "Upfront cost",
      number: true,
      cell: (row) => (row.lifetime === null ? "—" : formatWholePounds(row.lifetime.upfrontPounds)),
    },
    {
      key: "totalCostPence",
      label: "Running cost per year",
      number: true,
      cell: (row) => formatPence(row.totalCostPence),
      render: (row) => (
        <WithRange
          figure={
            <SplitFigure parts={row.costParts} total={row.totalCostPence} format={formatPence} />
          }
          range={<CostRange row={row} />}
        />
      ),
    },
    {
      key: "savingPence",
      label: "Saving per year",
      number: true,
      cell: (row) => formatPence(row.savingPence),
      render: (row) => (
        <SplitFigure parts={row.savingParts} total={row.savingPence} format={formatPence} />
      ),
      tone: (row) => row.savingPence,
    },
    {
      key: "paybackYears",
      label: "Payback",
      number: true,
      cell: (row) => paybackText(row, periodYears),
      render: (row) => (
        <WithRange
          figure={paybackText(row, periodYears)}
          range={<PaybackRange row={row} periodYears={periodYears} />}
        />
      ),
    },
    {
      key: "netSavingPounds",
      label: `Net saving over ${periodYears} years`,
      number: true,
      cell: (row) =>
        row.lifetime === null ? "—" : formatWholePounds(row.lifetime.netSavingPounds),
      tone: (row) => row.lifetime?.netSavingPounds ?? 0,
    },
  ];
}

const EMISSIONS_COLUMNS: readonly Column[] = [
  {
    key: "totalCarbonKg",
    label: "Carbon per year",
    number: true,
    cell: (row) => formatCarbon(row.totalCarbonKg),
    render: (row) => (
      <SplitFigure
        parts={row.carbonParts}
        total={row.totalCarbonKg}
        format={formatWhole}
        unit="kgCO2e"
      />
    ),
  },
  {
    key: "carbonSavedKg",
    label: "Carbon saved per year",
    number: true,
    cell: (row) => formatCarbon(row.carbonSavedKg),
    render: (row) => (
      <SplitFigure
        parts={row.carbonSavedParts}
        total={row.carbonSavedKg}
        format={formatWhole}
        unit="kgCO2e"
      />
    ),
    tone: (row) => row.carbonSavedKg,
  },
];

const SELF_SUFFICIENCY_COLUMNS: readonly Column[] = [
  {
    key: "selfSufficiency",
    label: "Self-sufficiency",
    number: true,
    cell: (row) => (row.selfSufficiency === null ? "—" : formatPercent(row.selfSufficiency)),
  },
  {
    key: "gridImportKWh",
    label: "Grid import",
    number: true,
    cell: (row) => formatEnergy(row.gridImportKWh),
    render: (row) => (
      <SplitFigure
        parts={row.gridImportParts}
        total={row.gridImportKWh}
        format={formatWhole}
        unit="kWh"
      />
    ),
  },
  {
    key: "gridExportKWh",
    label: "Grid export",
    number: true,
    cell: (row) => formatEnergy(row.gridExportKWh),
    render: (row) => (
      <SplitFigure
        parts={row.gridExportParts}
        total={row.gridExportKWh}
        format={formatWhole}
        unit="kWh"
      />
    ),
  },
  {
    key: "selfConsumedKWh",
    label: "Self-consumption",
    number: true,
    cell: (row) => formatEnergy(row.selfConsumedKWh),
    render: (row) => (
      <SplitFigure
        parts={row.selfConsumedParts}
        total={row.selfConsumedKWh}
        format={formatWhole}
        unit="kWh"
      />
    ),
  },
  {
    key: "consumptionKWh",
    label: "Total consumption",
    number: true,
    cell: (row) => formatEnergy(row.consumptionKWh),
    render: (row) => (
      <SplitFigure
        parts={row.consumptionParts}
        total={row.consumptionKWh}
        format={formatWhole}
        unit="kWh"
      />
    ),
  },
];

interface View {
  /** Every column after the setup. */
  readonly columns: readonly Column[];
  /** On a card, the figures shown before it opens, two to a line; the rest show once it opens. */
  readonly keyFigures: readonly SortKey[];
  /** How the rows are sorted when the tab is picked. */
  readonly sort: Sort;
  /** Says what the figures mean, under the tabs. */
  readonly note: string;
}

/** Says what the grey range beneath a running cost and payback is, when there is one. */
function rangeNote(weatherYears: number): string {
  return weatherYears > 1
    ? ` In grey beneath the running cost and payback: the best and worst of the ${weatherYears} years of weather, with payback as if every year were like that one.`
    : "";
}

function viewFor(
  priority: Priority,
  periodYears: number,
  transportShown: boolean,
  weatherYears = 1,
): View {
  switch (priority) {
    case "costs":
      return {
        columns: costColumns(periodYears),
        keyFigures: ["upfrontPounds", "savingPence", "paybackYears", "netSavingPounds"],
        sort: { key: "netSavingPounds", direction: "descending" },
        note: transportShown
          ? `Upfront cost is paid on day one: prices with VAT, less any grant, or an EV's deposit on finance. Payback is when the energy savings have covered that, after the boiler and petrol car the setup no longer needs. The net saving over ${periodYears} years also counts replacements, and credits the life left in each device at the end. Both are discounted to today's money.${rangeNote(weatherYears)}`
          : `Upfront cost is paid on day one: prices with VAT, less any grant. Payback is when the energy savings have covered that, after any boiler the setup no longer needs. The net saving over ${periodYears} years also counts replacements, and credits the life left in each device at the end. Both are discounted to today's money.${rangeNote(weatherYears)}`,
      };
    case "emissions":
      return {
        columns: EMISSIONS_COLUMNS,
        keyFigures: ["totalCarbonKg", "carbonSavedKg"],
        sort: { key: "totalCarbonKg", direction: "ascending" },
        note: transportShown
          ? "Carbon from electricity, gas and petrol, for the home and for driving."
          : "Carbon from electricity and gas. Driving is left out, as no EV is being considered.",
      };
    case "self-sufficiency":
      return {
        columns: SELF_SUFFICIENCY_COLUMNS,
        keyFigures: ["selfSufficiency", "gridImportKWh", "gridExportKWh", "selfConsumedKWh"],
        sort: { key: "selfSufficiency", direction: "descending" },
        note: transportShown
          ? "Electricity only. Self-consumption is the electricity used that the home's own solar supplied, directly or through the battery, rather than the grid; self-sufficiency is its share of all the electricity the home and EV use. Transport is the EV's share of imports and self-consumption, as for costs. The EV only charges, so none of the export is transport's."
          : "Electricity only. Self-consumption is the electricity used that the home's own solar supplied, directly or through the battery, rather than the grid; self-sufficiency is its share of all the electricity the home uses.",
      };
  }
}

/** The class for a cell: right-aligned if a number, green or red if a saving. */
function cellClass(column: Column, row: RankedRow): string | undefined {
  return (
    [
      column.number ? "number" : "",
      column.tone === undefined ? "" : (toneClass(column.tone(row)) ?? ""),
    ]
      .join(" ")
      .trim() || undefined
  );
}

const columnIn = (columns: readonly Column[], key: SortKey) =>
  key === "deviceSet" ? SETUP_COLUMN : columns.find((column) => column.key === key)!;

/** How each direction reads in the sort menu, which has no column headings to show it. */
function directionLabel(column: Column, direction: SortDirection): string {
  if (!column.number) return direction === "ascending" ? "A to Z" : "Z to A";
  return direction === "ascending" ? "lowest first" : "highest first";
}

/** A column's name in the sort menu: lower case, like the Show menu, with the 2 in CO₂ set small. */
function sortLabel(column: Column): string {
  return (column.label[0].toLowerCase() + column.label.slice(1)).replace("CO2", "CO₂");
}

// Only the figures: sorting cards by devices, tariff or strategy reads as no order at all.
const sortChoices = (columns: readonly Column[]): Sort[] =>
  columns
    .filter((column) => column.number)
    .flatMap((column) => {
      const first = firstDirection(column.key);
      const second: SortDirection = first === "ascending" ? "descending" : "ascending";
      return [first, second].map((direction) => ({ key: column.key, direction }));
    });

const sortValue = (sort: Sort) => `${sort.key} ${sort.direction}`;

interface RankingPanelProps {
  readonly ranking: Ranking;
  /** The settings as they are now, to say when the rows are out of date. */
  readonly inputs: Inputs;
}

/**
 * Every setup for the household, ranked in a table that sorts by any
 * column. A row opens to show that setup's charts; several can be open.
 */
export function RankingPanel({ ranking, inputs }: RankingPanelProps) {
  const { results, rankedKey, running, done, total, error, setSteps } = ranking;
  // Costs are worked out here, from the costs as they are now, so changing a price needs no new run.
  const rows = withLifetimeCosts(ranking.rows, inputs.costs);
  const periodYears = Math.max(1, Math.round(inputs.costs.periodYears));
  const [priority, setPriority] = useState<Priority>("costs");
  // Device sets with an EV are only run when it is on offer; without one, driving is left out.
  const transportShown = rows.some((row) => row.variant.deviceSet.devices.ev);
  const weatherYears = rows[0]?.yearlyCostPence.length ?? 1;
  const view = viewFor(priority, periodYears, transportShown, weatherYears);
  const columns = [SETUP_COLUMN, ...view.columns];
  const columnFor = (key: SortKey) => columnIn(view.columns, key);
  const moreFigures = view.columns
    .map((column) => column.key)
    .filter((key) => !view.keyFigures.includes(key));
  const choices = sortChoices(view.columns);
  /** The rows open to show their charts, with when each was opened. */
  const [open, setOpen] = useState<ReadonlyMap<string, number>>(new Map());
  const [sort, setSort] = useState<Sort>(viewFor("costs", periodYears, true).sort);
  const [show, setShow] = useState<Show>("all");
  const narrow = useNarrow();
  // A new ranking closes every row.
  const [shownResults, setShownResults] = useState(results);
  if (shownResults !== results) {
    setShownResults(results);
    setOpen(new Map());
  }

  const stale = rankedKey !== undefined && rankedKey !== rankingKey(inputs);
  const shown = sortRows(show === "all" ? rows : bestPerDeviceSet(rows, show), sort);
  const [showAll, setShowAll] = useState(false);
  // Each row with its rank in the full list. Folded, the top ten, then the baseline at its own rank.
  const ranked = shown.map((row, index) => ({ row, rank: index + 1 }));
  const folded = shown.length > TOP_COUNT + 1 && !showAll;
  const visible = folded
    ? [
        ...ranked.slice(0, TOP_COUNT),
        ...ranked.slice(TOP_COUNT).filter(({ row }) => isBaseline(row)),
      ]
    : ranked;
  const baselineRow = rows.find(isBaseline);
  const baselineResult =
    baselineRow === undefined ? undefined : results.get(baselineRow.variant.id);
  const baseline = baselineResult?.comparison?.system;

  /**
   * Open rows, timed as one step from `requestedAt`: the click's own time
   * stamp, so the time includes React's work as well as the browser's.
   */
  function openRows(ids: readonly string[], action: string, requestedAt: number) {
    const closed = ids.filter((id) => !open.has(id));
    if (closed.length === 0) return;
    setOpen(new Map([...open, ...closed.map((id) => [id, requestedAt] as const)]));
    setSteps((earlier) => [
      startStep(requestedAt, action, closed.length, open.size + closed.length),
      ...earlier,
    ]);
  }

  function toggle(row: RankedRow, rank: number, requestedAt: number) {
    if (open.has(row.variant.id)) {
      const rest = new Map(open);
      rest.delete(row.variant.id);
      setOpen(rest);
    } else {
      openRows([row.variant.id], `Opened rank ${rank}`, requestedAt);
    }
  }

  function drawn(requestedAt: number, drawnMs: number) {
    const pageElements = document.getElementsByTagName("*").length;
    setSteps((earlier) => recordDrawn(earlier, requestedAt, drawnMs, pageElements));
  }

  function chartsFor(row: RankedRow, requestedAt: number): ReactNode {
    const result = results.get(row.variant.id);
    if (result === undefined) return null;
    return (
      <Charts
        show={priority}
        accounts={result.accounts}
        home={result.comparison?.system}
        lifetime={
          isBaseline(row) || row.lifetime === null
            ? undefined
            : { costs: row.lifetime, periodYears }
        }
        comparison={
          // The baseline against itself would only show two equal bars.
          isBaseline(row)
            ? undefined
            : result.comparison === undefined || baseline === undefined
              ? result.comparison
              : rebaseComparison(result.comparison, baseline)
        }
        years={result.years}
        // The baseline's own spread is its only one; beside itself it would be drawn twice.
        baselineYears={isBaseline(row) ? undefined : baselineResult?.years}
        requestedAt={requestedAt}
        // Logged in the performance panel at the foot of the page instead.
        showTimings={false}
        onDrawn={(drawnMs) => drawn(requestedAt, drawnMs)}
      />
    );
  }

  function pick(next: Priority) {
    setPriority(next);
    const nextView = viewFor(next, periodYears, transportShown, weatherYears);
    // Keep the sort if the new tab has that column; otherwise sort by what matters there.
    if (!nextView.columns.some((column) => column.key === sort.key)) setSort(nextView.sort);
  }

  function sortBy(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "ascending" ? "descending" : "ascending" }
        : { key, direction: firstDirection(key) },
    );
  }

  return (
    <SplitShown value={transportShown}>
      <section className="output ranking" aria-label="Results">
        <h2>Results</h2>

        {running && (
          <p className="progress">
            <progress value={done} max={total} /> Running {done} of {total}…
          </p>
        )}
        {error !== undefined && (
          <p className="problem" role="alert">
            The runs failed: {error}
          </p>
        )}
        {stale && !running && (
          <p className="note" role="status">
            The settings have changed since these runs. Press Run to update them.
          </p>
        )}
        {rows.length === 0 && !running && <p className="empty">Press Run to view results.</p>}
        {rows.length > 0 && (
          <>
            <div className="result-tabs" role="tablist" aria-label="Priority">
              {PRIORITIES.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={priority === tab.value}
                  className={priority === tab.value ? "on" : undefined}
                  onClick={() => pick(tab.value)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <p className="note full-width">{view.note}</p>
            <div className="ranking-controls">
              <label>
                Show{" "}
                <select value={show} onChange={(event) => setShow(event.target.value as Show)}>
                  <option value="all">every setup</option>
                  <option value="cost">
                    the cheapest tariff and strategy for each set of devices
                  </option>
                  <option value="carbon">
                    the lowest-carbon tariff and strategy for each set of devices
                  </option>
                </select>
              </label>
              {narrow && (
                <label>
                  Sort by{" "}
                  <select
                    value={sortValue(sort)}
                    onChange={(event) =>
                      setSort(choices.find((choice) => sortValue(choice) === event.target.value)!)
                    }
                  >
                    {choices.map((choice) => {
                      const column = columnFor(choice.key);
                      return (
                        <option key={sortValue(choice)} value={sortValue(choice)}>
                          {sortLabel(column)}, {directionLabel(column, choice.direction)}
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}
              <button type="button" onClick={() => setOpen(new Map())} disabled={open.size === 0}>
                Hide all charts
              </button>
            </div>
            {narrow ? (
              <>
                <p className="note full-width">
                  Tap a setup to see its charts. Several can be open at once.
                </p>
                <ol className="result-cards">
                  {visible.map(({ row, rank }) => {
                    const requestedAt = open.get(row.variant.id);
                    const isOpen = requestedAt !== undefined;
                    const detailId = `charts-${row.variant.id}`;
                    return (
                      <li
                        key={row.variant.id}
                        className={[
                          "result-card",
                          isBaseline(row) ? "baseline" : "",
                          // Set apart from the top ten when the rows between are hidden.
                          folded && rank > TOP_COUNT ? "after-gap" : "",
                          isOpen ? "open" : "",
                        ]
                          .join(" ")
                          .trim()}
                      >
                        <div
                          className="card-summary"
                          onClick={(event) => toggle(row, rank, event.timeStamp)}
                        >
                          <button
                            type="button"
                            className="card-head"
                            aria-expanded={isOpen}
                            aria-controls={isOpen ? detailId : undefined}
                            // No handler of its own: the click reaches the card, which toggles.
                          >
                            <span className="card-rank">{rank}</span>
                            <span className="card-name">
                              <Setup row={row} />
                            </span>
                            <span aria-hidden="true" className="expand-icon">
                              ▶
                            </span>
                          </button>
                          <Figures row={row} keys={view.keyFigures} columnFor={columnFor} />
                        </div>
                        {isOpen && (
                          <div className="card-detail" id={detailId}>
                            <Figures row={row} keys={moreFigures} columnFor={columnFor} />
                            {chartsFor(row, requestedAt)}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            ) : (
              <>
                <p className="note full-width">
                  Click a column heading to sort by it, and again to reverse. Click a row, or its
                  triangle, to see that setup&apos;s charts. Several can be open at once.
                </p>
                <div className="table-scroll">
                  <table className="results ranking-table">
                    <thead>
                      <tr>
                        <th scope="col">
                          <span className="visually-hidden">Charts</span>
                        </th>
                        <th scope="col" className="number">
                          Rank
                        </th>
                        {columns.map((column) => {
                          const active = sort.key === column.key;
                          if (column.sortable === false) {
                            return (
                              <th key={column.key} scope="col">
                                {column.label}
                              </th>
                            );
                          }
                          return (
                            <th
                              key={column.key}
                              scope="col"
                              className={column.number ? "number" : undefined}
                              aria-sort={active ? sort.direction : "none"}
                            >
                              <button
                                type="button"
                                className="sort"
                                onClick={() => sortBy(column.key)}
                              >
                                <Subscripted text={column.label} />
                                <span aria-hidden="true" className="sort-mark">
                                  {active
                                    ? sort.direction === "ascending"
                                      ? "\u00a0▲"
                                      : "\u00a0▼"
                                    : "\u00a0⇅"}
                                </span>
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map(({ row, rank }) => {
                        const requestedAt = open.get(row.variant.id);
                        const isOpen = requestedAt !== undefined;
                        const detailId = `charts-${row.variant.id}`;
                        return (
                          <Fragment key={row.variant.id}>
                            <tr
                              className={[
                                // The baseline: every other setup is compared with it.
                                isBaseline(row) ? "baseline" : "",
                                // Set apart from the top ten when the rows between are hidden.
                                folded && rank > TOP_COUNT ? "after-gap" : "",
                                isOpen ? "open" : "",
                              ].join(" ")}
                              onClick={(event) => toggle(row, rank, event.timeStamp)}
                            >
                              <td>
                                <button
                                  type="button"
                                  className="expand"
                                  aria-expanded={isOpen}
                                  aria-controls={isOpen ? detailId : undefined}
                                  aria-label="Charts"
                                  // No handler of its own: the click reaches the row, which toggles.
                                >
                                  <span aria-hidden="true" className="expand-icon">
                                    ▶
                                  </span>
                                </button>
                              </td>
                              <td className="number">{rank}</td>
                              {columns.map((column) => (
                                <td key={column.key} className={cellClass(column, row)}>
                                  {column.render?.(row) ?? column.cell(row)}
                                </td>
                              ))}
                            </tr>
                            {isOpen && results.has(row.variant.id) && (
                              <tr className="row-detail" id={detailId}>
                                <td colSpan={columns.length + 2}>{chartsFor(row, requestedAt)}</td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {shown.length > TOP_COUNT + 1 && (
              <button
                type="button"
                className="show-all"
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
              >
                {showAll ? `Show the top ${TOP_COUNT} only` : `Show all ${shown.length} setups`}
              </button>
            )}
          </>
        )}
      </section>
    </SplitShown>
  );
}

/** A card's figures, two to a line, each under its name. */
function Figures({
  row,
  keys,
  columnFor,
}: {
  readonly row: RankedRow;
  readonly keys: readonly SortKey[];
  readonly columnFor: (key: SortKey) => Column;
}) {
  return (
    <dl className="card-figures">
      {keys.map((key) => {
        const column = columnFor(key);
        return (
          <div key={key} className="figure">
            <dt>
              <Subscripted text={column.label} />
            </dt>
            <dd className={cellClass(column, row)}>{column.render?.(row) ?? column.cell(row)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
