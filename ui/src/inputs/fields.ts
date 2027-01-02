/**
 * How each setting appears on the page: its label, unit and the range of
 * values accepted. The ranges only catch typing mistakes; they are wide
 * enough for any home worth simulating.
 *
 * Every number and switch in each settings object must have an entry here,
 * which TypeScript checks, so a new device setting cannot be forgotten.
 */
import type {
  CarbonParams,
  BandedExportTariffParams,
  DynamicTariffParams,
  FlatTariffParams,
  TimeOfUseTariffParams,
} from "@rtn/api";
import type {
  ApplianceLoadParams,
  AvoidedCosts,
  BatteryCosts,
  ChargerCosts,
  Cooker,
  CookerEnergy,
  CookingCosts,
  ElectricVehicleCosts,
  EmbodiedCarbonParams,
  HeatPumpCosts,
  LifetimeCostParams,
  SolarCosts,
  BoilerParams,
  FuelCarbon,
  FuelPrices,
  PetrolCarParams,
  BatteryParams,
  BuildingParams,
  ElectricVehicleParams,
  GridConnectionParams,
  HeatPumpParams,
  HotWaterParams,
  SolarParams,
} from "@rtn/domain";
import type { BatterySizing } from "./battery-sizes.ts";
import type { SiteInputs, WeatherInputs } from "./inputs.ts";

export interface NumberField {
  readonly kind: "number";
  readonly label: string;
  readonly unit?: string;
  readonly min: number;
  readonly max: number;
}

/** A 0 to 1 share, shown and typed as a percentage. */
export interface PercentField {
  readonly kind: "percent";
  readonly label: string;
  readonly min: number;
  readonly max: number;
}

/** A half-hour slot of the day (0 = 00:00 … 47 = 23:30), picked as a clock time. */
export interface SlotField {
  readonly kind: "slot";
  readonly label: string;
}

export interface ToggleField {
  readonly kind: "toggle";
  readonly label: string;
}

export type FieldSpec = NumberField | PercentField | SlotField | ToggleField;

/** One spec for every number or yes/no setting of T. Other settings are left to the page. */
export type FieldSpecs<T> = {
  readonly [K in keyof T as T[K] extends number | boolean ? K : never]: T[K] extends number
    ? NumberField | PercentField | SlotField
    : ToggleField;
};

const numeric = (
  label: string,
  unit: string | undefined,
  min: number,
  max: number,
): NumberField => ({
  kind: "number",
  label,
  unit,
  min,
  max,
});
const percent = (label: string, min = 0, max = 1): PercentField => ({
  kind: "percent",
  label,
  min,
  max,
});
const slot = (label: string): SlotField => ({ kind: "slot", label });
const toggle = (label: string): ToggleField => ({ kind: "toggle", label });

export const GRID_CONNECTION_FIELDS: FieldSpecs<GridConnectionParams> = {
  importKW: numeric("Import limit (main fuse)", "kW", 1, 100),
  exportKW: numeric("Export limit", "kW", 0, 100),
};

export const APPLIANCE_LOAD_FIELDS: FieldSpecs<ApplianceLoadParams> = {
  annualKWh: numeric("Annual use", "kWh", 0, 20_000),
  seasonalSwing: percent("Winter rise and summer fall"),
};

/** Each cooker's energy that the page lets be changed: the fuels it uses. */
const cookingElectricity = numeric("Electricity for cooking", "kWh a year", 0, 5_000);
const cookingGas = numeric("Gas for cooking", "kWh a year", 0, 5_000);
export const COOKER_FIELDS: Readonly<Record<Cooker, Partial<FieldSpecs<CookerEnergy>>>> = {
  electric: { electricKWh: cookingElectricity },
  mixed: { electricKWh: cookingElectricity, gasKWh: cookingGas },
  gas: { gasKWh: cookingGas },
};

export const ELECTRIFIED_COOKING_FIELDS: FieldSpecs<Pick<CookerEnergy, "electricKWh">> = {
  electricKWh: numeric("Electricity once switched", "kWh a year", 0, 5_000),
};

export const COOKING_SWITCH_FIELDS: FieldSpecs<{ readonly electrifyCooking: boolean }> = {
  electrifyCooking: toggle("Switch to electric cooking with a heat pump"),
};

