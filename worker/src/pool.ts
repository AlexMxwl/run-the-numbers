import type { FromWorker, Scenario, ScenarioResult, ToWorker } from "./protocol.ts";
import type { Clock } from "./runner.ts";

/** The parts of a Worker the pool uses, so tests can stand in a fake one. */
export interface WorkerLike {
  postMessage(message: ToWorker): void;
  addEventListener(type: "message", listener: (event: { data: FromWorker }) => void): void;
  terminate(): void;
}

/** A finished run, with the time it took as seen from the page. */
export interface PoolResult {
  readonly result: ScenarioResult;
  /** Which worker ran it, 0 to size − 1. */
  readonly workerIndex: number;
  /** From posting the scenario to receiving the result, milliseconds. */
  readonly roundTripMs: number;
  /** Round trip minus the time the worker reports: the cost of crossing threads and waiting. */
  readonly overheadMs: number;
}

export interface BatchResult {
  /** One per scenario, in the order the scenarios were given. */
  readonly results: PoolResult[];
  /** From dispatching the first scenario to receiving the last result, milliseconds. */
  readonly wallMs: number;
  readonly runsPerSecond: number;
}

export interface BatchOptions {
  /** Called as each run finishes, with how many are done so far: drives a progress bar. */
  readonly onResult?: (result: PoolResult, done: number, total: number) => void;
}

export interface WorkerPoolOptions {
  readonly size: number;
  readonly createWorker: () => WorkerLike;
  readonly now: Clock;
}

interface Slot {
  readonly worker: WorkerLike;
  readonly index: number;
  /** Set while the worker is busy: what to do when its result arrives. */
  pending: ((message: FromWorker) => void) | null;
}

/**
 * Keeps a fixed set of scenario workers and shares batches of scenarios
 * between them. Workers start once and are reused across batches. Each idle
 * worker takes the next scenario from a simple queue; runs are similar in
 * length, so nothing cleverer is needed yet.
 */
export class WorkerPool {
  readonly size: number;
  private readonly slots: Slot[] = [];
  private readonly now: Clock;
  private readonly readyPromise: Promise<number>;
  private busy = false;

  constructor(options: WorkerPoolOptions) {
    if (!Number.isInteger(options.size) || options.size < 1) {
      throw new Error(`A worker pool needs at least one worker, not ${options.size}.`);
    }
    this.size = options.size;
    this.now = options.now;
    const start = this.now();
    const readies: Promise<void>[] = [];
    for (let index = 0; index < options.size; index++) {
      const worker = options.createWorker();
      const slot: Slot = { worker, index, pending: null };
      readies.push(
        new Promise((resolve) => {
          worker.addEventListener("message", (event) => {
            if (event.data.type === "ready") resolve();
            else slot.pending?.(event.data);
          });
        }),
      );
      this.slots.push(slot);
    }
    this.readyPromise = Promise.all(readies).then(() => this.now() - start);
  }

  /** Resolves once every worker has started, with how long that took, milliseconds. */
  ready(): Promise<number> {
    return this.readyPromise;
  }

  /** Run a batch of scenarios across the workers. One batch at a time. */
  async run(scenarios: readonly Scenario[], options: BatchOptions = {}): Promise<BatchResult> {
    if (this.busy) throw new Error("This pool is already running a batch.");
    this.busy = true;
    try {
      await this.readyPromise;
      const results: PoolResult[] = [];
      const start = this.now();
      let next = 0;
      let done = 0;

      // Each worker keeps taking the next scenario until the queue is empty.
      const drain = async (slot: Slot): Promise<void> => {
        while (next < scenarios.length) {
          const position = next++;
          const scenario = scenarios[position]!;
          const sent = this.now();
          const message = await new Promise<FromWorker>((resolve) => {
            slot.pending = resolve;
            slot.worker.postMessage({ type: "run", scenario });
          });
          slot.pending = null;
          if (message.type === "error") {
            next = scenarios.length; // Stop the other workers taking more.
            throw new Error(`Scenario ${message.id} failed: ${message.message}`);
          }
          if (message.type !== "result") continue;
          const roundTripMs = this.now() - sent;
          const poolResult: PoolResult = {
            result: message.result,
            workerIndex: slot.index,
            roundTripMs,
            overheadMs: roundTripMs - message.result.timings.totalMs,
          };
          results[position] = poolResult;
          options.onResult?.(poolResult, ++done, scenarios.length);
        }
      };

      await Promise.all(this.slots.map(drain));
      const wallMs = this.now() - start;
      return {
        results,
        wallMs,
        runsPerSecond: wallMs > 0 ? (scenarios.length * 1000) / wallMs : Number.POSITIVE_INFINITY,
      };
    } finally {
      this.busy = false;
    }
  }

  /** Stop every worker. The pool cannot be used afterwards. */
  terminate(): void {
    for (const slot of this.slots) slot.worker.terminate();
  }
}
