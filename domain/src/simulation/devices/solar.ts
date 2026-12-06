import { STEP_HOURS } from "../../shared/time.ts";

export interface SolarParams {
  /** Peak DC power under standard test conditions, kWp. */
  readonly peakKW: number;
  /** Inverter efficiency, 0 to 1. */
  readonly inverterEfficiency: number;
  /** Change in panel output per °C of cell temperature above 25 °C, per °C (negative). */
  readonly temperatureCoefficientPerC: number;
  /** Nominal operating cell temperature, °C: how hot cells run at 800 W/m² and 20 °C air. */
  readonly nominalCellTemperatureC: number;
}

/**
 * Solar panels and their inverter. Output falls as cells heat up, which a
 * simple annual-yield calculation would miss.
 */
export class SolarArray {
  private readonly kWhPerWm2: number;
  private readonly cellRisePerWm2: number;

  private readonly params: SolarParams;

  constructor(params: SolarParams) {
    this.params = params;
    this.kWhPerWm2 = (params.peakKW / 1000) * params.inverterEfficiency * STEP_HOURS;
    this.cellRisePerWm2 = (params.nominalCellTemperatureC - 20) / 800;
  }

  /** AC energy generated in one step, kWh, for plane-of-array irradiance (W/m²) and air temperature (°C). */
  generate(irradianceWm2: number, airTemperatureC: number): number {
    if (irradianceWm2 <= 0) return 0;
    const cellTemperatureC = airTemperatureC + irradianceWm2 * this.cellRisePerWm2;
    const derate = 1 + this.params.temperatureCoefficientPerC * (cellTemperatureC - 25);
    return Math.max(0, irradianceWm2 * this.kWhPerWm2 * derate);
  }
}