export const SOLAR_FIELDS: FieldSpecs<SolarParams> = {
  peakKW: numeric("Panel peak power", "kWp", 0, 50),
  inverterKW: numeric("Inverter limit", "kW", 0.1, 50),
  inverterEfficiency: percent("Inverter efficiency, DC to AC", 0.5),
  rectifierEfficiency: percent("Inverter efficiency, AC to DC", 0.5),
  storesClippedSolar: toggle("Stores clipped solar in a DC battery"),
  temperatureCoefficientPerC: numeric("Output change per °C above 25 °C", "per °C", -0.02, 0),
  nominalCellTemperatureC: numeric("Nominal cell temperature", "°C", 20, 70),
};

/** Without capacity: a ranking tries the battery at several sizes, set in BATTERY_SIZING_FIELDS. */
export const BATTERY_FIELDS: FieldSpecs<Omit<BatteryParams, "capacityKWh">> = {
  powerKW: numeric("Most charge and discharge power (its inverter)", "kW", 0.1, 50),
  roundTripEfficiency: percent("Round-trip efficiency", 0.5),
  reserveFraction: percent("Reserve kept back", 0, 0.9),
};

export const BATTERY_SIZING_FIELDS: FieldSpecs<BatterySizing> = {
  stepKWh: numeric("Sizes go up in steps of (one module)", "kWh", 0.5, 20),
  largestKWh: numeric("Largest size tried", "kWh", 0.5, 100),
  kWPerKWh: numeric("Power each kWh of modules brings", "kW/kWh", 0.1, 3),
  searchYears: numeric("Years of weather to find the best sizes", "years", 1, 20),
};

export const HEAT_PUMP_FIELDS: FieldSpecs<HeatPumpParams> = {
  maxThermalKW: numeric("Maximum heat output", "kW", 1, 50),
  spaceFlowTemperatureC: numeric("Flow temperature, heating", "°C", 25, 75),
  hotWaterFlowTemperatureC: numeric("Flow temperature, hot water", "°C", 40, 75),
  carnotFraction: percent("Share of ideal (Carnot) efficiency", 0.1, 0.8),
  minCop: numeric("Lowest efficiency (COP)", undefined, 1, 10),
  maxCop: numeric("Highest efficiency (COP)", undefined, 1, 10),
};

export const BUILDING_FIELDS: FieldSpecs<BuildingParams> = {
  heatLossWPerK: numeric("Heat loss", "W/K", 20, 1_000),
  thermalMassKWhPerK: numeric("Thermal mass", "kWh/K", 1, 200),
  daySetpointC: numeric("Thermostat, day", "°C", 5, 28),
  nightSetpointC: numeric("Thermostat, night", "°C", 5, 28),
  dayStartSlot: slot("Day starts"),
  dayEndSlot: slot("Day ends"),
  otherGainsKW: numeric("Gains from people and sun", "kW", 0, 5),
  maxPreHeatC: numeric("Most pre-heating above the thermostat", "°C", 0, 5),
};

export const HOT_WATER_FIELDS: FieldSpecs<HotWaterParams> = {
  volumeLitres: numeric("Cylinder volume", "litres", 50, 500),
  setpointC: numeric("Stored temperature", "°C", 40, 75),
  coldWaterC: numeric("Mains water temperature", "°C", 2, 25),
  dailyUseKWh: numeric("Hot water used per day", "kWh", 0, 30),
  standingLossKWhPerDay: numeric("Cylinder heat loss per day", "kWh", 0, 5),
  reheatBelowTemperatureC: numeric("Reheat below", "°C", 30, 74),
  legionellaTemperatureC: numeric("Legionella cycle temperature", "°C", 50, 75),
  legionellaIntervalDays: numeric("Days between legionella cycles (0 for none)", "days", 0, 60),
  legionellaStartSlot: slot("Legionella cycle starts"),
  immersionKW: numeric("Immersion heater power", "kW", 0, 6),
};

/**
 * The hot water settings, with reheating kept at least 1 °C below the stored temperature. At or
 * above it, the cylinder would be reheated almost constantly. The lowest reheat temperature is
 * above any mains water temperature, as below that the cylinder would never be reheated.
 */
export function hotWaterFields(storedC: number): FieldSpecs<HotWaterParams> {
  return {
    ...HOT_WATER_FIELDS,
    reheatBelowTemperatureC: { ...HOT_WATER_FIELDS.reheatBelowTemperatureC, max: storedC - 1 },
  } as FieldSpecs<HotWaterParams>;
}

