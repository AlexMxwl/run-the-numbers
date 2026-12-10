import { useSyncExternalStore } from "react";

/**
 * The width at which the page becomes a single column. App.css uses the
 * same width in its media queries, so the two change together.
 */
export const SINGLE_COLUMN = "(max-width: 900px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(SINGLE_COLUMN);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether the page is a single column, as on a phone: then it shows menus and cards. */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(SINGLE_COLUMN).matches,
    () => false,
  );
}
