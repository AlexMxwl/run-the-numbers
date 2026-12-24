import type { Version } from "@rtn/data";
import { useState } from "react";
import type { Inputs } from "#src/inputs/inputs.ts";
import { runOnSharedPool, sharedPoolSize } from "#src/simulation/pool.ts";
import { rankingBatch, rankingKey } from "./permutations.ts";
import { throttledProgress } from "./progress.ts";
import { type RankedRow, againstBaseline, toRow } from "./ranking.ts";
import type { RenderStep } from "./render-cost.ts";
import { type RunLogEntry, logEntry } from "./run-log.ts";
import { type YearsResult, byVariant } from "./years.ts";

export interface Ranking {
  readonly rows: readonly RankedRow[];
  /**
   * Each setup's average year, monthly accounts and comparison, by variant id,
   * for an opened row's charts; with each year's own run.
   */
  readonly results: ReadonlyMap<string, YearsResult>;
  /** rankingKey of the inputs the rows were run with. */
  readonly rankedKey: string | undefined;
  readonly running: boolean;
  readonly done: number;
  /** Runs in the batch that is running, or last ran. */
  readonly total: number;
  readonly error: string | undefined;
  /** Every ranking run on this page, newest first. */
  readonly log: readonly RunLogEntry[];
  /** How long opened rows took to draw their charts, newest first; cleared by each new ranking. */
  readonly steps: readonly RenderStep[];
  readonly setSteps: (update: (steps: RenderStep[]) => RenderStep[]) => void;
  /** Run every setup for these inputs, which started from a dataset release, on the worker pool. */
  readonly rank: (inputs: Inputs, release: Version) => Promise<void>;
}

/** Runs every setup and keeps the results; the settings start it and the ranking panel shows it. */
export function useRanking(): Ranking {
  const [rows, setRows] = useState<RankedRow[]>([]);
  const [results, setResults] = useState<ReadonlyMap<string, YearsResult>>(new Map());
  const [rankedKey, setRankedKey] = useState<string>();
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string>();
  const [log, setLog] = useState<RunLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [steps, setSteps] = useState<RenderStep[]>([]);

  async function rank(inputs: Inputs, release: Version) {
    setRunning(true);
    setDone(0);
    setError(undefined);
    try {
      const startedAt = new Date();
      const batch = rankingBatch(inputs);
      setTotal(batch.length);
      const workers = sharedPoolSize();
      const progress = throttledProgress(setDone, (callback, ms) => setTimeout(callback, ms));
      const finished = await runOnSharedPool(
        batch.map(({ scenario }) => scenario),
        { onResult: (_, count, total) => progress(count, total) },
      );
      const averaged = byVariant(
        batch,
        finished.results.map(({ result }) => result),
      );
      setRows(
        againstBaseline(
          batch
            .filter(({ year }) => year === 0)
            .map(({ variant }) => toRow(variant, averaged.get(variant.id)!)),
        ),
      );
      setResults(averaged);
      setRankedKey(rankingKey(inputs));
      setLog((earlier) => [
        logEntry(
          earlier.length + 1,
          startedAt,
          inputs.devices,
          workers,
          finished,
          release,
          inputs.weatherYears,
        ),
        ...earlier,
      ]);
      setSteps([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setRunning(false);
    }
  }

  return {
    rows,
    results,
    rankedKey,
    running,
    done,
    total,
    error,
    log,
    steps,
    setSteps,
    rank,
  };
}