/* The EV's own make-up, and how the household drives it, so each can have a group of its own. */
export const EV_SPEC_FIELDS: FieldSpecs<
  Pick<ElectricVehicleParams, "batteryKWh" | "chargerKW" | "chargingEfficiency" | "kWhPerKm">
> = {
  batteryKWh: numeric("Usable battery", "kWh", 10, 200),
  chargerKW: numeric("Charger power", "kW", 1.4, 22),
  chargingEfficiency: percent("Charging efficiency", 0.5),
  kWhPerKm: numeric("Energy per km", "kWh/km", 0.05, 0.5),
};

export const VEHICLE_USE_FIELDS: FieldSpecs<
  Pick<ElectricVehicleParams, "weekdayKm" | "departureSlot" | "returnSlot" | "targetFraction">
> = {
  weekdayKm: numeric("Distance each weekday", "km", 0, 500),
  departureSlot: slot("Leaves on weekdays"),
  returnSlot: slot("Returns on weekdays"),
  targetFraction: percent("EV charged to by departure", 0.2),
};

export const EV_FIELDS: FieldSpecs<ElectricVehicleParams> = {
  ...EV_SPEC_FIELDS,
  ...VEHICLE_USE_FIELDS,
};

export const SITE_FIELDS: FieldSpecs<SiteInputs> = {
  year: numeric("Year", undefined, 2000, 2100),
  latitudeDeg: numeric("Latitude", "° N", -90, 90),
  longitudeDeg: numeric("Longitude", "° E", -180, 180),
  tiltDeg: numeric("Panel tilt from flat", "°", 0, 90),
  azimuthDeg: numeric("Panel direction from south (west +)", "°", -180, 180),
  albedo: percent("Ground reflectance"),
};

export const WEATHER_FIELDS: FieldSpecs<WeatherInputs> = {
  meanTemperatureC: numeric("Annual mean temperature", "°C", -20, 35),
  annualSwingC: numeric("Seasonal swing, half of range", "°C", 0, 30),
  dailySwingC: numeric("Day-night swing, half of range", "°C", 0, 15),
  temperatureNoiseC: numeric("Day-to-day variation", "°C", 0, 10),
  spellDays: numeric("Warm or cold spell length", "days", 0.5, 30),
  cloudSpellDays: numeric("Sunny or cloudy spell length", "days", 0.5, 30),
  clearSkyBias: numeric("Clearer (+) or cloudier (−) skies", undefined, -1, 1),
  monthlyAnomalyC: numeric("Month-to-month variation", "°C", 0, 5),
  monthlyAnomalyDays: numeric("Mild or cold month length", "days", 1, 120),
  sunshineAnomaly: numeric("Sunny or dull week variation", undefined, 0, 2),
  sunshineAnomalyDays: numeric("Sunny or dull run length", "days", 1, 120),
  recordHighC: numeric("Highest temperature allowed", "°C", 0, 60),
  recordLowC: numeric("Lowest temperature allowed", "°C", -60, 20),
};

export const CARBON_FIELDS: FieldSpecs<CarbonParams> = {
  meanGPerKWh: numeric("Annual mean", "gCO2e/kWh", 0, 1_000),
  seasonalSwingGPerKWh: numeric("Winter rise and summer fall", "gCO2e/kWh", 0, 500),
  eveningPeakGPerKWh: numeric("Extra at the evening peak", "gCO2e/kWh", 0, 500),
  solarReductionGPerKWh: numeric("Cut per kW/m² of sunshine", "gCO2e/kWh", 0, 500),
  windReductionGPerKWh: numeric("Cut on the windiest days", "gCO2e/kWh", 0, 500),
  windSpellDays: numeric("Windy or calm spell length", "days", 0.5, 30),
  minGPerKWh: numeric("Lowest", "gCO2e/kWh", 0, 1_000),
  maxGPerKWh: numeric("Highest", "gCO2e/kWh", 0, 2_000),
};

export const FLAT_TARIFF_FIELDS: FieldSpecs<FlatTariffParams> = {
  importPencePerKWh: numeric("Import price", "p/kWh", -50, 200),
  exportPencePerKWh: numeric("Export price", "p/kWh", 0, 200),
  standingChargePencePerDay: numeric("Standing charge", "p/day", 0, 200),
};

