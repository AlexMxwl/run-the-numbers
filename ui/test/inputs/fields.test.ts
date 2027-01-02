import { describe, expect, it } from "vite-plus/test";
import {
  APPLIANCE_LOAD_FIELDS,
  BATTERY_COST_FIELDS,
  BATTERY_FIELDS,
  BATTERY_SIZING_FIELDS,
  BOILER_FIELDS,
  BUILDING_FIELDS,
  COOKER_FIELDS,
  COOKING_COST_FIELDS,
  COOKING_EMBODIED_FIELDS,
  ELECTRIFIED_COOKING_FIELDS,
  CARBON_FIELDS,
  DYNAMIC_TARIFF_FIELDS,
  EV_FIELDS,
  GRID_CONNECTION_FIELDS,
  type FieldSpec,
  FLAT_TARIFF_FIELDS,
  FUEL_CARBON_FIELDS,
  FUEL_PRICE_FIELDS,
  BANDED_EXPORT_TARIFF_FIELDS,
  HEAT_PUMP_FIELDS,
  HOT_WATER_FIELDS,
  hotWaterFields,
  PETROL_CAR_FIELDS,
  SITE_FIELDS,
  SOLAR_FIELDS,
  TIME_OF_USE_TARIFF_FIELDS,
  WEATHER_FIELDS,
  slotTime,
} from "#src/inputs/fields.ts";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { BUNDLED_DEFAULTS } from "@rtn/api";

const inputs = defaultInputs(BUNDLED_DEFAULTS);
const GROUPS: [string, object, Record<string, FieldSpec>][] = [
  ["grid connection", inputs.grid, GRID_CONNECTION_FIELDS],
  ["appliance load", inputs.applianceLoad, APPLIANCE_LOAD_FIELDS],
  ["electric cooker", inputs.applianceLoad.cooking.energy.electric, COOKER_FIELDS.electric],
  ["mixed cooker", inputs.applianceLoad.cooking.energy.mixed, COOKER_FIELDS.mixed],
  ["gas cooker", inputs.applianceLoad.cooking.energy.gas, COOKER_FIELDS.gas],
  ["switched cooker", inputs.applianceLoad.cooking.energy.electric, ELECTRIFIED_COOKING_FIELDS],
  ["cooking switch cost", inputs.costs.cooking, COOKING_COST_FIELDS.gas],
  ["cooking switch carbon", inputs.embodied, COOKING_EMBODIED_FIELDS.gas],
  ["solar", inputs.solar, SOLAR_FIELDS],
  ["battery", inputs.battery, BATTERY_FIELDS],
  ["battery sizing", inputs.batterySizing, BATTERY_SIZING_FIELDS],
  ["battery costs", inputs.costs.battery, BATTERY_COST_FIELDS],
  ["heat pump", inputs.heatPump, HEAT_PUMP_FIELDS],
  ["building", inputs.building, BUILDING_FIELDS],
  ["hot water", inputs.hotWater, HOT_WATER_FIELDS],
  ["EV", inputs.ev, EV_FIELDS],
  ["site", inputs.site, SITE_FIELDS],
  ["weather", inputs.weather, WEATHER_FIELDS],
  ["carbon", inputs.carbon, CARBON_FIELDS],
  ["flat tariff", inputs.flatTariff, FLAT_TARIFF_FIELDS],
  ["Economy 7 tariff", inputs.economy7Tariff, TIME_OF_USE_TARIFF_FIELDS],
  ["heat pump tariff", inputs.heatPumpTariff, TIME_OF_USE_TARIFF_FIELDS],
  ["EV tariff", inputs.evTariff, TIME_OF_USE_TARIFF_FIELDS],
  ["solar tariff", inputs.solarTariff, BANDED_EXPORT_TARIFF_FIELDS],
  ["dynamic tariff", inputs.dynamicTariff, DYNAMIC_TARIFF_FIELDS],
  ["boiler", inputs.fossil.boiler, BOILER_FIELDS],
  ["petrol car", inputs.fossil.car, PETROL_CAR_FIELDS],
  ["fuel price", inputs.fossil.prices, FUEL_PRICE_FIELDS],
  ["fuel carbon", inputs.fossil.carbon, FUEL_CARBON_FIELDS],
];

describe("field specs", () => {
  it.each(GROUPS)(
    "accepts every %s default, so an untouched page can always run",
    (_, values, specs) => {
      for (const [key, spec] of Object.entries(specs)) {
        const value = (values as Record<string, unknown>)[key];
        switch (spec.kind) {
          case "toggle":
            expect(typeof value, key).toBe("boolean");
            break;
          case "slot":
            expect(
              Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 48,
              key,
            ).toBe(true);
            break;
          default:
            expect(value, key).toBeGreaterThanOrEqual(spec.min);
            expect(value, key).toBeLessThanOrEqual(spec.max);
            expect(spec.min, key).toBeLessThan(spec.max);
        }
      }
    },
  );
});

describe("hot water fields", () => {
  it("only accepts a reheat temperature between the mains and stored temperatures", () => {
    for (const storedC of [40, 50, 75]) {
      const { reheatBelowTemperatureC, coldWaterC } = hotWaterFields(storedC) as Record<
        string,
        { min: number; max: number }
      >;
      expect(reheatBelowTemperatureC!.max).toBeLessThan(storedC);
      expect(reheatBelowTemperatureC!.min).toBeGreaterThan(coldWaterC!.max);
      expect(reheatBelowTemperatureC!.min).toBeLessThan(reheatBelowTemperatureC!.max);
    }
  });
});

describe("slot times", () => {
  it("names each half-hour of the day in order, from midnight", () => {
    const times = Array.from({ length: 48 }, (_, slotIndex) => slotTime(slotIndex));
    expect(times[0]).toBe("00:00");
    expect(times[47]).toBe("23:30");
    for (const time of times) expect(time).toMatch(/^([01]\d|2[0-3]):(00|30)$/);
    expect([...times].sort()).toEqual(times);
    expect(new Set(times).size).toBe(48);
  });
});
