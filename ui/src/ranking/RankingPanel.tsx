import { Fragment, type ReactNode, createContext, use, useState } from "react";
import { WEEKDAYS_PER_YEAR, gridCarbonFactors } from "@rtn/domain";
import { type ChartSet, Charts } from "#src/charts/Charts.tsx";
import {
  formatDecimal,
  formatPence,
  formatPercent,
  formatTonnes,
  formatWhole,
  formatWholePounds,
} from "#src/format.ts";
import { type Inputs, deviceSizes } from "#src/inputs/inputs.ts";
import { STRATEGY_NAMES, TARIFF_NAMES } from "#src/inputs/names.ts";
import { rankingKey } from "./permutations.ts";
import { recordDrawn, startStep } from "./render-cost.ts";
import {
  type EndUse,
  type EnergyUse,
  type LoadParts,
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
  withEndUse,
  withLifecycleCarbon,
  withFuelPrices,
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
  /** What the sort menu calls it, when that is not the heading. */
  readonly sortName?: string;
  /** True for a figure too wide to share a line on a card. */
  readonly wide?: boolean;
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
  split: splitHere = true,
}: {
  readonly parts: Parts;
  readonly total: number;
  readonly format: (value: number) => string;
  /** Shown on every figure: home, transport and total. */
  readonly unit?: string;
  /** False to show only the total here, even when other rows are split. */
  readonly split?: boolean;
}) {
  const split = use(SplitShown) && splitHere;
  const withUnit = (value: number) => (
    <>
      {format(value)}
      {unit !== undefined && (
        <span className="split-unit">
          {" "}
          <Subscripted text={unit} />
        </span>
      )}
    </>
  );
  if (!split) {
    return <span>{withUnit(total)}</span>;
  }
  return (
    <span className="split">
      <span className="split-part">
        <span className="split-name">Home</span> {withUnit(parts.home)}
      </span>
      <span className="split-part">
        <span className="split-name">Transport</span> {withUnit(parts.transport)}
      </span>
      <span className="split-total">
        <span className="split-name">Total</span> {withUnit(total)}
      </span>
    </span>
  );
}

/** Units go with the figures rather than the headings. */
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

