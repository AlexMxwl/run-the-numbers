import { describe, expect, it } from "vite-plus/test";
import { account } from "#src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import type { ControlStrategy } from "#src/control/strategy.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import { STEP_HOURS, STEPS_PER_DAY } from "#src/shared/time.ts";
import type { BatteryCoupling } from "#src/simulation/devices/battery.ts";
import {
  CHANNELS,
  type SimulationRecord,
  calculationCount,
  createRecord,
  simulate,
} from "#src/simulation/engine.ts";
import {
  type DeviceSelection,
  type HouseholdConfig,
  deviceCombinations,
} from "#src/simulation/household.ts";
import { ALL_DEVICES, roughYear, smoothYear } from "../test-conditions.ts";
import { TEST_BATTERY, TEST_DC_BATTERY, TEST_SOLAR, testHousehold } from "../test-household.ts";

/** The rule checks run on both the smooth and the rough year (see test-conditions.ts). */
const TEST_YEARS = {
  smooth: smoothYear("time-of-use"),
  rough: roughYear(),
};
const conditions = TEST_YEARS.smooth;
const strategies: (() => ControlStrategy)[] = [
  () => new SelfConsumptionStrategy(),
  () => new TimeOfUseStrategy(),
];
const TOLERANCE_KWH = 1e-4;

const label = (devices: DeviceSelection) =>
  Object.entries(devices)
    .filter(([, on]) => on)
    .map(([name]) => name)
    .join("+");

/**
 * A household whose inverter is too small for its panels, so it clips on
 * sunny days, and which can or cannot store clipped solar in a DC battery.
 */
function withSmallInverter(household: HouseholdConfig, storesClippedSolar = true): HouseholdConfig {
  return household.solar
    ? { ...household, solar: { ...household.solar, inverterKW: 1.5, storesClippedSolar } }
    : household;
}

/**
 * List every step of a run that breaks a rule, as readable messages. Every
 * expected value is worked out from the household's own parameters.
 */
