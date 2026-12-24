import { releaseArchive } from "@rtn/api";
import { BUNDLED_DATASET, valueKey } from "@rtn/data";
import { readRelease, releaseVersions } from "@rtn/data/releases";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vite-plus/test";
import { SourcesPage } from "#src/sources/SourcesPage.tsx";
import { SECTIONS, sectionAnchor } from "#src/sources/sections.ts";
import { assumptionAnchor, keyAnchor, sourceAnchor } from "#src/sources/sources.ts";

const releases = releaseArchive("/data/", () => Promise.reject(new Error("No network")));

const render = (path = "/data-sources", dataset = BUNDLED_DATASET) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <SourcesPage current={dataset} releases={releases} />
    </MemoryRouter>,
  );

const ids = (html: string) => new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
const hrefs = (html: string) =>
  [...html.matchAll(/ href="#([^"]+)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&"));

describe("SourcesPage", () => {
  const html = render();
  const anchors = ids(html);

  it("has a place for every group, value, assumption and source", () => {
    for (const group of BUNDLED_DATASET.groups) {
      expect(anchors).toContain(keyAnchor(group.key));
      for (const name of Object.keys(group.values))
        expect(anchors).toContain(keyAnchor(valueKey(group, name)));
    }
    for (const assumption of BUNDLED_DATASET.assumptions)
      expect(anchors).toContain(assumptionAnchor(assumption.id));
    for (const key of Object.keys(BUNDLED_DATASET.sources))
      expect(anchors).toContain(sourceAnchor(key));
  });

  it("has an outline of the home page's sections, each a part of the page", () => {
    const outline = html.slice(html.indexOf('aria-label="On this page"'), html.indexOf("</nav>"));
    for (const section of SECTIONS) {
      expect(outline).toContain(`href="#${sectionAnchor(section.title)}"`);
      expect(anchors).toContain(sectionAnchor(section.title));
    }
    for (const id of ["values", "assumptions", "sources"])
      expect(outline).toContain(`href="#${id}"`);
  });

  it("puts each group under its section, in the sections' order", () => {
    const order = [...html.matchAll(/<section id="(value-[^"]+|values-[^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(
      SECTIONS.flatMap((section) => [
        sectionAnchor(section.title),
        ...section.groups.map((key) => keyAnchor(key)),
      ]),
    );
  });

  it("links only to places on the page", () => {
    const links = hrefs(html);
    expect(links.length).toBeGreaterThan(100);
    for (const link of links) expect(anchors).toContain(link);
  });

  it("can show every release kept, with every link landing on the page", () => {
    for (const version of releaseVersions()) {
      const page = render("/data-sources", readRelease(version));
      const places = ids(page);
      for (const link of hrefs(page)) expect(places, version).toContain(link);
      expect(page).toContain(`href="/data/v${version}.json"`);
    }
  });

  it("is named apart from the site's source code", () => {
    expect(html).toContain("<h1>Data Sources and Assumptions</h1>");
  });

  it("refers to an assumption by the number it has in the list", () => {
    const listed = [
      ...html.matchAll(
        /<li id="assumption-([^"]+)"><p class="statement"><span class="list-number">(\d+)\.<\/span>/g,
      ),
    ];
    expect(listed).toHaveLength(BUNDLED_DATASET.assumptions.length);
    expect(listed.map((m) => Number(m[2]))).toEqual(listed.map((_, i) => i + 1));
    const numberOf = new Map(listed.map((m) => [m[1], m[2]]));
    const single = [...html.matchAll(/Assumption (\d+): <a href="#assumption-([^"]+)">/g)];
    const inLists = [
      ...html.matchAll(
        /<li><span class="list-number">(\d+)\.<\/span> <a href="#assumption-([^"]+)">/g,
      ),
    ];
    expect(single.length).toBeGreaterThan(0);
    expect(inLists.length).toBeGreaterThan(0);
    for (const m of [...single, ...inLists]) expect(m[1]).toBe(numberOf.get(m[2]!));
  });

  it("lists two or more assumptions on a value in the order of their numbers", () => {
    const lists = [
      ...html.matchAll(/<div class="note assumption-links"><p>Assumptions:<\/p><ol>(.*?)<\/ol>/g),
    ];
    expect(lists.length).toBeGreaterThan(0);
    for (const [, items] of lists) {
      const numbers = [...items!.matchAll(/<span class="list-number">(\d+)\./g)].map((m) =>
        Number(m[1]),
      );
      expect(numbers.length).toBeGreaterThan(1);
      expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    }
  });

  it("refers to a source by the number it has in the list", () => {
    const listed = [
      ...html.matchAll(
        /<li id="source-([^"]+)"><p class="reference"><span class="list-number">\[(\d+)\]<\/span>/g,
      ),
    ];
    expect(listed).toHaveLength(Object.keys(BUNDLED_DATASET.sources).length);
    expect(listed.map((m) => Number(m[2]))).toEqual(listed.map((_, i) => i + 1));
    const numberOf = new Map(listed.map((m) => [m[1], m[2]]));
    const cited = [
      ...html.matchAll(/<a href="#source-([^"]+)" title="[^"]*">\[(\d+)(?:, .*?)?\]<\/a>/g),
    ];
    expect(cited.length).toBeGreaterThan(40);
    for (const m of cited) expect(m[2]).toBe(numberOf.get(m[1]!));
  });

  it("numbers the sources in the order the page first cites them", () => {
    const cited = [
      ...html.matchAll(/<a href="#source-[^"]+" title="[^"]*">\[(\d+)(?:, .*?)?\]<\/a>/g),
    ].map((m) => Number(m[1]));
    const firsts = [...new Set(cited)];
    expect(firsts).toEqual(firsts.map((_, i) => i + 1));
  });

  it("keeps each source's number when the values are filtered", () => {
    const numbers = (page: string) =>
      new Map(
        [
          ...page.matchAll(
            /<li id="source-([^"]+)"><p class="reference"><span class="list-number">\[(\d+)/g,
          ),
        ].map((m) => [m[1], m[2]]),
      );
    expect(numbers(render("/data-sources?basis=estimate"))).toEqual(numbers(html));
  });

  it("opens every link out to a source in a new tab", () => {
    const out = [...html.matchAll(/<a href="(https?:[^"]+)"([^>]*)>/g)];
    expect(out.length).toBeGreaterThan(0);
    for (const [, , attributes] of out)
      expect(attributes).toContain('target="_blank" rel="noopener noreferrer"');
  });

  it("writes money with the symbol first, and other units after the number", () => {
    const solarPrice = html.slice(html.indexOf('id="value-costs.solar.pricePounds"'));
    expect(solarPrice).toMatch(/<span class="value">£7,600<\/span>/);
    expect(html).not.toMatch(/<span class="unit"> £<\/span>/);
    expect(html).toMatch(
      /<span class="value">2,500<span class="unit"> <abbr[^>]*>kWh<\/abbr><\/span><\/span>/,
    );
  });

  it("writes years without a thousands separator", () => {
    for (const [key, year] of [
      ["gridPathways.firstYear", 2024],
      ["site.year", 2025],
    ] as const) {
      const row = html.slice(html.indexOf(`id="${keyAnchor(key)}"`));
      expect(row.slice(0, row.indexOf("</tr>"))).toContain(`<span class="value">${year}</span>`);
    }
  });

  it("cites a source where the note marks it", () => {
    expect(html).toMatch(
      /4\.5 <abbr[^>]*>kWp<\/abbr>, costs <a href="#source-est-solar"[^>]*>\[\d+\]<\/a>\./,
    );
    expect(html).not.toMatch(/\{[a-z0-9-]+\}/);
  });

  it("cites sources a note does not mark after it", () => {
    const [group] = BUNDLED_DATASET.groups;
    const page = render("/data-sources", {
      ...BUNDLED_DATASET,
      groups: [
        { ...group!, note: "All measured.", sources: [{ source: "ena-g98", locator: "p. 2" }] },
        ...BUNDLED_DATASET.groups.slice(1),
      ],
    });
    expect(page).toMatch(/All measured\. <a href="#source-ena-g98"[^>]*>\[\d+\]<\/a>/);
  });

  it("cites a source by its number alone", () => {
    const marks = [...html.matchAll(/<a href="#source-[^"]+" title="[^"]*">(\[.*?\])<\/a>/g)];
    expect(marks.length).toBeGreaterThan(40);
    for (const [, inside] of marks) expect(inside).toMatch(/^\[\d+\]$/);
  });

  it("gives the place cited in the reference, or after each use where they differ", () => {
    const reference = (key: string) => {
      const from = html.slice(html.indexOf(`id="source-${key}"`));
      return from.slice(0, from.indexOf("</li>"));
    };
    expect(reference("ofgem-tdcv")).toContain(", Table 1, p. 7. Accessed: ");
    expect(reference("ofgem-tdcv")).not.toContain("(Table 1, p. 7)");
    expect(reference("mitsubishi-ecodan-cylinder")).toMatch(
      /<\/a> \(p\. 25\), <a [^>]*>[^<]*<\/a> \(p\. 26\)/,
    );
  });

  it("sets the 2 of CO2 as a subscript wherever it is written", () => {
    // The page's words: the text between its tags, with each subscript 2 read as ₂.
    const text = [...html.replaceAll("CO<sub>2</sub>", "CO₂").matchAll(/>([^<]+)</g)]
      .map(([, words]) => words)
      .join("");
    expect(html).toContain("CO<sub>2</sub></abbr> Intensity of Generation");
    expect(text).toContain("CO₂");
    expect(text).not.toMatch(/CO2/);
  });

  it("opens the dataset's JSON in a new tab", () => {
    expect(html).toMatch(
      new RegExp(
        `<a href="/data/v${BUNDLED_DATASET.release.version}\\.json" target="_blank" rel="noopener noreferrer">`,
      ),
    );
  });

  it("offers only the bases the release has values of", () => {
    expect(html).toContain("Placeholder (");
    expect(html).not.toContain("Estimate");
  });

  it("shows only the values of the basis in the address", () => {
    const placeholders = render("/data-sources?basis=placeholder");
    const rows = (page: string) => (page.match(/<tr id="value-/g) ?? []).length;
    expect(rows(placeholders)).toBe(
      BUNDLED_DATASET.groups
        .flatMap((g) => Object.values(g.values))
        .filter((v) => v.basis === "placeholder").length,
    );
    expect(rows(render("/data-sources?basis=nonsense"))).toBe(rows(html));
  });
});
