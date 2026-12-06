/**
 * The page's inputs, untouched, must run exactly the default household the
 * engine's own tests use, for every device combination and tariff.
 */
import { DEFAULT_REQUEST, type TariffKind } from "@rtn/api";
import { defaultHousehold, deviceCombinations } from "@rtn/domain";
import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { defaultInputs, toScenario } from "#src/inputs/inputs.ts";

const TARIFFS: TariffKind[] = ["flat", "time-of-use", "dynamic"];

describe("default inputs through the scenario runner", () => {
  it("matches running the default household directly", () => {
    const runner = new ScenarioRunner(() => performance.now());
    for (const tariff of TARIFFS) {
      for (const devices of deviceCombinations()) {
        const inputs = { ...defaultInputs(), devices, tariff };
        const fromPage = runner.run(toScenario(inputs, "page")).result;
        const direct = runner.run({
          id: "direct",
          household: defaultHousehold(devices),
          strategy: inputs.strategy,
          conditions: { ...DEFAULT_REQUEST, tariff },
          synthetic: { seed: inputs.seed },
        }).result;
        expect(fromPage.accounts).toEqual(direct.accounts);
      }
    }
  });
});