function ruleBreaks(
  household: HouseholdConfig,
  conditions: Conditions,
  record: SimulationRecord,
): string[] {
  const wrong: string[] = [];
  const { solar, battery, ev } = household;
  const dc = battery?.coupling === "dc";
  // Energy = power × time: kW × hours per step = kWh per step.
  const inverterStepKWh = solar ? solar.inverterKW * STEP_HOURS : 0;
  const inverterEfficiency = solar ? solar.inverterEfficiency : 1;
  const rectifierEfficiency = solar ? solar.rectifierEfficiency : 1;
  const oneWayEfficiency = battery ? Math.sqrt(battery.roundTripEfficiency) : 1;
  let previousStoredKWh = battery ? battery.capacityKWh * battery.reserveFraction : 0;

  for (let step = 0; step < conditions.steps; step++) {
    const fail = (message: string) => wrong.push(`step ${step}: ${message}`);
    const solarAc = record.solarKWh[step]!;
    const solarToBattery = record.solarToBatteryKWh[step]!;
    const charge = record.batteryChargeKWh[step]!;
    const discharge = record.batteryDischargeKWh[step]!;
    const clipped = record.solarClippedKWh[step]!;

    // 1. The home's AC wiring balances: energy in equals energy out.
    const sourcesKWh = solarAc + record.gridImportKWh[step]! + discharge;
    const sinksKWh =
      record.applianceLoadKWh[step]! +
      record.heatingKWh[step]! +
      record.hotWaterKWh[step]! +
      record.legionellaKWh[step]! +
      record.evChargeKWh[step]! +
      charge +
      record.gridExportKWh[step]!;
    if (Math.abs(sourcesKWh - sinksKWh) > TOLERANCE_KWH) fail("AC wiring does not balance");
    if (record.gridImportKWh[step]! > 0 && record.gridExportKWh[step]! > 0) {
      fail("importing and exporting at once");
    }

    // The grid connection's limits hold. Export never goes over; import only goes over to meet
    // fixed loads, and then by exactly the amount recorded as over the limit.
    const exportLimit = household.grid.exportKW * STEP_HOURS;
    const importLimit = household.grid.importKW * STEP_HOURS;
    const overLimit = record.gridImportOverLimitKWh[step]!;
    if (record.gridExportKWh[step]! > exportLimit + TOLERANCE_KWH) fail("export over its limit");
    if (
      Math.abs(Math.max(0, record.gridImportKWh[step]! - importLimit) - overLimit) > TOLERANCE_KWH
    )
      fail("import over its limit not recorded");
    if (overLimit > TOLERANCE_KWH) {
      // The legionella cycle runs at a set time, so it counts as fixed load.
      const fixedLoad =
        record.applianceLoadKWh[step]! +
        record.heatingKWh[step]! +
        record.hotWaterKWh[step]! +
        record.legionellaKWh[step]!;
      if (charge > TOLERANCE_KWH && !dc) fail("charging the battery while over the import limit");
      if (record.evChargeKWh[step]! > TOLERANCE_KWH)
        fail("charging the EV while over the import limit");
      if (fixedLoad < importLimit) fail("over the import limit with fixed load below it");
    }
    if (record.solarCurtailedKWh[step]! > TOLERANCE_KWH) {
      if (record.gridExportKWh[step]! < exportLimit - TOLERANCE_KWH)
        fail("curtailed solar below the export limit");
      if (discharge > TOLERANCE_KWH) fail("curtailed solar while discharging the battery");
    }

    // 2. Every kWh the panels make is used, stored, clipped, curtailed or lost in the inverter.
    const solarInverterLoss = solarAc / inverterEfficiency - solarAc;
    const curtailed = record.solarCurtailedKWh[step]!;
    const solarAccounted = solarAc + solarToBattery + clipped + curtailed + solarInverterLoss;
    if (Math.abs(record.solarGeneratedKWh[step]! - solarAccounted) > TOLERANCE_KWH) {
      fail("solar does not balance");
    }

    // 3. Inverter losses: always on solar; with DC coupling, also on the battery's AC flows.
    const expectedLoss = dc
      ? solarInverterLoss +
        (discharge / inverterEfficiency - discharge) +
        charge * (1 - rectifierEfficiency)
      : solarInverterLoss;
    if (Math.abs(record.conversionLossKWh[step]! - expectedLoss) > TOLERANCE_KWH) {
      fail("conversion loss is wrong");
    }

    // 4. The inverter never goes over its limit, and only clips when it is at its limit.
    // An inverter that cannot store clipped solar counts solar sent to the battery against
    // its limit too (as AC-equivalent), since it takes no more from the panels than its rating.
    const storesClippedSolar = dc && solar !== null && solar.storesClippedSolar;
    const inverterOutKWh = solarAc + (dc ? discharge : 0);
    const inverterLoadKWh =
      inverterOutKWh + (dc && !storesClippedSolar ? solarToBattery * inverterEfficiency : 0);
    if (inverterLoadKWh > inverterStepKWh + TOLERANCE_KWH) fail("inverter over its limit");
    if (dc && charge > inverterStepKWh + TOLERANCE_KWH) fail("rectifier over its limit");
    if (clipped > TOLERANCE_KWH && inverterLoadKWh < inverterStepKWh - TOLERANCE_KWH) {
      fail("clipped below the inverter limit");
    }

    if (battery) {
      // 5. Energy at the battery's own terminals, AC or DC depending on its coupling.
      const inKWh = dc ? solarToBattery + charge * rectifierEfficiency : charge;
      const outKWh = dc ? discharge / inverterEfficiency : discharge;
      const storedKWh = record.batteryStoredKWh[step]!;
      const expectedStoredKWh =
        previousStoredKWh + inKWh * oneWayEfficiency - outKWh / oneWayEfficiency;
      if (Math.abs(storedKWh - expectedStoredKWh) > TOLERANCE_KWH)
        fail("battery state does not follow its flows");
      // The battery balances: what goes in equals what comes out, plus what it stores, plus its losses.
      const batteryLoss = record.batteryLossKWh[step]!;
      if (Math.abs(inKWh - outKWh - (storedKWh - previousStoredKWh) - batteryLoss) > TOLERANCE_KWH)
        fail("battery does not balance");
      if (inKWh > 0 && outKWh > 0) fail("battery charging and discharging at once");
      if (storedKWh < battery.capacityKWh * battery.reserveFraction - TOLERANCE_KWH)
        fail("battery below reserve");
      if (storedKWh > battery.capacityKWh + TOLERANCE_KWH) fail("battery over capacity");
      const powerStepKWh = battery.powerKW * STEP_HOURS;
      if (inKWh > powerStepKWh + TOLERANCE_KWH || outKWh > powerStepKWh + TOLERANCE_KWH) {
        fail("battery over its power limit");
      }
      // 6. An inverter that stores clipped solar sends it to a DC battery, unless the battery
      // is full or at its power limit.
      if (storesClippedSolar && clipped > TOLERANCE_KWH) {
        const full = storedKWh > battery.capacityKWh - TOLERANCE_KWH;
        const atPowerLimit = inKWh > powerStepKWh - TOLERANCE_KWH;
        if (!full && !atPowerLimit) fail("clipped while the DC battery had room");
      }
      previousStoredKWh = storedKWh;
    } else if (
      solarToBattery > 0 ||
      charge > 0 ||
      discharge > 0 ||
      record.batteryLossKWh[step]! > 0
    ) {
      fail("battery flows without a battery");
    }
    if (!dc && solarToBattery > 0) fail("solar sent straight to a battery that is not DC-coupled");

    if (household.heating) {
      // One circuit at a time: the heat pump's heat over the step never exceeds its output.
      const maxHeat = household.heating.heatPump.maxThermalKW * STEP_HOURS;
      if (record.heatDeliveredKWh[step]! > maxHeat + TOLERANCE_KWH)
        fail("heat pump over its output");
      const immersionStep = household.heating.hotWater.immersionKW * STEP_HOURS;
      if (record.legionellaKWh[step]! > immersionStep + TOLERANCE_KWH)
        fail("immersion heater over its power");
      // Space heating never takes the home above the top of its comfort band.
      const { daySetpointC, nightSetpointC, maxPreHeatC } = household.heating.building;
      const ceilingC = Math.max(daySetpointC, nightSetpointC) + maxPreHeatC;
      if (record.heatingKWh[step]! > 0 && record.indoorTemperatureC[step]! > ceilingC + 1e-3)
        fail("heated above the comfort band");
    } else if (record.hotWaterKWh[step]! > 0 || record.legionellaKWh[step]! > 0) {
      fail("hot water heating without a heat pump");
    }

    if (ev) {
      const evStoredKWh = record.evStoredKWh[step]!;
      if (evStoredKWh < 0 || evStoredKWh > ev.batteryKWh * ev.targetFraction + TOLERANCE_KWH) {
        fail("EV charge out of range");
      }
      if (record.evChargeKWh[step]! > ev.chargerKW * STEP_HOURS + TOLERANCE_KWH)
        fail("EV over charger limit");
      const expectedEvLoss = record.evChargeKWh[step]! * (1 - ev.chargingEfficiency);
      if (Math.abs(record.evChargingLossKWh[step]! - expectedEvLoss) > TOLERANCE_KWH)
        fail("EV charging loss is wrong");
    } else if (record.evChargeKWh[step]! > 0 || record.evChargingLossKWh[step]! > 0) {
      fail("EV flows without an EV");
    }
  }
  return wrong;
}

