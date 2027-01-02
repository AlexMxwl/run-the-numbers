import { Fragment, type ReactNode, createContext, use, useState } from "react";
import { sizeLabel } from "#src/charts/BatterySizeCharts.tsx";
import { type ChartSet, Charts } from "#src/charts/Charts.tsx";
import {
  formatDecimal,
  formatPence,
  formatPercent,
  formatTonnes,
  formatWhole,
  formatWholePounds,
} from "#src/format.ts";
import type { Inputs } from "#src/inputs/inputs.ts";
import { STRATEGY_NAMES, TARIFF_NAMES } from "#src/inputs/names.ts";
import { rankingKey, weatherYearCount } from "./permutations.ts";
import { recordDrawn, startStep } from "./render-cost.ts";
import {
  type Objective,
  type Parts,
  type RankedRow,
  type EnergyUse,
  type Sort,
  type SortDirection,
  type SortKey,
  bestPerDeviceSet,
  foldRows,
  firstDirection,
  rebaseComparison,
  sortRows,
  isBaseline,
  withFuelPrices,
  withLifetimeFigures,
} from "./ranking.ts";
import { searchYearCount } from "./rounds.ts";
import { type RowSizing, withBatterySizes } from "./sizing.ts";
import type { Ranking } from "./use-ranking.ts";
import { AlreadyMarked, Glossed, acronymsIn, markedBefore } from "#src/Glossed.tsx";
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

const ROLE_WORDS: Record<RowSizing["role"], string> = {
  cost: "best value",
  carbon: "lowest carbon",
  both: "best value and lowest carbon",
};

/** "Battery: 5 kWh, best value", for a row with a battery. */
const batteryOf = (row: RankedRow) =>
  row.sizing === undefined || row.variant.batteryKWh === null
    ? undefined
    : `Battery: ${sizeLabel(row.variant.batteryKWh)}, ${ROLE_WORDS[row.sizing.role]}`;

/** The devices, then the tariff and strategy named, since the two can share a name. */
function Setup({ row }: { readonly row: RankedRow }) {
  const devices = devicesOf(row);
  const strategy = strategyOf(row);
  const battery = batteryOf(row);
  return (
    <span className="setup">
      <span className="setup-devices">
        <Glossed>{devices}</Glossed>
      </span>
      <span className="setup-detail">
        Tariff: <Glossed marked={acronymsIn(devices)}>{tariffOf(row)}</Glossed>
      </span>
      {strategy !== undefined && <span className="setup-detail">Strategy: {strategy}</span>}
      {battery !== undefined && <span className="setup-detail">{battery}</span>}
    </span>
  );
}

const PARTS: readonly { readonly key: keyof Parts; readonly label: string }[] = [
  { key: "electricity", label: "Electricity" },
  { key: "heating", label: "Heating" },
  { key: "transport", label: "Transport" },
];

/**
 * Whether figures have a transport part. Not when no EV was on offer:
 * driving is then left out altogether, so there is none to show.
 */
const TransportShown = createContext(true);

/** A year's figure for each use, then their total, so it is plain that all of them count. */
function SplitFigure({
  parts,
  total,
  format,
  unit,
  omit = [],
  totalLabel = "Total",
}: {
  readonly parts: Parts;
  readonly total: number;
  readonly format: (value: number) => string;
  /** Shown on every figure: each part and the total. */
  readonly unit?: string;
  /** Parts that are always nothing for this row, so say nothing. With one part left, only the total shows. */
  readonly omit?: readonly (keyof Parts)[];
  /** The name of the figure under the parts. */
  readonly totalLabel?: string;
}) {
  const transportShown = use(TransportShown);
  const shown = PARTS.filter(
    ({ key }) => !omit.includes(key) && (key !== "transport" || transportShown),
  );
  // The unit is defined once, on the first figure.
  const withUnit = (value: number, first: boolean) => (
    <>
      {format(value)}
      {unit !== undefined && (
        <span className="split-unit">
          {" "}
          <Glossed marked={first ? undefined : acronymsIn(unit)}>{unit}</Glossed>
        </span>
      )}
    </>
  );
  if (shown.length < 2) {
    return <span>{withUnit(total, true)}</span>;
  }
  return (
    <span className="split">
      {shown.map(({ key, label }, index) => (
        <span key={key} className="split-part">
          <span className="split-name">{label}</span> {withUnit(parts[key], index === 0)}
        </span>
      ))}
      <span className="split-total">
        <span className="split-name">{totalLabel}</span> {withUnit(total, false)}
      </span>
    </span>
  );
}

