import { describe, expect, it } from "vite-plus/test";
import { keyHistoryEntries } from "#src/history-keys.ts";

/** A window with only a current history entry, and a way to move to another. */
function fakeWindow(state: unknown) {
  const listeners: (() => void)[] = [];
  const history = {
    state,
    replaceState(next: unknown) {
      history.state = next;
    },
  };
  return {
    history,
    addEventListener: (_type: "popstate", listener: () => void) => void listeners.push(listener),
    moveTo(next: unknown) {
      history.state = next;
      for (const listener of listeners) listener();
    },
  };
}

describe("keyHistoryEntries", () => {
  const counter = () => {
    let made = 0;
    return () => `key-${++made}`;
  };

  it("keys the entry the page loads on, and each the browser makes, apart", () => {
    const window = fakeWindow(null);
    keyHistoryEntries(window, counter());
    expect(window.history.state).toEqual({ key: "key-1" });
    window.moveTo(null);
    expect(window.history.state).toEqual({ key: "key-2" });
  });

  it("leaves an entry that has a key alone, and keeps the rest of one that does not", () => {
    const window = fakeWindow({ idx: 0 });
    keyHistoryEntries(window, counter());
    expect(window.history.state).toEqual({ idx: 0, key: "key-1" });
    window.moveTo({ idx: 1, key: "router" });
    expect(window.history.state).toEqual({ idx: 1, key: "router" });
  });
});