/** A household on a weak grid connection, so both limits bind often. */
function withTightGrid(household: HouseholdConfig): HouseholdConfig {
  return { ...household, grid: { importKW: 3, exportKW: 0.5 } };
}

/** Every household to check: all device combinations with an AC battery, and those that can take a DC one. */
function householdsToCheck(): [string, HouseholdConfig][] {
  const households: [string, HouseholdConfig][] = [];
  for (const devices of deviceCombinations()) {
    const couplings: BatteryCoupling[] = devices.battery && devices.solar ? ["ac", "dc"] : ["ac"];
    for (const coupling of couplings) {
      const name = `${label(devices)}${devices.battery ? `, ${coupling}-coupled` : ""}`;
      const household = testHousehold(devices, coupling);
      households.push([name, household]);
      households.push([`${name}, tight grid connection`, withTightGrid(household)]);
      if (devices.solar) households.push([`${name}, small inverter`, withSmallInverter(household)]);
      if (coupling === "dc") {
        households.push([
          `${name}, small inverter that cannot store clipped solar`,
          withSmallInverter(household, false),
        ]);
      }
    }
  }
  return households;
}

describe("simulation engine", () => {
  it("records every channel for every step", () => {
    const record = simulate(testHousehold(ALL_DEVICES), conditions, new SelfConsumptionStrategy());
    for (const channel of CHANNELS) expect(record[channel].length).toBe(conditions.steps);
  });

  it("counts one calculation per channel per step", () => {
    expect(CHANNELS.length).toBe(23);
    expect(calculationCount(17_520)).toBe(402_960);
    expect(calculationCount(17_568)).toBe(404_064);
  });

  for (const [yearName, conditions] of Object.entries(TEST_YEARS)) {
    for (const [householdName, household] of householdsToCheck()) {
      for (const makeStrategy of strategies) {
        const strategy = makeStrategy();
        it(`conserves energy and respects device limits: ${yearName} year, ${householdName}, ${strategy.name}`, () => {
          const record = simulate(household, conditions, strategy);
          expect(ruleBreaks(household, conditions, record)).toEqual([]);
        });
      }
    }

    it(`keeps the home within a degree or so of its setpoints with a heat pump: ${yearName} year`, () => {
      const record = simulate(
        testHousehold(ALL_DEVICES),
        conditions,
        new SelfConsumptionStrategy(),
      );
      expect(Math.min(...record.indoorTemperatureC)).toBeGreaterThan(16);
      expect(record.heatingKWh.reduce((total, value) => total + value, 0)).toBeGreaterThan(1_000);
    });
  }

  it("leaves heat pump channels empty without a heat pump", () => {
    const record = simulate(
      testHousehold({ ...ALL_DEVICES, heatPump: false }),
      conditions,
      new TimeOfUseStrategy(),
    );
    expect(record.heatingKWh.every((value) => value === 0)).toBe(true);
    expect(record.hotWaterKWh.every((value) => value === 0)).toBe(true);
  });

  it("gives identical results on repeat runs and when reusing a record", () => {
    const household = testHousehold(ALL_DEVICES);
    const first = simulate(household, conditions, new TimeOfUseStrategy());
    const reused = createRecord(conditions.steps);
    simulate(household, conditions, new SelfConsumptionStrategy(), reused);
    simulate(household, conditions, new TimeOfUseStrategy(), reused);
    for (const channel of CHANNELS) expect(reused[channel]).toEqual(first[channel]);
  });

  it("refuses a DC-coupled battery without solar panels to share an inverter with", () => {
    const household = testHousehold({ ...ALL_DEVICES, solar: false }, "dc");
    expect(() => simulate(household, conditions, new SelfConsumptionStrategy())).toThrow(/solar/);
  });
});

