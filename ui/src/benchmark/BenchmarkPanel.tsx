import { createBrowserPool, defaultPoolSize } from "@rtn/worker";
import { useState } from "react";
import { formatDecimal, formatMillions, formatWhole } from "#src/format.ts";
import { type BenchmarkProgress, runBenchmark } from "./run-benchmark.ts";
import {
  type Environment,
  type RecordedSummary,
  buildReport,
  reportFileName,
  speedUps,
} from "./report.ts";
import { BENCHMARKS, type BenchmarkName } from "./scenarios.ts";
import type { Spread } from "./statistics.ts";

function environment(): Environment {
  // deviceMemory is a Chromium-only extension, so it is not in the standard DOM types.
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return {
    userAgent: navigator.userAgent,
    cores: navigator.hardwareConcurrency || 1,
    deviceMemoryGB: memory ?? null,
  };
}

function download(results: readonly RecordedSummary[]) {
  const createdAt = new Date();
  const report = buildReport(results, environment(), createdAt);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = reportFileName(createdAt);
  link.click();
  URL.revokeObjectURL(url);
}

const optionalMs = (value: number | null) => (value === null ? "–" : formatDecimal(value));
const spreadText = (value: Spread | null) =>
  value === null ? "–" : `${formatDecimal(value.medianMs)} / ${formatDecimal(value.p95Ms)}`;
const ratio = (value: number) => value.toFixed(2);

/**
 * Runs the benchmark batches on fresh worker pools and lists the timings.
 * Rows build up across runs so different settings can be compared; the
 * download holds every row.
 */
export function BenchmarkPanel() {
  const cores = navigator.hardwareConcurrency || 1;
  const [name, setName] = useState<BenchmarkName>("combinations");
  const [poolSize, setPoolSize] = useState(defaultPoolSize);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<BenchmarkProgress>();
  const [results, setResults] = useState<RecordedSummary[]>([]);
  const [error, setError] = useState<string>();
  const [runCount, setRunCount] = useState(0);

  const scaling = speedUps(results);
  const chosen = BENCHMARKS.find((benchmark) => benchmark.name === name)!;

  async function start() {
    const benchmarkRun = runCount + 1;
    setRunCount(benchmarkRun);
    setRunning(true);
    setError(undefined);
    try {
      const summaries = await runBenchmark(name, {
        poolSize,
        cores,
        createPool: createBrowserPool,
        onProgress: setProgress,
      });
      setResults((earlier) => [
        ...earlier,
        ...summaries.map((summary) => ({ benchmarkRun, summary })),
      ]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setRunning(false);
      setProgress(undefined);
    }
  }

  return (
    <section className="benchmark" aria-label="Benchmark">
      <h2>Benchmark</h2>
      <div className="benchmark-controls">
        <fieldset>
          <legend>Batch</legend>
          {BENCHMARKS.map((benchmark) => (
            <label key={benchmark.name}>
              <input
                type="radio"
                name="benchmark"
                value={benchmark.name}
                checked={name === benchmark.name}
                disabled={running}
                onChange={() => setName(benchmark.name)}
              />{" "}
              {benchmark.title}
            </label>
          ))}
        </fieldset>
        <div className="benchmark-side">
          <p className="description">{chosen.description}</p>
          <label>
            Workers{" "}
            <select
              value={poolSize}
              disabled={running || name === "single" || name === "scaling"}
              onChange={(event) => setPoolSize(Number(event.target.value))}
            >
              {Array.from({ length: cores }, (_, index) => index + 1).map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>{" "}
            <span className="unit">
              {cores} CPU cores reported; the default leaves one for the page.
            </span>
          </label>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={running}
              onClick={() => void start()}
            >
              {running ? "Running…" : "Run benchmark"}
            </button>
            <button
              type="button"
              disabled={running || results.length === 0}
              onClick={() => download(results)}
            >
              Download JSON
            </button>
            <button
              type="button"
              disabled={running || results.length === 0}
              onClick={() => setResults([])}
            >
              Clear
            </button>
          </div>
          {progress !== undefined && (
            <div className="progress">
              <progress value={progress.done} max={progress.total} />{" "}
              <span>
                {progress.label}: {progress.done} of {progress.total}
              </span>
            </div>
          )}
          {error !== undefined && (
            <p className="problem" role="alert">
              The benchmark failed: {error}
            </p>
          )}
        </div>
      </div>

      {results.length > 0 && (
        <div className="table-scroll">
          <table className="benchmark-results">
            <caption>
              Times in milliseconds. Where two figures are shown, they are the median and the 95th
              percentile. A calculation is one channel's value at one half-hour step.
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Batch</th>
                <th scope="col">Pass</th>
                <th scope="col" className="number">
                  Workers
                </th>
                <th scope="col" className="number">
                  Runs
                </th>
                <th scope="col" className="number">
                  Start-up
                </th>
                <th scope="col" className="number">
                  Batch time
                </th>
                <th scope="col" className="number">
                  Runs per second
                </th>
                <th scope="col" className="number">
                  Calculations
                </th>
                <th scope="col" className="number">
                  Calculations per second
                </th>
                <th scope="col" className="number">
                  Engine loop
                </th>
                <th scope="col" className="number">
                  Inputs, when generated
                </th>
                <th scope="col" className="number">
                  Accounting
                </th>
                <th scope="col" className="number">
                  First run per worker
                </th>
                <th scope="col" className="number">
                  Later runs
                </th>
                <th scope="col" className="number">
                  Thread overhead
                </th>
                <th scope="col" className="number">
                  Speed-up
                </th>
                <th scope="col" className="number">
                  Efficiency
                </th>
              </tr>
            </thead>
            <tbody>
              {results.map((recorded, index) => {
                const { summary } = recorded;
                const gain = scaling.get(recorded);
                return (
                  <tr key={index}>
                    <td>{recorded.benchmarkRun}</td>
                    <td>{summary.benchmark}</td>
                    <td>{summary.pass}</td>
                    <td className="number">{summary.poolSize}</td>
                    <td className="number">{summary.runs}</td>
                    <td className="number">{optionalMs(summary.startupMs)}</td>
                    <td className="number">{formatDecimal(summary.wallMs)}</td>
                    <td className="number">{formatWhole(summary.runsPerSecond)}</td>
                    <td className="number">{formatMillions(summary.calculations)}</td>
                    <td className="number">{formatMillions(summary.calculationsPerSecond)}</td>
                    <td className="number">{spreadText(summary.engine)}</td>
                    <td className="number">{spreadText(summary.input)}</td>
                    <td className="number">{spreadText(summary.accounting)}</td>
                    <td className="number">{optionalMs(summary.coldRunMs)}</td>
                    <td className="number">{spreadText(summary.warmRun)}</td>
                    <td className="number">{spreadText(summary.overhead)}</td>
                    <td className="number">
                      {gain === undefined ? "–" : `${ratio(gain.speedUp)}×`}
                    </td>
                    <td className="number">
                      {gain === undefined ? "–" : `${Math.round(gain.efficiency * 100)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
