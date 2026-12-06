import { describe, expect, it } from "vite-plus/test";
import { ar1, deriveSeed, mulberry32, normal, persistenceFor } from "../../src/synthetic/random.ts";

describe("seeded random numbers", () => {
  it("repeats exactly for the same seed", () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(first()).toBe(second());
  });

  it("differs between seeds", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it("stays in [0, 1) with a mean near 0.5", () => {
    const random = mulberry32(7);
    let sum = 0;
    for (let i = 0; i < 10_000; i++) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      sum += value;
    }
    expect(sum / 10_000).toBeCloseTo(0.5, 1);
  });

  it("derives different seeds for different labels", () => {
    expect(deriveSeed(1, "temperature")).not.toBe(deriveSeed(1, "wind"));
    expect(deriveSeed(1, "wind")).toBe(deriveSeed(1, "wind"));
  });

  it("draws normal samples with mean 0 and standard deviation 1", () => {
    const random = mulberry32(3);
    const samples = Array.from({ length: 20_000 }, () => normal(random));
    const mean = samples.reduce((total, value) => total + value, 0) / samples.length;
    const variance =
      samples.reduce((total, value) => total + (value - mean) ** 2, 0) / samples.length;
    expect(mean).toBeCloseTo(0, 1);
    expect(Math.sqrt(variance)).toBeCloseTo(1, 1);
  });

  it("builds an AR(1) series with the requested spread and persistence", () => {
    const series = ar1(new Float32Array(50_000), mulberry32(5), persistenceFor(10), 2);
    const count = series.length;
    const mean = series.reduce((total, value) => total + value, 0) / count;
    let variance = 0;
    let lag1 = 0;
    for (let i = 0; i < count; i++) {
      variance += (series[i]! - mean) ** 2;
      if (i > 0) lag1 += (series[i]! - mean) * (series[i - 1]! - mean);
    }
    expect(Math.sqrt(variance / count)).toBeGreaterThan(1.6);
    expect(Math.sqrt(variance / count)).toBeLessThan(2.4);
    expect(lag1 / variance).toBeCloseTo(Math.exp(-1 / 10), 1);
  });
});
