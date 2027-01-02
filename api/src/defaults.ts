/**
 * Every default the simulation starts from, read from a dataset. The domain
 * takes all of these as parameters and never reads a dataset itself, so a
 * dataset fetched for one household can replace the bundled one without
 * touching it. Each value's source or reasoning is recorded with it in the
 * dataset (see data/values).
 */
import { BUNDLED_DATASET, type Dataset, type DatasetReader, readDataset } from "@rtn/data";
import {
  type ApplianceLoadParams,
  type BatteryCoupling,
  type BatteryParams,
  CAR_BOUGHT,
  COOKERS,
  type DeviceSelection,
  type ElectricVehicleParams,
  type EmbodiedCarbonParams,
  type FossilParams,
  type GridConnectionParams,
  type GridPathwayData,
  type HeatingParams,
  type HouseholdConfig,
  type LifetimeCostParams,
  type SolarParams,
  VAT_RATES,
  dcCoupledBattery,
  tripsPerYear,
  weekdayCommute,
} from "@rtn/domain";
import type { CarbonParams } from "./synthetic/carbon.ts";
import type { ExtremeSpellParams } from "./synthetic/extremes.ts";
import {
  type BandedExportTariffParams,
  type DynamicTariffParams,
  type FlatTariffParams,
  type TimeOfUseTariffParams,
  scaleToCap,
} from "./synthetic/tariffs.ts";
import type { WeatherParams } from "./synthetic/weather.ts";

export interface Defaults {
  /** The calendar year simulated. */
  readonly year: number;
  readonly grid: GridConnectionParams;
  readonly applianceLoad: ApplianceLoadParams;
  readonly solar: SolarParams;
  /** An AC-coupled battery, whose round trip includes its own inverter. */
  readonly battery: BatteryParams;
  /** The same battery DC-coupled to the solar panels: see dcCoupledBattery. */
  readonly dcBattery: BatteryParams;
  readonly heating: HeatingParams;
  readonly ev: ElectricVehicleParams;
  readonly fossil: FossilParams;
  readonly lifetimeCosts: LifetimeCostParams;
  readonly embodiedCarbon: EmbodiedCarbonParams;
  readonly gridPathways: GridPathwayData;
  readonly weather: WeatherParams;
  readonly carbon: CarbonParams;
  readonly flatTariff: FlatTariffParams;
  readonly economy7Tariff: TimeOfUseTariffParams;
  readonly heatPumpTariff: TimeOfUseTariffParams;
  readonly evTariff: TimeOfUseTariffParams;
  readonly solarTariff: BandedExportTariffParams;
  readonly dynamicTariff: DynamicTariffParams;
}

/**
 * The defaults in a dataset. Throws if the dataset lacks a value the
 * simulation needs or has one of the wrong kind. Pass a reader to see
 * afterwards which values were read.
 */
