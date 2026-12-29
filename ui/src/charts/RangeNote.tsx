import { Glossed } from "#src/Glossed.tsx";
import { formatFineTonnes, formatWhole, formatWholePounds } from "#src/format.ts";
import { BASELINE_NAME } from "./comparison.ts";
import type { Spread, SpreadRow } from "./spread.ts";

const kWh = (value: number) => `${formatWhole(value)} kWh`;
const tonnes = (kg: number) => `${formatFineTonnes(kg)} tCO2e`;

/**
 * The typical year and its range, in a sentence, for cost or carbon: the
 * setup's own, then the baseline's when it is compared with one.
 */
export function SetupRangeNote({
  rows,
  measure,
}: {
  readonly rows: readonly SpreadRow[];
  readonly measure: "cost" | "carbon";
}) {
  const setup = rows.find((row) => row.label !== BASELINE_NAME) ?? rows[0];
  if (setup === undefined) return null;
  const baseline = rows.find((row) => row.label === BASELINE_NAME && row !== setup);
  const format = measure === "cost" ? formatWholePounds : tonnes;
  const verb = measure === "cost" ? "costs" : "emits";
  return (
    <p className="range-note">
      In a typical year this setup {verb}{" "}
      <strong>
        <Glossed>{format(setup.mean)}</Glossed>
      </strong>
      .{" "}
      <Glossed>
        {format(setup.min) === format(setup.max)
          ? `That is the same in each of the ${setup.years} years of weather.`
          : `Across ${setup.years} years of weather it ranged from ${format(setup.min)} in the best year to ${format(setup.max)} in the worst.`}
        {baseline !== undefined &&
          ` The baseline ranged from ${format(baseline.min)} to ${format(baseline.max)}.`}
      </Glossed>
    </p>
  );
}

/** Electricity use, and solar generation if any, in a typical year and its range. */
export function ElectricityRangeNote({
  use,
  generation,
}: {
  readonly use: Spread;
  readonly generation: Spread | undefined;
}) {
  return (
    <p className="range-note">
      In a typical year the home uses{" "}
      <strong>
        <Glossed>{kWh(use.mean)}</Glossed>
      </strong>
      <Glossed>
        {kWh(use.min) === kWh(use.max)
          ? `, the same in each of the ${use.years} years of weather.`
          : `, from ${kWh(use.min)} to ${kWh(use.max)} across ${use.years} years of weather.`}
      </Glossed>
      {generation !== undefined && (
        <>
          {" "}
          The solar panels generate{" "}
          <strong>
            <Glossed>{kWh(generation.mean)}</Glossed>
          </strong>
          <Glossed>
            {`, from ${kWh(generation.min)} in the dullest year to ${kWh(generation.max)} in the sunniest.`}
          </Glossed>
        </>
      )}
    </p>
  );
}
