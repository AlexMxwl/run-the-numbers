import { describe, expect, it } from "vite-plus/test";
import { throttledProgress } from "#src/ranking/progress.ts";

describe("progress updated at intervals", () => {
  function setup() {
    const shown: number[] = [];
    const timers: { callback: () => void; ms: number }[] = [];
    const report = throttledProgress(
      (done) => shown.push(done),
      (callback, ms) => timers.push({ callback, ms }),
      100,
    );
    return { shown, timers, report };
  }

  it("shows only the latest count from each interval", () => {
    const { shown, timers, report } = setup();
    report(1, 10);
    report(2, 10);
    report(3, 10);
    expect(shown).toEqual([]);
    expect(timers).toEqual([expect.objectContaining({ ms: 100 })]);
    timers.shift()!.callback();
    expect(shown).toEqual([3]);
  });

  it("shows the last count at once, and nothing older after it", () => {
    const { shown, timers, report } = setup();
    report(9, 10);
    report(10, 10);
    expect(shown).toEqual([10]);
    timers.shift()!.callback();
    expect(shown).toEqual([10]);
  });
});
