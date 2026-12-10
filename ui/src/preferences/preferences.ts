/**
 * Choices about how the page looks, kept in the browser between visits. They
 * change nothing about the simulation.
 */

export type Theme = "light" | "dark" | "system";

export const THEMES: readonly { readonly value: Theme; readonly label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Follow system" },
];

export interface Preferences {
  readonly theme: Theme;
  /** Web workers that run the simulations; null for one per CPU core less one. */
  readonly workers: number | null;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "system",
  workers: null,
};

const STORAGE_KEY = "rtn.preferences";

/** Read back saved preferences, falling back to the defaults for anything missing or unreadable. */
export function parsePreferences(saved: string | null): Preferences {
  if (saved === null) return DEFAULT_PREFERENCES;
  try {
    const value = JSON.parse(saved) as Partial<Record<keyof Preferences, unknown>>;
    return {
      theme: THEMES.some((theme) => theme.value === value.theme)
        ? (value.theme as Theme)
        : DEFAULT_PREFERENCES.theme,
      workers:
        Number.isInteger(value.workers) && (value.workers as number) >= 1
          ? (value.workers as number)
          : DEFAULT_PREFERENCES.workers,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/** Storage can be missing or refuse access (private browsing, blocked cookies); the page carries on. */
export function loadPreferences(): Preferences {
  try {
    return parsePreferences(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(preferences: Preferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Not saved: the choice still applies until the page is closed.
  }
}

/**
 * Set the theme on the root element. index.css follows the system when no
 * theme is set, and the chosen one when it is.
 */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}
