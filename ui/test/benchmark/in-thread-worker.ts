/**
 * A stand-in for a web worker that runs scenarios in the test's own thread,
 * on the next turn of the event loop, so the benchmark runner can be tested
 * in Node with the real pool and the real engine.
 */
import { type FromWorker, ScenarioRunner, type ToWorker, type WorkerLike } from "@rtn/worker";

export class InThreadWorker implements WorkerLike {
  terminated = false;
  private readonly runner = new ScenarioRunner(() => performance.now());
  private readonly listeners: ((event: { data: FromWorker }) => void)[] = [];

  constructor() {
    setTimeout(() => this.emit({ type: "ready" }), 0);
  }

  addEventListener(_type: "message", listener: (event: { data: FromWorker }) => void): void {
    this.listeners.push(listener);
  }

  postMessage(message: ToWorker): void {
    setTimeout(
      () => this.emit({ type: "result", result: this.runner.run(message.scenario).result }),
      0,
    );
  }

  terminate(): void {
    this.terminated = true;
  }

  private emit(data: FromWorker): void {
    for (const listener of this.listeners) listener({ data });
  }
}