describe("battery coupling", () => {
  const sum = (series: Float32Array) => series.reduce((total, value) => total + value, 0);
  const devices = { ...ALL_DEVICES, heatPump: false, ev: false };

  it("loses the same on a grid-to-grid round trip with either default battery coupling", () => {
    // DC: AC to DC in the rectifier, in and out of the cells, DC to AC in the inverter.
    const dcGridRoundTrip =
      TEST_SOLAR.rectifierEfficiency *
      TEST_DC_BATTERY.roundTripEfficiency *
      TEST_SOLAR.inverterEfficiency;
    expect(dcGridRoundTrip).toBeCloseTo(TEST_BATTERY.roundTripEfficiency, 9);
  });

  for (const [yearName, conditions] of Object.entries(TEST_YEARS)) {
    it(`recovers energy with a DC-coupled battery that an AC-coupled one would clip: ${yearName} year`, () => {
      const strategy = new SelfConsumptionStrategy();
      const ac = simulate(withSmallInverter(testHousehold(devices, "ac")), conditions, strategy);
      const dc = simulate(withSmallInverter(testHousehold(devices, "dc")), conditions, strategy);
      expect(sum(ac.solarClippedKWh)).toBeGreaterThan(0);
      expect(sum(dc.solarClippedKWh)).toBeLessThan(sum(ac.solarClippedKWh));
    });

    it(`clips less with an inverter that stores clipped solar than with one that cannot: ${yearName} year`, () => {
      const strategy = new SelfConsumptionStrategy();
      const dcHousehold = testHousehold(devices, "dc");
      const stores = simulate(withSmallInverter(dcHousehold, true), conditions, strategy);
      const cannot = simulate(withSmallInverter(dcHousehold, false), conditions, strategy);
      expect(sum(stores.solarClippedKWh)).toBeLessThan(sum(cannot.solarClippedKWh));
    });

    it(`stores solar with fewer conversions, so the default DC battery imports less: ${yearName} year`, () => {
      // An AC-coupled battery stores solar through two conversions (DC to AC, then back
      // to DC inside the battery); a DC-coupled one skips both on the way in.
      const strategy = new SelfConsumptionStrategy();
      const acHousehold = testHousehold(devices, "ac");
      const dcHousehold = testHousehold(devices, "dc");
      const ac = account(simulate(acHousehold, conditions, strategy), conditions).annual;
      const dc = account(simulate(dcHousehold, conditions, strategy), conditions).annual;
      expect(dc.gridImportKWh).toBeLessThan(ac.gridImportKWh);
      expect(TEST_SOLAR.inverterEfficiency).toBeLessThan(1);
    });
  }
});

