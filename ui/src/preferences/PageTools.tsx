import { type Preferences, THEMES } from "./preferences.ts";

interface PageToolsProps {
  readonly preferences: Preferences;
  /** Workers the simulations run on now: the saved choice, or the default. */
  readonly workers: number;
  readonly onChange: (preferences: Preferences) => void;
}

/** The worker count and the theme switch, at the top right of the page. */
export function PageTools({ preferences, workers, onChange }: PageToolsProps) {
  const cores = navigator.hardwareConcurrency || 1;
  return (
    <div className="page-tools">
      <label
        className="workers"
        title={`CPU threads the simulations run on, one web worker each, out of the ${cores} this device has. The default leaves one thread free for the page.`}
      >
        CPU Thread Utilisation{" "}
        <select
          value={workers}
          onChange={(event) => onChange({ ...preferences, workers: Number(event.target.value) })}
        >
          {Array.from({ length: cores }, (_, index) => index + 1).map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>{" "}
        <span className="unit">of {cores}</span>
      </label>
      <fieldset className="segmented">
        <legend className="visually-hidden">Theme</legend>
        {THEMES.map((theme) => (
          <label key={theme.value} className={preferences.theme === theme.value ? "on" : undefined}>
            <input
              type="radio"
              name="theme"
              value={theme.value}
              checked={preferences.theme === theme.value}
              onChange={() => onChange({ ...preferences, theme: theme.value })}
            />
            {theme.label}
          </label>
        ))}
      </fieldset>
    </div>
  );
}
