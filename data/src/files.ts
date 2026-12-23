/**
 * The files in data/values put together as a dataset, before it is checked.
 */
import assumptions from "../values/assumptions.json" with { type: "json" };
import baseline from "../values/baseline.json" with { type: "json" };
import carbon from "../values/carbon.json" with { type: "json" };
import costs from "../values/costs.json" with { type: "json" };
import household from "../values/household.json" with { type: "json" };
import release from "../values/release.json" with { type: "json" };
import sources from "../values/sources.json" with { type: "json" };
import tariffs from "../values/tariffs.json" with { type: "json" };
import weather from "../values/weather.json" with { type: "json" };
import { SCHEMA_VERSION } from "./dataset.ts";

/** The groups in the order a page of sources lists them. */
const groups = [...household, ...weather, ...tariffs, ...baseline, ...costs, ...carbon];

export const DATASET_FILES: unknown = {
  schemaVersion: SCHEMA_VERSION,
  release,
  scope: { region: "GB" },
  sources,
  groups,
  assumptions,
};
