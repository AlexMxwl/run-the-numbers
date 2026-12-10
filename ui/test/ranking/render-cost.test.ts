import { describe, expect, it } from "vite-plus/test";
import { recordDrawn, startStep } from "#src/ranking/render-cost.ts";

describe("timing opened rows", () => {
  it("times a step until its slowest row is drawn, leaving other steps alone", () => {
    let steps = [startStep(20, "Opened all 3", 3, 4), startStep(10, "Opened rank 1", 1, 1)];
    steps = recordDrawn(steps, 20, 50, 1000);
    steps = recordDrawn(steps, 20, 80, 1200);
    steps = recordDrawn(steps, 20, 70, 1300);
    expect(steps[0]).toMatchObject({ drawn: 3, drawnMs: 80, pageElements: 1300 });
    expect(steps[1]).toMatchObject({ drawn: 0, drawnMs: null });
  });
});