/** The share of each use's energy, electricity, heating and driving, that the home's own solar supplies, then of all of them. */
function SelfSufficiencyFigure({ row }: { readonly row: RankedRow }) {
  const { endUse, selfSufficiency } = row;
  if (endUse === null || selfSufficiency === null) return <span>—</span>;
  const share = (part: EnergyUse | null) =>
    part === null || part.usedKWh <= 0 ? 0 : part.selfSuppliedKWh / part.usedKWh;
  return (
    <SplitFigure
      parts={{
        electricity: share(endUse.appliances),
        heating: share(endUse.heating),
        transport: share(endUse.transport),
      }}
      total={selfSufficiency}
      format={formatPercent}
      totalLabel="Overall"
    />
  );
}

/** Units go with the figures rather than the headings. */
const formatEnergy = (kWh: number) => `${formatWhole(kWh)} kWh`;

/** Rows shown before the list is opened up: the best ten, with the baseline and open setups wherever they rank. */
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
    [devicesOf(row), tariffOf(row), strategyOf(row), batteryOf(row)]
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
      {formatTonnes(reductionKg)} <Glossed>tCO2e</Glossed>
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
            {formatTonnes(row.lifecycle.upfrontKg)} <Glossed>tCO2e</Glossed>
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

/** Uses this setup has no electricity for: heating without a heat pump, driving without an EV. */
function unelectrified(row: RankedRow): (keyof Parts)[] {
  const { heatPump, ev } = row.variant.deviceSet.devices;
  return [...(heatPump ? [] : ["heating" as const]), ...(ev ? [] : ["transport" as const])];
}

/** Every part, so that only the total shows: for self-supply without solar. */
const ALL_PARTS: readonly (keyof Parts)[] = ["electricity", "heating", "transport"];

