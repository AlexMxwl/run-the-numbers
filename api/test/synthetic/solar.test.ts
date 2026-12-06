import { describe, expect, it } from "vite-plus/test";
import {
  clearSkyHorizontal,
  diffuseFraction,
  planeOfArray,
  sunPosition,
} from "../../src/synthetic/solar.ts";

const south35 = { tiltDeg: 35, azimuthDeg: 0, albedo: 0.2 };
const flat = { tiltDeg: 0, azimuthDeg: 0, albedo: 0.2 };

describe("solar geometry", () => {
  it("puts the sun below the horizon at midnight and above it at noon", () => {
    expect(sunPosition(172, 0, 52.5, 0, south35).cosZenith).toBeLessThan(0);
    expect(sunPosition(172, 12, 52.5, 0, south35).cosZenith).toBeGreaterThan(0);
  });

  it("gives a midsummer noon elevation of about 61° at 52.5° N", () => {
    const { cosZenith } = sunPosition(172, 12, 52.5, 0, flat);
    const elevationDeg = 90 - (Math.acos(cosZenith) * 180) / Math.PI;
    expect(elevationDeg).toBeGreaterThan(59);
    expect(elevationDeg).toBeLessThan(62);
  });

  it("matches incidence and zenith for a flat plane", () => {
    const sun = sunPosition(100, 10, 52.5, -1.5, flat);
    expect(sun.cosIncidence).toBeCloseTo(sun.cosZenith, 6);
  });

  it("gives more light to a south-facing tilted panel than a flat one in winter", () => {
    const tiltedSun = sunPosition(355, 12, 52.5, 0, south35);
    const flatSun = sunPosition(355, 12, 52.5, 0, flat);
    const ghi = clearSkyHorizontal(flatSun.cosZenith);
    expect(planeOfArray(ghi, flatSun, flat)).toBeCloseTo(ghi, 6);
    expect(planeOfArray(ghi, tiltedSun, south35)).toBeGreaterThan(1.5 * ghi);
  });

  it("returns nothing at night", () => {
    const sun = sunPosition(1, 0, 52.5, 0, south35);
    expect(clearSkyHorizontal(sun.cosZenith)).toBe(0);
    expect(planeOfArray(100, sun, south35)).toBe(0);
  });

  it("has a diffuse share between 0 and 1 that falls as skies clear", () => {
    expect(diffuseFraction(0.1)).toBeGreaterThan(diffuseFraction(0.7));
    for (const clearnessIndex of [0, 0.2, 0.5, 0.8, 1]) {
      expect(diffuseFraction(clearnessIndex)).toBeGreaterThan(0);
      expect(diffuseFraction(clearnessIndex)).toBeLessThanOrEqual(1);
    }
  });
});
