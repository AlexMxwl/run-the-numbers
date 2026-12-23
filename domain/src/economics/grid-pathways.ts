/**
 * How the carbon intensity of Great Britain's grid may change over the years
 * a setup is compared over. The simulation runs one year on one grid; a
 * pathway says how much cleaner (or not) each later year's grid is than the
 * first year's, as a factor on the carbon of the electricity imported.
 *
 * The pathways are NESO's Future Energy Scenarios 2025: Pathways to Net Zero,
 * "CO2 Intensity of Generation excluding BECCS (gCO2/kWh)" in the Electricity
 * Supply data table ES1, for each year 2024 to 2050:
 * https://www.neso.energy/data-portal/future-energy-scenario-electricity-supply-data-table-es1
 *
 * - Holistic Transition: net zero met by a mix of electrification and hydrogen,
 *   with strong consumer engagement.
 * - Electric Engagement: net zero met mainly by electrifying demand.
 * - Hydrogen Evolution: net zero met with hydrogen used widely in industry and heat.
 * - Falling Behind: progress continues, but too slowly to meet net zero by 2050.
 *
 * Simplifications, on purpose for a first version:
 * - Every half-hour of a year is scaled by the same factor, so the shape of
 *   the day and the season stays that of the simulated year. In practice the
 *   dirtiest hours (gas at the evening peak) clean up last.
 * - Removals by power stations with bioenergy and carbon capture (BECCS)
 *   are left out: NESO's series excluding BECCS is used. With them the
 *   pathways go below zero in the 2030s, but that removal is not the
 *   household's to claim, and importing more electricity should never count
 *   as saving carbon. Any figure below zero would count as zero.
 * - Years past the last in the data keep its intensity.
 * - 2024 is outturn and later years are modelled, so the step from 2024
 *   to 2025 is large; the years compared start in 2025 at the earliest.
 * - Generation intensity is used for the electricity imported. It is CO2
 *   only, not CO2e, and leaves out losses in the networks; the factor is a
 *   ratio, so both matter less than they would for an absolute figure.
 */
import { data } from "@rtn/data";

/** A pathway the grid's carbon intensity may follow. */
export type GridPathway =
  | "today"
  | "holistic-transition"
  | "electric-engagement"
  | "hydrogen-evolution"
  | "falling-behind";

export const GRID_PATHWAYS: readonly GridPathway[] = [
  "today",
  "holistic-transition",
  "electric-engagement",
  "hydrogen-evolution",
  "falling-behind",
];

/** NESO's central route to net zero. */
export const DEFAULT_GRID_PATHWAY: GridPathway = "holistic-transition";

/** The first year in the pathway data. */
export const GRID_PATHWAY_FIRST_YEAR = data.number("gridPathways.firstYear");

/**
 * Average carbon intensity of generation excluding bioenergy with carbon
 * capture (BECCS), gCO2/kWh, for each year from GRID_PATHWAY_FIRST_YEAR to
 * 2050, from the dataset in @rtn/data (data/values/carbon.json).
 */
export const GRID_PATHWAY_INTENSITY: Readonly<
  Record<Exclude<GridPathway, "today">, readonly number[]>
> = {
  "holistic-transition": data.numbers("gridPathways.holistic-transition"),
  "electric-engagement": data.numbers("gridPathways.electric-engagement"),
  "hydrogen-evolution": data.numbers("gridPathways.hydrogen-evolution"),
  "falling-behind": data.numbers("gridPathways.falling-behind"),
};

/** A pathway's intensity in a year, gCO2/kWh. Years outside the data keep the nearest year's. */
export function pathwayIntensity(pathway: Exclude<GridPathway, "today">, year: number): number {
  const series = GRID_PATHWAY_INTENSITY[pathway];
  const index = Math.min(
    Math.max(Math.round(year) - GRID_PATHWAY_FIRST_YEAR, 0),
    series.length - 1,
  );
  return series[index]!;
}

/**
 * The factor on the simulated year's grid carbon for each year of the
 * period, first year first: periodYears entries. The simulated year is taken
 * to be the grid of the first year, so its factor is 1.
 *
 * @param startYear The calendar year the period starts in.
 */
export function gridCarbonFactors(
  pathway: GridPathway,
  startYear: number,
  periodYears: number,
): number[] {
  const years = Math.max(1, Math.round(periodYears));
  if (pathway === "today") return Array.from({ length: years }, () => 1);
  const first = Math.max(0, pathwayIntensity(pathway, startYear));
  return Array.from({ length: years }, (_, year) =>
    first > 0 ? Math.max(0, pathwayIntensity(pathway, startYear + year)) / first : 0,
  );
}
