import { type Dataset, type JsonValue, type Value, valueKey } from "./dataset.ts";

/** A rate that starts at a time of day and runs until the next one starts. */
export interface Band {
  /** "HH:MM". */
  readonly start: string;
  readonly pencePerKWh: number;
}

/**
 * Typed access to a dataset's values by key. Each read checks the value has
 * the expected shape, so a mistake in the data fails loudly where it is used.
 * The methods can be taken off the reader and called on their own.
 */
export interface DatasetReader {
  readonly dataset: Dataset;
  readonly value: (key: string) => Value;
  readonly number: (key: string) => number;
  readonly boolean: (key: string) => boolean;
  readonly string: (key: string) => string;
  /** A string that must be one of `options`. */
  readonly oneOf: <T extends string | number>(key: string, options: readonly T[]) => T;
  readonly numbers: (key: string) => number[];
  /** A pair of numbers, such as a range of days. */
  readonly pair: (key: string) => [number, number];
  readonly bands: (key: string) => Band[];
  /** Every key read so far. */
  readonly read: ReadonlySet<string>;
  /** Every key in the dataset that has not been read. */
  readonly unread: () => string[];
}

class ValueError extends Error {
  override name = "ValueError";
}

const isBand = (x: JsonValue): x is JsonValue & Band =>
  typeof x === "object" &&
  x !== null &&
  !Array.isArray(x) &&
  typeof (x as Record<string, unknown>).start === "string" &&
  typeof (x as Record<string, unknown>).pencePerKWh === "number";

export function readDataset(dataset: Dataset): DatasetReader {
  const values = new Map<string, Value>();
  for (const group of dataset.groups)
    for (const [name, value] of Object.entries(group.values))
      values.set(valueKey(group, name), value);

  const read = new Set<string>();
  const value = (key: string): Value => {
    const found = values.get(key);
    if (found === undefined) throw new ValueError(`The dataset has no value "${key}"`);
    read.add(key);
    return found;
  };
  const wrong = (key: string, expected: string) =>
    new ValueError(`"${key}" should be ${expected}, got ${JSON.stringify(values.get(key)?.value)}`);

  const reader: DatasetReader = {
    dataset,
    value,
    number(key) {
      const x = value(key).value;
      if (typeof x !== "number") throw wrong(key, "a number");
      return x;
    },
    boolean(key) {
      const x = value(key).value;
      if (typeof x !== "boolean") throw wrong(key, "true or false");
      return x;
    },
    string(key) {
      const x = value(key).value;
      if (typeof x !== "string") throw wrong(key, "a string");
      return x;
    },
    oneOf(key, options) {
      const x = value(key).value;
      const match = options.find((option) => option === x);
      if (match === undefined) throw wrong(key, `one of ${options.join(", ")}`);
      return match;
    },
    numbers(key) {
      const x = value(key).value;
      if (!Array.isArray(x) || !x.every((n) => typeof n === "number"))
        throw wrong(key, "a list of numbers");
      return [...(x as number[])];
    },
    pair(key) {
      const numbers = reader.numbers(key);
      if (numbers.length !== 2) throw wrong(key, "two numbers");
      return [numbers[0]!, numbers[1]!];
    },
    bands(key) {
      const x = value(key).value;
      if (!Array.isArray(x) || x.length === 0 || !x.every(isBand))
        throw wrong(key, "a list of bands, each with a start and a pencePerKWh");
      return x.map(({ start, pencePerKWh }) => ({ start, pencePerKWh }));
    },
    read,
    unread: () => [...values.keys()].filter((key) => !read.has(key)),
  };
  return reader;
}
