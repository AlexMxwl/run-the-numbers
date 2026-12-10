/**
 * How long opened rows take to draw their charts, as more of them are open.
 * Rows opened together (by "Open all") share one request time and count as
 * one step, timed until the last of them is on screen.
 */

/** Each open row draws this many charts: the whole-home comparison and three monthly charts. */
export const CHARTS_PER_ROW = 4;

export interface RenderStep {
  /** performance.now() when the rows were opened. */
  readonly requestedAt: number;
  /** In words, such as "Opened rank 3" or "Opened all 114". */
  readonly action: string;
  /** Rows opened in this step. */
  readonly opened: number;
  /** Rows open on the page once this step finished, including these. */
  readonly openAfter: number;
  /** Rows of this step that have reported so far. */
  readonly drawn: number;
  /** From the click to the last of this step's charts on screen, milliseconds. */
  readonly drawnMs: number | null;
  /** Elements on the whole page once this step was drawn. */
  readonly pageElements: number | null;
}

export function startStep(
  requestedAt: number,
  action: string,
  opened: number,
  openAfter: number,
): RenderStep {
  return { requestedAt, action, opened, openAfter, drawn: 0, drawnMs: null, pageElements: null };
}

/** Record one row's charts on screen. The step's time is its slowest row's. */
export function recordDrawn(
  steps: readonly RenderStep[],
  requestedAt: number,
  drawnMs: number,
  pageElements: number,
): RenderStep[] {
  return steps.map((step) =>
    step.requestedAt === requestedAt
      ? {
          ...step,
          drawn: step.drawn + 1,
          drawnMs: Math.max(step.drawnMs ?? 0, drawnMs),
          pageElements,
        }
      : step,
  );
}
