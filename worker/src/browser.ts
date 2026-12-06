import { WorkerPool } from "./pool.ts";

/**
 * The default pool size: one worker per CPU core, less one left free for
 * the page itself, and at least one.
 */
export function defaultPoolSize(): number {
  return Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
}

/** A pool of real web workers, for use in the browser. */
export function createBrowserPool(size = defaultPoolSize()): WorkerPool {
  return new WorkerPool({
    size,
    createWorker: () =>
      new Worker(new URL("./scenario-worker.ts", import.meta.url), { type: "module" }),
    now: () => performance.now(),
  });
}
