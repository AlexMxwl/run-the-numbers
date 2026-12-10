import type { ScenarioResult } from "@rtn/worker";
import { useState } from "react";
import type { Inputs } from "#src/inputs/inputs.ts";
import { runOnSharedPool, sharedPoolSize } from "#src/simulation/pool.ts";
import { rankingBatch, rankingKey } from "./permutations.ts";
import { type RankedRow, againstBaseline, toRow } from "./ranking.ts";
import type { RenderStep } from "./render-cost.ts";
import { type RunLogEntry, logEntry } from "./run-log.ts";

export interface Ranking {
  readonly rows: readonly RankedRow[];
  /** Each run's monthly accounts and comparison, by variant id, for an opened row's charts. */
  readonly results: ReadonlyMap<string, ScenarioResult>;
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
  /** Run every setup for these inputs on the worker pool. */
  readonly rank: (inputs: Inputs) => Promise<void>;
}

/** Runs every setup and keeps the results; the settings start it and the ranking panel shows it. */
export function useRanking(): Ranking {
  const [rows, setRows] = useState<RankedRow[]>([]);
  const [results, setResults] = useState<ReadonlyMap<string, ScenarioResult>>(new Map());
  const [rankedKey, setRankedKey] = useState<string>();
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string>();
  const [log, setLog] = useState<RunLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [steps, setSteps] = useState<RenderStep[]>([]);

  async function rank(inputs: Inputs) {
    setRunning(true);
    setDone(0);
    setError(undefined);
    try {
      const startedAt = new Date();
      const batch = rankingBatch(inputs);
      setTotal(batch.length);
      const workers = sharedPoolSize();
      const finished = await runOnSharedPool(
        batch.map(({ scenario }) => scenario),
        { onResult: (_, count) => setDone(count) },
      );
      setRows(
        againstBaseline(
          batch.map(({ variant }, index) => toRow(variant, finished.results[index]!.result)),
        ),
      );
      setResults(
        new Map(batch.map(({ variant }, index) => [variant.id, finished.results[index]!.result])),
      );
      setRankedKey(rankingKey(inputs));
      setLog((earlier) => [
        logEntry(earlier.length + 1, startedAt, inputs.devices, workers, finished),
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
