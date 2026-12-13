/** Round numbers for an axis that fits its values closely. */

/** Steps an axis may move in, as multiples of a power of ten. */
const STEP_MULTIPLES = [1, 1.5, 2, 2.5, 3, 5];
/** Fewer gridlines than this reads as empty; more as cluttered. */
const MIN_INTERVALS = 3;
const MAX_INTERVALS = 6;

/**
 * Ticks from at most `low` to at least `high`, in round steps, chosen to
 * leave as little empty space past the values as possible: £4,059 tops out
 * at £4,500 in steps of £1,500, not at £5,000. Zero is kept on the axis when
 * `low` is zero or below it and `high` is zero or above it, as for bars.
 */
export function snugTicks(low: number, high: number): number[] {
  if (!(high > low)) return [low - 1, low, low + 1];
  const power = 10 ** Math.floor(Math.log10(high - low));
  let best: { ticks: number[]; overshoot: number } | undefined;
  for (const scale of [power / 10, power, power * 10]) {
    for (const multiple of STEP_MULTIPLES) {
      const step = multiple * scale;
      const first = Math.floor(low / step + 1e-9) * step;
      const last = Math.ceil(high / step - 1e-9) * step;
      const intervals = Math.round((last - first) / step);
      if (intervals < MIN_INTERVALS || intervals > MAX_INTERVALS) continue;
      const overshoot = low - first + (last - high);
      if (best === undefined || overshoot < best.overshoot - 1e-9) {
        best = {
          ticks: Array.from({ length: intervals + 1 }, (_, index) => first + index * step),
          overshoot,
        };
      }
    }
  }
  return best?.ticks ?? [low, high];
}
