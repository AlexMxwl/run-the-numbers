import { describe, expect, it } from "vite-plus/test";
import { BUNDLED_DATASET } from "#src/bundled.ts";
import { changeLevel, changeText, datasetChanges, isFigureChange } from "#src/changes.ts";
import { type Dataset } from "#src/dataset.ts";
import { readRelease, releaseVersions } from "../scripts/releases.ts";
import { bumpLevel, bumpVersion, compareVersions } from "#src/version.ts";

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The bundled dataset with one change, and what that change comes to. */
function changed(change: (dataset: any) => void) {
  const after = clone(BUNDLED_DATASET) as any;
  change(after);
  const changes = datasetChanges(BUNDLED_DATASET, after as Dataset);
  return { level: changeLevel(changes), what: changes.map(changeText) };
}

const solar = (d: any) => d.groups.find((g: any) => g.key === "costs.solar");

describe("datasetChanges", () => {
  it("finds nothing when nothing changed", () => {
    expect(changed(() => {})).toEqual({ level: undefined, what: [] });
  });

  it.each([
    ["a value taken away", (d: any) => delete solar(d).values.pricePounds],
    ["a group taken away", (d: any) => d.groups.splice(d.groups.indexOf(solar(d)), 1)],
    ["a unit changed", (d: any) => (solar(d).values.pricePounds.unit = "p")],
    ["a number become a list", (d: any) => (solar(d).values.pricePounds.value = [6800])],
    ["a new schema", (d: any) => (d.schemaVersion += 1)],
    ["another region", (d: any) => (d.scope.region = "NI")],
  ])("calls %s a major change", (_, change) => {
    expect(changed(change).level).toBe("major");
  });

  it.each([
    ["a value changed", (d: any) => (solar(d).values.pricePounds.value += 1)],
    [
      "a value added",
      (d: any) => (solar(d).values.extra = { label: "Extra", value: 1, basis: "estimate" }),
    ],
    ["a basis changed", (d: any) => (solar(d).values.pricePounds.basis = "estimate")],
    [
      "a source cited instead of another",
      (d: any) => (solar(d).values.pricePounds.sources = [{ source: "ofgem-cap-2026" }]),
    ],
    ["a source added", (d: any) => (d.sources.extra = { title: "Extra", publisher: "Someone" })],
    [
      "an assumption added",
      (d: any) => d.assumptions.push({ id: "x", area: "A", statement: "S." }),
    ],
    [
      "a list of numbers grown",
      (d: any) =>
        d.groups.find((g: any) => g.key === "applianceLoad").values.weekdayHalfHourly.value.push(1),
    ],
  ])("calls %s a minor change", (_, change) => {
    expect(changed(change).level).toBe("minor");
  });

  it.each([
    ["a value's note", (d: any) => (solar(d).values.pricePounds.note = "Changed.")],
    ["a value's label", (d: any) => (solar(d).values.pricePounds.label = "Price")],
    ["a group's title", (d: any) => (solar(d).title = "Solar")],
    [
      "the place in a source",
      (d: any) => (solar(d).values.pricePounds.sources[0].locator = "p. 1"),
    ],
    ["a source's title", (d: any) => (Object.values(d.sources as object)[0].title = "New")],
    ["an assumption's statement", (d: any) => (d.assumptions[0].statement = "New.")],
    ["the order of the groups", (d: any) => d.groups.reverse()],
  ])("calls a change to %s a patch", (_, change) => {
    expect(changed(change).level).toBe("patch");
  });

  it("names each change, and the level is the biggest", () => {
    const result = changed((d) => {
      solar(d).values.pricePounds.note = "Changed.";
      solar(d).values.pricePounds.value += 1;
    });
    expect(result).toEqual({
      level: "minor",
      what: ["costs.solar.pricePounds: value", "costs.solar.pricePounds: note"],
    });
  });
});

describe("a change", () => {
  const before = readRelease("0.4.0");
  const changes = datasetChanges(before, readRelease("0.5.0"));
  const find = (key: string, field?: string) =>
    changes.find((c) => c.key === key && c.field === field);

  it("has what it was and what it is now", () => {
    expect(find("solar.peakKW", "value")).toMatchObject({
      item: "value",
      kind: "changed",
      level: "minor",
      before: { value: 4, unit: "kWp" },
      after: { value: 4.5, unit: "kWp" },
    });
  });

  it("has only one side when something was added or removed", () => {
    const gone = find("applianceLoad.weekdayHourly")!;
    expect(gone.kind).toBe("removed");
    expect(gone.before).toBeDefined();
    expect(gone.after).toBeUndefined();
    const extra = find("applianceLoad.weekdayHalfHourly")!;
    expect(extra.kind).toBe("added");
    expect(extra.before).toBeUndefined();
    expect(extra.after).toBeDefined();
  });

  it("tells a figure from the words about it", () => {
    expect(changes.filter(isFigureChange)).toHaveLength(52);
    expect(isFigureChange(find("solar.peakKW", "note")!)).toBe(false);
  });

  it("lists the values of a group added or taken away", () => {
    const { what } = changed((d) => d.groups.splice(d.groups.indexOf(solar(d)), 1));
    const [group, ...values] = what.slice(0, 1 + Object.keys(solar(BUNDLED_DATASET).values).length);
    expect(group).toBe("costs.solar: taken away");
    expect(values).toEqual(
      Object.keys(solar(BUNDLED_DATASET).values).map((name) => `costs.solar.${name}: taken away`),
    );
  });
});

describe("the releases kept", () => {
  const versions = releaseVersions();

  it("start from 0.1.0, a pre-release", () => {
    expect(versions[0]).toBe("0.1.0");
  });

  it("each went up at least as far as its changes needed", () => {
    for (const [i, version] of versions.entries()) {
      if (i === 0) continue;
      const level = changeLevel(
        datasetChanges(readRelease(versions[i - 1]!), readRelease(version)),
      );
      if (level)
        expect(
          compareVersions(
            version,
            bumpVersion(versions[i - 1]!, bumpLevel(versions[i - 1]!, level)),
          ),
        ).toBeGreaterThanOrEqual(0);
    }
  });
});
