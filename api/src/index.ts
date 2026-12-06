/**
 * @rtn/api provides the external conditions a simulation runs on: weather,
 * grid carbon intensity and tariffs. Synthetic generators come first; real
 * data sources slot in later behind the same ConditionsProvider interface.
 */
export * from "./provider.ts";
export * from "./synthetic/index.ts";
