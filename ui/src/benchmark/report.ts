/**
 * The JSON file the benchmark panel downloads. It says what machine and
 * browser the numbers came from, so files from a laptop and a phone can be
 * compared later. Bump the version if the shape changes.
 */
import type { BatchSummary } from "./statistics.ts";

export const REPORT_FORMAT = "run-the-numbers-benchmark";
/** 2 added calculations and calculations per second to each summary. */
export const REPORT_VERSION = 2;

export interface Environment {
  readonly userAgent: string;
  /** Logical CPU cores the browser reports. */
  readonly cores: number;
  /** Approximate memory in GB, where the browser reports it (Chromium only), else null. */
  readonly deviceMemoryGB: number | null;
}

/** A batch summary, tagged with which press of a benchmark button produced it. */
export interface RecordedSummary {
  /** Counts up from 1 with each benchmark started on the page. */
  readonly benchmarkRun: number;
  readonly summary: BatchSummary;
}

export interface BenchmarkReport {
  readonly format: typeof REPORT_FORMAT;
  readonly version: typeof REPORT_VERSION;
  /** ISO 8601, UTC. */
  readonly createdAt: string;
  readonly environment: Environment;
  readonly results: readonly RecordedSummary[];
}

export function buildReport(
  results: readonly RecordedSummary[],
  environment: Environment,
  createdAt: Date,
): BenchmarkReport {
  return {
    format: REPORT_FORMAT,
    version: REPORT_VERSION,
    createdAt: createdAt.toISOString(),
    environment,
    results,
  };
}

/** "benchmark-2026-12-06T19-50-00Z.json": sortable, and safe on every file system. */
export function reportFileName(createdAt: Date): string {
  const stamp = createdAt
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replaceAll(":", "-");
  return `benchmark-${stamp}.json`;
}

/**
 * Speed-up against one worker for each scaling-test repeat pass, keyed by
 * the summary. Other rows have none: they have no one-worker run to compare with.
 */
export function speedUps(
  results: readonly RecordedSummary[],
): Map<RecordedSummary, { speedUp: number; efficiency: number }> {
  const found = new Map<RecordedSummary, { speedUp: number; efficiency: number }>();
  for (const recorded of results) {
    const { summary } = recorded;
    if (summary.benchmark !== "Scaling" || summary.pass !== "repeat") continue;
    const baseline = results.find(
      (other) =>
        other.benchmarkRun === recorded.benchmarkRun &&
        other.summary.benchmark === "Scaling" &&
        other.summary.pass === "repeat" &&
        other.summary.poolSize === 1,
    );
    if (baseline === undefined) continue;
    const speedUp = baseline.summary.wallMs / summary.wallMs;
    found.set(recorded, { speedUp, efficiency: speedUp / summary.poolSize });
  }
  return found;
}
