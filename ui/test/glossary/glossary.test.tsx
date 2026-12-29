import { BUNDLED_DEFAULTS, releaseArchive } from "@rtn/api";
import { ACRONYMS, BUNDLED_DATASET, acronymParts } from "@rtn/data";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vite-plus/test";
import { ChartFrame } from "#src/charts/ChartFrame.tsx";
import { AlreadyMarked, Glossed, markedBefore } from "#src/Glossed.tsx";
import { GlossaryPage } from "#src/glossary/GlossaryPage.tsx";
import { InputsPanel } from "#src/inputs/InputsPanel.tsx";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { SourcesPage } from "#src/sources/SourcesPage.tsx";

const releases = releaseArchive("/data/", () => Promise.reject(new Error("No network")));

/**
 * Acronyms that a paragraph, cell or other block of a page uses without
 * marking any use of them. A list to choose from and the page's outline are
 * left out: an option cannot hold markup, and the outline repeats the page's
 * headings.
 */
function unmarked(html: string): string[] {
  return html
    .replaceAll(/<(option|nav|code)\b.*?<\/\1>/gs, " ")
    .replaceAll(/ href="[^"]*"[^>]*>https?:[^<]*/g, ">")
    .split(/<\/?(?:p|td|th|dt|dd|li|h[1-6]|label|legend|summary|div|section)\b[^>]*>/)
    .flatMap((block) => {
      const marked = [...block.matchAll(/data-acronym="([^"]*)"/g)].map(([, key]) => key);
      const text = block
        .replaceAll(/<abbr\b.*?<\/abbr>/gs, " ")
        .replaceAll(/<\/?su[bp]>/g, "")
        .replaceAll(/<[^>]*>/g, " ");
      return acronymParts(text).flatMap((part) =>
        "acronym" in part && !marked.includes(part.acronym) ? [part.text] : [],
      );
    });
}

describe("Glossed", () => {
  it("marks each acronym with the entry that defines it, and sets the 2 in CO2 low", () => {
    expect(renderToStaticMarkup(<Glossed>EVs emit 0 kgCO2e</Glossed>)).toBe(
      '<abbr data-acronym="EV">EVs</abbr> emit 0 kg<abbr data-acronym="CO2e">CO<sub>2</sub>e</abbr>',
    );
  });

  it("marks only the first use of each acronym", () => {
    expect(renderToStaticMarkup(<Glossed>EV, EVs, UK{" and an EV"}</Glossed>)).toBe(
      '<abbr data-acronym="EV">EV</abbr>, EVs, <abbr data-acronym="UK">UK</abbr> and an EV',
    );
  });

  it("leaves plain what was marked earlier in the same part of a page", () => {
    expect(
      renderToStaticMarkup(
        <AlreadyMarked value={new Set(["EV"])}>
          <Glossed>EV, UK</Glossed>
        </AlreadyMarked>,
      ),
    ).toBe('EV, <abbr data-acronym="UK">UK</abbr>');
  });

  it("lists what is marked before each of several texts, and after them all", () => {
    expect(markedBefore(["Solar, EV", "3 kWh", "EV, 4 kWh"]).map((set) => [...set])).toEqual([
      [],
      ["EV"],
      ["EV", "kWh"],
      ["EV", "kWh"],
    ]);
  });

  it("marks a unit once across the headings of a chart's table", () => {
    const html = renderToStaticMarkup(
      <ChartFrame
        title="Use"
        unit="kWh"
        rows={[{ month: "Jan", day: 1, night: 2 }]}
        labelKey="month"
        labelHeading="Month"
        series={[
          { key: "day", label: "Day", colour: "blue" },
          { key: "night", label: "Night", colour: "blue" },
        ]}
        format={String}
        totals={[{ label: "Total", keys: ["day", "night"] }]}
      >
        {null}
      </ChartFrame>,
    );
    expect(html.match(/<abbr/g)).toHaveLength(1);
    expect(html).toContain('Day, <abbr data-acronym="kWh">kWh</abbr>');
    expect(html).toContain("Night, kWh");
    expect(html).toContain("Total, kWh");
  });

  it("keeps markup among the words", () => {
    expect(
      renderToStaticMarkup(
        <Glossed>
          The UK&apos;s <strong>grid</strong> carbon
        </Glossed>,
      ),
    ).toBe('The <abbr data-acronym="UK">UK</abbr>&#x27;s <strong>grid</strong> carbon');
  });
});

describe("the pages", () => {
  it("mark every acronym on the Data Sources and Assumptions page", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SourcesPage current={BUNDLED_DATASET} releases={releases} />
      </MemoryRouter>,
    );
    expect(html).toContain('<abbr data-acronym="COP">');
    expect(unmarked(html)).toEqual([]);
  });

  it("mark an acronym once in a note, however many parts the note has", () => {
    const [group] = BUNDLED_DATASET.groups;
    const note = `3 kWh [of kWh](${group!.key}.${Object.keys(group!.values)[0]}), then 4 kWh.`;
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SourcesPage
          current={{ ...BUNDLED_DATASET, groups: [{ ...group!, note, sources: [] }] }}
          releases={releases}
        />
      </MemoryRouter>,
    );
    expect(html).toMatch(
      /3 <abbr data-acronym="kWh">kWh<\/abbr> <a [^>]*>of kWh<\/a>, then 4 kWh\./,
    );
  });

  it("mark every acronym in the settings", () => {
    const html = renderToStaticMarkup(
      <InputsPanel inputs={defaultInputs(BUNDLED_DEFAULTS)} onChange={() => {}} />,
    );
    expect(html).toContain('<abbr data-acronym="VAT">');
    expect(unmarked(html)).toEqual([]);
  });

  it("list every acronym in the glossary, each with its meaning", () => {
    const html = renderToStaticMarkup(<GlossaryPage />);
    expect(html.match(/<dt>/g)).toHaveLength(Object.keys(ACRONYMS).length);
    expect(html).toContain("<dt>EV</dt><dd><strong>Electric vehicle</strong>");
    expect(html).toContain("<strong>electric Vehicle Excise Duty</strong>");
    expect(html).toContain("<strong>Degrees Celsius</strong>");
  });

  it("mark the acronyms that a glossary entry uses, other than its own", () => {
    const html = renderToStaticMarkup(<GlossaryPage />);
    const cop = html.slice(html.indexOf("<dt>COP</dt>"));
    const entry = cop.slice(0, cop.indexOf("</dd>"));
    expect(entry).toContain('<abbr data-acronym="kWh">kWh</abbr>');
    expect(entry).not.toContain('data-acronym="COP"');
  });
});
