import { type Dataset, type Version, changeText, datasetChanges, isFigureChange } from "@rtn/data";
import { readRelease, releaseVersions } from "@rtn/data/releases";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vite-plus/test";
import { ReleaseContents } from "#src/sources/SourcesPage.tsx";
import { hasChanged, releaseChanges, tallyText } from "#src/sources/release-changes.ts";
import { ComparePicker } from "#src/sources/ChangeMarks.tsx";
import {
  type Compared,
  type EarlierRelease,
  comparedVersion,
  versionsBefore,
} from "#src/sources/use-release.ts";

const versions = releaseVersions();
const pairs = versions.slice(1).map((version, i) => [versions[i]!, version] as const);
const compare = (before: Version, after: Version) =>
  releaseChanges(readRelease(before), readRelease(after));

describe("releaseChanges", () => {
  const changes = compare("0.4.0", "0.5.0");

  it("counts each entry once", () => {
    expect(changes.since).toBe("0.4.0");
    expect(changes.tallies.values).toMatchObject({ changed: 52, added: 4, removed: 3 });
    expect(changes.tallies.assumptions).toMatchObject({ changed: 0, added: 2, removed: 1 });
    expect(changes.tallies.sources).toMatchObject({ changed: 0, added: 61, removed: 8 });
  });

  it("keeps a changed figure apart from changed details", () => {
    const solar = changes.values.get("solar.peakKW")!;
    expect(solar.was).toMatchObject({ value: 4, unit: "kWp" });
    expect(solar.details.map(({ name }) => name)).toContain("basis");
    expect(hasChanged(solar, false)).toBe(true);
    const onlyDetails = [...changes.values.values()].filter((mark) => !hasChanged(mark, false));
    expect(onlyDetails).toHaveLength(changes.tallies.values.details);
    expect(onlyDetails.length).toBeGreaterThan(0);
    for (const mark of onlyDetails) expect(hasChanged(mark, true)).toBe(true);
    expect(hasChanged(undefined, true)).toBe(false);
  });

  it("gives what each detail said before, without a note's markers", () => {
    const marks = pairs.flatMap(([before, after]) => {
      const { values, groups } = compare(before, after);
      return [...values.values(), ...groups.values()];
    });
    const was = marks.flatMap(({ details }) => details.flatMap((detail) => detail.was ?? []));
    expect(was.length).toBeGreaterThan(300);
    for (const words of was) expect(words).not.toMatch(/\{[a-z0-9-]+\}|\]\(|undefined|\[object/);
  });

  it("finds the figures the comparison finds, in every release", () => {
    for (const [before, after] of pairs) {
      const figures = datasetChanges(readRelease(before), readRelease(after)).filter(
        isFigureChange,
      );
      const { values } = compare(before, after);
      const marked = [...values].filter(([, mark]) => mark.was).map(([key]) => key);
      expect(marked.sort(), after).toEqual(figures.map(({ key }) => key).sort());
      expect(new Set(figures.map(changeText)).size).toBe(figures.length);
    }
  });

  it("puts a tally in words, leaving out what there is none of", () => {
    expect(tallyText({ changed: 52, added: 4, removed: 0, details: 1 })).toBe(
      "52 changed, 4 added, 1 with only details changed",
    );
    expect(tallyText({ changed: 0, added: 0, removed: 0, details: 0 })).toBeUndefined();
  });
});

describe("the version compared with", () => {
  const published: Version[] = ["0.10.0", "0.2.0", "0.9.0", "0.11.0"];

  it("is one of those before it by version, newest first", () => {
    expect(versionsBefore("0.10.0", published)).toEqual(["0.9.0", "0.2.0"]);
    expect(versionsBefore("0.2.0", published)).toEqual([]);
  });

  it("is the one asked for, or the one just before when that is not earlier", () => {
    expect(comparedVersion("0.10.0", "previous", published)).toBe("0.9.0");
    expect(comparedVersion("0.10.0", "0.2.0", published)).toBe("0.2.0");
    expect(comparedVersion("0.10.0", "0.10.0", published)).toBe("0.9.0");
    expect(comparedVersion("0.9.0", "0.10.0", published)).toBe("0.2.0");
    expect(comparedVersion("0.2.0", "previous", published)).toBeUndefined();
  });
});

describe("ComparePicker", () => {
  const render = (compared?: Compared, published = versions) =>
    renderToStaticMarkup(
      <ComparePicker
        version="0.5.0"
        compared={compared}
        published={published}
        onChange={() => {}}
      />,
    );
  const options = (html: string) =>
    [...html.matchAll(/<option([^>]*)>([^<]*)</g)].map((m) => (m[1] ? `${m[2]} selected` : m[2]));

  it("offers versions only once changes are shown", () => {
    expect(render()).not.toContain("<select");
    expect(render()).not.toContain("checked");
    expect(render("previous")).toContain("checked");
  });

  it("offers the earlier versions, starting from the one just before", () => {
    expect(options(render("previous"))).toEqual(["0.4.0 selected", "0.3.0", "0.2.0", "0.1.0"]);
    expect(options(render("0.2.0"))).toEqual(["0.4.0", "0.3.0", "0.2.0 selected", "0.1.0"]);
    expect(options(render("0.2.0", []))).toEqual(["0.2.0 selected"]);
  });
});

describe("the sources page's changes", () => {
  const render = (dataset: Dataset, earlier: EarlierRelease, search = "") =>
    renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/data-sources${search}`]}>
        <ReleaseContents dataset={dataset} earlier={earlier} picker={null} comparePicker={null} />
      </MemoryRouter>,
    );
  const since = (before: Version, after: Version, search?: string) =>
    render(readRelease(after), { status: "ready", dataset: readRelease(before) }, search);
  const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;
  const row = (html: string, key: string) => {
    const from = html.slice(html.indexOf(`<tr id="value-${key}"`));
    return from.slice(0, from.indexOf('<tr id="value-', 1));
  };
  const html = since("0.4.0", "0.5.0");

  it("says how many values changed, in every release but the first", () => {
    for (const [before, after] of pairs) {
      const { changed } = compare(before, after).tallies.values;
      const words = changed === 0 ? "No values" : changed === 1 ? "1 value" : `${changed} values`;
      expect(since(before, after)).toContain(`${words} changed since release ${before}.`);
    }
    const first = render(readRelease(versions[0]!), { status: "none" });
    expect(first).toContain(`Release ${versions[0]} is the first`);
    expect(first).not.toContain("change-filter");
  });

  it("shows no changes until asked to", () => {
    const off = render(readRelease("0.5.0"), { status: "off" }, "?changes=only&details=shown");
    for (const sign of [
      "change-badge",
      "change-filter",
      "Details changed",
      'id="removed-',
      "was <",
    ])
      expect(off).not.toContain(sign);
    expect(count(off, /<tr id="value-/g)).toBe(177);
  });

  it("can compare with any earlier release", () => {
    const { changed } = compare("0.1.0", "0.6.0").tallies.values;
    expect(changed).toBeGreaterThan(52);
    expect(since("0.1.0", "0.6.0")).toContain(`${changed} values changed since release 0.1.0.`);
  });

  it("marks a changed figure in words, with the old one", () => {
    const solar = row(html, "solar.peakKW");
    expect(solar).toContain('<span class="change-badge change-changed">Changed</span>');
    expect(solar).toMatch(/was <span class="value">4<span class="unit">/);
    expect(row(html, "applianceLoad.weekdayHalfHourly")).toContain(
      '<span class="change-badge change-added">Added</span>',
    );
  });

  it("opens the old value of tariff bands", () => {
    expect(row(html, "tariffs.ev.observedBands")).toMatch(
      /<details class="previous-value"><summary>Show what it was<\/summary><table/,
    );
  });

  it("lists what was removed", () => {
    for (const id of ["removed-values", "removed-assumptions", "removed-sources"]) {
      expect(html).toContain(`href="#${id}"`);
      expect(html).toContain(`<section id="${id}"`);
    }
    expect(html).toContain(">applianceLoad.weekdayHourly</code>");
  });

  it("shows changes to details only when asked", () => {
    expect(html).not.toContain("Details changed:");
    expect(row(since("0.4.0", "0.5.0", "?details=shown"), "solar.peakKW")).toContain(
      "Details changed: basis",
    );
  });

  it("shows only what changed when the address asks for it", () => {
    const { values, assumptions, sources } = compare("0.4.0", "0.5.0").tallies;
    const rows = /<tr id="value-/g;
    const only = since("0.4.0", "0.5.0", "?changes=only");
    expect(count(only, rows)).toBe(values.changed + values.added);
    expect(count(only, /<li id="assumption-/g)).toBe(assumptions.added);
    expect(count(only, /<li id="source-/g)).toBe(sources.added);
    const details = since("0.4.0", "0.5.0", "?changes=only&details=shown");
    expect(count(details, rows)).toBe(values.changed + values.added + values.details);
  });

  it("says so when nothing changed", () => {
    expect(since("0.2.0", "0.3.0", "?changes=only")).toContain(
      "Nothing to show here has changed since release 0.2.0.",
    );
  });

  it("still shows the release when the one before cannot be loaded", () => {
    const failed = render(readRelease("0.5.0"), { status: "failed" }, "?changes=only");
    expect(failed).toContain("what has changed cannot be shown");
    expect(count(failed, /<tr id="value-/g)).toBe(177);
  });
});
