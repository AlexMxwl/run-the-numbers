import { describe, expect, it } from "vite-plus/test";
import { ACRONYMS, acronymParts } from "#src/acronyms.ts";
import { BUNDLED_DATASET } from "#src/bundled.ts";
import { noteParts } from "#src/notes.ts";

const found = (text: string) =>
  acronymParts(text).flatMap((part) => ("acronym" in part ? [[part.text, part.acronym]] : []));

describe("acronymParts", () => {
  it("splits text around its acronyms and loses none of it", () => {
    expect(acronymParts("An AC-coupled battery, for EVs.")).toEqual([
      { text: "An " },
      { text: "AC", acronym: "AC" },
      { text: "-coupled battery, for " },
      { text: "EVs", acronym: "EV" },
      { text: "." },
    ]);
    expect(acronymParts("No acronyms")).toEqual([{ text: "No acronyms" }]);
    expect(acronymParts("")).toEqual([]);
  });

  it("finds CO2 and CO2e, alone and in a unit", () => {
    expect(found("CO2 and kgCO2e/kWh, tCO2e, gCO2")).toEqual([
      ["CO2", "CO2"],
      ["CO2e", "CO2e"],
      ["kWh", "kWh"],
      ["CO2e", "CO2e"],
      ["CO2", "CO2"],
    ]);
  });

  it("tells the units apart, alone and in a longer unit", () => {
    expect(found("4 kWp, 3 kW, 5 kWh, gCO2/kWh, 2 MWh, 20 °C, 20°C, W/°C")).toEqual([
      ["kWp", "kWp"],
      ["kW", "kW"],
      ["kWh", "kWh"],
      ["CO2", "CO2"],
      ["kWh", "kWh"],
      ["MWh", "MWh"],
      ["°C", "°C"],
      ["°C", "°C"],
      ["°C", "°C"],
    ]);
  });

  it("does not find one inside a longer word or code", () => {
    expect(found("EVIDENCE, DfT0EV, SUKI, xAC, NMC6221")).toEqual([]);
  });
});

describe("ACRONYMS", () => {
  it("explains an acronym without leaning on others it does not define", () => {
    for (const [key, { meaning, explanation = "" }] of Object.entries(ACRONYMS)) {
      expect(meaning, key).not.toBe("");
      expect(undefinedIn(`${meaning} ${explanation}`), key).toEqual([]);
    }
  });

  it("has every acronym in the dataset's values and assumptions", () => {
    const { groups, assumptions } = BUNDLED_DATASET;
    const texts = [
      ...groups.flatMap((group) => [
        group.title,
        group.usedFor,
        group.note,
        ...Object.values(group.values).flatMap(({ label, unit, note }) => [label, unit, note]),
      ]),
      ...assumptions.flatMap(({ area, statement, why, effect }) => [area, statement, why, effect]),
    ].filter((text) => text !== undefined);
    expect([...new Set(texts.flatMap(undefinedIn))]).toEqual([]);
  });
});

/** Words in capitals that are not acronyms to define: names of products and makers, and a table's code. */
const NAMES = [
  "AlphaESS",
  "aroTHERM",
  "BloombergNEF",
  "ID",
  "JavaScript",
  "NTS0901",
  // The end of E.ON.
  "ON",
  "PVWatts",
  "ScottishPower",
  "TSI",
];

/** Words of a note with two capitals or more that ACRONYMS does not have, leaving out its markers and units. */
function undefinedIn(note: string): string[] {
  const words = noteParts(note)
    .flatMap((part) => ("text" in part ? [part.text] : "link" in part ? [part.link] : []))
    .flatMap(acronymParts)
    .flatMap((part) => ("acronym" in part ? [] : (part.text.match(/[A-Za-z0-9]+/g) ?? [])));
  return words.filter(
    (word) => /[A-Z].*[A-Z]/.test(word) && !/^[kM]Wh?p?$/.test(word) && !NAMES.includes(word),
  );
}
