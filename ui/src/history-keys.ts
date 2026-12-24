/** The parts of a window this needs, so a test can stand in for one. */
export interface HistoryWindow {
  readonly history: Pick<History, "state" | "replaceState">;
  addEventListener(type: "popstate", listener: () => void): void;
}

/**
 * Give every entry in the browser's history a key of its own. The router
 * keys only the entries it makes itself. Those the browser makes, for a link
 * to a place on the page, an address typed in or a page loaded, all share the
 * key "default", and with it one saved scroll position: following a link then
 * went to where another entry was left, not to the place linked to.
 *
 * Call before creating the router, so that an entry has its key by the time
 * the router reads it.
 */
export function keyHistoryEntries(
  window: HistoryWindow,
  makeKey: () => string = () => crypto.randomUUID(),
): void {
  const keyEntry = () => {
    const state = window.history.state as { readonly key?: string } | null;
    if (state?.key === undefined) window.history.replaceState({ ...state, key: makeKey() }, "");
  };
  keyEntry();
  window.addEventListener("popstate", keyEntry);
}
