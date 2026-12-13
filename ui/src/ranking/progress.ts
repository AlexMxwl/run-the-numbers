/**
 * Progress shown while a ranking runs. Every finished run reports in, but
 * each report redraws the page, and once a table of results is on screen a
 * redraw takes several milliseconds: longer than half a run. On a 20-year
 * ranking that was 1,640 redraws, which kept the page's main thread busy for
 * most of the run and left the workers waiting for their next setup. Even
 * once a frame was too often. So the count shown is updated at most every
 * PROGRESS_INTERVAL_MS, and always for the last run.
 */

/** Ten updates a second still moves the bar smoothly. */
export const PROGRESS_INTERVAL_MS = 100;

/** Runs a callback after a delay, such as `setTimeout`. */
export type Delay = (callback: () => void, ms: number) => void;

/**
 * Wraps `show` so that it runs at most once every `intervalMs`, with the
 * latest count. The final count (`done >= total`) is shown at once.
 */
export function throttledProgress(
  show: (done: number) => void,
  delay: Delay,
  intervalMs = PROGRESS_INTERVAL_MS,
): (done: number, total: number) => void {
  let latest = 0;
  let scheduled = false;
  let finished = false;
  return (done, total) => {
    latest = done;
    if (done >= total) {
      finished = true;
      show(done);
      return;
    }
    if (scheduled) return;
    scheduled = true;
    delay(() => {
      scheduled = false;
      if (!finished) show(latest);
    }, intervalMs);
  };
}
