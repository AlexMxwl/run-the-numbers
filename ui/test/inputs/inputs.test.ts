import { DEFAULT_BATTERY, DEFAULT_DC_BATTERY, deviceCombinations } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import {
  type Inputs,
  defaultInputs,
  problems,
  toHousehold,
  toScenario,
  withBatteryCoupling,
} from "#src/inputs/inputs.ts";

/** Every device selection, including none, on both battery couplings. */
function everySelection(): Inputs[] {
  const selections = [
    { solar: false, battery: false, heatPump: false, ev: false },
    ...deviceCombinations(),
  ];
  return selections.flatMap((devices) =>
    (["ac", "dc"] as const).map((coupling) => ({
      ...withBatteryCoupling(defaultInputs(), coupling),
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
    const inputs = { ...defaultInputs(), batteryCoupling: "dc" as const };
    expect(inputs.battery.coupling).not.toBe("dc");
    expect(toHousehold(inputs).battery?.coupling).toBe("dc");
  });

  it("resets the battery to that coupling's defaults when the coupling changes", () => {
    const edited = { ...defaultInputs(), battery: { ...DEFAULT_BATTERY, capacityKWh: 3 } };
    expect(withBatteryCoupling(edited, "dc").battery).toEqual(DEFAULT_DC_BATTERY);
    expect(withBatteryCoupling(edited, "ac").battery).toEqual(DEFAULT_BATTERY);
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
    const inputs = defaultInputs();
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
      ...defaultInputs(),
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
