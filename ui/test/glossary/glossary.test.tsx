import { BUNDLED_DEFAULTS, releaseArchive } from "@rtn/api";
import { ACRONYMS, BUNDLED_DATASET, acronymParts } from "@rtn/data";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vite-plus/test";
import { Glossed } from "#src/Glossed.tsx";
import { GlossaryPage } from "#src/glossary/GlossaryPage.tsx";
import { InputsPanel } from "#src/inputs/InputsPanel.tsx";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { SourcesPage } from "#src/sources/SourcesPage.tsx";

const releases = releaseArchive("/data/", () => Promise.reject(new Error("No network")));

/**
 * Acronyms on a page that are not marked as one. A list to choose from and
 * the page's outline are left out: an option cannot hold markup, and the
 * outline repeats the page's headings.
 */
function unmarked(html: string): string[] {
  const text = html
    .replaceAll(/<(abbr|option|nav|code)\b.*?<\/\1>/gs, " ")
    .replaceAll(/ href="[^"]*"[^>]*>https?:[^<]*/g, ">")
    .replaceAll(/<\/?su[bp]>/g, "")
    .replaceAll(/<[^>]*>/g, " ");
  return acronymParts(text).flatMap((part) => ("acronym" in part ? [part.text] : []));
}

describe("Glossed", () => {
  it("marks each acronym with the entry that defines it, and sets the 2 in CO2 low", () => {
    expect(renderToStaticMarkup(<Glossed>EVs emit 0 kgCO2e</Glossed>)).toBe(
      '<abbr data-acronym="EV">EVs</abbr> emit 0 kg<abbr data-acronym="CO2e">CO<sub>2</sub>e</abbr>',
    );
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
  });
});
