import type { Version } from "@rtn/data";
import { useEffect, useRef, useState } from "react";
import { Glossed } from "#src/Glossed.tsx";
import type { SimulatedRelease } from "#src/simulation/use-simulated-release.ts";
import { releaseChoices } from "#src/sources/release-choices.ts";
import { type Preferences, THEMES } from "./preferences.ts";

interface PageToolsProps {
  readonly preferences: Preferences;
  /** Workers the simulations run on now: the saved choice, or the default. */
  readonly workers: number;
  readonly onChange: (preferences: Preferences) => void;
  readonly release: SimulatedRelease;
}

/** The dataset release, the worker count and the theme switch, at the top right of the page. */
export function PageTools({ preferences, workers, onChange, release }: PageToolsProps) {
  const cores = navigator.hardwareConcurrency || 1;
  return (
    <div className="page-tools">
      <label
        className="dev-tool"
        title="The release of the default values the settings start from. Values you have changed stay as you set them."
      >
        Dataset Release{" "}
        <select
          value={release.asked}
          onChange={(event) => release.choose(event.target.value as Version)}
        >
          {releaseChoices(release.current, release.asked, release.published).map(
            ({ version, label }) => (
              <option key={version} value={version}>
                {label}
              </option>
            ),
          )}
        </select>
      </label>
      <label
        className="dev-tool"
        title={`CPU threads the simulations run on, one web worker each, out of the ${cores} this device has. The default leaves one thread free for the page.`}
      >
        <Glossed>CPU Thread Utilisation</Glossed>{" "}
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

/**
 * On a phone, the same tools behind a menu button to the right of the title,
 * so they do not push the page down.
 */
export function PageToolsMenu(props: PageToolsProps) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  // A tap outside the menu, or Escape, closes it.
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="page-menu" ref={menu}>
      <button
        type="button"
        className="menu-button"
        aria-expanded={open}
        aria-controls="page-menu-panel"
        aria-label="Menu"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">{open ? "✕" : "☰"}</span>
      </button>
      {open && (
        <div className="page-menu-panel" id="page-menu-panel">
          <PageTools {...props} />
        </div>
      )}
    </div>
  );
}
