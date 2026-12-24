/** Every dataset release the page offers must run on today's engine. */
import { readReleaseDefaults } from "@rtn/api";
import { BUNDLED_DATASET } from "@rtn/data";
import { readRelease, releaseVersions } from "@rtn/data/releases";
import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { defaultInputs, toScenario } from "#src/inputs/inputs.ts";

describe("dataset releases through the scenario runner", () => {
  it.each(releaseVersions())("runs a year on release %s", (version) => {
    const { defaults } = readReleaseDefaults(readRelease(version), BUNDLED_DATASET);
    const runner = new ScenarioRunner(() => performance.now());
    const { accounts } = runner.run(toScenario(defaultInputs(defaults), version)).result;
    expect(accounts.annual.gridImportKWh).toBeGreaterThan(0);
    expect(accounts.annual.netCostPence).toSatisfy(Number.isFinite);
  });
});
