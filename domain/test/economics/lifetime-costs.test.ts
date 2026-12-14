import { describe, expect, it } from "vite-plus/test";
import {
  type CarCosts,
  DEFAULT_LIFETIME_COSTS,
  type LifetimeCostParams,
  lifetimeCosts,
} from "#src/economics/lifetime-costs.ts";
import type { DeviceSelection } from "#src/simulation/household.ts";

const NONE: DeviceSelection = { solar: false, battery: false, heatPump: false, ev: false };
const SOLAR: DeviceSelection = { ...NONE, solar: true };

/** Simple round figures: solar £5,000 lasting 25 years, no inverter swap, over 20 years. */
const SIMPLE: LifetimeCostParams = {
  ...DEFAULT_LIFETIME_COSTS,
  solar: {
    pricePounds: 5_000,
    vatRate: 0,
    lifetimeYears: 25,
    inverterReplacementPounds: 0,
    inverterLifetimeYears: 0,
  },
  // Today's petrol car is due for replacement, so the first one avoided is credited on day one.
  avoided: { ...DEFAULT_LIFETIME_COSTS.avoided, petrolCarAgeYears: 20 },
  includeVehicleCosts: true,
  periodYears: 20,
  energyPriceRise: 0,
  discountRate: 0,
};

/** No running costs, so a test sees only what it sets. */
const NO_RUNNING = {
  servicingPoundsPerYear: 0,
  insurancePoundsPerYear: 0,
  taxPoundsPerYear: 0,
  firstYearTaxPounds: 0,
};

/** A car bought outright and kept for the whole period, worth nothing once used. */
const CASH_CAR: CarCosts = {
  purchase: "cash",
  pricePounds: 30_000,
  depositPounds: 0,
  monthlyPaymentPounds: 0,
  termMonths: 1,
  lifetimeYears: 20,
  depreciationRate: 1,
  ...NO_RUNNING,
};

const NO_GRANT = {
  grantApplied: false,
  grantPounds: 0,
  mileageChargePencePerMile: 0,
  mileageChargeFromYears: 0,
};

const sum = (breakdown: Record<string, number>) =>
  Object.values(breakdown).reduce((total, value) => total + value, 0);

