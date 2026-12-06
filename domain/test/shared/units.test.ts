import { describe, expect, it } from "vite-plus/test";
import { celsiusToKelvin } from "../../src/shared/units.ts";

describe("units", () => {
  it("converts Celsius to kelvin", () => {
    expect(celsiusToKelvin(0)).toBe(273.15);
    expect(celsiusToKelvin(-273.15)).toBe(0);
    expect(celsiusToKelvin(45)).toBeCloseTo(318.15, 10);
  });
});