describe("hot water", () => {
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const KWH_PER_LITRE_K = 4.186 / 3600;
  const household = testHousehold(ALL_DEVICES);
  const tank = household.heating!.hotWater;
  const capacityKWh = tank.volumeLitres * KWH_PER_LITRE_K * (tank.setpointC - tank.coldWaterC);
  const boostKWh =
    tank.volumeLitres * KWH_PER_LITRE_K * (tank.legionellaTemperatureC - tank.setpointC);
  const intervalSteps = tank.legionellaIntervalDays * STEPS_PER_DAY;

  for (const [yearName, conditions] of Object.entries(TEST_YEARS)) {
    for (const makeStrategy of strategies) {
      const strategy = makeStrategy();
      it(`completes a legionella cycle from its set time, once every interval: ${yearName} year, ${strategy.name}`, () => {
        const record = simulate(household, conditions, strategy);
        // A cycle ends when the whole cylinder reaches the legionella temperature.
        const starts: number[] = [];
        let ends = 0;
        for (let step = 0; step < conditions.steps; step++) {
          if (record.legionellaKWh[step]! === 0) continue;
          if (step === 0 || record.legionellaKWh[step - 1]! === 0) starts.push(step);
          if (record.hotWaterStoredKWh[step]! >= capacityKWh + boostKWh - TOLERANCE_KWH) ends++;
        }
        expect(starts.map((step) => step % STEPS_PER_DAY)).toEqual(
          starts.map(() => tank.legionellaStartSlot),
        );
        expect(starts.slice(1).every((step, i) => step - starts[i]! === intervalSteps)).toBe(true);
        expect(starts.length).toBe(Math.floor(conditions.steps / intervalSteps));
        expect(ends).toBe(starts.length);
      });
    }
  }

  it("moves hot water heating into cheap hours under time of use", () => {
    const noSolar = testHousehold({ ...ALL_DEVICES, solar: false, battery: false, ev: false });
    const conditions = TEST_YEARS.smooth;
    const pricePaid = (record: SimulationRecord) => {
      const energy: number[] = [];
      const cost: number[] = [];
      for (let step = 0; step < conditions.steps; step++) {
        const kWh = record.hotWaterKWh[step]! + record.legionellaKWh[step]!;
        energy.push(kWh);
        cost.push(kWh * conditions.importPencePerKWh[step]!);
      }
      return sum(cost) / sum(energy);
    };
    const selfConsumption = simulate(noSolar, conditions, new SelfConsumptionStrategy());
    const timeOfUse = simulate(noSolar, conditions, new TimeOfUseStrategy());
    expect(pricePaid(timeOfUse)).toBeLessThan(0.9 * pricePaid(selfConsumption));
  });

  it("tops up the tank with spare solar under self-consumption", () => {
    const record = simulate(household, TEST_YEARS.smooth, new SelfConsumptionStrategy());
    let solarTopUps = 0;
    for (let step = 0; step < TEST_YEARS.smooth.steps; step++) {
      if (record.hotWaterKWh[step]! > 0 && record.gridImportKWh[step]! === 0) solarTopUps++;
    }
    expect(solarTopUps).toBeGreaterThan(0);
  });
});

