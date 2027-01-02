import { BUNDLED_DATASET, type Dataset } from "@rtn/data";
import { currentVersion, readRelease, releaseVersions } from "@rtn/data/releases";
import { describe, expect, it } from "vite-plus/test";
import { BUNDLED_DEFAULTS } from "#src/defaults.ts";
import { readReleaseDefaults } from "#src/older-release.ts";

const read = (release: Dataset) => readReleaseDefaults(release, BUNDLED_DATASET);
const filledKeys = (release: Dataset) => read(release).filled.map(({ key }) => key);

/** Values first given in 0.6.0, with cooking. */
const COOKING = [
  "cooking.today",
  "cooking.electricCookerKWh",
  "cooking.mixedCookerElectricKWh",
  "cooking.mixedCookerGasKWh",
  "cooking.gasCookerKWh",
  "cooking.weekdayHourly",
  "cooking.weekendHourly",
  "cooking.shareOfLoadShape",
  "costs.cooking.hobPounds",
  "costs.cooking.ovenPounds",
  "costs.cooking.workPounds",
  "embodied.hobKg",
  "embodied.ovenKg",
];

/** Given first in 0.8.0. The premium it applies to does not fall in older releases, so it changes nothing. */
const EV_PARITY = "costs.ev.priceParityAfterYears";

/** Given first in 0.9.0, for marginal carbon accounting, which no older release has. */
const MARGINAL = ["marginalCarbon.firstYear", "marginalCarbon.longRun"];

describe("readReleaseDefaults", () => {
  it("reads the current dataset as it is", () => {
    expect(read(BUNDLED_DATASET)).toEqual({ defaults: BUNDLED_DEFAULTS, filled: [] });
  });

  // A new release that renames a value fails here if older ones can no longer be read.
  it.each(releaseVersions())("reads release %s", (version) => {
    expect(() => read(readRelease(version))).not.toThrow();
  });

  it("has nothing to fill in for the current release", () => {
    expect(filledKeys(readRelease(currentVersion()))).toEqual([]);
  });

  it("fills in only what a release lacks and cannot be converted", () => {
    expect(filledKeys(readRelease("0.5.0")).sort()).toEqual(
      [...COOKING, EV_PARITY, ...MARGINAL].sort(),
    );
    expect(filledKeys(readRelease("0.1.0")).sort()).toEqual(
      [...COOKING, EV_PARITY, ...MARGINAL, "hotWater.legionellaStartSlot"].sort(),
    );
  });

  it("names a filled value by its group and label", () => {
    expect(read(readRelease("0.1.0")).filled).toContainEqual({
      key: "hotWater.legionellaStartSlot",
      group: "Hot water cylinder",
      label: "Legionella cycle starts",
    });
  });

  it("uses the release's own values, not the current ones", () => {
    const release = readRelease("0.5.0");
    const gains = release.groups.find(({ key }) => key === "building")!.values.otherGainsKW!.value;
    expect(gains).not.toBe(BUNDLED_DEFAULTS.heating.building.otherGainsKW);
    expect(read(release).defaults.heating.building.otherGainsKW).toBe(gains);
  });

  it("converts an hourly profile to half-hours", () => {
    const release = readRelease("0.1.0");
    const { weekdayHourly } = release.groups.find(({ key }) => key === "applianceLoad")!.values;
    const hours = weekdayHourly!.value as number[];
    const { weekdayHalfHourly } = read(release).defaults.applianceLoad;
    expect(weekdayHalfHourly).toHaveLength(48);
    expect(weekdayHalfHourly.filter((_, slot) => slot % 2 === 0)).toEqual(hours);
    expect(weekdayHalfHourly.filter((_, slot) => slot % 2 === 1)).toEqual(hours);
  });

  it("converts the reheat share to the temperature it stood for", () => {
    const { hotWater } = read(readRelease("0.1.0")).defaults.heating;
    const { reheatBelowTemperatureC, setpointC, coldWaterC } = hotWater;
    expect((reheatBelowTemperatureC - coldWaterC) / (setpointC - coldWaterC)).toBeCloseTo(0.6, 6);
  });

  it("keeps an older release's one battery price, whatever the size and with or without solar", () => {
    expect(read(readRelease("0.5.0")).defaults.lifetimeCosts.battery).toMatchObject({
      fixedPounds: 8900,
      perKWhPounds: 0,
      withSolarSavingPounds: 0,
    });
  });

  it("keeps an older release's EV premium the same throughout", () => {
    expect(read(readRelease("0.7.0")).defaults.lifetimeCosts.ev.premiumFalls).toBe(false);
  });

  it("does not use a value whose unit has changed since", () => {
    const release: Dataset = {
      ...BUNDLED_DATASET,
      groups: BUNDLED_DATASET.groups.map((group) =>
        group.key === "grid"
          ? {
              ...group,
              values: {
                ...group.values,
                importKW: { ...group.values.importKW!, unit: "W", value: 23000 },
              },
            }
          : group,
      ),
    };
    expect(read(release).defaults.grid.importKW).toBe(BUNDLED_DEFAULTS.grid.importKW);
    expect(filledKeys(release)).toEqual(["grid.importKW"]);
  });
});