const SELF_SUFFICIENCY_COLUMNS: readonly Column[] = [
  {
    key: "selfSufficiency",
    label: "Self-sufficiency",
    number: true,
    cell: (row) => (row.selfSufficiency === null ? "—" : formatPercent(row.selfSufficiency)),
    render: (row) => <SelfSufficiencyFigure row={row} />,
  },
  // Electricity for the year, by what it was used for. Grid export is the total alone.
  {
    key: "selfConsumedKWh",
    label: "Self-supply",
    number: true,
    cell: (row) => formatEnergy(row.selfConsumedKWh),
    render: (row) => (
      <SplitFigure
        parts={row.selfConsumedParts}
        total={row.selfConsumedKWh}
        format={formatWhole}
        unit="kWh"
        omit={row.selfConsumedKWh > 0 ? unelectrified(row) : ALL_PARTS}
      />
    ),
  },
  {
    key: "gridImportKWh",
    label: "Grid supply",
    number: true,
    cell: (row) => formatEnergy(row.gridImportKWh),
    render: (row) => (
      <SplitFigure
        parts={row.gridImportParts}
        total={row.gridImportKWh}
        format={formatWhole}
        unit="kWh"
        omit={unelectrified(row)}
      />
    ),
  },
  {
    key: "consumptionKWh",
    label: "Total use",
    number: true,
    cell: (row) => formatEnergy(row.consumptionKWh),
    render: (row) => (
      <SplitFigure
        parts={row.consumptionParts}
        total={row.consumptionKWh}
        format={formatWhole}
        unit="kWh"
        omit={unelectrified(row)}
      />
    ),
  },
  {
    key: "gridExportKWh",
    label: "Grid export",
    number: true,
    cell: (row) => formatEnergy(row.gridExportKWh),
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
        sort: { key: "savingPence", direction: "descending" },
        note: !transportShown
          ? `Upfront cost is paid on day one: prices with VAT, less any grant. The net saving over ${periodYears} years adds the energy savings and any boiler the setup no longer needs, takes off replacements, and credits the life left in each device at the end. Payback is when that running total is ahead for good. Both are discounted to today's money. Heating is space heating and hot water, on gas or electricity, and any gas for cooking. Its electricity counts at the price it is imported at. Everything else is under electricity, with its standing charge and export payments.`
          : `Upfront cost is paid on day one: prices with VAT, less any grant${evPremium ? ", with an EV counted by its premium over the equivalent petrol vehicle" : ""}. The net saving over ${periodYears} years adds the energy savings, petrol included, and any boiler the setup no longer needs, takes off replacements and any EV mileage charge, and credits the life left in each device at the end. ${evPremium ? "Each EV's premium is paid again when the vehicle is replaced, with the extra value it loses by then." : "The EV itself is left out: only its charger is counted."} Payback is when that running total is ahead for good. Both are discounted to today's money. Heating is space heating and hot water, on gas or electricity, and any gas for cooking. Electricity for heating and an EV counts at the price it is imported at. Everything else is under electricity, with its standing charge and export payments.`,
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
        sort: { key: "carbonSavedKg", direction: "descending" },
        note: transportShown
          ? `Carbon per year is from electricity, gas and petrol. Heating is space heating and hot water, on gas or electricity, and any gas for cooking. Electricity for heating and an EV counts at the grid's carbon when it is imported, and everything else is under electricity. Upfront carbon is the carbon of making the setup's new devices, on day one. The lifetime reduction over ${periodYears} years is the carbon a setup avoids against the baseline. It is the carbon saved per year, less the carbon of making the new devices and their replacements. No credit is given for the life left in a device at the end: a longer or shorter period shows what it is worth. Boilers and petrol vehicles count on both sides: those a setup still buys as today's wear out count against it, and those the baseline would buy count in its favour. Carbon payback is when the carbon saved in use has made up for the extra carbon of making the devices, for good.`
          : `Carbon per year is from electricity and gas; driving is left out, as no EV is being considered. Heating is space heating and hot water, on gas or electricity, and any gas for cooking. Its electricity counts at the grid's carbon when it is imported, and everything else is under electricity. Upfront carbon is the carbon of making the setup's new devices, on day one. The lifetime reduction over ${periodYears} years is the carbon a setup avoids against the baseline. It is the carbon saved per year, less the carbon of making the new devices and their replacements. No credit is given for the life left in a device at the end: a longer or shorter period shows what it is worth. Boilers count on both sides: those a setup still buys as today's wears out count against it, and those the baseline would buy count in its favour. Carbon payback is when the carbon saved in use has made up for the extra carbon of making the devices, for good.`,
      };
    case "self-sufficiency":
      return {
        columns: SELF_SUFFICIENCY_COLUMNS,
        keyFigures: ["selfSufficiency", "selfConsumedKWh", "gridImportKWh", "consumptionKWh"],
        sort: { key: "selfSufficiency", direction: "descending" },
        note: `Self-sufficiency is the share of the energy the home uses${transportShown ? ", for electricity, heating and driving," : ", for electricity and heating,"} that its own solar supplies. The other figures are the year's electricity, split by what it was used for.`,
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

/**
 * The acronyms marked before each of a setup's figures, then after them all,
 * so that each is defined once in a setup, where it first comes up.
 */
const markedInRow = (columns: readonly Column[], row: RankedRow): ReadonlySet<string>[] =>
  markedBefore(columns.map((column) => column.cell(row)));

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
 * column. A row opens to show that setup's charts; several can be open, and
 * they stay open from tab to tab.
 */
export function RankingPanel({ ranking, inputs }: RankingPanelProps) {
  const { rankedKey, running, done, total, error, setSteps } = ranking;
  // Gas and petrol are priced here, from the fuel each run burned and the prices as they are now,
  // so changing a fuel price needs no new run.
  const priced = withFuelPrices(ranking.rows, ranking.results, inputs.fossil.prices);
  const searched = withFuelPrices(ranking.sizeRows, ranking.sizeResults, inputs.fossil.prices);
  // A size shown from the search alone, when the costs have moved a best size, opens from there.
  const results = new Map([...searched.results, ...priced.results]);
  // Device sets with an EV are only run when it is on offer; without one, driving is left out.
  const transportShown = priced.rows.some((row) => row.variant.deviceSet.devices.ev);
  // Useful energy, costs and embodied carbon are worked out here too, from the settings as they
  // are now, so changing a price needs no new run. Each battery setup is then shown at its
  // best-value size, and at its lowest-carbon size when that differs, picked from the sizes the
  // search tried and shown from their runs in every year of weather.
  const rows = withBatterySizes(
    withLifetimeFigures(searched.rows, inputs),
    inputs,
    withLifetimeFigures(priced.rows, inputs),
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
  // One switch for every open setup, so their emissions charts always compare like with like.
  const [manufacturing, setManufacturing] = useState(true);
  // Likewise for splitting the monthly electricity bill by price band.
  const [priceBands, setPriceBands] = useState(false);
  // Folded, the top ten, then the baseline and any open setups at their own ranks.
  const folded = shown.length > TOP_COUNT + 1 && !showAll;
  const visible = foldRows(shown, folded ? TOP_COUNT : shown.length, (id) => open.has(id));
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
        manufacturing={manufacturing}
        onManufacturing={setManufacturing}
        priceBands={priceBands}
        onPriceBands={setPriceBands}
        years={result.years}
        sizing={
          row.sizing === undefined
            ? undefined
            : {
                curve: row.sizing.curve,
                periodYears,
                searchYears: searchYearCount(inputs),
                weatherYears: weatherYearCount(inputs.weatherYears),
              }
        }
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
    <TransportShown value={transportShown}>
      <section className="output ranking" aria-label="Results">
        <h2>Results</h2>

        {running && (
          <p className="progress">
            <progress value={done} max={total} /> Running {done} of up to {total}…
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
            <p className="note full-width">
              <Glossed>{view.note}</Glossed>
            </p>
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
                  Tap a setup to see its charts. Several can be open at once, and they stay open on
                  every tab.
                </p>
                <ol className="result-cards">
                  {visible.map(({ row, rank, afterGap }) => {
                    const requestedAt = open.get(row.variant.id);
                    const isOpen = requestedAt !== undefined;
                    const detailId = `charts-${row.variant.id}`;
                    const cardColumns = [...view.keyFigures, ...moreFigures].map(columnFor);
                    // Down the card: its name, the figures it always shows, then those it opens to.
                    const marked = markedInRow([SETUP_COLUMN, ...cardColumns], row);
                    const keyCount = view.keyFigures.length;
                    return (
                      <li
                        key={row.variant.id}
                        className={[
                          "result-card",
                          isBaseline(row) ? "baseline" : "",
                          // Set apart from the row above when rows between are hidden.
                          afterGap ? "after-gap" : "",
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
                          <Figures
                            row={row}
                            columns={cardColumns.slice(0, keyCount)}
                            marked={marked.slice(1)}
                          />
                        </div>
                        {isOpen && (
                          <div className="card-detail" id={detailId}>
                            <Figures
                              row={row}
                              columns={cardColumns.slice(keyCount)}
                              marked={marked.slice(1 + keyCount)}
                            />
                            <AlreadyMarked value={marked.at(-1)!}>
                              {chartsFor(row, requestedAt)}
                            </AlreadyMarked>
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
                  triangle, to see that setup&apos;s charts. Several can be open at once, and they
                  stay open on every tab.
                </p>
                <div className="table-scroll">
                  <table
                    className={`results ranking-table${priority === "self-sufficiency" ? " uniform" : ""}`}
                  >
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
                                <Glossed>{column.label}</Glossed>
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
                      {visible.map(({ row, rank, afterGap }) => {
                        const requestedAt = open.get(row.variant.id);
                        const isOpen = requestedAt !== undefined;
                        const detailId = `charts-${row.variant.id}`;
                        const marked = markedInRow(columns, row);
                        return (
                          <Fragment key={row.variant.id}>
                            <tr
                              className={[
                                // The baseline: every other setup is compared with it.
                                isBaseline(row) ? "baseline" : "",
                                // Set apart from the row above when rows between are hidden.
                                afterGap ? "after-gap" : "",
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
                              {columns.map((column, index) => (
                                <td key={column.key} className={cellClass(column, row)}>
                                  <AlreadyMarked value={marked[index]!}>
                                    {column.render?.(row) ?? column.cell(row)}
                                  </AlreadyMarked>
                                </td>
                              ))}
                            </tr>
                            {isOpen && results.has(row.variant.id) && (
                              <tr className="row-detail" id={detailId}>
                                <td colSpan={columns.length + 2}>
                                  <AlreadyMarked value={marked.at(-1)!}>
                                    {chartsFor(row, requestedAt)}
                                  </AlreadyMarked>
                                </td>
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
    </TransportShown>
  );
}

/** A card's figures, two to a line, each under its name. */
function Figures({
  row,
  columns,
  marked,
}: {
  readonly row: RankedRow;
  readonly columns: readonly Column[];
  /** The acronyms marked before each figure. */
  readonly marked: readonly ReadonlySet<string>[];
}) {
  return (
    <dl className="card-figures">
      {columns.map((column, index) => (
        <AlreadyMarked key={column.key} value={marked[index]!}>
          <div className="figure">
            <dt>
              <Glossed>{column.label}</Glossed>
            </dt>
            <dd className={cellClass(column, row)}>{column.render?.(row) ?? column.cell(row)}</dd>
          </div>
        </AlreadyMarked>
      ))}
    </dl>
  );
}
