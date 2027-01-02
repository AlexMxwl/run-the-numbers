import { BUNDLED_DEFAULTS } from "@rtn/api";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { InputsPanel } from "#src/inputs/InputsPanel.tsx";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { SECTIONS } from "#src/sources/sections.ts";

it("puts every settings section in a box that starts folded away", () => {
  const html = renderToStaticMarkup(
    <InputsPanel inputs={defaultInputs(BUNDLED_DEFAULTS)} onChange={() => {}} />,
  );
  const folding = html.matchAll(
    /<details><summary><h3 class="settings-heading">([^<]+)<\/h3><\/summary>/g,
  );
  expect([...folding].map((match) => match[1])).toEqual(SECTIONS.map((section) => section.title));
});

it("offers times only on the days the vehicle goes out, and shares the year's driving between them", () => {
  const inputs = defaultInputs(BUNDLED_DEFAULTS);
  // Home on Monday (1); Tuesday (2) ends the next morning.
  const week = inputs.ev.week.map((day, weekday) => ({
    ...day,
    homeAllDay: day.homeAllDay || weekday === 1,
    returnSlot: weekday === 2 ? 12 : day.returnSlot,
  }));
  const html = renderToStaticMarkup(
    <InputsPanel
      inputs={{ ...inputs, ev: { ...inputs.ev, kmPerYear: 14_610, week } }}
      onChange={() => {}}
    />,
  );
  const withTimes = [...html.matchAll(/aria-label="(\w+): leaves"/g)].map((match) => match[1]);
  expect(withTimes).toEqual(["Tuesday", "Wednesday", "Thursday", "Friday"]);
  expect(html.match(/<span class="unit">next day<\/span>/g)).toHaveLength(1);
  // 14,610 km / (4 days × 365.25 / 7).
  expect(html).toContain("Out 4 days a week, driving about 70 km each time.");
});

it("says when a trip is further than the EV can go on its charge", () => {
  const inputs = defaultInputs(BUNDLED_DEFAULTS);
  const html = (kmPerYear: number) =>
    renderToStaticMarkup(
      <InputsPanel inputs={{ ...inputs, ev: { ...inputs.ev, kmPerYear } }} onChange={() => {}} />,
    );
  expect(html(inputs.ev.kmPerYear)).not.toContain("come out too low");
  expect(html(100_000)).toContain("come out too low");
});
