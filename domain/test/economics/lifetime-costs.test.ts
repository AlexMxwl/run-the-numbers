import { describe, expect, it } from "vite-plus/test";
import {
  type ElectricVehicleCosts,
  type LifetimeCostParams,
  batteryPricePounds,
  evPremium,
  lifetimeCosts,
} from "#src/economics/lifetime-costs.ts";
import type { Cooker } from "#src/simulation/devices/cooking.ts";
import type { DeviceSelection } from "#src/simulation/household.ts";
import { TEST_LIFETIME_COSTS } from "../test-household.ts";

const NONE: DeviceSelection = { solar: false, battery: false, heatPump: false, ev: false };
const SOLAR: DeviceSelection = { ...NONE, solar: true };

/** Simple round figures: solar £5,000 lasting 25 years, no inverter swap, over 20 years. */
const SIMPLE: LifetimeCostParams = {
  ...TEST_LIFETIME_COSTS,
  solar: {
    pricePounds: 5_000,
    vatRate: 0,
    lifetimeYears: 25,
    inverterReplacementPounds: 0,
    inverterLifetimeYears: 0,
  },
  includeEvPremium: true,
  periodYears: 20,
  energyPriceRise: 0,
  discountRate: 0,
};

/** An EV with no premium, value lost, grant or mileage charge, so a test sees only what it sets. */
const EV: ElectricVehicleCosts = {
  pricePounds: 0,
  petrolPricePounds: 0,
  depreciationRate: 0,
  petrolDepreciationRate: 0,
  premiumFalls: false,
  priceParityAfterYears: 0,
  bought: "new",
  ageWhenBoughtYears: 0,
  lifetimeYears: 20,
  grantApplied: false,
  grantPounds: 0,
  mileageChargePencePerMile: 0,
  mileageChargeFromYears: 0,
};

/** The battery's size, in every setup that has one. */
const BATTERY_KWH = 10;

const sum = (breakdown: Record<string, number>) =>
  Object.values(breakdown).reduce((total, value) => total + value, 0);