export function readDefaults(source: Dataset | DatasetReader): Defaults {
  const data = "groups" in source ? readDataset(source) : source;
  const { number, boolean } = data;

  const solar: SolarParams = {
    peakKW: number("solar.peakKW"),
    inverterKW: number("solar.inverterKW"),
    inverterEfficiency: number("solar.inverterEfficiency"),
    rectifierEfficiency: number("solar.rectifierEfficiency"),
    storesClippedSolar: boolean("solar.storesClippedSolar"),
    temperatureCoefficientPerC: number("solar.temperatureCoefficientPerC"),
    nominalCellTemperatureC: number("solar.nominalCellTemperatureC"),
  };
  const battery: BatteryParams = {
    coupling: "ac",
    capacityKWh: number("battery.capacityKWh"),
    powerKW: number("battery.powerKW"),
    roundTripEfficiency: number("battery.roundTripEfficiency"),
    reserveFraction: number("battery.reserveFraction"),
  };

  // The dataset describes a commute from Monday to Friday, with the vehicle home all weekend.
  const week = weekdayCommute(number("ev.departureSlot"), number("ev.returnSlot"));

  const extremeSpells = (key: string): ExtremeSpellParams => ({
    perYear: number(`${key}.perYear`),
    season: data.pair(`${key}.season`),
    minDays: number(`${key}.minDays`),
    extraDays: number(`${key}.extraDays`),
    maxDays: number(`${key}.maxDays`),
    minPeak: number(`${key}.minPeak`),
    maxPeak: number(`${key}.maxPeak`),
    fullStrengthDays: number(`${key}.fullStrengthDays`),
  });

  const capPencePerKWh = number("tariffs.priceCap.importPencePerKWh");
  const standingChargePencePerDay = number("tariffs.priceCap.standingChargePencePerDay");
  const exportPencePerKWh = number("tariffs.export.pencePerKWh");
  // Each time-of-use tariff's rates as observed, scaled to today's price cap.
  const scaledBands = (key: string, bands = "observedBands", rounded: "up" | "down" = "up") =>
    scaleToCap(
      data.bands(`${key}.${bands}`),
      number(`${key}.observedCapPencePerKWh`),
      capPencePerKWh,
      rounded,
    );
  const timeOfUse = (key: string): TimeOfUseTariffParams => ({
    bands: scaledBands(key),
    exportPencePerKWh,
    standingChargePencePerDay,
  });

  return {
    year: number("site.year"),
    grid: { importKW: number("grid.importKW"), exportKW: number("grid.exportKW") },
    applianceLoad: {
      annualKWh: number("applianceLoad.annualKWh"),
      seasonalSwing: number("applianceLoad.seasonalSwing"),
      weekdayHalfHourly: data.numbers("applianceLoad.weekdayHalfHourly"),
      weekendHalfHourly: data.numbers("applianceLoad.weekendHalfHourly"),
      cooking: {
        today: data.oneOf("cooking.today", COOKERS),
        energy: {
          electric: { electricKWh: number("cooking.electricCookerKWh"), gasKWh: 0 },
          mixed: {
            electricKWh: number("cooking.mixedCookerElectricKWh"),
            gasKWh: number("cooking.mixedCookerGasKWh"),
          },
          gas: { electricKWh: 0, gasKWh: number("cooking.gasCookerKWh") },
        },
        weekdayHourly: data.numbers("cooking.weekdayHourly"),
        weekendHourly: data.numbers("cooking.weekendHourly"),
        shareOfLoadShape: number("cooking.shareOfLoadShape"),
      },
    },
    solar,
    battery,
    dcBattery: dcCoupledBattery(battery, solar),
    heating: {
      heatPump: {
        maxThermalKW: number("heatPump.maxThermalKW"),
        spaceFlowTemperatureC: number("heatPump.spaceFlowTemperatureC"),
        hotWaterFlowTemperatureC: number("heatPump.hotWaterFlowTemperatureC"),
        carnotFraction: number("heatPump.carnotFraction"),
        minCop: number("heatPump.minCop"),
        maxCop: number("heatPump.maxCop"),
      },
      building: {
        heatLossWPerK: number("building.heatLossWPerK"),
        thermalMassKWhPerK: number("building.thermalMassKWhPerK"),
        daySetpointC: number("building.daySetpointC"),
        nightSetpointC: number("building.nightSetpointC"),
        dayStartSlot: number("building.dayStartSlot"),
        dayEndSlot: number("building.dayEndSlot"),
        otherGainsKW: number("building.otherGainsKW"),
        maxPreHeatC: number("building.maxPreHeatC"),
      },
      hotWater: {
        volumeLitres: number("hotWater.volumeLitres"),
        setpointC: number("hotWater.setpointC"),
        coldWaterC: number("hotWater.coldWaterC"),
        dailyUseKWh: number("hotWater.dailyUseKWh"),
        standingLossKWhPerDay: number("hotWater.standingLossKWhPerDay"),
        reheatBelowTemperatureC: number("hotWater.reheatBelowTemperatureC"),
        legionellaTemperatureC: number("hotWater.legionellaTemperatureC"),
        legionellaIntervalDays: number("hotWater.legionellaIntervalDays"),
        legionellaStartSlot: number("hotWater.legionellaStartSlot"),
        immersionKW: number("hotWater.immersionKW"),
      },
    },
    ev: {
      batteryKWh: number("ev.batteryKWh"),
      chargerKW: number("ev.chargerKW"),
      chargingEfficiency: number("ev.chargingEfficiency"),
      kWhPerKm: number("ev.kWhPerKm"),
      // Its distance each weekday is turned into a whole number of kilometres a year.
      kmPerYear: Math.round(number("ev.weekdayKm") * tripsPerYear(week)),
      week,
      targetFraction: number("ev.targetFraction"),
    },
    fossil: {
      boiler: {
        efficiency: number("fossil.boiler.efficiency"),
        maxOutputKW: number("fossil.boiler.maxOutputKW"),
      },
      car: { litresPer100Km: number("fossil.car.litresPer100Km") },
      prices: {
        gasPencePerKWh: number("fossil.prices.gasPencePerKWh"),
        gasStandingChargePencePerDay: number("fossil.prices.gasStandingChargePencePerDay"),
        scrapGasStandingCharge: boolean("fossil.prices.scrapGasStandingCharge"),
        petrolPencePerLitre: number("fossil.prices.petrolPencePerLitre"),
        typicalGasKWhPerYear: number("fossil.typical.gasKWhPerYear"),
      },
      carbon: {
        gasKgPerKWh: number("fossil.carbon.gasKgPerKWh"),
        petrolKgPerLitre: number("fossil.carbon.petrolKgPerLitre"),
      },
    },
    lifetimeCosts: {
      solar: {
        pricePounds: number("costs.solar.pricePounds"),
        vatRate: data.oneOf("costs.solar.vatRate", VAT_RATES),
        lifetimeYears: number("costs.solar.lifetimeYears"),
        inverterReplacementPounds: number("costs.solar.inverterReplacementPounds"),
        inverterLifetimeYears: number("costs.solar.inverterLifetimeYears"),
      },
      battery: {
        fixedPounds: number("costs.battery.fixedPounds"),
        perKWhPounds: number("costs.battery.perKWhPounds"),
        withSolarSavingPounds: number("costs.battery.withSolarSavingPounds"),
        vatRate: data.oneOf("costs.battery.vatRate", VAT_RATES),
        lifetimeYears: number("costs.battery.lifetimeYears"),
      },
      heatPump: {
        pricePounds: number("costs.heatPump.pricePounds"),
        replacementPounds: number("costs.heatPump.replacementPounds"),
        vatRate: data.oneOf("costs.heatPump.vatRate", VAT_RATES),
        lifetimeYears: number("costs.heatPump.lifetimeYears"),
        grantApplied: boolean("costs.heatPump.grantApplied"),
        grantPounds: number("costs.heatPump.grantPounds"),
      },
      cooking: {
        hobPounds: number("costs.cooking.hobPounds"),
        ovenPounds: number("costs.cooking.ovenPounds"),
        workPounds: number("costs.cooking.workPounds"),
      },
      charger: {
        pricePounds: number("costs.charger.pricePounds"),
        lifetimeYears: number("costs.charger.lifetimeYears"),
      },
      ev: {
        pricePounds: number("costs.ev.pricePounds"),
        petrolPricePounds: number("costs.ev.petrolPricePounds"),
        depreciationRate: number("costs.ev.depreciationRate"),
        petrolDepreciationRate: number("costs.ev.petrolDepreciationRate"),
        premiumFalls: boolean("costs.ev.premiumFalls"),
        priceParityAfterYears: number("costs.ev.priceParityAfterYears"),
        bought: data.oneOf("costs.ev.bought", CAR_BOUGHT),
        ageWhenBoughtYears: number("costs.ev.ageWhenBoughtYears"),
        lifetimeYears: number("costs.ev.lifetimeYears"),
        grantApplied: boolean("costs.ev.grantApplied"),
        grantPounds: number("costs.ev.grantPounds"),
        mileageChargePencePerMile: number("costs.ev.mileageChargePencePerMile"),
        mileageChargeFromYears: number("costs.ev.mileageChargeFromYears"),
      },
      avoided: {
        boilerPounds: number("costs.avoided.boilerPounds"),
        boilerLifetimeYears: number("costs.avoided.boilerLifetimeYears"),
        boilerAgeYears: number("costs.avoided.boilerAgeYears"),
      },
      includeEvPremium: boolean("costs.includeEvPremium"),
      periodYears: number("costs.periodYears"),
      energyPriceRise: number("costs.energyPriceRise"),
      discountRate: number("costs.discountRate"),
    },
    embodiedCarbon: {
      solarKgPerKWp: number("embodied.solarKgPerKWp"),
      inverterKg: number("embodied.inverterKg"),
      batteryKgPerKWh: number("embodied.batteryKgPerKWh"),
      heatPumpKg: number("embodied.heatPumpKg"),
      chargerKg: number("embodied.chargerKg"),
      evKg: number("embodied.evKg"),
      evBatteryKgPerKWh: number("embodied.evBatteryKgPerKWh"),
      hobKg: number("embodied.hobKg"),
      ovenKg: number("embodied.ovenKg"),
      boilerKg: number("embodied.boilerKg"),
      petrolCarKg: number("embodied.petrolCarKg"),
      carWorkingLifeYears: number("embodied.carWorkingLifeYears"),
      todaysCarAgeYears: number("embodied.todaysCarAgeYears"),
    },
    gridPathways: {
      firstYear: number("gridPathways.firstYear"),
      intensity: {
        "holistic-transition": data.numbers("gridPathways.holistic-transition"),
        "electric-engagement": data.numbers("gridPathways.electric-engagement"),
        "hydrogen-evolution": data.numbers("gridPathways.hydrogen-evolution"),
        "falling-behind": data.numbers("gridPathways.falling-behind"),
      },
    },
    weather: {
      latitudeDeg: number("site.latitudeDeg"),
      longitudeDeg: number("site.longitudeDeg"),
      plane: {
        tiltDeg: number("site.tiltDeg"),
        azimuthDeg: number("site.azimuthDeg"),
        albedo: number("site.albedo"),
      },
      meanTemperatureC: number("weather.meanTemperatureC"),
      annualSwingC: number("weather.annualSwingC"),
      dailySwingC: number("weather.dailySwingC"),
      temperatureNoiseC: number("weather.temperatureNoiseC"),
      spellDays: number("weather.spellDays"),
      cloudSpellDays: number("weather.cloudSpellDays"),
      clearSkyBias: number("weather.clearSkyBias"),
      monthlyAnomalyC: number("weather.monthlyAnomalyC"),
      monthlyAnomalyDays: number("weather.monthlyAnomalyDays"),
      sunshineAnomaly: number("weather.sunshineAnomaly"),
      sunshineAnomalyDays: number("weather.sunshineAnomalyDays"),
      extremes: {
        heatWaves: extremeSpells("weather.extremes.heatWaves"),
        coldSnaps: extremeSpells("weather.extremes.coldSnaps"),
        dullSpells: extremeSpells("weather.extremes.dullSpells"),
      },
      recordHighC: number("weather.records.highC"),
      recordLowC: number("weather.records.lowC"),
    },
    carbon: {
      meanGPerKWh: number("carbon.meanGPerKWh"),
      seasonalSwingGPerKWh: number("carbon.seasonalSwingGPerKWh"),
      eveningPeakGPerKWh: number("carbon.eveningPeakGPerKWh"),
      solarReductionGPerKWh: number("carbon.solarReductionGPerKWh"),
      windReductionGPerKWh: number("carbon.windReductionGPerKWh"),
      windSpellDays: number("carbon.windSpellDays"),
      minGPerKWh: number("carbon.minGPerKWh"),
      maxGPerKWh: number("carbon.maxGPerKWh"),
    },
    flatTariff: {
      importPencePerKWh: capPencePerKWh,
      exportPencePerKWh,
      standingChargePencePerDay,
    },
    economy7Tariff: timeOfUse("tariffs.economySeven"),
    heatPumpTariff: timeOfUse("tariffs.heatPump"),
    evTariff: timeOfUse("tariffs.ev"),
    solarTariff: {
      bands: scaledBands("tariffs.solar", "observedImportBands"),
      exportBands: scaledBands("tariffs.solar", "observedExportBands", "down"),
      standingChargePencePerDay,
    },
    dynamicTariff: {
      meanImportPencePerKWh: capPencePerKWh,
      peakAdderPencePerKWh: number("tariffs.dynamic.peakAdderPencePerKWh"),
      peakStartSlot: number("tariffs.dynamic.peakStartSlot"),
      peakEndSlot: number("tariffs.dynamic.peakEndSlot"),
      minImportPencePerKWh: number("tariffs.dynamic.minImportPencePerKWh"),
      exportShareOfImport: number("tariffs.dynamic.exportShareOfImport"),
      standingChargePencePerDay,
    },
  };
}

/**
 * The defaults in the dataset that ships with the app. The generators fall
 * back on them when given no settings, and tests use them; the page starts
 * from the defaults of whichever dataset it loaded.
 */
export const BUNDLED_DEFAULTS: Defaults = readDefaults(BUNDLED_DATASET);

/** A household with the given defaults for the selected devices. */
export function defaultHousehold(
  devices: DeviceSelection,
  batteryCoupling: BatteryCoupling = "ac",
  defaults: Defaults = BUNDLED_DEFAULTS,
): HouseholdConfig {
  return {
    grid: defaults.grid,
    applianceLoad: defaults.applianceLoad,
    solar: devices.solar ? defaults.solar : null,
    battery: devices.battery
      ? batteryCoupling === "dc"
        ? defaults.dcBattery
        : defaults.battery
      : null,
    heating: devices.heatPump ? defaults.heating : null,
    ev: devices.ev ? defaults.ev : null,
  };
}