describe("lifetime costs", () => {
  it("pays back the price over price ÷ saving years", () => {
    const costs = lifetimeCosts(SIMPLE, SOLAR, 50_000); // £500 a year
    expect(costs.upfrontPounds).toBe(5_000);
    expect(costs.paybackYears).toBeCloseTo(10, 6);
  });

  it("puts day one's purchases in year 0 and the saving in the years after", () => {
    const costs = lifetimeCosts(SIMPLE, SOLAR, 50_000);
    expect(costs.yearlyBreakdown[0]!.solar).toBe(5_000);
    expect(costs.yearlyBreakdown[0]!.energy).toBe(0);
    expect(costs.yearlyBreakdown[1]!.energy).toBeCloseTo(-500, 6);
    expect(costs.yearlyBreakdown[20]!.leftOver).toBeCloseTo(-1_000, 6);
  });

  it("credits the life left in the panels at the end of the period", () => {
    const costs = lifetimeCosts(SIMPLE, SOLAR, 50_000);
    // 5 of 25 years left: a fifth of £5,000.
    expect(costs.breakdown.leftOver).toBeCloseTo(-1_000, 6);
    expect(costs.netSavingPounds).toBeCloseTo(20 * 500 - 5_000 + 1_000, 6);
  });

  it("keeps the breakdown and the net saving in step", () => {
    for (const devices of [SOLAR, { solar: true, battery: true, heatPump: true, ev: true }]) {
      const costs = lifetimeCosts(DEFAULT_LIFETIME_COSTS, devices, 123_456);
      expect(-sum(costs.breakdown)).toBeCloseTo(costs.netSavingPounds, 6);
      expect(costs.yearlyPositionPounds).toHaveLength(DEFAULT_LIFETIME_COSTS.periodYears + 1);
      expect(costs.yearlyPositionPounds.at(-1)).toBeCloseTo(costs.netSavingPounds, 6);
      // Each year's lines move the running total by exactly that year's change.
      expect(costs.yearlyBreakdown).toHaveLength(costs.yearlyPositionPounds.length);
      costs.yearlyBreakdown.forEach((year, index) => {
        const before = index === 0 ? 0 : costs.yearlyPositionPounds[index - 1]!;
        expect(before - sum(year)).toBeCloseTo(costs.yearlyPositionPounds[index]!, 6);
      });
    }
  });

  it("adds VAT to prices entered before VAT", () => {
    const costs = lifetimeCosts(
      { ...SIMPLE, solar: { ...SIMPLE.solar, vatRate: 0.2 } },
      SOLAR,
      50_000,
    );
    expect(costs.upfrontPounds).toBeCloseTo(6_000, 6);
  });

  it("takes the grant off the first heat pump only", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      heatPump: {
        pricePounds: 12_000,
        replacementPounds: 4_000,
        vatRate: 0,
        lifetimeYears: 10,
        grantApplied: true,
        grantPounds: 7_500,
      },
      avoided: { ...SIMPLE.avoided, boilerPounds: 0, boilerLifetimeYears: 15 },
    };
    const costs = lifetimeCosts(params, { ...NONE, heatPump: true }, 0);
    expect(costs.upfrontPounds).toBe(4_500);
    // The first at full price, the replacement at year 10 at its own lower price.
    expect(costs.breakdown.heatPump).toBe(16_000);
    expect(costs.yearlyBreakdown[10]!.heatPump).toBe(4_000);
    expect(costs.breakdown.grant).toBe(-7_500);
    const without = lifetimeCosts(
      { ...params, heatPump: { ...params.heatPump, grantApplied: false } },
      { ...NONE, heatPump: true },
      0,
    );
    expect(without.upfrontPounds).toBe(12_000);
  });

  it("credits the boilers a heat pump home no longer buys, when they would have been bought", () => {
    const params = { ...DEFAULT_LIFETIME_COSTS, discountRate: 0 };
    const { boilerPounds } = params.avoided;
    const heatPump = { ...NONE, heatPump: true };
    // A new boiler due today, and again at 15 years within 20.
    const due = lifetimeCosts(
      { ...params, avoided: { ...params.avoided, boilerAgeYears: 15 } },
      heatPump,
      0,
    );
    expect(due.breakdown.boiler).toBe(-2 * boilerPounds);
    expect(due.netUpfrontPounds).toBe(due.upfrontPounds - boilerPounds);
    // An 8-year-old boiler of 15 years would have been replaced at 7 years, and not again.
    const midLife = lifetimeCosts(params, heatPump, 0);
    expect(midLife.breakdown.boiler).toBe(-boilerPounds);
    expect(midLife.yearlyBreakdown[7]!.boiler).toBe(-boilerPounds);
    expect(midLife.netUpfrontPounds).toBe(midLife.upfrontPounds);
    // 2 of its 15 years are left at 20 years: that share of the credit is given back. The
    // replacement heat pump, bought at 18 years, has 16 of its 18 left.
    expect(midLife.breakdown.leftOver).toBeCloseTo(
      (2 / 15) * boilerPounds - (16 / 18) * params.heatPump.replacementPounds,
      6,
    );
  });

  it("counts the first boiler avoided towards payback, even when it comes later", () => {
    // £5,500 net for the heat pump, £500 a year saved, a £3,000 boiler avoided at 7 years.
    const params: LifetimeCostParams = {
      ...SIMPLE,
      heatPump: { ...SIMPLE.heatPump, pricePounds: 13_000, grantApplied: true, grantPounds: 7_500 },
      avoided: {
        ...SIMPLE.avoided,
        boilerPounds: 3_000,
        boilerLifetimeYears: 15,
        boilerAgeYears: 8,
      },
    };
    const costs = lifetimeCosts(params, { ...NONE, heatPump: true }, 50_000);
    // £3,500 saved by 7 years, then the boiler: £6,500 against £5,500, so paid back in the
    // month the boiler is credited, not at 11 years on savings alone.
    expect(costs.paybackYears).toBeGreaterThan(83 / 12);
    expect(costs.paybackYears).toBeLessThanOrEqual(7);
  });

  it("replaces the inverter between panel replacements", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      solar: { ...SIMPLE.solar, inverterReplacementPounds: 1_000, inverterLifetimeYears: 12 },
    };
    expect(lifetimeCosts(params, SOLAR, 0).breakdown.inverter).toBe(1_000);
  });

  it("spreads an EV on finance over its term", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: {
        purchase: "finance",
        pricePounds: 30_000,
        depositPounds: 3_000,
        monthlyPaymentPounds: 500,
        termMonths: 60,
        lifetimeYears: 20,
        depreciationRate: 1,
        ...NO_RUNNING,
        ...NO_GRANT,
      },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar: { ...CASH_CAR, pricePounds: 0 } },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0);
    expect(costs.upfrontPounds).toBe(3_000);
    expect(costs.breakdown.ev).toBe(3_000 + 60 * 500);
    // After the deposit and a year of payments.
    expect(costs.yearlyPositionPounds[1]).toBe(-(3_000 + 12 * 500));
  });

  it("is paid back on finance only once the payments are behind it", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: {
        purchase: "finance",
        pricePounds: 30_000,
        depositPounds: 0,
        monthlyPaymentPounds: 600,
        termMonths: 60,
        lifetimeYears: 20,
        depreciationRate: 1,
        ...NO_RUNNING,
        ...NO_GRANT,
      },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar: { ...CASH_CAR, pricePounds: 20_000 } },
    };
    // Ahead by £20,000 on day one for not buying a petrol car, then £500 a month behind while
    // paying £600 and saving £100. Behind by £10,000 after five years, then back to zero after
    // 100 more months of saving.
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 120_000);
    expect(costs.paybackYears).toBeCloseTo(160 / 12, 6);
  });

  it("evens out when the EV and the petrol car are financed on the same terms", () => {
    const financed: CarCosts = {
      purchase: "finance",
      pricePounds: 30_000,
      depositPounds: 3_000,
      monthlyPaymentPounds: 600,
      termMonths: 48,
      lifetimeYears: 20,
      depreciationRate: 1,
      ...NO_RUNNING,
    };
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...financed, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar: financed },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 120_000);
    expect(costs.breakdown.ev + costs.breakdown.petrolCar).toBe(0);
    expect(costs.upfrontPounds).toBe(3_000);
    expect(costs.netUpfrontPounds).toBeCloseTo(0, 6);
    // Nothing owed at any point, and £1,200 a year saved.
    expect(costs.paybackYears).toBe(0);
    expect(costs.netSavingPounds).toBeCloseTo(20 * 1_200, 6);
  });

  it("credits a financed petrol car's payments as they would have been paid", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...CASH_CAR, pricePounds: 0, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: {
        ...SIMPLE.avoided,
        petrolCar: {
          ...CASH_CAR,
          purchase: "finance",
          depositPounds: 1_000,
          monthlyPaymentPounds: 500,
          termMonths: 24,
        },
      },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0);
    expect(costs.breakdown.petrolCar).toBe(-(1_000 + 24 * 500));
    expect(costs.yearlyPositionPounds[1]).toBe(1_000 + 12 * 500);
  });

  it("credits the petrol cars an EV home no longer buys, when they would have been bought", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...CASH_CAR, pricePounds: 0, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: {
        ...SIMPLE.avoided,
        petrolCar: { ...CASH_CAR, lifetimeYears: 12 },
        petrolCarAgeYears: 6,
      },
    };
    const ev = { ...NONE, ev: true };
    // 6 years into the 12 it is kept: replaced at 6 years and again at 18, not on day one.
    const costs = lifetimeCosts(params, ev, 0);
    expect(costs.breakdown.petrolCar).toBe(-2 * 30_000);
    expect(costs.yearlyBreakdown[0]!.petrolCar).toBe(0);
    expect(costs.yearlyBreakdown[6]!.petrolCar).toBe(-30_000);
    expect(costs.yearlyBreakdown[18]!.petrolCar).toBe(-30_000);
    expect(costs.netUpfrontPounds).toBeCloseTo(costs.upfrontPounds, 6);
    // Cars are valued by depreciation, not by the life left in them, and these are worth nothing.
    expect(costs.breakdown.leftOver).toBe(0);
    // A car kept its full term already is due today.
    const due = lifetimeCosts(
      { ...params, avoided: { ...params.avoided, petrolCarAgeYears: 12 } },
      ev,
      0,
    );
    expect(due.yearlyBreakdown[0]!.petrolCar).toBe(-30_000);
    expect(due.netUpfrontPounds).toBe(due.upfrontPounds - 30_000);
  });

  it("starts a financed petrol car's payments when it would have been bought", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...CASH_CAR, pricePounds: 0, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: {
        ...SIMPLE.avoided,
        petrolCar: {
          ...CASH_CAR,
          purchase: "finance",
          depositPounds: 1_000,
          monthlyPaymentPounds: 500,
          termMonths: 24,
        },
        petrolCarAgeYears: 17,
      },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0);
    // Bought at 3 years: nothing before, then the deposit and two years of payments.
    expect(costs.yearlyPositionPounds[2]).toBe(0);
    expect(costs.yearlyPositionPounds[3]).toBe(1_000);
    expect(costs.yearlyPositionPounds[4]).toBe(1_000 + 12 * 500);
    expect(costs.yearlyPositionPounds[5]).toBe(1_000 + 24 * 500);
  });

  it("counts the first petrol car avoided towards payback, even when it comes later", () => {
    // £30,000 for the EV, £1,000 a year saved, a £30,000 petrol car avoided at 6 years.
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...CASH_CAR, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar: CASH_CAR, petrolCarAgeYears: 14 },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 100_000);
    // £6,000 saved by 6 years, then the petrol car: paid back in the month it is credited.
    expect(costs.paybackYears).toBeGreaterThan(71 / 12);
    expect(costs.paybackYears).toBeLessThanOrEqual(6);
  });

  it("is not paid back when replacements and the life left at the end leave it behind", () => {
    // A £6,000 battery lasting 12 years and saving £400 a year. On first purchases alone it pays
    // back at 15 years, but the replacement at 12 years, less the 4 of its 12 years left at 20,
    // leaves it £2,000 behind.
    const params: LifetimeCostParams = {
      ...SIMPLE,
      battery: { pricePounds: 6_000, vatRate: 0, lifetimeYears: 12 },
    };
    const costs = lifetimeCosts(params, { ...NONE, battery: true }, 40_000);
    expect(costs.netSavingPounds).toBeCloseTo(-2_000, 6);
    expect(costs.paybackYears).toBeNull();
  });

  it("sells each EV when it is replaced, and values the last at the end, by depreciation", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...CASH_CAR, lifetimeYears: 12, depreciationRate: 0.2, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar: { ...CASH_CAR, pricePounds: 0 } },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0);
    // Sold at 12 years, then the second is 8 years old at 20.
    expect(costs.yearlyBreakdown[12]!.evResale).toBeCloseTo(-30_000 * 0.8 ** 12, 6);
    expect(costs.yearlyBreakdown[20]!.evResale).toBeCloseTo(-30_000 * 0.8 ** 8, 6);
    expect(costs.breakdown.leftOver).toBe(0);
  });

  it("sells today's petrol car on day one, in place of the sales the home would have made", () => {
    const petrolCar: CarCosts = { ...CASH_CAR, lifetimeYears: 12, depreciationRate: 0.15 };
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...CASH_CAR, pricePounds: 0, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar, petrolCarAgeYears: 6 },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0);
    const value = (years: number) => 30_000 * 0.85 ** years;
    // Today's car sold at 6 years old.
    expect(costs.yearlyBreakdown[0]!.petrolCarSold).toBeCloseTo(-value(6), 6);
    // Without the EV it would have been sold at 12 years old, in 6 years' time; its successor
    // too, at 18 years; and the one after would be 2 years old at 20.
    expect(costs.yearlyBreakdown[6]!.petrolCarResale).toBeCloseTo(value(12), 6);
    expect(costs.yearlyBreakdown[18]!.petrolCarResale).toBeCloseTo(value(12), 6);
    expect(costs.yearlyBreakdown[20]!.petrolCarResale).toBeCloseTo(value(2), 6);
  });

  it("cancels out the sale of a petrol car that is due for replacement today", () => {
    const petrolCar: CarCosts = { ...CASH_CAR, lifetimeYears: 12, depreciationRate: 0.15 };
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...CASH_CAR, pricePounds: 0, ...NO_GRANT },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar, petrolCarAgeYears: 12 },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0);
    expect(
      costs.yearlyBreakdown[0]!.petrolCarSold + costs.yearlyBreakdown[0]!.petrolCarResale,
    ).toBeCloseTo(0, 6);
  });

  it("counts the EV's running costs against the petrol car's, with first-year tax", () => {
    const running = {
      servicingPoundsPerYear: 600,
      insurancePoundsPerYear: 600,
      taxPoundsPerYear: 200,
    };
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: {
        ...CASH_CAR,
        pricePounds: 0,
        ...running,
        firstYearTaxPounds: 10,
        ...NO_GRANT,
        mileageChargePencePerMile: 3,
        mileageChargeFromYears: 2,
      },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: {
        ...SIMPLE.avoided,
        petrolCar: { ...CASH_CAR, pricePounds: 0, ...running, servicingPoundsPerYear: 1_000 },
      },
    };
    // 10,000 miles a year.
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0, 10_000 * 1.609344);
    // £1,400 a year to run, but the first year's tax is £190 less, counted on day one. The
    // petrol car's £1,800 a year is no longer paid.
    expect(costs.yearlyBreakdown[0]!.evRunning).toBeCloseTo(-190, 6);
    expect(costs.yearlyBreakdown[1]!.evRunning).toBeCloseTo(1_400, 6);
    expect(costs.yearlyBreakdown[1]!.petrolCarRunning).toBeCloseTo(-1_800, 6);
    // The mileage charge, £300 a year, from the third year.
    expect(costs.yearlyBreakdown[2]!.evRunning).toBeCloseTo(1_400, 6);
    expect(costs.yearlyBreakdown[3]!.evRunning).toBeCloseTo(1_700, 6);
    expect(costs.breakdown.evRunning).toBeCloseTo(20 * 1_400 - 190 + 18 * 300, 6);
  });

  it("leaves car running costs out of a setup without an EV", () => {
    const costs = lifetimeCosts(DEFAULT_LIFETIME_COSTS, SOLAR, 50_000, 11_000);
    expect(costs.breakdown.evRunning).toBe(0);
    expect(costs.breakdown.petrolCarRunning).toBe(0);
  });

  it("counts only the charger and the energy for an EV when vehicle costs are left out", () => {
    const params: LifetimeCostParams = {
      ...DEFAULT_LIFETIME_COSTS,
      discountRate: 0,
      energyPriceRise: 0,
      charger: { pricePounds: 1_000, lifetimeYears: 10 },
    };
    expect(params.includeVehicleCosts).toBe(false);
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 50_000, 11_000);
    expect(costs.upfrontPounds).toBe(1_000);
    for (const line of [
      "ev",
      "evGrant",
      "petrolCar",
      "evResale",
      "petrolCarSold",
      "petrolCarResale",
      "evRunning",
      "petrolCarRunning",
    ] as const) {
      expect(costs.breakdown[line], line).toBe(0);
    }
    // Two chargers over 20 years, £500 a year saved: paid back in 2 years.
    expect(costs.breakdown.charger).toBe(2_000);
    expect(costs.paybackYears).toBeCloseTo(2, 6);
  });

  it("is paid back at once when nothing is spent and the saving is positive", () => {
    expect(lifetimeCosts(SIMPLE, NONE, 10_000).paybackYears).toBe(0);
  });

  it("is never paid back when the setup saves nothing", () => {
    expect(lifetimeCosts(SIMPLE, SOLAR, 0).paybackYears).toBeNull();
    expect(lifetimeCosts(SIMPLE, NONE, -10_000).paybackYears).toBeNull();
  });

  it("raises the saving with energy prices", () => {
    const flat = lifetimeCosts(SIMPLE, SOLAR, 50_000);
    const rising = lifetimeCosts({ ...SIMPLE, energyPriceRise: 0.05 }, SOLAR, 50_000);
    expect(rising.breakdown.energy).toBeLessThan(flat.breakdown.energy);
    // 500 × (1.05²⁰ − 1) / 0.05
    expect(-rising.breakdown.energy).toBeCloseTo((500 * (1.05 ** 20 - 1)) / 0.05, 6);
  });

  it("takes the Electric Car Grant off the first EV only, on day one", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: {
        purchase: "finance",
        pricePounds: 30_000,
        depositPounds: 3_000,
        monthlyPaymentPounds: 500,
        termMonths: 60,
        lifetimeYears: 10,
        depreciationRate: 1,
        ...NO_RUNNING,
        grantApplied: true,
        grantPounds: 1_500,
        mileageChargePencePerMile: 0,
        mileageChargeFromYears: 0,
      },
      charger: { pricePounds: 0, lifetimeYears: 20 },
      avoided: { ...SIMPLE.avoided, petrolCar: { ...CASH_CAR, pricePounds: 0 } },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, 0);
    // Bought at 0 and 10 years; the grant only once.
    expect(costs.breakdown.evGrant).toBe(-1_500);
    expect(costs.yearlyBreakdown[0]!.evGrant).toBe(-1_500);
    expect(costs.upfrontPounds).toBe(3_000 - 1_500);
    const without = lifetimeCosts(
      { ...params, ev: { ...params.ev, grantApplied: false } },
      { ...NONE, ev: true },
      0,
    );
    expect(without.breakdown.evGrant).toBe(0);
    expect(costs.netSavingPounds - without.netSavingPounds).toBeCloseTo(1_500, 6);
    // Nothing without an EV.
    expect(lifetimeCosts(params, SOLAR, 0).breakdown.evGrant).toBe(0);
  });

  describe("discounting", () => {
    it("counts money later for less, and leaves day one alone", () => {
      const flat = lifetimeCosts(SIMPLE, SOLAR, 50_000);
      const discounted = lifetimeCosts({ ...SIMPLE, discountRate: 0.03 }, SOLAR, 50_000);
      expect(discounted.upfrontPounds).toBe(flat.upfrontPounds);
      expect(discounted.breakdown.solar).toBe(flat.breakdown.solar);
      // £500 a year for 20 years is £10,000 undiscounted; at 3% it is worth about £7,500 today.
      expect(flat.breakdown.energy).toBeCloseTo(-10_000, 6);
      expect(discounted.breakdown.energy).toBeLessThan(-7_300);
      expect(discounted.breakdown.energy).toBeGreaterThan(-7_600);
      expect(discounted.netSavingPounds).toBeLessThan(flat.netSavingPounds);
      expect(discounted.paybackYears!).toBeGreaterThan(flat.paybackYears!);
    });

    it("discounts each month by the rate for its time", () => {
      // A single year: £1,200 saved, £100 at the end of each month.
      const oneYear = { ...SIMPLE, periodYears: 1, discountRate: 0.1 };
      const costs = lifetimeCosts(oneYear, NONE, 120_000);
      let expected = 0;
      for (let month = 1; month <= 12; month++) expected -= 100 * 1.1 ** (-month / 12);
      expect(costs.breakdown.energy).toBeCloseTo(expected, 6);
      expect(costs.netSavingPounds).toBeCloseTo(-expected, 6);
    });

    it("keeps the yearly figures adding up to the discounted totals", () => {
      const discounted = lifetimeCosts({ ...SIMPLE, discountRate: 0.03 }, SOLAR, 50_000);
      const yearlySum = discounted.yearlyBreakdown.reduce((total, year) => total + sum(year), 0);
      expect(yearlySum).toBeCloseTo(sum(discounted.breakdown), 6);
      expect(discounted.yearlyPositionPounds.at(-1)!).toBeCloseTo(discounted.netSavingPounds, 6);
    });

    it("never pays back if the discounted saving never covers the cost", () => {
      // £5,000 of panels and £300 a year: 16.7 years undiscounted, beyond 20 years at 5%.
      expect(lifetimeCosts(SIMPLE, SOLAR, 30_000).paybackYears).not.toBeNull();
      expect(
        lifetimeCosts({ ...SIMPLE, discountRate: 0.05 }, SOLAR, 30_000).paybackYears,
      ).toBeNull();
    });
  });
});
