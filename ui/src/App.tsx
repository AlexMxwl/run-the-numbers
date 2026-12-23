import type { Defaults } from "@rtn/api";
import { defaultPoolSize } from "@rtn/worker";
import { type FormEvent, useEffect, useState } from "react";
import { DevicePicker } from "./inputs/DevicePicker.tsx";
import { InputsPanel } from "./inputs/InputsPanel.tsx";
import { defaultInputs } from "./inputs/inputs.ts";
import { PageTools, PageToolsMenu } from "./preferences/PageTools.tsx";
import {
  type Preferences,
  applyTheme,
  loadPreferences,
  savePreferences,
} from "./preferences/preferences.ts";
import { PerformancePanel } from "./ranking/PerformancePanel.tsx";
import { RankingPanel } from "./ranking/RankingPanel.tsx";
import { useRanking } from "./ranking/use-ranking.ts";
import { setSharedPoolSize } from "./simulation/pool.ts";
import { useNarrow } from "./use-narrow.ts";
import "./App.css";

/** The AGPL asks a hosted copy to offer its users the source, so the footer links to it. */
const sourceUrl = "https://github.com/AlexMxwl/run-the-numbers";

const SETTINGS_FORM = "settings";

const workersFor = (preferences: Preferences) => preferences.workers ?? defaultPoolSize();

interface AppProps {
  /** The defaults of the dataset the page loaded, which the settings start from. */
  readonly defaults: Defaults;
}

export function App({ defaults }: AppProps) {
  const [inputs, setInputs] = useState(() => defaultInputs(defaults));
  const ranking = useRanking();
  const [preferences, setPreferences] = useState(loadPreferences);
  const workers = workersFor(preferences);
  const narrow = useNarrow();
  // On a phone the settings start folded away, below the devices and Run.
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    void setSharedPoolSize(workers);
  }, [workers]);

  function changePreferences(changed: Preferences) {
    setPreferences(changed);
    savePreferences(changed);
    applyTheme(changed.theme);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ranking.rank(inputs);
  }

  const settings = (
    <>
      <InputsPanel inputs={inputs} onChange={setInputs} />
      <div className="actions">
        <button type="button" onClick={() => setInputs(defaultInputs(defaults))}>
          Reset to defaults
        </button>
      </div>
    </>
  );

  return (
    <>
      <PrototypeBanner />
      <main>
        <header>
          <div className="title-row">
            <h1>Run The Numbers</h1>
            {narrow ? (
              <PageToolsMenu
                preferences={preferences}
                workers={workers}
                onChange={changePreferences}
              />
            ) : (
              <PageTools preferences={preferences} workers={workers} onChange={changePreferences} />
            )}
          </div>
        </header>

        <DevicePicker
          devices={inputs.devices}
          onChange={(devices) => setInputs({ ...inputs, devices })}
          form={SETTINGS_FORM}
          running={ranking.running}
          weatherYears={inputs.weatherYears}
        />

        <form
          id={SETTINGS_FORM}
          className="layout"
          onSubmit={submit}
          // A setting out of range may sit in a closed group: open it so the browser can point to it.
          // On a phone the whole settings box may be closed too, so open every one it is inside.
          onInvalidCapture={(event) => {
            for (
              let details = (event.target as HTMLElement).closest("details");
              details !== null;
              details = details.parentElement?.closest("details") ?? null
            ) {
              if (details.classList.contains("settings")) setSettingsOpen(true);
              details.open = true;
            }
          }}
        >
          {narrow ? (
            <details
              className="settings"
              aria-label="Settings"
              open={settingsOpen}
              onToggle={(event) => setSettingsOpen(event.currentTarget.open)}
            >
              <summary className="settings-summary">
                <h2>Settings</h2>
              </summary>
              {settings}
            </details>
          ) : (
            <section className="settings" aria-label="Settings">
              {settings}
            </section>
          )}

          <RankingPanel ranking={ranking} inputs={inputs} />
        </form>

        <PerformancePanel log={ranking.log} steps={ranking.steps} />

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
        <strong>Early prototype.</strong> The appearance of this application may change
        significantly as different interface design concepts are trialled. This version is for
        testing the simulation engine against synthetic weather, tariff and grid carbon data, so its
        results are not advice for a real home. To learn how it works, read the{" "}
        <a href={`${sourceUrl}/blob/main/docs/03-modelling-methodology.md`}>
          modelling methodology
        </a>{" "}
        and the{" "}
        <a href={`${sourceUrl}/blob/main/docs/05-system-architecture.md`}>system architecture</a>.
      </p>
    </aside>
  );
}
