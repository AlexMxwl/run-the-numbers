/**
 * Every setup a household could choose: each set of devices, on each tariff,
 * under each control strategy that has something to control. The household
 * itself (its home, appliances, site, year and the size of each device) stays
 * as set on the page, so the setups differ only in what is installed and how
 * it is run.
 *
 * A DC-coupled battery shares the solar inverter and cannot run without
 * solar, so "solar with a DC battery" is one system choice, not two devices.
 * An AC-coupled battery stands alone and combines freely with solar.
 *
 * Issue #56 (Interaction Effect) needs the same runs and the same "best
 * variant of each device set" choice, so both live here.
 */
import { TARIFF_KINDS, canTakeTariff, type TariffKind } from "@rtn/api";
import type { BatteryCoupling, BatteryParams, DeviceSelection } from "@rtn/domain";
import type { Scenario, StrategyName } from "@rtn/worker";
import { type Inputs, toScenario } from "#src/inputs/inputs.ts";
import { batterySizes, sizedBattery } from "#src/inputs/battery-sizes.ts";

export const RANKED_TARIFFS: readonly TariffKind[] = TARIFF_KINDS;
export const RANKED_STRATEGIES: readonly StrategyName[] = ["self-consumption", "time-of-use"];
/** Today's home, with no devices, runs on the flat tariff only: it is the fixed baseline. */
export const BASELINE_TARIFFS: readonly TariffKind[] = ["flat"];

/** What can sit on the solar and storage side of a home: none, either, both, or a hybrid. */
export type PowerChoice = "none" | "solar" | "ac-battery" | "solar+ac-battery" | "solar+dc-battery";

export const POWER_CHOICES: readonly PowerChoice[] = [
  "none",
  "solar",
  "ac-battery",
  "solar+ac-battery",
  "solar+dc-battery",
];

/** One set of devices: a power choice, with or without a heat pump and an EV. */
export interface DeviceSet {
  /** Stable key, such as "solar+dc-battery/heat-pump/ev". */
  readonly key: string;
  readonly power: PowerChoice;
  readonly devices: DeviceSelection;
  /** Null without a battery. */
  readonly batteryCoupling: BatteryCoupling | null;
  /** In words, such as "Solar with DC battery, heat pump, EV". */
  readonly label: string;
}

/**
 * One setup to simulate: a device set on a tariff, run by a strategy, and
 * with a battery, the battery's size.
 */
export interface Variant {
  /** Unique to the run: the setup, and the battery's size if it has one. */
  readonly id: string;
  /** The setup whatever its battery's size, such as "solar+ac-battery|dynamic|time-of-use". */
  readonly setupId: string;
  readonly deviceSet: DeviceSet;
  readonly tariff: TariffKind;
  /**
   * Null when nothing in the device set can be scheduled (no battery, heat
   * pump or EV): both strategies would behave the same, so it runs once.
   */
  readonly strategy: StrategyName | null;
  /**
   * Usable capacity of the battery, kWh; null without one, or before a size
   * is picked. A ranking tries each setup with a battery at several sizes.
   */
  readonly batteryKWh: number | null;
}

/** The same setup with its battery at this size. */
export function sized(variant: Variant, batteryKWh: number): Variant {
  return { ...variant, id: `${variant.setupId}|${batteryKWh}kWh`, batteryKWh };
}

/** True for a setup with a battery, whose size a ranking searches. */
export const hasBattery = (variant: Variant): boolean => variant.deviceSet.devices.battery;

const POWER_LABELS: Record<PowerChoice, string | null> = {
  none: null,
  solar: "Solar",
  "ac-battery": "Battery (AC)",
  "solar+ac-battery": "Solar, battery (AC)",
  "solar+dc-battery": "Solar with DC battery",
};

