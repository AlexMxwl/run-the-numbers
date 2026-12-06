import { describe, expect, it } from "vite-plus/test";
import {
  STEP_HOURS,
  STEPS_PER_DAY,
  isLeapYear,
  monthOfStep,
  stepsInYear,
} from "../../src/shared/time.ts";

describe("simulation time", () => {
  it("uses half-hour steps", () => {
    expect(STEPS_PER_DAY).toBe(48);
    expect(STEP_HOURS).toBe(0.5);
  });

  it("knows leap years", () => {
    expect(isLeapYear(2025)).toBe(false);
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
  });

  it("counts steps in a year", () => {
    expect(stepsInYear(2025)).toBe(17_520);
    expect(stepsInYear(2024)).toBe(17_568);
  });

  it("maps every step to its month", () => {
    const months = monthOfStep(2025);
    expect(months.length).toBe(17_520);
    expect(months[0]).toBe(0);
    expect(months[31 * 48 - 1]).toBe(0);
    expect(months[31 * 48]).toBe(1);
    expect(months[(31 + 28) * 48]).toBe(2);
    expect(months.at(-1)).toBe(11);
  });

  it("gives February 29 days in a leap year", () => {
    const months = monthOfStep(2024);
    const february = months.filter((month) => month === 1).length;
    expect(february).toBe(29 * 48);
  });
});
