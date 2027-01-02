import { Fragment, type ReactNode, createContext, use, useState } from "react";
import {
  type CarbonAccounting,
  type DeviceSelection,
  WEEKDAYS_PER_YEAR,
  gridCarbonFactors,
  marginalCarbonFactors,
  marginalIntensity,
} from "@rtn/domain";
import { type ChartSet, Charts } from "#src/charts/Charts.tsx";
import {
  formatDecimal,
  formatPence,
  formatPercent,
  formatTonnes,
  formatWhole,
  formatWholePounds,
} from "#src/format.ts";
import { Choice } from "#src/inputs/Choice.tsx";
import { type Inputs, deviceSizes, switchesCooking } from "#src/inputs/inputs.ts";
import { STRATEGY_NAMES, TARIFF_NAMES } from "#src/inputs/names.ts";
import { rankingKey } from "./permutations.ts";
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
  withEndUse,
  withLifecycleCarbon,
  withFuelPrices,
  withLifetimeCosts,
  withMarginalCarbon,
} from "./ranking.ts";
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

/** The devices, then the tariff and strategy named, since the two can share a name. */
function Setup({ row }: { readonly row: RankedRow }) {
  const devices = devicesOf(row);
  const strategy = strategyOf(row);
  return (
    <span className="setup">
      <span className="setup-devices">
        <Glossed>{devices}</Glossed>
      </span>
      <span className="setup-detail">
        Tariff: <Glossed marked={acronymsIn(devices)}>{tariffOf(row)}</Glossed>
      </span>
      {strategy !== undefined && <span className="setup-detail">Strategy: {strategy}</span>}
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

/**
 * The reduction as a share of the baseline's carbon. None at the margin,
 * where what the baseline comes to is not what it emits.
 */
const shareShown = (row: RankedRow, accounting: CarbonAccounting): number | null =>
  accounting === "marginal" ? null : (row.lifecycle?.reductionShare ?? null);

/** "12.3 tCO2e (24%)": the reduction in tonnes, and as a share of the baseline's where there is one. */
function ReductionFigure({
  row,
  accounting,
}: {
  readonly row: RankedRow;
  readonly accounting: CarbonAccounting;
}) {
  if (row.lifecycle === null) return <span>—</span>;
  const share = shareShown(row, accounting);
  return (
    <span>
      {formatTonnes(row.lifecycle.reductionKg)} <Glossed>tCO2e</Glossed>
      {share !== null && <> ({formatPercent(share)})</>}
    </span>
  );
}

const tonnesText = (kg: number) => `${formatTonnes(kg)} tCO2e`;

/** At the margin there is no column for what a setup emits, only for what changes. */
function emissionsColumns(periodYears: number, accounting: CarbonAccounting): Column[] {
  const columns: Column[] = [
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
      cell: (row) => {
        if (row.lifecycle === null) return "—";
        const share = shareShown(row, accounting);
        return `${tonnesText(row.lifecycle.reductionKg)}${share === null ? "" : ` (${formatPercent(share)})`}`;
      },
      render: (row) => <ReductionFigure row={row} accounting={accounting} />,
      // Tonnes to one decimal place: anything under 50 kg reads as 0.0.
      tone: (row) => (row.lifecycle?.reductionKg ?? 0) / 100,
    },
  ];
  return accounting === "average"
    ? columns
    : columns.filter((column) => column.key !== "totalCarbonKg");
}

const ACCOUNTING_OPTIONS: readonly { readonly value: CarbonAccounting; readonly label: string }[] =
  [
    { value: "average", label: "Average" },
    { value: "marginal", label: "Marginal" },
  ];

/** What the way of counting chosen asks, and how it counts imports and exports. */
function accountingNote(accounting: CarbonAccounting, inputs: Inputs, periodYears: number): string {
  if (accounting === "average")
    return "Average asks what the home's share of the grid's emissions is: its carbon footprint. Imported electricity counts at the grid's average carbon intensity when it is used. Exports earn no credit.";
  const inYear = (year: number) => formatWhole(marginalIntensity(inputs.marginalIntensity, year));
  const last = inputs.startYear + periodYears - 1;
  return `Marginal asks what changes if the setup is installed. Electricity imported or exported counts at the intensity of the power stations that respond to the change, so exports earn a credit. These are the UK Government's long-run figures: ${inYear(inputs.startYear)} gCO2e/kWh in ${inputs.startYear}, changing to ${inYear(last)} in ${last}. They are the same across the country and all day, so they do not reward using electricity at cleaner times, and may flatter solar at midday.`;
}

/**
 * What the home's cooker uses in a year, and what an electric one would use
 * to cook the same meals: cooking's useful energy, whichever it cooks on.
 */
function cookingEnergy(inputs: Inputs, devices: DeviceSelection) {
  const { cooking } = inputs.applianceLoad;
  const cooker = switchesCooking(inputs, devices) ? "electric" : cooking.today;
  return {
    usedKWh: cooking.energy[cooker].electricKWh,
    electricKWh: cooking.energy.electric.electricKWh,
  };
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
  accounting: CarbonAccounting,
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
        columns: emissionsColumns(periodYears, accounting),
        keyFigures: [
          "upfrontCarbonKg",
          "carbonSavedKg",
          "carbonPaybackYears",
          "lifetimeReductionKg",
        ],
        sort: { key: "carbonSavedKg", direction: "descending" },
        note: [
          accounting === "average"
            ? `Carbon per year is from electricity, gas${transportShown ? " and petrol" : ""}.`
            : `Carbon saved per year is the change from the baseline in the first year, in electricity, gas${transportShown ? " and petrol" : ""}.`,
          transportShown ? "" : "Driving is left out, as no EV is being considered.",
          `Heating is space heating and hot water, on gas or electricity, and any gas for cooking.`,
          accounting === "average"
            ? `${transportShown ? "Electricity for heating and an EV" : "Its electricity"} counts at the grid's carbon when it is imported, and everything else is under electricity.`
            : "Everything else is under electricity, with the credit for exports.",
          `Upfront carbon is the carbon of making the setup's new devices, on day one. The lifetime reduction over ${periodYears} years is the carbon a setup avoids against the baseline. It is the carbon saved per year, less the carbon of making the new devices and their replacements. No credit is given for the life left in a device at the end: a longer or shorter period shows what it is worth.`,
          `${transportShown ? "Boilers and petrol vehicles" : "Boilers"} count on both sides: those a setup still buys as today's wear out count against it, and those the baseline would buy count in its favour.`,
          "Carbon payback is when the carbon saved in use has made up for the extra carbon of making the devices, for good.",
        ]
          .filter((part) => part !== "")
          .join(" "),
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
  const { results } = priced;
  const [accounting, setAccounting] = useState<CarbonAccounting>("average");
  // Carbon is counted here too, from the electricity each run used, so switching needs no new run.
  const counted =
    accounting === "average"
      ? priced
      : withMarginalCarbon(
          priced.rows,
          results,
          marginalIntensity(inputs.marginalIntensity, inputs.startYear),
        );
  // Costs are worked out here too, from the costs as they are now, so changing a price needs no new
  // run. Device sets with an EV are only run when it is on offer; without one, driving is left out.
  const transportShown = priced.rows.some((row) => row.variant.deviceSet.devices.ev);
  /** Today's cooker, for the setups that switch from it to electric cooking. */
  const cookerReplaced = (devices: DeviceSelection) =>
    switchesCooking(inputs, devices) ? inputs.applianceLoad.cooking.today : null;
  // Embodied carbon too: it is counted over the same years as the costs.
  const rows = withLifecycleCarbon(
    withLifetimeCosts(
      // Useful energy too: driving at the EV's energy per km, whichever car does it.
      withEndUse(
        counted.rows,
        transportShown ? inputs.ev.weekdayKm * WEEKDAYS_PER_YEAR * inputs.ev.kWhPerKm : null,
        (row) => cookingEnergy(inputs, row.variant.deviceSet.devices),
      ),
      inputs.costs,
      inputs.battery.capacityKWh,
      inputs.ev.weekdayKm * WEEKDAYS_PER_YEAR,
      cookerReplaced,
    ),
    inputs.embodied,
    inputs.costs,
    deviceSizes(inputs),
    transportShown,
    accounting === "average"
      ? gridCarbonFactors(
          inputs.gridPathways,
          inputs.gridPathway,
          inputs.startYear,
          inputs.costs.periodYears,
        )
      : marginalCarbonFactors(inputs.marginalIntensity, inputs.startYear, inputs.costs.periodYears),
    cookerReplaced,
  );
  const periodYears = Math.max(1, Math.round(inputs.costs.periodYears));
  const [priority, setPriority] = useState<Priority>("costs");
  const viewOf = (tab: Priority, counting: CarbonAccounting) =>
    viewFor(tab, periodYears, transportShown, inputs.costs.includeEvPremium, counting);
  const view = viewOf(priority, accounting);
  const columns = [SETUP_COLUMN, ...view.columns];
  const columnFor = (key: SortKey) => columnIn(view.columns, key);
  const moreFigures = view.columns
    .map((column) => column.key)
    .filter((key) => !view.keyFigures.includes(key));
  const choices = sortChoices(view.columns);
  /** The rows open to show their charts, with when each was opened. */
  const [open, setOpen] = useState<ReadonlyMap<string, number>>(new Map());
  const [sort, setSort] = useState<Sort>(viewFor("costs", periodYears, true, true, "average").sort);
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
  /** The figures charted: at the margin only the emissions tab's differ, and it has no years of its own. */
  const charted = priority === "emissions" ? counted.results : results;
  const baseline =
    baselineRow === undefined ? undefined : charted.get(baselineRow.variant.id)?.comparison?.system;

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
    const result = charted.get(row.variant.id);
    if (result === undefined) return null;
    return (
      <Charts
        show={priority}
        carbonAccounting={accounting}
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
        years={results.get(row.variant.id)?.years}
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
    keepSort(viewOf(next, accounting));
  }

  /** Keep the sort if the next view has that column; otherwise sort by what matters there. */
  function keepSort(next: View) {
    if (!next.columns.some((column) => column.key === sort.key)) setSort(next.sort);
  }

  function countBy(next: CarbonAccounting) {
    setAccounting(next);
    keepSort(viewOf(priority, next));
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
            {priority === "emissions" && (
              <div className="carbon-accounting">
                <Choice
                  label="Carbon accounting"
                  options={ACCOUNTING_OPTIONS}
                  value={accounting}
                  onChange={countBy}
                />
                <p className="note full-width">
                  <Glossed>{accountingNote(accounting, inputs, periodYears)}</Glossed>
                </p>
              </div>
            )}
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
