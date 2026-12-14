import type { TariffKind } from "@rtn/api";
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