/** The rate bands are edited separately, one price per band. */
export const TIME_OF_USE_TARIFF_FIELDS: FieldSpecs<TimeOfUseTariffParams> = {
  exportPencePerKWh: numeric("Export price", "p/kWh", 0, 200),
  standingChargePencePerDay: numeric("Standing charge", "p/day", 0, 200),
};

/** Both import and export are edited by band, one price per band. */
export const BANDED_EXPORT_TARIFF_FIELDS: FieldSpecs<BandedExportTariffParams> = {
  standingChargePencePerDay: numeric("Standing charge", "p/day", 0, 200),
};

export const DYNAMIC_TARIFF_FIELDS: FieldSpecs<DynamicTariffParams> = {
  meanImportPencePerKWh: numeric("Mean import price", "p/kWh", -50, 200),
  peakAdderPencePerKWh: numeric("Extra in the peak", "p/kWh", 0, 200),
  peakStartSlot: slot("Peak starts"),
  peakEndSlot: slot("Peak ends"),
  minImportPencePerKWh: numeric("Lowest import price", "p/kWh", -100, 100),
  exportShareOfImport: percent("Export price as share of import"),
  standingChargePencePerDay: numeric("Standing charge", "p/day", 0, 200),
};

export const BOILER_FIELDS: FieldSpecs<BoilerParams> = {
  efficiency: percent("Seasonal efficiency", 0.5, 1),
  maxOutputKW: numeric("Maximum heat output", "kW", 4, 60),
};

export const PETROL_CAR_FIELDS: FieldSpecs<PetrolCarParams> = {
  litresPer100Km: numeric("Fuel consumption", "L/100 km", 2, 20),
};

/* Fuel prices and emissions, split by fuel so the gas boiler and petrol vehicle can have a group each. */
export const GAS_PRICE_FIELDS: FieldSpecs<
  Pick<
    FuelPrices,
    | "gasPencePerKWh"
    | "gasStandingChargePencePerDay"
    | "scrapGasStandingCharge"
    | "typicalGasKWhPerYear"
  >
> = {
  gasPencePerKWh: numeric("Gas price", "p/kWh", 0, 50),
  gasStandingChargePencePerDay: numeric("Gas standing charge", "p/day", 0, 200),
  scrapGasStandingCharge: toggle("Scrap the standing charge"),
  typicalGasKWhPerYear: numeric(
    "Typical home's gas use, to spread it over",
    "kWh/year",
    1_000,
    50_000,
  ),
};

export const PETROL_PRICE_FIELDS: FieldSpecs<Pick<FuelPrices, "petrolPencePerLitre">> = {
  petrolPencePerLitre: numeric("Fuel price", "p/litre", 50, 400),
};

export const GAS_CARBON_FIELDS: FieldSpecs<Pick<FuelCarbon, "gasKgPerKWh">> = {
  gasKgPerKWh: numeric("Gas emissions", "kgCO2e/kWh", 0, 1),
};

export const PETROL_CARBON_FIELDS: FieldSpecs<Pick<FuelCarbon, "petrolKgPerLitre">> = {
  petrolKgPerLitre: numeric("Emissions", "kgCO2e/L", 0, 5),
};

export const FUEL_PRICE_FIELDS: FieldSpecs<FuelPrices> = {
  ...GAS_PRICE_FIELDS,
  ...PETROL_PRICE_FIELDS,
};

export const FUEL_CARBON_FIELDS: FieldSpecs<FuelCarbon> = {
  ...GAS_CARBON_FIELDS,
  ...PETROL_CARBON_FIELDS,
};

/*
 * Costs. Prices of devices whose VAT can be chosen are entered before VAT,
 * with the rate picked beside them; the rest are entered as paid.
 */
const pounds = (label: string, max = 100_000) => numeric(label, "£", 0, max);
const years = (label: string, min = 1) => numeric(label, "years", min, 50);

const hobPounds = pounds("New electric hob, VAT included", 20_000);
const workPounds = pounds("Wiring, fitting the hob and capping the gas, VAT included", 20_000);
const ovenPounds = pounds("New electric oven, fitted, VAT included", 20_000);
/** What switching from each cooker costs: only a home with a gas oven needs a new one. */
export const COOKING_COST_FIELDS: Readonly<Record<Cooker, Partial<FieldSpecs<CookingCosts>>>> = {
  electric: {},
  mixed: { hobPounds, workPounds },
  gas: { hobPounds, ovenPounds, workPounds },
};

