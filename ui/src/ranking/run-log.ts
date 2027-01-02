/**
 * A log of every press of Run on this page, so their execution times
 * can be compared: after changing the worker count, say, or the devices.
 */
import type { Version } from "@rtn/data";
import type { DeviceSelection } from "@rtn/domain";
import type { BatchResult } from "@rtn/worker";

export interface RunLogEntry {
  /** From 1, in the order the runs were made on this page. */
  readonly number: number;
  readonly startedAt: Date;
  /** The devices on offer, in words: "Solar, battery, heat pump, EV" or "None". */
  readonly devices: string;
  /** The dataset release the settings started from. */
  readonly release: Version;
  /** Years of weather every setup ran over. */
  readonly weatherYears: number;
  /** Every setup in every year of weather, each battery at each size tried. */
  readonly runs: number;
  /** Rounds the battery size search took: 1 when no battery was on offer. */
  readonly rounds: number;
  /** Values the engine worked out across every run: one per channel per half-hour step. */
  readonly calculations: number;
  readonly workers: number;
  /** From sending the first scenario to receiving the last, milliseconds. */
  readonly wallMs: number;
  readonly runsPerSecond: number;
  /** Mean time of the engine loop alone, inside the workers, milliseconds. */
  readonly meanEngineMs: number;
  /** Mean time of a whole run inside a worker, including inputs, accounting and baseline. */
  readonly meanWorkerMs: number;
  /** Runs that were their worker's first, so slower: a new pool starts cold. */
  readonly coldRuns: number;
}

const DEVICE_WORDS: readonly [keyof DeviceSelection, string][] = [
  ["solar", "solar"],
  ["battery", "battery"],
  ["heatPump", "heat pump"],
  ["ev", "EV"],
];

export function describeOffered(devices: DeviceSelection): string {
  const words = DEVICE_WORDS.filter(([key]) => devices[key]).map(([, word]) => word);
  if (words.length === 0) return "None";
  const text = words.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const mean = (values: readonly number[]) =>
  values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;

export function logEntry(
  number: number,
  startedAt: Date,
  devices: DeviceSelection,
  workers: number,
  batch: BatchResult,
  release: Version,
  weatherYears = 1,
  rounds = 1,
): RunLogEntry {
  const timings = batch.results.map((result) => result.result.timings);
  return {
    number,
    startedAt,
    devices: describeOffered(devices),
    release,
    weatherYears,
    runs: batch.results.length,
    rounds,
    calculations: batch.results.reduce((total, run) => total + run.result.calculations, 0),
    workers,
    wallMs: batch.wallMs,
    runsPerSecond: batch.runsPerSecond,
    meanEngineMs: mean(timings.map((timing) => timing.simulateMs)),
    meanWorkerMs: mean(timings.map((timing) => timing.totalMs)),
    coldRuns: timings.filter((timing) => timing.runIndex === 0).length,
  };
}
