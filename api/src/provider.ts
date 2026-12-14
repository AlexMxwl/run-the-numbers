import type { Conditions } from "@rtn/domain";
import type { PlaneOrientation } from "./synthetic/solar.ts";

/** The kinds of tariff a simulation can run on. */
export type TariffKind = "flat" | "time-of-use" | "ev-time-of-use" | "dynamic";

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
