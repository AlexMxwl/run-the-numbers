/**
 * The battery sizes a ranking tries. Home batteries are sold in stackable
 * modules, so sizes go up in whole steps rather than smoothly.
 *
 * Module sizes on the UK market, late 2026:
 * - Fox ESS EQ4800: 4.66 kWh a module, up to 9 in series; EP6 and EP12:
 *   5.76 and 11.52 kWh, up to 4 in parallel (Glow Green).
 * - Sigenergy SigenStor: 5.2 or 7.8 kWh usable a module, up to 6 under one
 *   controller (Heatable).
 * - Huawei LUNA2000-S1: 5 and 7 kWh packs combined, 5 to 21 kWh (Huawei).
 * - SolaX T-BAT H 3.0: about 3.1 kWh a module, 3.1 to 12.3 kWh (SolaX).
 * - Tesla Powerwall 3: 13.5 kWh, with up to three 13.5 kWh expansion packs (Octopus).
 * Most add about 5 kWh a module and the smallest about 2.5 to 3 kWh, so a
 * 2.5 kWh step covers both.
 *
 * Power: Huawei rates each 6.9 kWh module at 3.5 kW, about 0.5 kW for each
 * kWh, and the default 10 kWh, 5 kW battery is the same. The battery's own
 * power setting, its inverter's, caps the total.
 *
 * Manufacture: LFP cells emit 54 to 69 kgCO2e a kWh to make, 62 at the
 * median (Peiseler et al., Nature Communications 15, 10301, 2024). The
 * casing, management system and wiring of a pack add to that; 80 kgCO2e a
 * kWh is a judgement, not a measured figure. It is spread over the battery's
 * life, so a battery that lasts 12 years carries a twelfth of it each year.
 */
import type { BatteryParams } from "@rtn/domain";

export interface BatterySizing {
  /** Sizes go up in these steps, from one step up to the largest, kWh. */
  readonly stepKWh: number;
  /** The largest size tried, kWh. */
  readonly largestKWh: number;
  /** Charge and discharge power each kWh of modules brings, kW, up to the battery's own power. */
  readonly kWPerKWh: number;
  /** Carbon emitted making each kWh of usable capacity, kgCO2e. */
  readonly manufactureKgPerKWh: number;
}

export const DEFAULT_BATTERY_SIZING: BatterySizing = {
  stepKWh: 2.5,
  largestKWh: 30,
  kWPerKWh: 0.5,
  manufactureKgPerKWh: 80,
};

/** Every size a ranking may try, smallest first: whole steps up to the largest. At least one. */
export function batterySizes(sizing: BatterySizing): number[] {
  const step = Math.max(0.1, sizing.stepKWh);
  const count = Math.max(1, Math.floor(sizing.largestKWh / step + 1e-9));
  // Rounded so 3 × 0.1 reads 0.3, not 0.30000000000000004.
  return Array.from({ length: count }, (_, index) => Number((step * (index + 1)).toFixed(6)));
}

/** The battery at this size: its power grows with its modules, up to its own limit. */
export function sizedBattery(
  battery: BatteryParams,
  capacityKWh: number,
  sizing: BatterySizing,
): BatteryParams {
  return {
    ...battery,
    capacityKWh,
    powerKW: Math.min(battery.powerKW, capacityKWh * sizing.kWPerKWh),
  };
}

/** Carbon from making a battery of this size, spread evenly over its life, kgCO2e a year. */
export function manufactureKgPerYear(
  capacityKWh: number,
  sizing: BatterySizing,
  lifetimeYears: number,
): number {
  return (capacityKWh * sizing.manufactureKgPerKWh) / Math.max(1, lifetimeYears);
}