describe("pre-heating", () => {
  const sum = (values: Float32Array) => values.reduce((total, value) => total + value, 0);
  const heatPumpOnly = testHousehold({
    solar: false,
    battery: false,
    heatPump: true,
    ev: false,
  });
  const withMaxPreHeat = (maxPreHeatC: number): HouseholdConfig => ({
    ...heatPumpOnly,
    heating: {
      ...heatPumpOnly.heating!,
      building: { ...heatPumpOnly.heating!.building, maxPreHeatC },
    },
  });

  for (const [yearName, conditions] of Object.entries(TEST_YEARS)) {
    it(`stores heat in cheap hours and costs less under time of use: ${yearName} year`, () => {
      const run = (maxPreHeatC: number) => {
        const record = simulate(withMaxPreHeat(maxPreHeatC), conditions, new TimeOfUseStrategy());
        return { record, cost: account(record, conditions).annual.netCostPence };
      };
      const off = run(0);
      const on = run(1);
      expect(on.cost).toBeLessThan(off.cost);
      // Running warmer loses more heat, so the home uses more heat, not less.
      expect(sum(on.record.heatDeliveredKWh)).toBeGreaterThan(sum(off.record.heatDeliveredKWh));
      // Heated above the day setpoint at times, but never more than a degree above it.
      expect(Math.max(...on.record.indoorTemperatureC)).toBeGreaterThan(20.5);
      expect(Math.max(...off.record.indoorTemperatureC)).toBeLessThan(20.5);
    });
  }

  it("never heats above the setpoint without pre-heating", () => {
    const record = simulate(withMaxPreHeat(0), TEST_YEARS.smooth, new TimeOfUseStrategy());
    for (let step = 0; step < record.heatingKWh.length; step++) {
      if (record.heatingKWh[step]! > 0)
        expect(record.indoorTemperatureC[step]).toBeLessThan(20.001);
    }
  });

  it("pre-heats with spare solar under self-consumption", () => {
    const solar = { ...withMaxPreHeat(1), solar: TEST_SOLAR };
    const record = simulate(solar, TEST_YEARS.smooth, new SelfConsumptionStrategy());
    let solarPreHeats = 0;
    for (let step = 0; step < record.heatingKWh.length; step++) {
      const aboveSetpoint = record.indoorTemperatureC[step]! > 20.001;
      if (aboveSetpoint && record.heatingKWh[step]! > 0 && record.gridImportKWh[step]! === 0)
        solarPreHeats++;
    }
    expect(solarPreHeats).toBeGreaterThan(0);
  });
});

describe("grid connection", () => {
  const sum = (series: Float32Array) => series.reduce((total, value) => total + value, 0);
  const max = (series: Float32Array) => series.reduce((most, value) => Math.max(most, value), 0);
  const withGrid = (household: HouseholdConfig, importKW: number, exportKW: number) => ({
    ...household,
    grid: { importKW, exportKW },
  });
  const solarOnly = testHousehold({
    ...ALL_DEVICES,
    battery: false,
    heatPump: false,
    ev: false,
  });

  it("curtails solar it may not export", () => {
    const record = simulate(
      withGrid(solarOnly, 20, 0.5),
      conditions,
      new SelfConsumptionStrategy(),
    );
    expect(sum(record.solarCurtailedKWh)).toBeGreaterThan(0);
    expect(max(record.gridExportKWh)).toBeLessThanOrEqual(0.5 * STEP_HOURS + TOLERANCE_KWH);
  });

  it("exports nothing when export is not allowed", () => {
    const record = simulate(withGrid(solarOnly, 20, 0), conditions, new SelfConsumptionStrategy());
    expect(max(record.gridExportKWh)).toBe(0);
  });

  it("stores solar in the battery before curtailing it", () => {
    const devices = { ...ALL_DEVICES, heatPump: false, ev: false };
    const strategy = new SelfConsumptionStrategy();
    const without = simulate(withGrid(solarOnly, 20, 0.5), conditions, strategy);
    const withBattery = simulate(
      withGrid(testHousehold(devices), 20, 0.5),
      conditions,
      new SelfConsumptionStrategy(),
    );
    expect(sum(withBattery.solarCurtailedKWh)).toBeLessThan(sum(without.solarCurtailedKWh));
  });

  it("holds back battery and EV charging from the grid at the import limit", () => {
    const household = testHousehold(ALL_DEVICES);
    const open = simulate(household, conditions, new TimeOfUseStrategy());
    const tight = simulate(withGrid(household, 6, 3.68), conditions, new TimeOfUseStrategy());
    expect(max(open.gridImportKWh)).toBeGreaterThan(6 * STEP_HOURS);
    expect(sum(tight.evChargeKWh)).toBeLessThanOrEqual(sum(open.evChargeKWh) + TOLERANCE_KWH);
    expect(sum(tight.gridImportOverLimitKWh)).toBe(0);
  });

  it("records import over the limit when fixed loads alone exceed it", () => {
    const household = withGrid(testHousehold(ALL_DEVICES), 0.5, 3.68);
    const record = simulate(household, conditions, new SelfConsumptionStrategy());
    expect(sum(record.gridImportOverLimitKWh)).toBeGreaterThan(0);
    expect(ruleBreaks(household, conditions, record)).toEqual([]);
  });
});
