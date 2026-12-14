import type { TariffKind } from "@rtn/api";
import type { GridPathway } from "@rtn/domain";
import type { StrategyName } from "@rtn/worker";

/** How tariffs and strategies are named on the page. */
export const TARIFF_NAMES: Record<TariffKind, string> = {
  flat: "Flat",
  "time-of-use": "Time of use",
  "ev-time-of-use": "EV time of use",
  dynamic: "Dynamic",
};

export const STRATEGY_NAMES: Record<StrategyName, string> = {
  "self-consumption": "Self-consumption",
  "time-of-use": "Time-of-use",
};

/** NESO's Future Energy Scenarios 2025 pathways, and the grid staying as it is. */
export const GRID_PATHWAY_NAMES: Record<GridPathway, string> = {
  today: "Today's grid throughout",
  "holistic-transition": "Holistic Transition",
  "electric-engagement": "Electric Engagement",
  "hydrogen-evolution": "Hydrogen Evolution",
  "falling-behind": "Falling Behind",
};
