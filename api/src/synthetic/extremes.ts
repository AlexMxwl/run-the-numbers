import { deriveSeed, mulberry32, type Random } from "./random.ts";

/**
 * Occasional extreme spells layered on top of the everyday weather: heat
 * waves, cold snaps and dull spells. They are what make one synthetic year
 * cost noticeably more or less to run than another, so that several seeds
 * give a credible best and worst case.
 *
 * Each kind of spell has a season, a rate (how many start in a typical
 * year), a typical and a longest length, and a typical and a strongest
 * intensity. How many spells a year gets, when they start, how long they last
 * and how strong they are all come from the seed, so the same seed always
 * gives the same spells.
 */

export type ExtremeKind = "heat-wave" | "cold-snap" | "dull-spell";

export interface ExtremeSpell {
  readonly kind: ExtremeKind;
  /** First day of the spell, counted from 0 = 1 January. A spell that starts late in December is cut short at the year's end. */
  readonly startDay: number;
  /** Length of the spell, days. */
  readonly days: number;
  /**
   * How far the spell moves the weather at its height: degrees added to the
   * daily mean temperature (negative for a cold snap), or, for a dull
   * spell, the share of the day's sunshine it takes away (0 to 1).
   */
  readonly peak: number;
}

export interface ExtremeSpellParams {
  /** Mean number of spells that start in a year. 0 turns the kind off. */
  readonly perYear: number;
  /** Season the spells start in, as [first, last] day of year (1 to 365). A season may wrap round the new year, such as [330, 60]. */
  readonly season: readonly [number, number];
  /** Shortest spell, days. */
  readonly minDays: number;
  /** Typical extra length beyond the shortest, days (the mean of an exponential). */
  readonly extraDays: number;
  /** Longest spell, days. */
  readonly maxDays: number;
  /** Weakest spell at its height (see ExtremeSpell.peak). */
  readonly minPeak: number;
  /** Strongest spell at its height. Strong spells are rarer than weak ones. */
  readonly maxPeak: number;
  /**
   * Spells up to this long can reach full strength; longer ones are weaker,
   * by the square root of the ratio, as the most intense heat and cold in
   * the record come in short bursts while the longest spells are milder.
   */
  readonly fullStrengthDays: number;
}

export interface ExtremeParams {
  readonly heatWaves: ExtremeSpellParams;
  readonly coldSnaps: ExtremeSpellParams;
  readonly dullSpells: ExtremeSpellParams;
}

/** The spells that fall in a year, from the seed. Sorted by start day. */
export function scheduleExtremes(
  seed: number,
  days: number,
  params: ExtremeParams,
): ExtremeSpell[] {
  const spells = [
    ...scheduleKind("heat-wave", mulberry32(deriveSeed(seed, "heat-waves")), params.heatWaves),
    ...scheduleKind("cold-snap", mulberry32(deriveSeed(seed, "cold-snaps")), params.coldSnaps),
    ...scheduleKind("dull-spell", mulberry32(deriveSeed(seed, "dull-spells")), params.dullSpells),
  ];
  return spells.filter((spell) => spell.startDay < days).sort(byStart);
}

const byStart = (a: ExtremeSpell, b: ExtremeSpell) => a.startDay - b.startDay;

function scheduleKind(kind: ExtremeKind, random: Random, params: ExtremeSpellParams) {
  const spells: ExtremeSpell[] = [];
  const count = poisson(random, params.perYear);
  const [first, last] = params.season;
  const seasonDays = last >= first ? last - first + 1 : last + 365 - first + 1;
  for (let i = 0; i < count; i++) {
    // A season that wraps round the new year puts some spells in this
    // January and some in this December.
    let startDay = first - 1 + Math.floor(random() * seasonDays);
    if (startDay >= 365) startDay -= 365;
    // Short spells are common, long ones rare.
    const length = params.minDays + Math.round(-params.extraDays * Math.log(1 - random()));
    const days = Math.min(params.maxDays, length);
    // Squaring a uniform number makes strong spells rarer than weak ones.
    const strength = random() ** 2;
    const weakening = Math.min(1, Math.sqrt(params.fullStrengthDays / days));
    const peak = (params.minPeak + (params.maxPeak - params.minPeak) * strength) * weakening;
    spells.push({ kind, startDay, days, peak });
  }
  return spells;
}

/** A Poisson-distributed count with mean `mean`, by Knuth's method (fine for small means). */
function poisson(random: Random, mean: number): number {
  if (mean <= 0) return 0;
  const limit = Math.exp(-mean);
  let count = 0;
  let product = random();
  while (product > limit) {
    count++;
    product *= random();
  }
  return count;
}

/**
 * How strongly a spell acts at time `day` (fractional days from 1 January):
 * 0 outside it, rising smoothly to 1 at its height and falling away again.
 * The middle of a long spell stays near full strength.
 */
export function spellEnvelope(spell: ExtremeSpell, day: number): number {
  const x = (day - spell.startDay) / spell.days;
  if (x <= 0 || x >= 1) return 0;
  return Math.sqrt(Math.sin(Math.PI * x));
}
