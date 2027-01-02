import type { Version } from "@rtn/data";
import { useState } from "react";
import type { Inputs } from "#src/inputs/inputs.ts";
import { runOnSharedPool, sharedPoolSize } from "#src/simulation/pool.ts";
import { rankingKey } from "./permutations.ts";
import { throttledProgress } from "./progress.ts";
import type { RankedRow } from "./ranking.ts";
import { rankInRounds } from "./rounds.ts";
import type { RenderStep } from "./render-cost.ts";
import { type RunLogEntry, logEntry } from "./run-log.ts";
import type { YearsResult } from "./years.ts";

export interface Ranking {
  readonly rows: readonly RankedRow[];
  /**
   * Each setup's average year, monthly accounts and comparison, by variant id,
   * for an opened row's charts; with each year's own run.
   */
  readonly results: ReadonlyMap<string, YearsResult>;
  /** Every battery size the search tried, in its years of weather only, for the size charts. */
  readonly sizeRows: readonly RankedRow[];
  /** Each size's average year in the search's years, by variant id. */
  readonly sizeResults: ReadonlyMap<string, YearsResult>;
  /** rankingKey of the inputs the rows were run with. */
  readonly rankedKey: string | undefined;
  readonly running: boolean;
  readonly done: number;
  /**
   * Runs in the ranking that is running, or last ran. While it runs, the
   * most it can still take: battery sizes ruled out on the way take it down.
   */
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
  const [sizeRows, setSizeRows] = useState<RankedRow[]>([]);
  const [sizeResults, setSizeResults] = useState<ReadonlyMap<string, YearsResult>>(new Map());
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
      const workers = sharedPoolSize();
      const progress = throttledProgress(setDone, (callback, ms) => setTimeout(callback, ms));
      let shownMost = 0;
      const {
        rows: ranked,
        results: averaged,
        sizeRows: searchedRows,
        sizeResults: searchedResults,
        batch,
        rounds,
      } = await rankInRounds(
        inputs,
        (runs, onResult) =>
          runOnSharedPool(
            runs.map(({ scenario }) => scenario),
            { onResult: (_, done) => onResult(done) },
          ),
        (done, most) => {
          // Only when it changes, between rounds: a redraw for every run would hold up the workers.
          if (most !== shownMost) setTotal((shownMost = most));
          progress(done, most);
        },
      );
      setRows(ranked);
      setResults(averaged);
      setSizeRows(searchedRows);
      setSizeResults(searchedResults);
      setRankedKey(rankingKey(inputs));
      setLog((earlier) => [
        logEntry(
          earlier.length + 1,
          startedAt,
          inputs.devices,
          workers,
          batch,
          release,
          inputs.weatherYears,
          rounds,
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
    sizeRows,
    sizeResults,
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
