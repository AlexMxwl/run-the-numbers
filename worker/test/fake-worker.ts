/**
 * A stand-in for a web worker, for tests in Node. It runs scenarios with the
 * real ScenarioRunner, but in this thread, after a short delay so several
 * can be "busy" at once. Messages are copied with structuredClone both ways,
 * as they would be between real threads, so anything that could not cross a
 * thread boundary fails here too.
 */
import type { WorkerLike } from "#src/pool.ts";
import type { FromWorker, ToWorker } from "#src/protocol.ts";
import { ScenarioRunner } from "#src/runner.ts";

export class FakeWorker implements WorkerLike {
  readonly runner = new ScenarioRunner(() => performance.now());
  terminated = false;
  received = 0;
  private readonly listeners: ((event: { data: FromWorker }) => void)[] = [];
  private readonly delayMs: number;

  constructor(delayMs = 1) {
    this.delayMs = delayMs;
    setTimeout(() => this.emit({ type: "ready" }), delayMs);
  }

  addEventListener(_type: "message", listener: (event: { data: FromWorker }) => void): void {
    this.listeners.push(listener);
  }

  postMessage(message: ToWorker): void {
    this.received++;
    const { scenario } = structuredClone(message);
    setTimeout(() => {
      try {
        const { result } = this.runner.run(scenario);
        this.emit({ type: "result", result });
      } catch (error) {
        this.emit({ type: "error", id: scenario.id, message: String(error) });
      }
    }, this.delayMs);
  }

  terminate(): void {
    this.terminated = true;
  }

  private emit(message: FromWorker): void {
    const data = structuredClone(message);
    for (const listener of this.listeners) listener({ data });
  }
}