describe("lifetime costs", () => {
  it("pays back the price over price ÷ saving years", () => {
    const costs = lifetimeCosts(SIMPLE, SOLAR, BATTERY_KWH, 50_000); // £500 a year
    expect(costs.upfrontPounds).toBe(5_000);
    expect(costs.paybackYears).toBeCloseTo(10, 6);
  });

  it("pays for electric cooking once, on day one, and only when the setup switches", () => {
    const params = { ...SIMPLE, cooking: { hobPounds: 400, ovenPounds: 500, workPounds: 700 } };
    const without = lifetimeCosts(params, SOLAR, BATTERY_KWH, 50_000);
    const switched = lifetimeCosts(params, SOLAR, BATTERY_KWH, 50_000, 0, "mixed");
    expect(without.breakdown.cooking).toBe(0);
    expect(switched.breakdown.cooking).toBe(1_100);
    expect(switched.upfrontPounds - without.upfrontPounds).toBe(1_100);
    expect(without.netSavingPounds - switched.netSavingPounds).toBeCloseTo(1_100, 6);
  });

  it("pays for a new oven as well only when today's oven burns gas", () => {
    const params = { ...SIMPLE, cooking: { hobPounds: 400, ovenPounds: 500, workPounds: 700 } };
    const switchFrom = (today: Cooker) =>
      lifetimeCosts(params, SOLAR, BATTERY_KWH, 50_000, 0, today).breakdown.cooking;
    expect(switchFrom("gas")).toBe(1_600);
    expect(switchFrom("mixed")).toBe(1_100);
    expect(switchFrom("electric")).toBe(0);
  });

  it("puts day one's purchases in year 0 and the saving in the years after", () => {
    const costs = lifetimeCosts(SIMPLE, SOLAR, BATTERY_KWH, 50_000);
    expect(costs.yearlyBreakdown[0]!.solar).toBe(5_000);
    expect(costs.yearlyBreakdown[0]!.energy).toBe(0);
    expect(costs.yearlyBreakdown[1]!.energy).toBeCloseTo(-500, 6);
    expect(costs.yearlyBreakdown[20]!.leftOver).toBeCloseTo(-1_000, 6);
  });

  it("credits the life left in the panels at the end of the period", () => {
    const costs = lifetimeCosts(SIMPLE, SOLAR, BATTERY_KWH, 50_000);
    // 5 of 25 years left: a fifth of £5,000.
    expect(costs.breakdown.leftOver).toBeCloseTo(-1_000, 6);
    expect(costs.netSavingPounds).toBeCloseTo(20 * 500 - 5_000 + 1_000, 6);
  });

  it("keeps the breakdown and the net saving in step", () => {
    for (const devices of [SOLAR, { solar: true, battery: true, heatPump: true, ev: true }]) {
      const costs = lifetimeCosts(TEST_LIFETIME_COSTS, devices, BATTERY_KWH, 123_456);
      expect(-sum(costs.breakdown)).toBeCloseTo(costs.netSavingPounds, 6);
      expect(costs.yearlyPositionPounds).toHaveLength(TEST_LIFETIME_COSTS.periodYears + 1);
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
      BATTERY_KWH,
      50_000,
    );
    expect(costs.upfrontPounds).toBeCloseTo(6_000, 6);
  });

  describe("a battery's price", () => {
    const battery = {
      fixedPounds: 2_500,
      perKWhPounds: 300,
      withSolarSavingPounds: 1_500,
      vatRate: 0,
      lifetimeYears: 10,
    } as const;
    const params: LifetimeCostParams = { ...SIMPLE, battery };
    const BATTERY: DeviceSelection = { ...NONE, battery: true };

    it("is a fixed part and a part for each kWh", () => {
      expect(batteryPricePounds(battery, 5)).toBe(4_000);
      expect(batteryPricePounds(battery, 10)).toBe(5_500);
      expect(lifetimeCosts(params, BATTERY, 5, 0).upfrontPounds).toBe(4_000);
    });

    it("is less when fitted with solar panels, but not for its replacement", () => {
      const costs = lifetimeCosts(params, { ...BATTERY, solar: true }, 10, 0);
      expect(costs.upfrontPounds).toBe(5_000 + 4_000);
      expect(costs.yearlyBreakdown[0]!.battery).toBe(4_000);
      expect(costs.yearlyBreakdown[10]!.battery).toBe(5_500);
      expect(lifetimeCosts(params, BATTERY, 10, 0).upfrontPounds).toBe(5_500);
    });

    it("never goes below zero", () => {
      expect(batteryPricePounds({ ...battery, withSolarSavingPounds: 9_000 }, 10, true)).toBe(0);
    });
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
    const costs = lifetimeCosts(params, { ...NONE, heatPump: true }, BATTERY_KWH, 0);
    expect(costs.upfrontPounds).toBe(4_500);
    // The first at full price, the replacement at year 10 at its own lower price.
    expect(costs.breakdown.heatPump).toBe(16_000);
    expect(costs.yearlyBreakdown[10]!.heatPump).toBe(4_000);
    expect(costs.breakdown.grant).toBe(-7_500);
    const without = lifetimeCosts(
      { ...params, heatPump: { ...params.heatPump, grantApplied: false } },
      { ...NONE, heatPump: true },
      BATTERY_KWH,
      0,
    );
    expect(without.upfrontPounds).toBe(12_000);
  });

  it("credits the boilers a heat pump home no longer buys, when they would have been bought", () => {
    const params = { ...TEST_LIFETIME_COSTS, discountRate: 0 };
    const { boilerPounds } = params.avoided;
    const heatPump = { ...NONE, heatPump: true };
    // A new boiler due today, and again at 15 years within 20.
    const due = lifetimeCosts(
      { ...params, avoided: { ...params.avoided, boilerAgeYears: 15 } },
      heatPump,
      BATTERY_KWH,
      0,
    );
    expect(due.breakdown.boiler).toBe(-2 * boilerPounds);
    expect(due.netUpfrontPounds).toBe(due.upfrontPounds - boilerPounds);
    // An 8-year-old boiler of 15 years would have been replaced at 7 years, and not again.
    const midLife = lifetimeCosts(params, heatPump, BATTERY_KWH, 0);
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
    const costs = lifetimeCosts(params, { ...NONE, heatPump: true }, BATTERY_KWH, 50_000);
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
    expect(lifetimeCosts(params, SOLAR, BATTERY_KWH, 0).breakdown.inverter).toBe(1_000);
  });

  it("counts an EV by its premium, paid again with what is left of it got back when replaced", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      // A £3,000 premium over a free petrol car, worth 40% of that, £1,200, when sold at 12 years.
      ev: {
        ...EV,
        pricePounds: 3_000,
        depreciationRate: 1 - 0.4 ** (1 / 12),
        lifetimeYears: 12,
      },
      charger: { pricePounds: 0, lifetimeYears: 20 },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, BATTERY_KWH, 0);
    expect(costs.upfrontPounds).toBe(3_000);
    // Bought at 0 and 12 years.
    expect(costs.yearlyBreakdown[0]!.ev).toBe(3_000);
    expect(costs.yearlyBreakdown[12]!.ev).toBe(3_000);
    // The first sold at 12 years; the second 8 of its 12 years in at 20.
    expect(costs.yearlyBreakdown[12]!.evValueLost).toBeCloseTo(-1_200, 6);
    expect(costs.yearlyBreakdown[20]!.evValueLost).toBeCloseTo((8 / 12) * -1_200, 6);
    // 4 of the second premium's 12 years are left at 20.
    expect(costs.breakdown.leftOver).toBeCloseTo(-(4 / 12) * 3_000, 6);
  });

  it("charges the EV mileage charge from its start, on the distance driven", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...EV, mileageChargePencePerMile: 3, mileageChargeFromYears: 2 },
      charger: { pricePounds: 0, lifetimeYears: 20 },
    };
    // 10,000 miles a year: £300 a year from the third year.
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, BATTERY_KWH, 0, 10_000 * 1.609344);
    expect(costs.yearlyBreakdown[2]!.mileageCharge).toBeCloseTo(0, 6);
    expect(costs.yearlyBreakdown[3]!.mileageCharge).toBeCloseTo(300, 6);
    expect(costs.breakdown.mileageCharge).toBeCloseTo(18 * 300, 6);
    // Counted with the premium left out too, as the EV's counterpart to fuel duty.
    const without = lifetimeCosts(
      { ...params, includeEvPremium: false },
      { ...NONE, ev: true },
      BATTERY_KWH,
      0,
      10_000 * 1.609344,
    );
    expect(without.breakdown.mileageCharge).toBeCloseTo(18 * 300, 6);
    // Nothing without an EV.
    expect(lifetimeCosts(params, SOLAR, BATTERY_KWH, 0, 10_000).breakdown.mileageCharge).toBe(0);
  });

  it("is not paid back when replacements and the life left at the end leave it behind", () => {
    // A £6,000 battery lasting 12 years and saving £400 a year. On first purchases alone it pays
    // back at 15 years, but the replacement at 12 years, less the 4 of its 12 years left at 20,
    // leaves it £2,000 behind.
    const params: LifetimeCostParams = {
      ...SIMPLE,
      battery: {
        fixedPounds: 2_000,
        perKWhPounds: 400,
        withSolarSavingPounds: 0,
        vatRate: 0,
        lifetimeYears: 12,
      },
    };
    const costs = lifetimeCosts(params, { ...NONE, battery: true }, BATTERY_KWH, 40_000);
    expect(costs.netSavingPounds).toBeCloseTo(-2_000, 6);
    expect(costs.paybackYears).toBeNull();
  });

  it("counts only the charger and the energy for an EV when its premium is left out", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      includeEvPremium: false,
      charger: { pricePounds: 1_000, lifetimeYears: 10 },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, BATTERY_KWH, 50_000);
    expect(costs.upfrontPounds).toBe(1_000);
    for (const line of ["ev", "evGrant", "evValueLost"] as const) {
      expect(costs.breakdown[line], line).toBe(0);
    }
    // Two chargers over 20 years, £500 a year saved: paid back in 2 years.
    expect(costs.breakdown.charger).toBe(2_000);
    expect(costs.paybackYears).toBeCloseTo(2, 6);
  });

  it("is paid back at once when nothing is spent and the saving is positive", () => {
    expect(lifetimeCosts(SIMPLE, NONE, BATTERY_KWH, 10_000).paybackYears).toBe(0);
  });

  it("is never paid back when the setup saves nothing", () => {
    expect(lifetimeCosts(SIMPLE, SOLAR, BATTERY_KWH, 0).paybackYears).toBeNull();
    expect(lifetimeCosts(SIMPLE, NONE, BATTERY_KWH, -10_000).paybackYears).toBeNull();
  });

  it("raises the saving with energy prices", () => {
    const flat = lifetimeCosts(SIMPLE, SOLAR, BATTERY_KWH, 50_000);
    const rising = lifetimeCosts({ ...SIMPLE, energyPriceRise: 0.05 }, SOLAR, BATTERY_KWH, 50_000);
    expect(rising.breakdown.energy).toBeLessThan(flat.breakdown.energy);
    // 500 × (1.05²⁰ − 1) / 0.05
    expect(-rising.breakdown.energy).toBeCloseTo((500 * (1.05 ** 20 - 1)) / 0.05, 6);
  });

  it("takes the Electric Car Grant off the first EV only, on day one", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: {
        ...EV,
        pricePounds: 3_000,
        lifetimeYears: 10,
        grantApplied: true,
        grantPounds: 1_500,
      },
      charger: { pricePounds: 0, lifetimeYears: 20 },
    };
    const costs = lifetimeCosts(params, { ...NONE, ev: true }, BATTERY_KWH, 0);
    // Bought at 0 and 10 years; the grant only once.
    expect(costs.breakdown.evGrant).toBe(-1_500);
    expect(costs.yearlyBreakdown[0]!.evGrant).toBe(-1_500);
    expect(costs.upfrontPounds).toBe(3_000 - 1_500);
    const without = lifetimeCosts(
      { ...params, ev: { ...params.ev, grantApplied: false } },
      { ...NONE, ev: true },
      BATTERY_KWH,
      0,
    );
    expect(without.breakdown.evGrant).toBe(0);
    expect(costs.netSavingPounds - without.netSavingPounds).toBeCloseTo(1_500, 6);
    // Nothing without an EV, or with its premium left out.
    expect(lifetimeCosts(params, SOLAR, BATTERY_KWH, 0).breakdown.evGrant).toBe(0);
    expect(
      lifetimeCosts({ ...params, includeEvPremium: false }, { ...NONE, ev: true }, BATTERY_KWH, 0)
        .breakdown.evGrant,
    ).toBe(0);
  });

  it("gives no grant for a used EV", () => {
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev: { ...EV, pricePounds: 3_000, grantApplied: true, grantPounds: 1_500, bought: "used" },
      charger: { pricePounds: 0, lifetimeYears: 20 },
    };
    expect(lifetimeCosts(params, { ...NONE, ev: true }, BATTERY_KWH, 0).breakdown.evGrant).toBe(0);
  });

  describe("EV premium", () => {
    const ev = TEST_LIFETIME_COSTS.ev;
    const gap = (years: number) => 38_500 * 0.8 ** years - 35_000 * 0.85 ** years;

    it("prices a new EV at the gap in list prices", () => {
      const { premiumPounds } = evPremium({ ...ev, bought: "new" });
      expect(premiumPounds).toBeCloseTo(ev.pricePounds - ev.petrolPricePounds, 6);
    });

    it("loses the premium as the EV depreciates, until the two cars are worth the same", () => {
      // Kept a year, the EV is still worth more when sold, and that is got back.
      const kept1 = evPremium({ ...ev, bought: "new", lifetimeYears: 1 });
      expect(gap(1)).toBeGreaterThan(0);
      expect(kept1.extraValueLostPounds).toBeCloseTo(-gap(1), 6);
      // Kept 12 years, the gap has closed and would turn, but stops at parity.
      expect(gap(12)).toBeLessThan(0);
      expect(evPremium({ ...ev, bought: "new" }).extraValueLostPounds).toBe(-0);
    });

    it("prices a used EV at no less than the petrol car", () => {
      const used = { ...ev, bought: "used" as const, ageWhenBoughtYears: 1 };
      expect(evPremium(used).premiumPounds).toBeCloseTo(gap(1), 6);
      // At 3 years the EV would cost less than the petrol car: parity instead.
      expect(gap(3)).toBeLessThan(0);
      expect(evPremium({ ...used, ageWhenBoughtYears: 3 }).premiumPounds).toBe(0);
      // The age only counts for a used car.
      expect(evPremium({ ...used, bought: "new" }).premiumPounds).toBeCloseTo(3_500, 6);
    });
  });

  describe("an EV premium that falls", () => {
    // £4,000 more on day one, the same price new after 8 years, and no depreciation to blur it.
    const ev: ElectricVehicleCosts = {
      ...EV,
      pricePounds: 24_000,
      petrolPricePounds: 20_000,
      lifetimeYears: 4,
      premiumFalls: true,
      priceParityAfterYears: 8,
    };
    const params: LifetimeCostParams = {
      ...SIMPLE,
      ev,
      charger: { pricePounds: 0, lifetimeYears: 20 },
    };
    const EV_ONLY: DeviceSelection = { ...NONE, ev: true };

    it("narrows in a straight line, then stays closed", () => {
      const premiums = [0, 2, 4, 8, 12].map((years) => evPremium(ev, years).premiumPounds);
      expect(premiums).toEqual([4_000, 3_000, 2_000, 0, 0]);
    });

    it("takes the fall off what the EV is worth when sold", () => {
      expect(evPremium(ev).extraValueLostPounds).toBe(-2_000);
      expect(evPremium({ ...ev, premiumFalls: false }).extraValueLostPounds).toBe(-4_000);
    });

    it("applies to a used EV too", () => {
      const used = { ...ev, bought: "used" as const, ageWhenBoughtYears: 3 };
      expect(evPremium(used, 4).premiumPounds).toBe(2_000);
    });

    it("prices each replacement at the time it is bought", () => {
      const { yearlyBreakdown } = lifetimeCosts(params, EV_ONLY, BATTERY_KWH, 0);
      expect(yearlyBreakdown[0]!.ev).toBe(4_000);
      expect(yearlyBreakdown[4]!.ev).toBe(2_000);
      expect(yearlyBreakdown[4]!.evValueLost).toBe(-2_000);
      expect(yearlyBreakdown[8]!.ev).toBe(0);
      expect(yearlyBreakdown[12]!.ev).toBe(0);
    });

    it("changes nothing on day one, or when it is switched off", () => {
      const off = { ...params, ev: { ...ev, premiumFalls: false } };
      const falling = lifetimeCosts(params, EV_ONLY, BATTERY_KWH, 0);
      const steady = lifetimeCosts(off, EV_ONLY, BATTERY_KWH, 0);
      expect(falling.upfrontPounds).toBe(steady.upfrontPounds);
      expect([0, 4, 8].map((year) => steady.yearlyBreakdown[year]!.ev)).toEqual([
        4_000, 4_000, 4_000,
      ]);
    });

    it("closes at once when parity is no years away", () => {
      const now = { ...ev, priceParityAfterYears: 0 };
      expect(evPremium(now).premiumPounds).toBe(4_000);
      expect(evPremium(now, 1).premiumPounds).toBe(0);
    });
  });

  describe("discounting", () => {
    it("counts money later for less, and leaves day one alone", () => {
      const flat = lifetimeCosts(SIMPLE, SOLAR, BATTERY_KWH, 50_000);
      const discounted = lifetimeCosts(
        { ...SIMPLE, discountRate: 0.03 },
        SOLAR,
        BATTERY_KWH,
        50_000,
      );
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
      const costs = lifetimeCosts(oneYear, NONE, BATTERY_KWH, 120_000);
      let expected = 0;
      for (let month = 1; month <= 12; month++) expected -= 100 * 1.1 ** (-month / 12);
      expect(costs.breakdown.energy).toBeCloseTo(expected, 6);
      expect(costs.netSavingPounds).toBeCloseTo(-expected, 6);
    });

    it("keeps the yearly figures adding up to the discounted totals", () => {
      const discounted = lifetimeCosts(
        { ...SIMPLE, discountRate: 0.03 },
        SOLAR,
        BATTERY_KWH,
        50_000,
      );
      const yearlySum = discounted.yearlyBreakdown.reduce((total, year) => total + sum(year), 0);
      expect(yearlySum).toBeCloseTo(sum(discounted.breakdown), 6);
      expect(discounted.yearlyPositionPounds.at(-1)!).toBeCloseTo(discounted.netSavingPounds, 6);
    });

    it("never pays back if the discounted saving never covers the cost", () => {
      // £5,000 of panels and £300 a year: 16.7 years undiscounted, beyond 20 years at 5%.
      expect(lifetimeCosts(SIMPLE, SOLAR, BATTERY_KWH, 30_000).paybackYears).not.toBeNull();
      expect(
        lifetimeCosts({ ...SIMPLE, discountRate: 0.05 }, SOLAR, BATTERY_KWH, 30_000).paybackYears,
      ).toBeNull();
    });
  });
});
