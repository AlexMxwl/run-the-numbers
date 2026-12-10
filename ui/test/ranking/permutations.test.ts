import { DEFAULT_BATTERY, DEFAULT_DC_BATTERY } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import { defaultInputs, problems, toHousehold, withBatteryCoupling } from "#src/inputs/inputs.ts";
import {
  RANKED_STRATEGIES,
  RANKED_TARIFFS,
  batteryFor,
  deviceSets,
  hasFlexibleDevice,
  inputsFor,
  rankingBatch,
  rankingKey,
  variants,
} from "#src/ranking/permutations.ts";

describe("device sets", () => {
  it("lists 20 distinct sets: 5 power choices, with or without a heat pump and an EV", () => {
    const sets = deviceSets();
    expect(sets).toHaveLength(20);
    expect(new Set(sets.map((set) => set.key)).size).toBe(20);
    expect(new Set(sets.map((set) => set.label)).size).toBe(20);
  });

  it("never puts a DC battery without solar", () => {
    for (const set of deviceSets()) {
      if (set.batteryCoupling === "dc") expect(set.devices.solar).toBe(true);
      expect(set.batteryCoupling !== null).toBe(set.devices.battery);
    }
  });

  it("includes today's home, with no devices, once", () => {
    const empty = deviceSets().filter((set) => !Object.values(set.devices).some(Boolean));
    expect(empty.map((set) => [set.key, set.label])).toEqual([["none", "No devices"]]);
  });
});

describe("limiting the devices on offer", () => {
  const none = { solar: false, battery: false, heatPump: false, ev: false };

  it("always keeps today's home, even with nothing on offer", () => {
    expect(deviceSets(none).map((set) => set.key)).toEqual(["none"]);
    expect(variants(none).map((variant) => variant.id)).toEqual(["none|flat|none"]);
  });

  it("offers solar with a DC battery only when both are on offer", () => {
    const keys = (offered: typeof none) => deviceSets(offered).map((set) => set.key);
    expect(keys({ ...none, battery: true })).toEqual(["none", "ac-battery"]);
    expect(keys({ ...none, solar: true })).toEqual(["none", "solar"]);
    expect(keys({ ...none, solar: true, battery: true })).toEqual([
      "none",
      "solar",
      "ac-battery",
      "solar+ac-battery",
      "solar+dc-battery",
    ]);
  });

  it("uses only offered devices, and every combination of them", () => {
    const offered = { solar: true, battery: false, heatPump: true, ev: false };
    const sets = deviceSets(offered);
    expect(sets.map((set) => set.key)).toEqual([
      "none",
      "solar",
      "none/heat-pump",
      "solar/heat-pump",
    ]);
    for (const set of sets) {
      expect(set.devices.battery || set.devices.ev).toBe(false);
    }
  });

  it("runs only the offered devices from the page's selection", () => {
    const inputs = { ...defaultInputs(), devices: { ...none, heatPump: true } };
    expect(rankingBatch(inputs).map(({ variant }) => variant.deviceSet.key)).toEqual([
      "none",
      ...Array(6).fill("none/heat-pump"),
    ]);
  });
});

describe("variants", () => {
  it("runs every tariff but the baseline's, and both strategies only when there is something to schedule", () => {
    const all = variants();
    const flexible = deviceSets().filter((set) => hasFlexibleDevice(set.devices)).length;
    const fixed = deviceSets().length - flexible;
    expect(flexible).toBe(18);
    // Today's home runs once, on the flat tariff; every other set runs on every tariff.
    expect(all).toHaveLength(
      RANKED_TARIFFS.length * (flexible * RANKED_STRATEGIES.length + fixed - 1) + 1,
    );
    expect(new Set(all.map((variant) => variant.id)).size).toBe(all.length);
    for (const variant of all) {
      expect(variant.strategy === null).toBe(!hasFlexibleDevice(variant.deviceSet.devices));
    }
  });

  it("turns every variant into inputs the page would accept", () => {
    for (const variant of variants()) {
      const inputs = inputsFor(defaultInputs(), variant);
      expect(problems(inputs)).toEqual([]);
      const household = toHousehold(inputs);
      expect(household.battery?.coupling ?? null).toBe(variant.deviceSet.batteryCoupling);
      expect(inputs.tariff).toBe(variant.tariff);
    }
  });

  it("gives every scenario a baseline and the variant's id", () => {
    for (const { variant, scenario } of rankingBatch(defaultInputs())) {
      expect(scenario.id).toBe(variant.id);
      expect(scenario.baseline).toBeDefined();
      expect(scenario.conditions.tariff).toBe(variant.tariff);
    }
  });
});

describe("recoupling the battery", () => {
  it("turns the default AC battery into the default DC one and back", () => {
    const ac = defaultInputs();
    expect(batteryFor(ac, "dc").roundTripEfficiency).toBeCloseTo(
      DEFAULT_DC_BATTERY.roundTripEfficiency,
      12,
    );
    const dc = withBatteryCoupling(defaultInputs(), "dc");
    expect(batteryFor(dc, "ac").roundTripEfficiency).toBeCloseTo(
      DEFAULT_BATTERY.roundTripEfficiency,
      12,
    );
  });

  it("keeps the page's capacity and power", () => {
    const inputs = { ...defaultInputs(), battery: { ...DEFAULT_BATTERY, capacityKWh: 13.5 } };
    expect(batteryFor(inputs, "dc")).toMatchObject({ capacityKWh: 13.5, coupling: "dc" });
  });
});

describe("ranking key", () => {
  it("ignores the tariff, strategy and coupling a ranking varies", () => {
    const inputs = defaultInputs();
    for (const variant of variants()) {
      const varied = { ...inputsFor(inputs, variant), devices: inputs.devices };
      expect(rankingKey(varied)).toBe(rankingKey(inputs));
    }
  });

  it("changes with the devices on offer", () => {
    const inputs = defaultInputs();
    const fewer = { ...inputs, devices: { ...inputs.devices, ev: false } };
    expect(rankingKey(fewer)).not.toBe(rankingKey(inputs));
  });

  it("changes with the household", () => {
    const inputs = defaultInputs();
    expect(rankingKey({ ...inputs, seed: inputs.seed + 1 })).not.toBe(rankingKey(inputs));
  });
});
