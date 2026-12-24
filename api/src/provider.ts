import type { Conditions, DeviceSelection } from "@rtn/domain";
import type { PlaneOrientation } from "./synthetic/solar.ts";

/** The kinds of tariff a simulation can run on. */
export type TariffKind = "flat" | "economy-7" | "heat-pump" | "ev" | "solar" | "dynamic";

/** Every tariff, in the order the page lists them. */
export const TARIFF_KINDS: readonly TariffKind[] = [
  "flat",
  "economy-7",
  "heat-pump",
  "ev",
  "solar",
  "dynamic",
];

/**
 * The device a home needs before it can take each tariff, or null for a
 * tariff open to any home. Suppliers offer their heat pump, EV and solar
 * tariffs only to homes with one, and a dynamic price only pays with a
 * battery to move use away from the expensive half-hours.
 */
export const TARIFF_REQUIRES: Record<TariffKind, keyof DeviceSelection | null> = {
  flat: null,
  "economy-7": null,
  "heat-pump": "heatPump",
  ev: "ev",
  solar: "solar",
  dynamic: "battery",
};

/** Whether a home with these devices can take the tariff. */
export function canTakeTariff(tariff: TariffKind, devices: DeviceSelection): boolean {
  const required = TARIFF_REQUIRES[tariff];
  return required === null || devices[required];
}

/** What a simulation needs to know to fetch or generate its conditions. */
export interface ConditionsRequest {
  readonly year: number;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  /** Orientation of the solar panels that irradiance is reported for. */
  readonly plane: PlaneOrientation;
  readonly tariff: TariffKind;
}

/**
 * A source of external conditions. Synthetic generators implement it now;
 * real weather, carbon intensity and tariff APIs will implement it later, so
 * the rest of the system does not change when they arrive.
 */
export interface ConditionsProvider {
  getConditions(request: ConditionsRequest): Promise<Conditions>;
}
