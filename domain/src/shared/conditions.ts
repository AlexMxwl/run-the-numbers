/**
 * External conditions for one simulated year: everything that arrives from
 * outside the household boundary. Each series has one value per step
 * (see time.ts), so `series[step]` is the value during `step`.
 */
export interface Conditions {
  /** Calendar year the series cover. Decides the number of steps (leap years have more). */
  readonly year: number;
  /** Number of steps in every series. */
  readonly steps: number;
  /** Outdoor air temperature, °C. */
  readonly temperatureC: Float32Array;
  /** Solar irradiance on the plane of the solar panels, W/m². */
  readonly irradianceWm2: Float32Array;
  /**
   * Carbon intensity of electricity imported from the grid, gCO2e/kWh. Every emission
   * figure in the model is CO2-equivalent; where a data source only reports CO2 (for
   * example, the GB Carbon Intensity API), its values are used as they are and the
   * source's limitation is stated alongside the results.
   */
  readonly carbonGPerKWh: Float32Array;
  /** Price paid for electricity imported from the grid, pence/kWh. */
  readonly importPencePerKWh: Float32Array;
  /** Price received for electricity exported to the grid, pence/kWh. */
  readonly exportPencePerKWh: Float32Array;
  /** Fixed daily charge for the grid connection, pence/day. */
  readonly standingChargePencePerDay: number;
}
