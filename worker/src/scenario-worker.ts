/**
 * The scenario worker: runs in its own thread, receives scenarios from the
 * WorkerPool, and posts back each result as soon as it is done.
 */
import type { FromWorker, ToWorker } from "./protocol.ts";
import { ScenarioRunner } from "./runner.ts";

const runner = new ScenarioRunner(() => performance.now());

function post(message: FromWorker, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

self.addEventListener("message", (event: MessageEvent<ToWorker>) => {
  const { scenario } = event.data;
  try {
    const { result, transfer } = runner.run(scenario);
    post({ type: "result", result }, transfer);
  } catch (error) {
    post({
      type: "error",
      id: scenario.id,
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

post({ type: "ready" });
