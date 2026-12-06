import { STEP_HOURS } from "#src/shared/time.ts";

export interface SolarParams {
  /** Peak DC power under standard test conditions, kWp. */
  readonly peakKW: number;
  /** Largest AC power the inverter can put out, kW. Panel output above this is clipped. */
  readonly inverterKW: number;
  /** Share of DC energy the inverter turns into AC, 0 to 1. */
  readonly inverterEfficiency: number;
  /**
   * Share of AC energy the inverter turns into DC when it runs the other way,
   * 0 to 1. Only used when a DC-coupled battery charges from the grid.
   */
  readonly rectifierEfficiency: number;
  /**
   * Whether a hybrid inverter can send panel output above its AC limit into a
   * DC-coupled battery instead of clipping it. Many can, within the battery's
   * charge rate; some cannot, and take no more from the panels than their
   * rating. Only matters with a DC-coupled battery.
   */
  readonly storesClippedSolar: boolean;
  /** Change in panel output per °C of cell temperature above 25 °C, per °C (negative). */
  readonly temperatureCoefficientPerC: number;
  /** Nominal operating cell temperature, °C: how hot cells run at 800 W/m² and 20 °C air. */
  readonly nominalCellTemperatureC: number;
}

/**
 * Solar panels. They produce DC (direct current) energy. The inverter that
 * turns it into AC (alternating current) for the home is handled by the
 * engine, because a DC-coupled battery shares it. Output falls as cells heat
 * up, which a simple annual-yield calculation would miss.
 */
export class SolarArray {
  /** Most AC energy the inverter can put out in one step, kWh. */
  readonly inverterStepKWh: number;
  private readonly kWhPerWm2: number;
  private readonly cellRisePerWm2: number;
  private readonly params: SolarParams;

  constructor(params: SolarParams) {
    this.params = params;
    // Energy = power × time: kW × hours per step = kWh per step.
    this.inverterStepKWh = params.inverterKW * STEP_HOURS;
    // Panels make their peak rating at 1,000 W/m², so each W/m² gives peakKW / 1000 kW.
    this.kWhPerWm2 = (params.peakKW / 1000) * STEP_HOURS;
    this.cellRisePerWm2 = (params.nominalCellTemperatureC - 20) / 800;
  }

  /** DC energy from the panels in one step, kWh, for plane-of-array irradiance (W/m²) and air temperature (°C). */
  generateDcKWh(irradianceWm2: number, airTemperatureC: number): number {
    if (irradianceWm2 <= 0) return 0;
    const cellTemperatureC = airTemperatureC + irradianceWm2 * this.cellRisePerWm2;
    const derate = 1 + this.params.temperatureCoefficientPerC * (cellTemperatureC - 25);
    return Math.max(0, irradianceWm2 * this.kWhPerWm2 * derate);
  }
}