function deviceSetLabel(power: PowerChoice, heatPump: boolean, ev: boolean): string {
  const parts = [POWER_LABELS[power], heatPump ? "heat pump" : null, ev ? "EV" : null].filter(
    (part): part is string => part !== null,
  );
  if (parts.length === 0) return "No devices";
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every device the page can consider. */
export const ALL_DEVICES: DeviceSelection = {
  solar: true,
  battery: true,
  heatPump: true,
  ev: true,
};

/**
 * Every device set made from the devices on offer, including none. With all
 * four on offer that is 5 power choices × heat pump or not × EV or not = 20.
 * The empty set is today's home (gas boiler, petrol vehicle) and is always
 * included, as the baseline the rest are measured from. Solar with a DC
 * battery needs both solar and a battery on offer.
 */
export function deviceSets(offered: DeviceSelection = ALL_DEVICES): DeviceSet[] {
  const sets: DeviceSet[] = [];
  for (const heatPump of offered.heatPump ? [false, true] : [false]) {
    for (const ev of offered.ev ? [false, true] : [false]) {
      for (const power of POWER_CHOICES) {
        const solar = power.startsWith("solar");
        const battery = power.includes("battery");
        if ((solar && !offered.solar) || (battery && !offered.battery)) continue;
        sets.push({
          key: [power, heatPump ? "heat-pump" : null, ev ? "ev" : null]
            .filter((part) => part !== null)
            .join("/"),
          power,
          devices: { solar, battery, heatPump, ev },
          batteryCoupling: battery ? (power.includes("dc") ? "dc" : "ac") : null,
          label: deviceSetLabel(power, heatPump, ev),
        });
      }
    }
  }
  return sets;
}

/** True when a strategy has something to schedule: a battery, a heat pump or an EV. */
export function hasFlexibleDevice(devices: DeviceSelection): boolean {
  return devices.battery || devices.heatPump || devices.ev;
}

/**
 * The strategies worth running for a device set on a tariff. Each one left
 * out would only repeat another run or do nothing it is named for:
 * - Nothing to schedule: one run, with no strategy.
 * - No solar: self-consumption has no solar to use, so only time of use.
 * - Solar on the flat tariff without an EV: time of use finds no cheap
 *   half-hours and behaves exactly like self-consumption, so only
 *   self-consumption. With an EV the two still differ: time of use charges
 *   the vehicle from spare solar and leaves the rest as late as it can.
 */
export function strategiesFor(
  devices: DeviceSelection,
  tariff: TariffKind,
): readonly (StrategyName | null)[] {
  if (!hasFlexibleDevice(devices)) return [null];
  if (!devices.solar) return ["time-of-use"];
  if (tariff === "flat" && !devices.ev) return ["self-consumption"];
  return RANKED_STRATEGIES;
}

/**
 * Setups not run at all. A set is only run on the tariffs it can take (see
 * canTakeTariff): the flat and Economy 7 tariffs are open to any home, the
 * dynamic tariff needs a battery, and the heat pump, EV and solar tariffs
 * need the device they are named for. A battery without solar on the flat
 * tariff is left out too: it has no solar to store and no cheap hours to
 * fill up in, so never charges and would only repeat the same set without it.
 */
export function isPointless(devices: DeviceSelection, tariff: TariffKind): boolean {
  if (!canTakeTariff(tariff, devices)) return true;
  return devices.battery && !devices.solar && tariff === "flat";
}

/**
 * Every setup to simulate from the devices on offer, with no duplicate,
 * impossible or pointless ones. Today's home runs once, on the flat tariff,
 * as the baseline.
 */
export function variants(offered: DeviceSelection = ALL_DEVICES): Variant[] {
  const all: Variant[] = [];
  for (const deviceSet of deviceSets(offered)) {
    // Today's home is the baseline, and the baseline is on the flat tariff alone.
    const tariffs = deviceSet.key === "none" ? BASELINE_TARIFFS : RANKED_TARIFFS;
    for (const tariff of tariffs) {
      if (isPointless(deviceSet.devices, tariff)) continue;
      for (const strategy of strategiesFor(deviceSet.devices, tariff)) {
        const id = `${deviceSet.key}|${tariff}|${strategy ?? "none"}`;
        all.push({ id, setupId: id, deviceSet, tariff, strategy, batteryKWh: null });
      }
    }
  }
  return all;
}

/**
 * The page's battery, recoupled. The page holds one set of battery settings,
 * for the coupling chosen there. The cells are the same either way; only the
 * conversions move. A DC battery's round trip leaves out the shared
 * inverter's two conversions, which the solar settings count instead (see
 * DEFAULT_DC_BATTERY), so moving between couplings multiplies or divides by
 * those two efficiencies. Capacity, power and reserve carry over unchanged.
 */
export function batteryFor(inputs: Inputs, coupling: BatteryCoupling): BatteryParams {
  const conversions = inputs.solar.rectifierEfficiency * inputs.solar.inverterEfficiency;
  const from = inputs.batteryCoupling;
  let roundTripEfficiency = inputs.battery.roundTripEfficiency;
  if (from === "ac" && coupling === "dc") roundTripEfficiency /= conversions;
  if (from === "dc" && coupling === "ac") roundTripEfficiency *= conversions;
  return { ...inputs.battery, coupling, roundTripEfficiency: Math.min(1, roundTripEfficiency) };
}

/**
 * The page's inputs set up as this variant: the same household with other
 * devices and choices, and the battery at the variant's size.
 */
export function inputsFor(inputs: Inputs, variant: Variant): Inputs {
  const { devices, batteryCoupling } = variant.deviceSet;
  const coupling = batteryCoupling ?? inputs.batteryCoupling;
  const battery = batteryFor(inputs, coupling);
  return {
    ...inputs,
    devices,
    batteryCoupling: coupling,
    battery:
      variant.batteryKWh === null
        ? battery
        : sizedBattery(battery, variant.batteryKWh, inputs.batterySizing),
    tariff: variant.tariff,
    // With nothing to schedule the strategy makes no difference; keep the page's choice.
    strategy: variant.strategy ?? inputs.strategy,
  };
}

/** One run of a ranking: a variant in one year of weather. */
export interface RankingRun {
  readonly variant: Variant;
  /** Which year of weather, from 0: its seed is the page's seed plus this. */
  readonly year: number;
  readonly scenario: Scenario;
}

/** How many years of weather a ranking runs: at least one, in whole years. */
export function weatherYearCount(weatherYears: number): number {
  return Math.max(1, Math.floor(weatherYears));
}

/** The seed of each year of weather a ranking runs, from the page's seed on. */
export function weatherSeeds(inputs: Inputs): number[] {
  const years = weatherYearCount(inputs.weatherYears);
  return Array.from({ length: years }, (_, year) => inputs.seed + year);
}

/**
 * One scenario per variant per year of weather, each compared with the gas
 * and petrol baseline. The page's device selection says which devices are on
 * offer. With no EV on offer, driving is left out of every setup and the
 * baseline, so no petrol is counted.
 *
 * Runs are listed a year at a time, every variant in the first year and then
 * every variant in the next, so the workers share one year's conditions while
 * they need them and can let go of each year once it is done. `backwards`
 * lists the years last first: a round that follows another then starts on
 * the years the workers still hold.
 */
export function rankingRuns(
  inputs: Inputs,
  chosen: readonly Variant[],
  backwards = false,
): RankingRun[] {
  const seeds = weatherSeeds(inputs).map((seed, year) => ({ seed, year }));
  if (backwards) seeds.reverse();
  return seeds.flatMap(({ seed, year }) =>
    chosen.map((variant) => ({
      variant,
      year,
      scenario: toScenario(
        { ...inputsFor(inputs, variant), seed },
        `${variant.id}|year-${year}`,
        inputs.devices.ev,
      ),
    })),
  );
}

/**
 * A ranking's first round: every setup, each battery at the smallest size.
 * Later rounds try larger batteries only where they might still do better:
 * see nextSizes.
 */
export function firstRound(inputs: Inputs): Variant[] {
  const [smallest] = batterySizes(inputs.batterySizing);
  return variants(inputs.devices).map((variant) =>
    hasBattery(variant) ? sized(variant, smallest!) : variant,
  );
}

/** The runs of a ranking's first round. */
export function rankingBatch(inputs: Inputs): RankingRun[] {
  return rankingRuns(inputs, firstRound(inputs));
}

/**
 * The most runs a ranking can take, if no battery size is ruled out early:
 * every setup without a battery once, and each with one at every size, in
 * every year of weather.
 */
export function mostRuns(inputs: Inputs): number {
  const all = variants(inputs.devices);
  const withBattery = all.filter(hasBattery).length;
  const sizes = batterySizes(inputs.batterySizing).length;
  return (all.length - withBattery + withBattery * sizes) * weatherYearCount(inputs.weatherYears);
}

/**
 * The part of the inputs a ranking depends on. Tariff, strategy, coupling and
 * battery size are what a ranking varies, so they do not make it out of
 * date; nor do the costs, embodied carbon and gas and petrol prices, which
 * are worked out from the results as they stand. Anything else does,
 * including which devices are on offer and the battery sizes to try.
 */
export function rankingKey(inputs: Inputs): string {
  const battery = batteryFor(inputs, "ac");
  return JSON.stringify({
    ...inputs,
    batteryCoupling: null,
    tariff: null,
    strategy: null,
    costs: null,
    embodied: null,
    fossil: { ...inputs.fossil, prices: null },
    battery: {
      ...battery,
      // The ranking picks the sizes itself.
      capacityKWh: null,
      // Recoupling multiplies and divides, which can leave a last-digit difference.
      roundTripEfficiency: Number(battery.roundTripEfficiency.toFixed(9)),
    },
  });
}
