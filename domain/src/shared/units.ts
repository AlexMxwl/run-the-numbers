/** Kelvin at 0 °C. The two scales differ only by this offset, so temperature differences are the same in both. */
export const ZERO_CELSIUS_IN_KELVIN = 273.15;

/** Convert a temperature from degrees Celsius to kelvin. */
export function celsiusToKelvin(celsius: number): number {
  return celsius + ZERO_CELSIUS_IN_KELVIN;
}
