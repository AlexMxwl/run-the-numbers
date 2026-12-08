import { CHANNELS } from "@rtn/domain";
import { type FormEvent, useState } from "react";
import { BenchmarkPanel } from "./benchmark/BenchmarkPanel.tsx";
import { Charts } from "./charts/Charts.tsx";
import { formatMs, formatWhole } from "./format.ts";
import { InputsPanel } from "./inputs/InputsPanel.tsx";
import { defaultInputs, problems, toScenario } from "./inputs/inputs.ts";
import { ResultsTable } from "./results/ResultsTable.tsx";
import { type Run, describeRun } from "./results/runs.ts";
import { sharedPool } from "./simulation/pool.ts";
import "./App.css";

/** The AGPL asks a hosted copy to offer its users the source, so the footer links to it. */
const sourceUrl = "https://github.com/AlexMxwl/run-the-numbers";

export function App() {
  const [inputs, setInputs] = useState(defaultInputs);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selection, setSelection] = useState<{ id: string; requestedAt: number }>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();

  const blockers = problems(inputs);
  const selected = runs.find((run) => run.id === selection?.id);
  const select = (id: string) => setSelection({ id, requestedAt: performance.now() });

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
      select(finished.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <PrototypeBanner />
      <main>
        <header>
          <h1>Run the numbers</h1>
          <p>
            A year of half-hourly simulation for one household, on synthetic weather, grid carbon
            and tariffs. Change the settings, press Run, and compare runs in the table.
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
                <ResultsTable runs={runs} selectedId={selection?.id} onSelect={select} />
                {selected !== undefined && selection !== undefined && (
                  <>
                    <h2>
                      Run {selected.number}: {selected.household}, {selected.tariff.toLowerCase()}{" "}
                      tariff, {selected.strategy.toLowerCase()} strategy
                    </h2>
                    <p className="note">
                      The comparison counts every fuel the home uses. Without a heat pump the home
                      still heats with gas, and without an EV it still drives on petrol. The monthly
                      charts below are electricity only.
                    </p>
                    <p className="timings">
                      {formatWhole(selected.outcome.result.calculations)} calculations, one for each
                      of {CHANNELS.length} channels at every half-hour step. Engine loop{" "}
                      {formatMs(selected.outcome.result.timings.simulateMs)}, inputs{" "}
                      {selected.outcome.result.timings.inputCached
                        ? "reused from cache"
                        : formatMs(selected.outcome.result.timings.inputMs)}
                      , accounting {formatMs(selected.outcome.result.timings.accountingMs)}, round
                      trip {formatMs(selected.outcome.roundTripMs)}.
                    </p>
                    <Charts
                      // A new run gets fresh charts, so legends list series in drawing order even
                      // when this run has series the last one lacked.
                      key={selected.id}
                      accounts={selected.outcome.result.accounts}
                      comparison={selected.outcome.result.comparison}
                      requestedAt={selection.requestedAt}
                    />
                  </>
                )}
              </>
            )}
          </section>
        </form>

        <BenchmarkPanel />

        <footer className="site-footer">
          Open source under <a href={`${sourceUrl}/blob/main/LICENSE`}>AGPL-3.0</a> ·{" "}
          <a href={sourceUrl}>View source</a>
        </footer>
      </main>
    </>
  );
}

/** Says, above everything else, that results are not yet advice for a real home. */
function PrototypeBanner() {
  return (
    <aside className="prototype-banner" aria-label="About this prototype">
      <p>
        <strong>Early prototype.</strong> This version is for testing the simulation engine against
        synthetic weather, tariff and grid carbon data, so its results are not advice for a real
        home. To learn how it works, read the{" "}
        <a href={`${sourceUrl}/blob/main/docs/03-modelling-methodology.md`}>
          modelling methodology
        </a>{" "}
        and the{" "}
        <a href={`${sourceUrl}/blob/main/docs/05-system-architecture.md`}>system architecture</a>.
      </p>
    </aside>
  );
}
