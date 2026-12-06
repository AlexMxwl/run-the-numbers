import { type WorkerPool, createBrowserPool } from "@rtn/worker";

let pool: WorkerPool | undefined;

/**
 * The page's one worker pool, started on first use and kept for the life of
 * the page, so workers stay warm between runs.
 */
export async function sharedPool(): Promise<WorkerPool> {
  pool ??= createBrowserPool();
  await pool.ready();
  return pool;
}
