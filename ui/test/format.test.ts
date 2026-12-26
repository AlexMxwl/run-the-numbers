import { describe, expect, it } from "vite-plus/test";
import { formatFineTonnes, formatTonnesTick } from "#src/format.ts";

describe("formatFineTonnes", () => {
  it("shows kilograms as tonnes to two decimal places", () => {
    expect(formatFineTonnes(1234)).toBe("1.23");
    expect(formatFineTonnes(4000)).toBe("4.00");
  });

  it("does not show a value that rounds to zero as negative", () => {
    expect(formatFineTonnes(-1)).toBe("0.00");
  });
});

describe("formatTonnesTick", () => {
  it("shows only the decimals a step needs", () => {
    expect([0, 250, 1500, 12_000].map(formatTonnesTick)).toEqual(["0", "0.25", "1.5", "12"]);
  });
});
