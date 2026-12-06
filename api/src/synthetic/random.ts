/**
 * Seeded pseudo-random numbers, so a given seed always produces the same
 * synthetic year. Benchmarks then compare like with like, and tests can pin
 * exact values.
 */

/** A source of uniformly distributed numbers in [0, 1). */
export type Random = () => number;

/**
 * mulberry32: a small, fast 32-bit generator. Good enough statistical
 * quality for synthetic inputs; not for cryptography.
 */
export function mulberry32(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Derive an independent seed for one series from a base seed and a label,
 * so that, for example, the temperature and wind series do not share
 * random numbers and adding a new series does not change existing ones.
 */
export function deriveSeed(seed: number, label: string): number {
  let hash = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < label.length; i++) {
    hash = Math.imul(hash ^ label.charCodeAt(i), 0x01000193) >>> 0;
  }
  return hash;
}

/** A standard normal sample (mean 0, standard deviation 1), by the Box-Muller method. */
export function normal(random: Random): number {
  const uniform1 = 1 - random();
  const uniform2 = random();
  return Math.sqrt(-2 * Math.log(uniform1)) * Math.cos(2 * Math.PI * uniform2);
}

/**
 * Fill `out` with a first-order autoregressive (AR(1)) series with mean 0
 * and standard deviation `sigma`. Each value keeps `persistence` (0 to 1) of
 * the previous one, so higher persistence gives longer spells above or
 * below the mean.
 */
export function ar1(
  out: Float32Array,
  random: Random,
  persistence: number,
  sigma: number,
): Float32Array {
  const innovation = sigma * Math.sqrt(1 - persistence * persistence);
  let value = sigma * normal(random);
  for (let i = 0; i < out.length; i++) {
    out[i] = value;
    value = persistence * value + innovation * normal(random);
  }
  return out;
}

/** Persistence per step for an AR(1) series whose correlation decays by 1/e after `steps` steps. */
export function persistenceFor(steps: number): number {
  return Math.exp(-1 / steps);
}