/** "7.4 years", "Immediate", or why there is none. */
function paybackText(row: RankedRow, periodYears: number): string {
  if (isBaseline(row) || row.lifetime === null) return "—";
  const years = row.lifetime.paybackYears;
  if (years === null) return row.savingPence > 0 ? `Over ${periodYears} years` : "Never";
  if (years === 0) return "Immediate";
  return `${formatDecimal(years)} years`;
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
        <SplitFigure parts={row.costParts} total={row.totalCostPence} format={formatPence} />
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

/** "7.4 years", "Immediate", or why there is none, for the carbon of making the devices. */
function carbonPaybackText(row: RankedRow, periodYears: number): string {
  if (isBaseline(row) || row.lifecycle === null) return "—";
  const years = row.lifecycle.paybackYears;
  if (years === null) return row.carbonSavedKg > 0 ? `Over ${periodYears} years` : "Never";
  if (years === 0) return "Immediate";
  return `${formatDecimal(years)} years`;
}

/** "12.3 tCO2e (24%)": the reduction in tonnes, and as a share of the baseline's. */
function ReductionFigure({ row }: { readonly row: RankedRow }) {
  if (row.lifecycle === null) return <span>—</span>;
  const { reductionKg, reductionShare } = row.lifecycle;
  return (
    <span>
      {formatTonnes(reductionKg)} <Subscripted text="tCO2e" />
      {reductionShare !== null && <> ({formatPercent(reductionShare)})</>}
    </span>
  );
}

const tonnesText = (kg: number) => `${formatTonnes(kg)} tCO2e`;

function emissionsColumns(periodYears: number): Column[] {
  return [
    {
      key: "upfrontCarbonKg",
      label: "Upfront carbon",
      number: true,
      cell: (row) => (row.lifecycle === null ? "—" : tonnesText(row.lifecycle.upfrontKg)),
      render: (row) =>
        row.lifecycle === null ? (
          "—"
        ) : (
          <span>
            {formatTonnes(row.lifecycle.upfrontKg)} <Subscripted text="tCO2e" />
          </span>
        ),
    },
    {
      key: "totalCarbonKg",
      label: "Carbon per year",
      number: true,
      cell: (row) => tonnesText(row.totalCarbonKg),
      render: (row) => (
        <SplitFigure
          parts={row.carbonParts}
          total={row.totalCarbonKg}
          format={formatTonnes}
          unit="tCO2e"
        />
      ),
    },
    {
      key: "carbonSavedKg",
      label: "Carbon saved per year",
      number: true,
      cell: (row) => tonnesText(row.carbonSavedKg),
      render: (row) => (
        <SplitFigure
          parts={row.carbonSavedParts}
          total={row.carbonSavedKg}
          format={formatTonnes}
          unit="tCO2e"
        />
      ),
      tone: (row) => row.carbonSavedKg,
    },
    {
      key: "carbonPaybackYears",
      label: "Carbon payback",
      number: true,
      cell: (row) => carbonPaybackText(row, periodYears),
    },
    {
      key: "lifetimeReductionKg",
      label: `Lifetime reduction over ${periodYears} years`,
      number: true,
      cell: (row) =>
        row.lifecycle === null
          ? "—"
          : `${tonnesText(row.lifecycle.reductionKg)}${
              row.lifecycle.reductionShare === null
                ? ""
                : ` (${formatPercent(row.lifecycle.reductionShare)})`
            }`,
      render: (row) => <ReductionFigure row={row} />,
      // Tonnes to one decimal place: anything under 50 kg reads as 0.0.
      tone: (row) => (row.lifecycle?.reductionKg ?? 0) / 100,
    },
  ];
}

/** The electricity uses a setup has: heating with a heat pump, transport with an EV. */
function loadsOf(row: RankedRow): (keyof LoadParts)[] {
  const { heatPump, ev } = row.variant.deviceSet.devices;
  return [
    "appliances",
    ...(heatPump ? (["heating"] as const) : []),
    ...(ev ? (["transport"] as const) : []),
  ];
}

const LOAD_NAMES: Record<keyof LoadParts, string> = {
  appliances: "Appliances",
  heating: "Heating",
  transport: "Transport",
};

const withKWh = (kWh: number) => (
  <>
    {formatWhole(kWh)}
    <span className="split-unit"> kWh</span>
  </>
);

/**
 * Electricity by what it was used for, then the total. Only split when some
 * goes to heating or the EV: otherwise it is all appliances, and the split says nothing.
 */
function LoadsOf({
  parts,
  total,
  loads,
}: {
  readonly parts: LoadParts;
  readonly total: number;
  readonly loads?: readonly (keyof LoadParts)[];
}) {
  if (loads === undefined || loads.length < 2) return <span>{withKWh(total)}</span>;
  return (
    <span className="split">
      {loads.map((load) => (
        <span key={load} className="split-part">
          <span className="split-name">{LOAD_NAMES[load]}</span> {withKWh(parts[load])}
        </span>
      ))}
      <span className="split-total">
        <span className="split-name">Total</span> {withKWh(total)}
      </span>
    </span>
  );
}

const shareOf = (use: EnergyUse) =>
  use.usedKWh > 0 ? formatPercent(use.selfSuppliedKWh / use.usedKWh) : "—";

/**
 * Useful energy by kind, each with the share the home's own solar supplied,
 * then the overall self-sufficiency below a rule.
 */
function EndUseFigure({ endUse }: { readonly endUse: EndUse | null }) {
  if (endUse === null) return <span>—</span>;
  const kinds: (readonly [string, EnergyUse])[] = [
    ["Electricity", endUse.electricity],
    ["Heating", endUse.heating],
  ];
  if (endUse.transport !== null) kinds.push(["Transport", endUse.transport]);
  return (
    <span className="split end-use">
      {kinds.map(([name, use]) => (
        <span key={name} className="split-part end-use-line">
          <span className="split-name">{name}</span>
          <span>{withKWh(use.usedKWh)}</span>
          <span className="end-use-share">{shareOf(use)}</span>
        </span>
      ))}
      <span className="split-total end-use-line">
        <span className="split-name">Overall</span>
        <span>{withKWh(endUse.total.usedKWh)}</span>
        <span className="end-use-share">{shareOf(endUse.total)}</span>
      </span>
    </span>
  );
}

const SELF_SUFFICIENCY_COLUMNS: readonly Column[] = [
  {
    key: "selfSufficiency",
    label: "Energy used",
    // The rows sort by the overall share: every setup of the home uses the same energy.
    sortName: "self-sufficiency",
    wide: true,
    number: true,
    cell: (row) => (row.selfSufficiency === null ? "—" : formatPercent(row.selfSufficiency)),
    render: (row) => <EndUseFigure endUse={row.endUse} />,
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
        split={row.variant.deviceSet.devices.ev}
      />
    ),
  },
  {
    key: "gridExportKWh",
    label: "Grid export",
    number: true,
    cell: (row) => formatEnergy(row.gridExportKWh),
  },
  {
    key: "selfConsumedKWh",
    label: "Self-consumption",
    number: true,
    cell: (row) => formatEnergy(row.selfConsumedKWh),
    render: (row) => (
      <LoadsOf
        parts={row.selfConsumedParts}
        total={row.selfConsumedKWh}
        // Without solar panels none of the electricity is the home's own, so there is nothing to split.
        loads={row.variant.deviceSet.devices.solar ? loadsOf(row) : undefined}
      />
    ),
  },
  {
    key: "consumptionKWh",
    label: "Total consumption",
    number: true,
    cell: (row) => formatEnergy(row.consumptionKWh),
    render: (row) => (
      <LoadsOf parts={row.consumptionParts} total={row.consumptionKWh} loads={loadsOf(row)} />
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

function viewFor(
  priority: Priority,
  periodYears: number,
  transportShown: boolean,
  evPremium: boolean,
): View {
  switch (priority) {
    case "costs":
      return {
        columns: costColumns(periodYears),
        keyFigures: ["upfrontPounds", "savingPence", "paybackYears", "netSavingPounds"],
        sort: { key: "netSavingPounds", direction: "descending" },
        note: !transportShown
          ? `Upfront cost is paid on day one: prices with VAT, less any grant. The net saving over ${periodYears} years adds the energy savings and any boiler the setup no longer needs, takes off replacements, and credits the life left in each device at the end. Payback is when that running total is ahead for good. Both are discounted to today's money.`
          : `Upfront cost is paid on day one: prices with VAT, less any grant${evPremium ? ", with an EV counted by its premium over the equivalent petrol car" : ""}. The net saving over ${periodYears} years adds the energy savings, petrol included, and any boiler the setup no longer needs, takes off replacements and any EV mileage charge, and credits the life left in each device at the end. ${evPremium ? "Each EV's premium is paid again when the car is replaced, with the extra value it loses by then." : "The EV itself is left out: only its charger is counted."} Payback is when that running total is ahead for good. Both are discounted to today's money.`,
      };
    case "emissions":
      return {
        columns: emissionsColumns(periodYears),
        keyFigures: [
          "upfrontCarbonKg",
          "carbonSavedKg",
          "carbonPaybackYears",
          "lifetimeReductionKg",
        ],
        sort: { key: "lifetimeReductionKg", direction: "descending" },
        note: transportShown
          ? `Carbon per year is from electricity, gas and petrol, for the home and for driving. Upfront carbon is the carbon of making the setup's new devices, on day one. The lifetime reduction over ${periodYears} years is the carbon a setup avoids against the baseline. It is the carbon saved per year, less the carbon of making the new devices and their replacements. No credit is given for the life left in a device at the end: a longer or shorter period shows what it is worth. Boilers and petrol cars count on both sides: those a setup still buys as today's wear out count against it, and those the baseline would buy count in its favour. Carbon payback is when the carbon saved in use has made up for the extra carbon of making the devices, for good.`
          : `Carbon per year is from electricity and gas; driving is left out, as no EV is being considered. Upfront carbon is the carbon of making the setup's new devices, on day one. The lifetime reduction over ${periodYears} years is the carbon a setup avoids against the baseline. It is the carbon saved per year, less the carbon of making the new devices and their replacements. No credit is given for the life left in a device at the end: a longer or shorter period shows what it is worth. Boilers count on both sides: those a setup still buys as today's wears out count against it, and those the baseline would buy count in its favour. Carbon payback is when the carbon saved in use has made up for the extra carbon of making the devices, for good.`,
      };
    case "self-sufficiency":
      return {
        columns: SELF_SUFFICIENCY_COLUMNS,
        keyFigures: ["selfSufficiency", "gridImportKWh", "gridExportKWh", "selfConsumedKWh"],
        sort: { key: "selfSufficiency", direction: "descending" },
        note: `Energy used is counted where it is used, so every setup of the home needs the same: electricity for appliances, heat for heating and hot water${transportShown ? ", and driving as the kilometres times the EV's energy per km, whichever car is driven" : ""}. Each share is the part the home's own solar supplied, directly or through the battery, and the overall share is the setup's self-sufficiency. A heat pump's heat${transportShown ? " and an EV's driving count" : " counts"} in the same share as the electricity behind ${transportShown ? "them" : "it"}, step by step. ${transportShown ? "Gas and petrol count" : "Gas counts"} as none of the home's own, and so does battery charge from the grid.`,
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
  if (column.sortName !== undefined) return column.sortName;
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
  const { rankedKey, running, done, total, error, setSteps } = ranking;
  // Gas and petrol are priced here, from the fuel each run burned and the prices as they are now,
  // so changing a fuel price needs no new run.
  const priced = withFuelPrices(ranking.rows, ranking.results, inputs.fossil.prices);
  const { results } = priced;
  // Costs are worked out here too, from the costs as they are now, so changing a price needs no new
  // run. Device sets with an EV are only run when it is on offer; without one, driving is left out.
  const transportShown = priced.rows.some((row) => row.variant.deviceSet.devices.ev);
  // Embodied carbon too: it is counted over the same years as the costs.
  const drivingKm = inputs.ev.weekdayKm * WEEKDAYS_PER_YEAR;
  // Useful energy too: driving at the EV's energy per km, whichever car does it.
  const rows = withLifecycleCarbon(
    withLifetimeCosts(
      withEndUse(priced.rows, transportShown ? drivingKm * inputs.ev.kWhPerKm : null),
      inputs.costs,
      drivingKm,
    ),
    inputs.embodied,
    inputs.costs,
    deviceSizes(inputs),
    transportShown,
    gridCarbonFactors(inputs.gridPathway, inputs.startYear, inputs.costs.periodYears),
  );
  const periodYears = Math.max(1, Math.round(inputs.costs.periodYears));
  const [priority, setPriority] = useState<Priority>("costs");
  const view = viewFor(priority, periodYears, transportShown, inputs.costs.includeEvPremium);
  const columns = [SETUP_COLUMN, ...view.columns];
  const columnFor = (key: SortKey) => columnIn(view.columns, key);
  const moreFigures = view.columns
    .map((column) => column.key)
    .filter((key) => !view.keyFigures.includes(key));
  const choices = sortChoices(view.columns);
  /** The rows open to show their charts, with when each was opened. */
  const [open, setOpen] = useState<ReadonlyMap<string, number>>(new Map());
  const [sort, setSort] = useState<Sort>(viewFor("costs", periodYears, true, true).sort);
  const [show, setShow] = useState<Show>("all");
  const narrow = useNarrow();
  // A new ranking closes every row.
  const [shownResults, setShownResults] = useState(ranking.results);
  if (shownResults !== ranking.results) {
    setShownResults(ranking.results);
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
        lifecycle={
          isBaseline(row) || row.lifecycle === null
            ? undefined
            : { carbon: row.lifecycle, periodYears }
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
    const nextView = viewFor(next, periodYears, transportShown, inputs.costs.includeEvPremium);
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
          <div key={key} className={column.wide ? "figure wide" : "figure"}>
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
