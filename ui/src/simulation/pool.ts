import {
  type BatchOptions,
  type BatchResult,
  type Scenario,
  type WorkerPool,
  createBrowserPool,
  defaultPoolSize,
} from "@rtn/worker";

let pool: WorkerPool | undefined;
let size = defaultPoolSize();
let queue: Promise<unknown> = Promise.resolve();

/** Run after every batch already asked for, so a pool only ever runs one batch at a time. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task);
  queue = next.catch(() => undefined);
  return next;
}

/**
 * The page's one worker pool, started on first use and kept for the life of
 * the page, so workers stay warm between batches.
 */
async function sharedPool(): Promise<WorkerPool> {
  pool ??= createBrowserPool(size);
  await pool.ready();
  return pool;
}

/**
 * Run a batch on the shared pool. A batch asked for while another is running
 * waits its turn instead of failing.
 */
export function runOnSharedPool(
  scenarios: readonly Scenario[],
  options?: BatchOptions,
): Promise<BatchResult> {
  return enqueue(async () => (await sharedPool()).run(scenarios, options));
}

/** Workers the shared pool runs with, or will start with. */
export function sharedPoolSize(): number {
  return size;
}

/**
 * Change how many workers the shared pool has. The current pool finishes
 * any batch it is running, then stops; the next batch starts a new one.
 */
export function setSharedPoolSize(workers: number): Promise<void> {
  if (workers === size) return Promise.resolve();
  size = workers;
  return enqueue(async () => {
    pool?.terminate();
    pool = undefined;
  });
}
