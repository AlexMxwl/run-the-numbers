import { formatDecimal, formatMs, formatWhole } from "#src/format.ts";
import { CHARTS_PER_ROW, type RenderStep } from "./render-cost.ts";
import type { RunLogEntry } from "./run-log.ts";

interface PerformancePanelProps {
  readonly log: readonly RunLogEntry[];
  readonly steps: readonly RenderStep[];
}

const clock = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium" });

/**
 * How each ranking ran, and how long opened rows took to draw. Sits at the
 * foot of the page, so it never pushes the results down.
 */
export function PerformancePanel({ log, steps }: PerformancePanelProps) {
  return (
    <section className="panel performance" aria-label="Performance">
      <h2>Performance</h2>
      <RunLog log={log} />
      <RenderCost steps={steps} />
    </section>
  );
}

/** Every press of Run on this page, newest first, to compare their times. */
function RunLog({ log }: { readonly log: readonly RunLogEntry[] }) {
  if (log.length === 0) {
    return <p className="timings">Press Run to time it. Each press is logged here.</p>;
  }
  return (
    <div className="table-scroll">
      <table className="performance-table">
        <caption>
          Each press of Run, newest first. Total is from sending the first run to the workers to
          receiving the last; engine and worker times are the mean per run, measured inside the
          workers. A cold run is a worker&apos;s first, which is slower.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="number">
              Run
            </th>
            <th scope="col">Started</th>
            <th scope="col">Devices on offer</th>
            <th scope="col" className="number">
              Runs
            </th>
            <th scope="col" className="number">
              Workers
            </th>
            <th scope="col" className="number">
              Total
            </th>
            <th scope="col" className="number">
              Runs a second
            </th>
            <th scope="col" className="number">
              Engine per run
            </th>
            <th scope="col" className="number">
              Worker per run
            </th>
            <th scope="col" className="number">
              Cold runs
            </th>
          </tr>
        </thead>
        <tbody>
          {log.map((entry) => (
            <tr key={entry.number}>
              <td className="number">{entry.number}</td>
              <td>{clock.format(entry.startedAt)}</td>
              <td>{entry.devices}</td>
              <td className="number">{entry.runs}</td>
              <td className="number">{entry.workers}</td>
              <td className="number">{formatMs(entry.wallMs)}</td>
              <td className="number">{formatDecimal(entry.runsPerSecond)}</td>
              <td className="number">{formatMs(entry.meanEngineMs)}</td>
              <td className="number">{formatMs(entry.meanWorkerMs)}</td>
              <td className="number">{entry.coldRuns}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** How long opened rows took to draw, newest first, with how much was on the page by then. */
function RenderCost({ steps }: { readonly steps: readonly RenderStep[] }) {
  if (steps.length === 0) {
    return (
      <p className="timings">
        Open rows to time how long their charts take to draw as more of them are on the page.
      </p>
    );
  }
  return (
    <div className="table-scroll">
      <table className="performance-table render-cost">
        <caption>
          Chart drawing as rows open: from the click until the last of the step&apos;s charts is on
          screen, newest first.
        </caption>
        <thead>
          <tr>
            <th scope="col">Step</th>
            <th scope="col" className="number">
              Rows open
            </th>
            <th scope="col" className="number">
              Charts on page
            </th>
            <th scope="col" className="number">
              Drawn in
            </th>
            <th scope="col" className="number">
              Per row
            </th>
            <th scope="col" className="number">
              Page elements
            </th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step) => (
            <tr key={step.requestedAt}>
              <td>{step.action}</td>
              <td className="number">{step.openAfter}</td>
              <td className="number">{formatWhole(step.openAfter * CHARTS_PER_ROW)}</td>
              <td className="number">
                {step.drawnMs === null || step.drawn < step.opened ? "…" : formatMs(step.drawnMs)}
              </td>
              <td className="number">
                {step.drawnMs === null || step.drawn < step.opened
                  ? "…"
                  : formatMs(step.drawnMs / step.opened)}
              </td>
              <td className="number">
                {step.pageElements === null ? "…" : formatWhole(step.pageElements)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
