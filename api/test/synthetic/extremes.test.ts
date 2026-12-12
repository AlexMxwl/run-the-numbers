import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_WEATHER,
  generateWeather,
  scheduleExtremes,
  spellEnvelope,
  type ExtremeParams,
  type ExtremeSpell,
} from "#src/synthetic/index.ts";

const PARAMS = DEFAULT_WEATHER.extremes;
const NONE: ExtremeParams = {
  heatWaves: { ...PARAMS.heatWaves, perYear: 0 },
  coldSnaps: { ...PARAMS.coldSnaps, perYear: 0 },
  dullSpells: { ...PARAMS.dullSpells, perYear: 0 },
};
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const allSpells = SEEDS.flatMap((seed) => scheduleExtremes(seed, 365, PARAMS));
const ofKind = (kind: ExtremeSpell["kind"]) => allSpells.filter((spell) => spell.kind === kind);

describe("extreme spells", () => {
  it("are the same for the same seed and differ between seeds", () => {
    expect(scheduleExtremes(7, 365, PARAMS)).toEqual(scheduleExtremes(7, 365, PARAMS));
    const differ = SEEDS.some(
      (seed) =>
        JSON.stringify(scheduleExtremes(seed, 365, PARAMS)) !==
        JSON.stringify(scheduleExtremes(seed + 1, 365, PARAMS)),
    );
    expect(differ).toBe(true);
  });

  it("can be turned off", () => {
    for (const seed of SEEDS.slice(0, 20)) expect(scheduleExtremes(seed, 365, NONE)).toEqual([]);
  });

  it("come at about their mean rate per year", () => {
    expect(ofKind("heat-wave").length / SEEDS.length).toBeCloseTo(PARAMS.heatWaves.perYear, 0);
    expect(ofKind("cold-snap").length / SEEDS.length).toBeCloseTo(PARAMS.coldSnaps.perYear, 0);
    expect(ofKind("dull-spell").length / SEEDS.length).toBeCloseTo(PARAMS.dullSpells.perYear, 0);
  });

  it("start in their season: heat waves in summer, cold snaps from late November to early March", () => {
    for (const spell of ofKind("heat-wave")) {
      expect(spell.startDay + 1).toBeGreaterThanOrEqual(PARAMS.heatWaves.season[0]);
      expect(spell.startDay + 1).toBeLessThanOrEqual(PARAMS.heatWaves.season[1]);
    }
    for (const spell of ofKind("cold-snap")) {
      const day = spell.startDay + 1;
      expect(day >= PARAMS.coldSnaps.season[0] || day <= PARAMS.coldSnaps.season[1]).toBe(true);
    }
    // Both ends of a season that wraps round the new year get spells.
    expect(ofKind("cold-snap").some((spell) => spell.startDay < 60)).toBe(true);
    expect(ofKind("cold-snap").some((spell) => spell.startDay > 300)).toBe(true);
  });

  it("stay within their lengths and intensities, with long spells milder", () => {
    for (const [kind, params] of [
      ["heat-wave", PARAMS.heatWaves],
      ["cold-snap", PARAMS.coldSnaps],
      ["dull-spell", PARAMS.dullSpells],
    ] as const) {
      for (const spell of ofKind(kind)) {
        expect(spell.days).toBeGreaterThanOrEqual(params.minDays);
        expect(spell.days).toBeLessThanOrEqual(params.maxDays);
        expect(Math.abs(spell.peak)).toBeLessThanOrEqual(Math.abs(params.maxPeak) + 1e-9);
        const longest = Math.sqrt(params.fullStrengthDays / spell.days);
        expect(Math.abs(spell.peak)).toBeLessThanOrEqual(
          Math.abs(params.maxPeak) * Math.min(1, longest) + 1e-9,
        );
      }
    }
    for (const spell of ofKind("heat-wave")) expect(spell.peak).toBeGreaterThan(0);
    for (const spell of ofKind("cold-snap")) expect(spell.peak).toBeLessThan(0);
  });

  it("rise and fall smoothly, at full strength in the middle", () => {
    const spell: ExtremeSpell = { kind: "heat-wave", startDay: 200, days: 6, peak: 8 };
    expect(spellEnvelope(spell, 199.9)).toBe(0);
    expect(spellEnvelope(spell, 203)).toBeCloseTo(1, 6);
    expect(spellEnvelope(spell, 206.1)).toBe(0);
    expect(spellEnvelope(spell, 200.5)).toBeLessThan(spellEnvelope(spell, 202));
  });

  it("are reported with the weather they shape", () => {
    const calm = generateWeather(2025, 3, { ...DEFAULT_WEATHER, extremes: NONE });
    const weather = generateWeather(2025, 3, DEFAULT_WEATHER);
    expect(calm.extremes).toEqual([]);
    expect(weather.extremes).toEqual(scheduleExtremes(3, 365, PARAMS));
  });

  it("make a heat wave hotter, and a cold snap colder, than the same days without them", () => {
    const seed = SEEDS.find((s) => {
      const kinds = scheduleExtremes(s, 365, PARAMS).map((spell) => spell.kind);
      return kinds.includes("heat-wave") && kinds.includes("cold-snap");
    })!;
    const calm = generateWeather(2025, seed, { ...DEFAULT_WEATHER, extremes: NONE });
    const weather = generateWeather(2025, seed, DEFAULT_WEATHER);
    for (const spell of weather.extremes) {
      if (spell.kind === "dull-spell" || spell.startDay + spell.days > 365) continue;
      const middle = Math.round((spell.startDay + spell.days / 2) * 48);
      const difference = weather.temperatureC[middle]! - calm.temperatureC[middle]!;
      if (spell.kind === "heat-wave") expect(difference).toBeGreaterThan(2);
      else expect(difference).toBeLessThan(-2);
    }
  });
});
