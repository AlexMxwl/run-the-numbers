import { type FormEvent, useState } from "react";
import { CarbonChart } from "./charts/CarbonChart.tsx";
import { CostChart } from "./charts/CostChart.tsx";
import { EnergyChart } from "./charts/EnergyChart.tsx";
import { formatMs } from "./format.ts";
import { InputsPanel } from "./inputs/InputsPanel.tsx";
import { defaultInputs, problems, toScenario } from "./inputs/inputs.ts";
import { ResultsTable } from "./results/ResultsTable.tsx";
import { type Run, describeRun } from "./results/runs.ts";
import { sharedPool } from "./simulation/pool.ts";
import "./App.css";

export function App() {
  const [inputs, setInputs] = useState(defaultInputs);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();

  const blockers = problems(inputs);
  const selected = runs.find((run) => run.id === selectedId);

  async function run(event: FormEvent) {
    event.preventDefault();
    setRunning(true);
    setError(undefined);
    try {
      const number = runs.length + 1;
      const scenario = toScenario(inputs, `run-${number}`);
      const pool = await sharedPool();
      const batch = await pool.run([scenario]);
      const finished = describeRun(inputs, number, batch.results[0]!);
      setRuns((earlier) => [finished, ...earlier]);
      setSelectedId(finished.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setRunning(false);
    }
  }

  return (
    <main>
      <header>
        <h1>Run the numbers</h1>
        <p>
          A year of half-hourly simulation for one household, on synthetic weather, grid carbon and
          tariffs. Change the settings, press Run, and compare runs in the table.
        </p>
      </header>

      <form
        className="layout"
        onSubmit={run}
        // A setting out of range may sit in a closed group: open it so the browser can point to it.
        onInvalidCapture={(event) =>
          (event.target as HTMLElement).closest("details")?.setAttribute("open", "")
        }
      >
        <section className="settings" aria-label="Settings">
          <InputsPanel inputs={inputs} onChange={setInputs} />
          <div className="actions">
            <button type="submit" disabled={running || blockers.length > 0}>
              {running ? "Running…" : "Run"}
            </button>
            <button type="button" onClick={() => setInputs(defaultInputs())}>
              Reset to defaults
            </button>
          </div>
          {blockers.map((blocker) => (
            <p key={blocker} className="problem" role="alert">
              {blocker}
            </p>
          ))}
          {error !== undefined && (
            <p className="problem" role="alert">
              The run failed: {error}
            </p>
          )}
        </section>

        <section className="output" aria-label="Results">
          {runs.length === 0 ? (
            <p className="empty">Press Run to simulate the default household.</p>
          ) : (
            <>
              <ResultsTable runs={runs} selectedId={selectedId} onSelect={setSelectedId} />
              {selected !== undefined && (
                <>
                  <h2>
                    Run {selected.number}: {selected.household}, {selected.tariff.toLowerCase()}{" "}
                    tariff, {selected.strategy.toLowerCase()} strategy
                  </h2>
                  <p className="timings">
                    Engine loop {formatMs(selected.outcome.result.timings.simulateMs)}, inputs{" "}
                    {selected.outcome.result.timings.inputCached
                      ? "reused from cache"
                      : formatMs(selected.outcome.result.timings.inputMs)}
                    , accounting {formatMs(selected.outcome.result.timings.accountingMs)}, round
                    trip {formatMs(selected.outcome.roundTripMs)}.
                  </p>
                  <div className="charts">
                    <CostChart accounts={selected.outcome.result.accounts} />
                    <EnergyChart accounts={selected.outcome.result.accounts} />
                    <CarbonChart accounts={selected.outcome.result.accounts} />
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </form>
    </main>
  );
}
