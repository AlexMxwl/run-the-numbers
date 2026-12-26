/** Shared look for axes, grid and tooltip, so every chart reads the same way. */
export const AXIS_PROPS = {
  stroke: "var(--chart-axis)",
  tick: { fill: "var(--text-secondary)", fontSize: 12 },
  tickLine: false,
} as const;

/**
 * An axis's title, turned to read along it: its unit, after what it measures
 * where a chart has two axes. Drawn as SVG text, which has no <sub>, so the 2
 * in CO2 is set with the subscript character. Axes in pounds have no title,
 * as each of their figures carries its £.
 */
export function axisTitle(text: string, side: "left" | "right" = "left") {
  return {
    value: text.replace("CO2", "CO₂"),
    angle: side === "left" ? -90 : 90,
    position: side === "left" ? "insideLeft" : "insideRight",
    style: { textAnchor: "middle", fill: "var(--text-secondary)", fontSize: 12 },
  } as const;
}

export const GRID_PROPS = { stroke: "var(--chart-grid)", vertical: false } as const;

export const TOOLTIP_PROPS = {
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--chart-border)",
    borderRadius: 6,
    color: "var(--text-primary)",
  },
  cursor: { fill: "var(--chart-hover)" },
} as const;

/** The baseline in grey wherever it is one series, so the setup stands out and no fuel's colour is reused. */
export const BASELINE_COLOUR = "var(--text-secondary)";

/** Keep legend entries in drawing order (bottom of each stack first) rather than alphabetical. */
export const LEGEND_PROPS = { itemSorter: null } as const;

/** Wide enough to read, narrow enough to leave gaps between months. */
export const MAX_BAR_WIDTH = 40;

export const CHART_HEIGHT = 280;

/** The yearly chart and the box plots beside it, so all three stand the same height. */
export const PAIRED_CHART_HEIGHT = 272;
