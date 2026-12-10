import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_PREFERENCES, parsePreferences } from "#src/preferences/preferences.ts";

describe("saved preferences", () => {
  it("starts from the defaults: follow the system, default worker count", () => {
    expect(parsePreferences(null)).toEqual({
      theme: "system",
      workers: null,
    });
  });

  it("reads back what was saved", () => {
    const saved = { theme: "dark", workers: 3 };
    expect(parsePreferences(JSON.stringify(saved))).toEqual(saved);
  });

  it("falls back to the default for anything unreadable", () => {
    expect(parsePreferences("not json")).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences(JSON.stringify({ theme: "purple", workers: 0 }))).toEqual(
      DEFAULT_PREFERENCES,
    );
    expect(parsePreferences(JSON.stringify({ theme: "light" }))).toEqual({
      theme: "light",
      workers: null,
    });
  });
});
