import { Glossed } from "#src/Glossed.tsx";
import type { ReactNode } from "react";
import { formatDecimal, formatMillions, formatMs, formatWhole } from "#src/format.ts";
import { useNarrow } from "#src/use-narrow.ts";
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

/** On a phone, one entry as a card: its title, then its figures two to a line. */
function PerfCard({
  title,
  figures,
}: {
  readonly title: ReactNode;
  readonly figures: readonly (readonly [string, ReactNode])[];
}) {
  return (
    <li className="perf-card">
      <h3>{title}</h3>
      <dl className="card-figures">
        {figures.map(([name, value]) => (
          <div key={name} className="figure">
            <dt>{name}</dt>
            <dd className="number">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

const RUN_LOG_CAPTION =
  "Each press of Run, newest first. Runs count every setup in every year of weather. Calculations count every value the engine works out: one per quantity it records, each half-hour of each run. Total is from sending the first run to the workers to receiving the last; engine and worker times are the mean per run, measured inside the workers. A cold run is a worker's first, which is slower.";

const RENDER_COST_CAPTION =
  "Chart drawing as rows open: from the click until the last of the step's charts is on screen, newest first.";

/** Every press of Run on this page, newest first, to compare their times. */
function RunLog({ log }: { readonly log: readonly RunLogEntry[] }) {
  const narrow = useNarrow();
  if (log.length === 0) {
    return <p className="timings">Press Run to time it. Each press is logged here.</p>;
  }
  if (narrow) {
    return (
      <section className="perf-cards" aria-label="Runs">
        <p className="caption">{RUN_LOG_CAPTION}</p>
        <ol>
          {log.map((entry) => (
            <PerfCard
              key={entry.number}
              title={`Run ${entry.number} at ${clock.format(entry.startedAt)}`}
              figures={[
                ["Devices on offer", <Glossed>{entry.devices}</Glossed>],
                ["Dataset release", entry.release],
                ["Weather years", entry.weatherYears],
                ["Runs", entry.runs],
                ["Calculations", formatMillions(entry.calculations)],
                ["Workers", entry.workers],
                ["Total", formatMs(entry.wallMs)],
                ["Runs a second", formatDecimal(entry.runsPerSecond)],
                ["Engine per run", formatMs(entry.meanEngineMs)],
                ["Worker per run", formatMs(entry.meanWorkerMs)],
                ["Cold runs", entry.coldRuns],
              ]}
            />
          ))}
        </ol>
      </section>
    );
  }
  return (
    <div className="table-scroll">
      <table className="performance-table">
        <caption>{RUN_LOG_CAPTION}</caption>
        <thead>
          <tr>
            <th scope="col" className="number">
              Run
            </th>
            <th scope="col">Started</th>
            <th scope="col">Devices on offer</th>
            <th scope="col">Dataset release</th>
            <th scope="col" className="number">
              Weather years
            </th>
            <th scope="col" className="number">
              Runs
            </th>
            <th scope="col" className="number">
              Calculations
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
              <td>
                <Glossed>{entry.devices}</Glossed>
              </td>
              <td>{entry.release}</td>
              <td className="number">{entry.weatherYears}</td>
              <td className="number">{entry.runs}</td>
              <td className="number">{formatMillions(entry.calculations)}</td>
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
  const narrow = useNarrow();
  if (steps.length === 0) {
    return (
      <p className="timings">
        Open rows to time how long their charts take to draw as more of them are on the page.
      </p>
    );
  }
  if (narrow) {
    return (
      <section className="perf-cards" aria-label="Chart drawing">
        <p className="caption">{RENDER_COST_CAPTION}</p>
        <ol>
          {steps.map((step) => {
            const waiting = step.drawnMs === null || step.drawn < step.opened;
            return (
              <PerfCard
                key={step.requestedAt}
                title={step.action}
                figures={[
                  ["Rows open", step.openAfter],
                  ["Charts on page", formatWhole(step.openAfter * CHARTS_PER_ROW)],
                  ["Drawn in", waiting ? "…" : formatMs(step.drawnMs!)],
                  ["Per row", waiting ? "…" : formatMs(step.drawnMs! / step.opened)],
                  [
                    "Page elements",
                    step.pageElements === null ? "…" : formatWhole(step.pageElements),
                  ],
                ]}
              />
            );
          })}
        </ol>
      </section>
    );
  }
  return (
    <div className="table-scroll">
      <table className="performance-table render-cost">
        <caption>{RENDER_COST_CAPTION}</caption>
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
              <td>
                <Glossed>{step.action}</Glossed>
              </td>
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