export const SOLAR_COST_FIELDS: FieldSpecs<Omit<SolarCosts, "vatRate">> = {
  pricePounds: pounds("Installed price, panels and inverter, before VAT"),
  lifetimeYears: years("Panel lifetime"),
  inverterReplacementPounds: pounds("Replacement inverter, fitted, before VAT", 20_000),
  inverterLifetimeYears: years("Inverter lifetime (0 for no replacements)", 0),
};

export const BATTERY_COST_FIELDS: FieldSpecs<Omit<BatteryCosts, "vatRate">> = {
  fixedPounds: pounds("Installed price, part that is the same for any size, before VAT"),
  perKWhPounds: numeric(
    "Installed price, part for each kWh of capacity, before VAT",
    "£/kWh",
    0,
    10_000,
  ),
  withSolarSavingPounds: pounds("Saving when fitted together with solar panels, before VAT"),
  lifetimeYears: years("Lifetime"),
};

export const HEAT_PUMP_COST_FIELDS: FieldSpecs<Omit<HeatPumpCosts, "vatRate">> = {
  pricePounds: pounds("Installed price, before VAT"),
  replacementPounds: pounds("Replacement unit when it wears out, fitted, before VAT"),
  lifetimeYears: years("Lifetime"),
  grantApplied: toggle("Apply a UK Government grant"),
  grantPounds: pounds("Grant (Boiler Upgrade Scheme)", 50_000),
};

export const CHARGER_COST_FIELDS: FieldSpecs<ChargerCosts> = {
  pricePounds: pounds("Charger installed price, VAT included", 10_000),
  lifetimeYears: years("Charger lifetime"),
};

/* What choosing an EV adds over the equivalent petrol vehicle: both list prices new, and how fast each loses value. */
export const EV_PRICE_FIELDS: FieldSpecs<
  Pick<
    ElectricVehicleCosts,
    "pricePounds" | "petrolPricePounds" | "depreciationRate" | "petrolDepreciationRate"
  >
> = {
  pricePounds: pounds("EV list price new, VAT included", 200_000),
  petrolPricePounds: pounds("Equivalent petrol vehicle list price new, VAT included", 200_000),
  depreciationRate: percent("EV value lost each year"),
  petrolDepreciationRate: percent("Petrol vehicle value lost each year"),
};

export const EV_PREMIUM_FALLS_FIELDS: FieldSpecs<Pick<ElectricVehicleCosts, "premiumFalls">> = {
  premiumFalls: toggle("New EVs get closer in price to petrol vehicles"),
};

export const EV_PARITY_FIELDS: FieldSpecs<Pick<ElectricVehicleCosts, "priceParityAfterYears">> = {
  priceParityAfterYears: years("Years until they cost the same new"),
};

export const EV_USED_FIELDS: FieldSpecs<Pick<ElectricVehicleCosts, "ageWhenBoughtYears">> = {
  ageWhenBoughtYears: years("Age when bought", 0),
};

export const EV_KEPT_FIELDS: FieldSpecs<Pick<ElectricVehicleCosts, "lifetimeYears">> = {
  lifetimeYears: years("Years kept before replacing"),
};

export const EV_GRANT_FIELDS: FieldSpecs<
  Pick<ElectricVehicleCosts, "grantApplied" | "grantPounds">
> = {
  grantApplied: toggle("Apply a UK Government grant"),
  grantPounds: pounds("Grant (Electric Car Grant)", 50_000),
};

export const EV_MILEAGE_CHARGE_FIELDS: FieldSpecs<
  Pick<ElectricVehicleCosts, "mileageChargePencePerMile" | "mileageChargeFromYears">
> = {
  mileageChargePencePerMile: numeric("Mileage charge (eVED)", "p/mile", 0, 100),
  mileageChargeFromYears: numeric("Mileage charge starts after", "years", 0, 50),
};

export const BOILER_COST_FIELDS: FieldSpecs<
  Pick<AvoidedCosts, "boilerPounds" | "boilerLifetimeYears" | "boilerAgeYears">
