/**
 * Runs today's simulation on an older release of the dataset. A release never
 * changes once published, but the simulation goes on to need values it lacks,
 * or to take one in another form. Those are converted from what the release
 * does say where they can be, and otherwise filled in from the current one.
 */
import { type Dataset, type JsonValue, type Value, valueKey, valueShape } from "@rtn/data";
import { type Defaults, readDefaults } from "./defaults.ts";

/** A value taken from the current release, as the older one does not have it. */
export interface FilledValue {
  readonly key: string;
  /** The title of the group it is in, such as "Hot water cylinder". */
  readonly group: string;
  readonly label: string;
}

export interface ReleaseDefaults {
  readonly defaults: Defaults;
  /** Values the release lacks, in the order the current one lists them. */
  readonly filled: readonly FilledValue[];
}

/** A value in the form it takes today, or undefined if the release does not have what it needs. */
type Conversion = (old: (key: string) => JsonValue | undefined) => JsonValue | undefined;

/** An hourly profile as a half-hourly one, each hour's value held for both halves. */
const halfHourly =
  (key: string): Conversion =>
  (old) => {
    const hours = old(key);
    return Array.isArray(hours)
      ? (hours as JsonValue[]).flatMap((value) => [value, value])
      : undefined;
  };

const hasOneBatteryPrice = (old: (key: string) => JsonValue | undefined) =>
  old("costs.battery.pricePounds") !== undefined;

/**
 * Values that replaced one of another name, by today's key. Add to these when
 * a release renames a value or changes its form, if the old one still gives it.
 */
const CONVERSIONS: Readonly<Record<string, Conversion>> = {
  // Hourly up to 0.4.0.
  "applianceLoad.weekdayHalfHourly": halfHourly("applianceLoad.weekdayHourly"),
  "applianceLoad.weekendHalfHourly": halfHourly("applianceLoad.weekendHourly"),
  // Up to 0.4.0, the share of the heat a full cylinder holds above cold water.
  "hotWater.reheatBelowTemperatureC": (old) => {
    const share = old("hotWater.reheatBelowFraction");
    const setpoint = old("hotWater.setpointC");
    const cold = old("hotWater.coldWaterC");
    if (typeof share !== "number" || typeof setpoint !== "number" || typeof cold !== "number")
      return undefined;
    // Rounded so that no floating-point remainder shows in the settings.
    return Number((cold + share * (setpoint - cold)).toFixed(6));
  },
  // Up to 0.7.0, an EV's premium was the same however far ahead it was bought.
  "costs.ev.premiumFalls": () => false,
  // Up to 0.6.0, one price whatever the battery's size, and nothing off for fitting it with solar.
  "costs.battery.fixedPounds": (old) => old("costs.battery.pricePounds"),
  "costs.battery.perKWhPounds": (old) => (hasOneBatteryPrice(old) ? 0 : undefined),
  "costs.battery.withSolarSavingPounds": (old) => (hasOneBatteryPrice(old) ? 0 : undefined),
};

/** The defaults in any release up to the current one, with whatever it lacks filled in. */
export function readReleaseDefaults(release: Dataset, current: Dataset): ReleaseDefaults {
  const values = new Map<string, Value>(
    release.groups.flatMap((group) =>
      Object.entries(group.values).map(([name, value]) => [valueKey(group, name), value] as const),
    ),
  );
  const old = (key: string) => values.get(key)?.value;
  const filled: FilledValue[] = [];

  /** Today's entry for a value, holding what the older release says it is. */
  function fit(key: string, group: string, today: Value): Value {
    const found = values.get(key);
    // Under another unit or shape the same key means something else, so it cannot be used as it is.
    if (
      found !== undefined &&
      found.unit === today.unit &&
      valueShape(found.value) === valueShape(today.value)
    )
      return found;
    const converted = CONVERSIONS[key]?.(old);
    if (converted !== undefined) return { ...today, value: converted };
    filled.push({ key, group, label: today.label });
    return today;
  }

  const groups = current.groups.map((group) => ({
    ...group,
    values: Object.fromEntries(
      Object.entries(group.values).map(([name, today]) => [
        name,
        fit(valueKey(group, name), group.title, today),
      ]),
    ),
  }));
  return { defaults: readDefaults({ ...current, groups }), filled };
}
