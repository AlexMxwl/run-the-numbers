import { deviceCombinations } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import {
  type Inputs,
  defaultInputs,
  problems,
  toHousehold,
  toScenario,
  withBatteryCoupling,
  withDefaults,
} from "#src/inputs/inputs.ts";
import { BUNDLED_DEFAULTS } from "@rtn/api";

/** Every device selection, including none, on both battery couplings. */
function everySelection(): Inputs[] {
  const selections = [
    { solar: false, battery: false, heatPump: false, ev: false },
    ...deviceCombinations(),
  ];
  return selections.flatMap((devices) =>
    (["ac", "dc"] as const).map((coupling) => ({
      ...withBatteryCoupling(defaultInputs(BUNDLED_DEFAULTS), coupling, BUNDLED_DEFAULTS),
      devices,
    })),
  );
}

describe("inputs to household", () => {
  it("includes a device exactly when it is ticked", () => {
    for (const inputs of everySelection()) {
      const household = toHousehold(inputs);
      expect(household.solar !== null).toBe(inputs.devices.solar);
      expect(household.battery !== null).toBe(inputs.devices.battery);
      expect(household.heating !== null).toBe(inputs.devices.heatPump);
      expect(household.ev !== null).toBe(inputs.devices.ev);
    }
  });

  it("takes the battery's coupling from the coupling choice, not the battery settings", () => {
    const inputs = { ...defaultInputs(BUNDLED_DEFAULTS), batteryCoupling: "dc" as const };
    expect(inputs.battery.coupling).not.toBe("dc");
    expect(toHousehold(inputs).battery?.coupling).toBe("dc");
  });

  it("resets the battery to that coupling's defaults when the coupling changes", () => {
    const edited = {
      ...defaultInputs(BUNDLED_DEFAULTS),
      battery: { ...BUNDLED_DEFAULTS.battery, capacityKWh: 3 },
    };
    expect(withBatteryCoupling(edited, "dc", BUNDLED_DEFAULTS).battery).toEqual(
      BUNDLED_DEFAULTS.dcBattery,
    );
    expect(withBatteryCoupling(edited, "ac", BUNDLED_DEFAULTS).battery).toEqual(
      BUNDLED_DEFAULTS.battery,
    );
  });
});

describe("moving to another release's defaults", () => {
  const older = {
    ...BUNDLED_DEFAULTS,
    applianceLoad: { ...BUNDLED_DEFAULTS.applianceLoad, annualKWh: 2700 },
    solar: { ...BUNDLED_DEFAULTS.solar, peakKW: 3 },
  };
  const start = defaultInputs(BUNDLED_DEFAULTS);

  it("takes every default when nothing was changed, and goes back again", () => {
    const moved = withDefaults(start, BUNDLED_DEFAULTS, older);
    expect(moved).toEqual(defaultInputs(older));
    // The same text, not only the same values, as a ranking's key is made from it.
    expect(JSON.stringify(withDefaults(moved, older, BUNDLED_DEFAULTS))).toBe(
      JSON.stringify(start),
    );
  });

  it("keeps what was changed on the page, and moves the rest of the same group", () => {
    const changed = {
      ...start,
      devices: { ...start.devices, ev: false },
      seed: 7,
      solar: { ...start.solar, inverterKW: 9 },
    };
    const moved = withDefaults(changed, BUNDLED_DEFAULTS, older);
    expect(moved.devices.ev).toBe(false);
    expect(moved.seed).toBe(7);
    expect(moved.solar).toEqual({ ...older.solar, inverterKW: 9 });
    expect(moved.applianceLoad.annualKWh).toBe(2700);
  });
});

describe("problems", () => {
  it("flags a DC-coupled battery without solar, and nothing else", () => {
    for (const inputs of everySelection()) {
      const { devices } = inputs;
      const needsSolar = devices.battery && inputs.batteryCoupling === "dc" && !devices.solar;
      expect(problems(inputs).length).toBe(needsSolar ? 1 : 0);
    }
  });

  it("flags a tariff the home cannot take", () => {
    const inputs = defaultInputs(BUNDLED_DEFAULTS);
    const noHeatPump = { ...inputs, devices: { ...inputs.devices, heatPump: false } };
    expect(problems({ ...noHeatPump, tariff: "heat-pump" })).toEqual([
      "The Heat Pump Tariff is only for homes with a heat pump.",
    ]);
    expect(problems({ ...noHeatPump, tariff: "economy-7" })).toEqual([]);
  });
});

describe("inputs to scenario", () => {
  it("passes the site, tariff, strategy and seed through unchanged", () => {
    const inputs: Inputs = {
      ...defaultInputs(BUNDLED_DEFAULTS),
      site: {
        year: 2030,
        latitudeDeg: 57,
        longitudeDeg: -4,
        tiltDeg: 20,
        azimuthDeg: -45,
        albedo: 0.3,
      },
      tariff: "dynamic",
      strategy: "time-of-use",
      seed: 7,
    };
    const scenario = toScenario(inputs, "x");
    expect(scenario.id).toBe("x");
    expect(scenario.strategy).toBe("time-of-use");
    expect(scenario.conditions).toEqual({
      year: 2030,
      latitudeDeg: 57,
      longitudeDeg: -4,
      plane: { tiltDeg: 20, azimuthDeg: -45, albedo: 0.3 },
      tariff: "dynamic",
    });
    expect(scenario.synthetic.seed).toBe(7);
    expect(scenario.synthetic.dynamicTariff).toBe(inputs.dynamicTariff);
  });
});