> = {
  boilerPounds: pounds("Replacement boiler, fitted", 50_000),
  boilerLifetimeYears: years("Boiler lifetime"),
  boilerAgeYears: years("Age of today's boiler", 0),
};

export const GAS_SUPPLY_FIELDS: FieldSpecs<{ readonly disconnectGas: boolean }> = {
  disconnectGas: toggle("Disconnect the gas supply"),
};

export const EV_PREMIUM_TOGGLE_FIELDS: FieldSpecs<Pick<LifetimeCostParams, "includeEvPremium">> = {
  includeEvPremium: toggle("Include the extra cost of an EV"),
};

export const PERIOD_FIELDS: FieldSpecs<
  Pick<LifetimeCostParams, "periodYears" | "energyPriceRise" | "discountRate">
> = {
  periodYears: years("Years compared"),
  energyPriceRise: percent("Yearly energy price rise above inflation", -0.1, 0.2),
  discountRate: percent("Discount rate", 0, 0.2),
};

export const START_YEAR_FIELDS: FieldSpecs<{ readonly startYear: number }> = {
  startYear: numeric("First year compared", undefined, 2025, 2100),
};

/*
 * Embodied carbon: the carbon of making each device, from published
 * life-cycle assessments. Shown under each device, beside its costs.
 */
const kgCO2e = (label: string, unit = "kgCO2e", max = 50_000) => numeric(label, unit, 0, max);

export const SOLAR_EMBODIED_FIELDS: FieldSpecs<
  Pick<EmbodiedCarbonParams, "solarKgPerKWp" | "inverterKg">
> = {
  solarKgPerKWp: kgCO2e("Panels, mounting and inverter", "kgCO2e/kWp", 10_000),
  inverterKg: kgCO2e("Each replacement inverter", "kgCO2e", 5_000),
};

export const BATTERY_EMBODIED_FIELDS: FieldSpecs<Pick<EmbodiedCarbonParams, "batteryKgPerKWh">> = {
  batteryKgPerKWh: kgCO2e("Battery, per kWh of capacity", "kgCO2e/kWh", 1_000),
};

export const HEAT_PUMP_EMBODIED_FIELDS: FieldSpecs<Pick<EmbodiedCarbonParams, "heatPumpKg">> = {
  heatPumpKg: kgCO2e("Heat pump, first or replacement", "kgCO2e", 20_000),
};

export const EV_EMBODIED_FIELDS: FieldSpecs<
  Pick<EmbodiedCarbonParams, "evKg" | "evBatteryKgPerKWh" | "chargerKg">
> = {
  evKg: kgCO2e("EV, without its battery"),
  evBatteryKgPerKWh: kgCO2e("EV battery, per kWh of capacity", "kgCO2e/kWh", 1_000),
  chargerKg: kgCO2e("Charger", "kgCO2e", 5_000),
};

const hobKg = kgCO2e("New electric hob", "kgCO2e", 5_000);
const ovenKg = kgCO2e("New electric oven", "kgCO2e", 5_000);
/** The carbon of switching from each cooker: only a home with a gas oven needs a new one. */
export const COOKING_EMBODIED_FIELDS: Readonly<
  Record<Cooker, Partial<FieldSpecs<EmbodiedCarbonParams>>>
> = {
  electric: {},
  mixed: { hobKg },
  gas: { hobKg, ovenKg },
};

export const BOILER_EMBODIED_FIELDS: FieldSpecs<Pick<EmbodiedCarbonParams, "boilerKg">> = {
  boilerKg: kgCO2e("Replacement boiler", "kgCO2e", 5_000),
};

export const PETROL_CAR_EMBODIED_FIELDS: FieldSpecs<Pick<EmbodiedCarbonParams, "petrolCarKg">> = {
  petrolCarKg: kgCO2e("Petrol vehicle"),
};

export const CAR_LIFE_EMBODIED_FIELDS: FieldSpecs<
  Pick<EmbodiedCarbonParams, "carWorkingLifeYears" | "todaysCarAgeYears">
> = {
  carWorkingLifeYears: years("Working life of a vehicle, all owners"),
  todaysCarAgeYears: years("Age of today's petrol vehicle", 0),
};

/** "07:00" for slot 14. */
export function slotTime(slotIndex: number): string {
  const minutes = slotIndex * 30;
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
