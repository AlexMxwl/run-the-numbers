import { DEFAULT_BATTERY, DEFAULT_DC_BATTERY } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import { defaultInputs, problems, toHousehold, withBatteryCoupling } from "#src/inputs/inputs.ts";
import {
  RANKED_STRATEGIES,
  batteryFor,
  deviceSets,
  hasFlexibleDevice,
  inputsFor,
  rankingBatch,
  rankingKey,
  strategiesFor,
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
    const inputs = { ...defaultInputs(), weatherYears: 1, devices: { ...none, heatPump: true } };
    expect(rankingBatch(inputs).map(({ variant }) => variant.deviceSet.key)).toEqual([
      "none",
      // One strategy (time of use) on each tariff: with no solar, self-consumption is not run.
      ...Array(3).fill("none/heat-pump"),
    ]);
  });
});

describe("variants", () => {
  it("runs 98 setups with every device on offer, none of them twice", () => {
    const all = variants();
    // 112 before pruning: 3 tariffs × (18 flexible sets × 2 strategies + 1 solar-only set) + the
    // baseline, which leaves 82; then 16 on the EV tariff, for the 10 sets with an EV.
    expect(all).toHaveLength(98);
    expect(new Set(all.map((variant) => variant.id)).size).toBe(all.length);
    for (const variant of all) {
      expect(variant.strategy === null).toBe(!hasFlexibleDevice(variant.deviceSet.devices));
    }
  });

  it("never runs self-consumption without solar", () => {
    for (const variant of variants()) {
      if (!variant.deviceSet.devices.solar) expect(variant.strategy).not.toBe("self-consumption");
    }
  });

  it("runs the EV tariff only for sets with an EV", () => {
    const onEvTariff = variants().filter((variant) => variant.tariff === "ev-time-of-use");
    expect(onEvTariff.length).toBeGreaterThan(0);
    for (const variant of onEvTariff) expect(variant.deviceSet.devices.ev).toBe(true);
  });

  it("never runs a battery without solar on the flat tariff", () => {
    for (const variant of variants()) {
      const { solar, battery } = variant.deviceSet.devices;
      if (battery && !solar) expect(variant.tariff).not.toBe("flat");
    }
  });

  it("runs both strategies on the flat tariff only when there is solar and an EV", () => {
    for (const variant of variants().filter((variant) => variant.tariff === "flat")) {
      const both = strategiesFor(variant.deviceSet.devices, "flat").length === 2;
      expect(both).toBe(variant.deviceSet.devices.solar && variant.deviceSet.devices.ev);
    }
  });

  it("still runs both strategies with solar on a tariff with cheap hours", () => {
    const devices = { solar: true, battery: true, heatPump: false, ev: false };
    expect(strategiesFor(devices, "time-of-use")).toEqual(RANKED_STRATEGIES);
    expect(strategiesFor(devices, "dynamic")).toEqual(RANKED_STRATEGIES);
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

  it("runs every variant once in each year of weather, a year at a time, each on its own seed", () => {
    const inputs = { ...defaultInputs(), seed: 7, weatherYears: 3 };
    const batch = rankingBatch(inputs);
    const count = variants(inputs.devices).length;
    expect(batch).toHaveLength(3 * count);
    expect(batch.map(({ year }) => year)).toEqual([
      ...Array<number>(count).fill(0),
      ...Array<number>(count).fill(1),
      ...Array<number>(count).fill(2),
    ]);
    expect(batch.map(({ scenario }) => scenario.synthetic.seed)).toEqual(
      batch.map(({ year }) => 7 + year),
    );
    expect(new Set(batch.map(({ scenario }) => scenario.id)).size).toBe(batch.length);
  });

  it("gives every scenario a baseline and an id from its variant and year", () => {
    for (const { variant, year, scenario } of rankingBatch(defaultInputs())) {
      expect(scenario.id).toBe(`${variant.id}|year-${year}`);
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

  it("ignores gas and petrol prices, which are priced again without a run", () => {
    const inputs = defaultInputs();
    const prices = { ...inputs.fossil.prices, gasPencePerKWh: 5, scrapGasStandingCharge: false };
    expect(rankingKey({ ...inputs, fossil: { ...inputs.fossil, prices } })).toBe(
      rankingKey(inputs),
    );
    // The boiler changes the gas burned, so it still needs a run.
    const boiler = { ...inputs.fossil.boiler, efficiency: 0.7 };
    expect(rankingKey({ ...inputs, fossil: { ...inputs.fossil, boiler } })).not.toBe(
      rankingKey(inputs),
    );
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
