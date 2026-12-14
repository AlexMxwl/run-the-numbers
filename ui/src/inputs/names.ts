import { TARIFF_REQUIRES, type TariffKind } from "@rtn/api";
import type { DeviceSelection, GridPathway } from "@rtn/domain";
import type { StrategyName } from "@rtn/worker";

/**
 * How tariffs and strategies are named on the page. A tariff's name is
 * followed by "Tariff" where it stands alone, such as a settings heading.
 */
export const TARIFF_NAMES: Record<TariffKind, string> = {
  flat: "Flat",
  "economy-7": "Economy 7",
  "heat-pump": "Heat Pump",
  ev: "EV",
  solar: "Solar",
  dynamic: "Dynamic",
};

const DEVICE_WORDS: Record<keyof DeviceSelection, string> = {
  solar: "solar panels",
  battery: "a battery",
  heatPump: "a heat pump",
  ev: "an EV",
};

/** The device a home needs for a tariff, in words, or null for a tariff open to any home. */
export function tariffNeeds(tariff: TariffKind): string | null {
  const device = TARIFF_REQUIRES[tariff];
  return device === null ? null : DEVICE_WORDS[device];
}

export const STRATEGY_NAMES: Record<StrategyName, string> = {
  "self-consumption": "Self-consumption",
  "time-of-use": "Time-of-use",
};

/** NESO's Future Energy Scenarios 2025 pathways, and the grid staying as it is. */
export const GRID_PATHWAY_NAMES: Record<GridPathway, string> = {
  today: "Today's grid",
  "holistic-transition": "Holistic Transition",
  "electric-engagement": "Electric Engagement",
  "hydrogen-evolution": "Hydrogen Evolution",
  "falling-behind": "Falling Behind",
};
