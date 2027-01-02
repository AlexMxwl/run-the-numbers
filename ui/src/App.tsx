import { defaultPoolSize } from "@rtn/worker";
import { type FormEvent, useEffect, useState } from "react";
import { batterySizes } from "./inputs/battery-sizes.ts";
import { DevicePicker } from "./inputs/DevicePicker.tsx";
import { InputsPanel } from "./inputs/InputsPanel.tsx";
import { defaultInputs, withDefaults } from "./inputs/inputs.ts";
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
import { ReleaseNotice } from "./simulation/ReleaseNotice.tsx";
import { setSharedPoolSize } from "./simulation/pool.ts";
import type { SimulatedRelease } from "./simulation/use-simulated-release.ts";
import { useNarrow } from "./use-narrow.ts";
import "./App.css";

/** The AGPL asks a hosted copy to offer its users the source, so the footer links to it. */
export const sourceUrl = "https://github.com/AlexMxwl/run-the-numbers";

const SETTINGS_FORM = "settings";

const workersFor = (preferences: Preferences) => preferences.workers ?? defaultPoolSize();

interface AppProps {
  /** The dataset release whose defaults the settings start from. */
  readonly release: SimulatedRelease;
}

export function App({ release }: AppProps) {
  const { defaults, version } = release;
  const [inputs, setInputs] = useState(() => defaultInputs(defaults));
  // On another release the settings move to its defaults, except those changed on the page.
  const [startedFrom, setStartedFrom] = useState({ version, defaults });
  if (startedFrom.version !== version) {
    setStartedFrom({ version, defaults });
    setInputs(withDefaults(inputs, startedFrom.defaults, defaults));
  }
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
    void ranking.rank(inputs, version);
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
    <main>
      <header>
        <div className="title-row">
          <h1>Run The Numbers</h1>
          {narrow ? (
            <PageToolsMenu
              preferences={preferences}
              workers={workers}
              onChange={changePreferences}
              release={release}
            />
          ) : (
            <div className="page-tools-column">
              <PageTools
                preferences={preferences}
                workers={workers}
                onChange={changePreferences}
                release={release}
              />
              <ReleaseNotice release={release} />
            </div>
          )}
        </div>
        {/* The list is in the menu on a phone, so what it says goes under the title. */}
        {narrow && <ReleaseNotice release={release} />}
      </header>

      <DevicePicker
        devices={inputs.devices}
        onChange={(devices) => setInputs({ ...inputs, devices })}
        form={SETTINGS_FORM}
        running={ranking.running}
        weatherYears={inputs.weatherYears}
        batterySizes={batterySizes(inputs.batterySizing).length}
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
    </main>
  );
}
