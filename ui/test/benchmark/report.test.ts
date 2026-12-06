import { describe, expect, it } from "vite-plus/test";
import {
  REPORT_FORMAT,
  REPORT_VERSION,
  type RecordedSummary,
  buildReport,
  reportFileName,
  speedUps,
} from "#src/benchmark/report.ts";
import type { BatchSummary } from "#src/benchmark/statistics.ts";

function recorded(
  benchmarkRun: number,
  benchmark: string,
  pass: BatchSummary["pass"],
  poolSize: number,
  wallMs: number,
): RecordedSummary {
  return { benchmarkRun, summary: { benchmark, pass, poolSize, wallMs } as BatchSummary };
}

describe("report", () => {
  it("labels its format and version and keeps every result", () => {
    const results = [recorded(1, "Combinations", "first", 3, 100)];
    const environment = { userAgent: "test", cores: 4, deviceMemoryGB: null };
    const report = buildReport(results, environment, new Date(Date.UTC(2026, 11, 6, 19, 5, 9)));
    expect(report).toEqual({
      format: REPORT_FORMAT,
      version: REPORT_VERSION,
      createdAt: "2026-12-06T19:05:09.000Z",
      environment,
      results,
    });
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });

  it("names files safely, in an order that sorts by time", () => {
    const earlier = reportFileName(new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 678)));
    const later = reportFileName(new Date(Date.UTC(2026, 11, 31, 23, 59, 59)));
    for (const name of [earlier, later]) expect(name).toMatch(/^benchmark-[\dTZ-]+\.json$/);
    expect([later, earlier].sort()).toEqual([earlier, later]);
  });
});

describe("speed-ups", () => {
  it("compares each scaling repeat pass with one worker in the same benchmark run", () => {
    const results = [
      recorded(1, "Scaling", "first", 1, 900),
      recorded(1, "Scaling", "repeat", 1, 800),
      recorded(1, "Scaling", "repeat", 2, 400),
      recorded(1, "Scaling", "repeat", 4, 320),
      recorded(2, "Scaling", "repeat", 1, 600),
      recorded(2, "Scaling", "repeat", 3, 300),
      recorded(3, "Combinations", "repeat", 4, 100),
    ];
    const found = speedUps(results);
    for (const entry of results) {
      const gain = found.get(entry);
      const { summary } = entry;
      if (summary.benchmark !== "Scaling" || summary.pass !== "repeat") {
        expect(gain).toBeUndefined();
        continue;
      }
      const baseline = results.find(
        (other) =>
          other.benchmarkRun === entry.benchmarkRun &&
          other.summary.pass === "repeat" &&
          other.summary.poolSize === 1,
      )!;
      expect(gain?.speedUp).toBeCloseTo(baseline.summary.wallMs / summary.wallMs, 9);
      expect(gain?.efficiency).toBeCloseTo(gain!.speedUp / summary.poolSize, 9);
    }
    expect(found.get(results[1]!)?.speedUp).toBe(1);
  });
});
