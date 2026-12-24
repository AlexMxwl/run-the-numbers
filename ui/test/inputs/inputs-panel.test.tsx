import { BUNDLED_DEFAULTS } from "@rtn/api";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { InputsPanel } from "#src/inputs/InputsPanel.tsx";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { SECTIONS } from "#src/sources/sections.ts";

it("puts every settings section in a box that folds away and starts open", () => {
  const html = renderToStaticMarkup(
    <InputsPanel inputs={defaultInputs(BUNDLED_DEFAULTS)} onChange={() => {}} />,
  );
  const folding = html.matchAll(
    /<details open=""><summary><h3 class="settings-heading">([^<]+)<\/h3><\/summary>/g,
  );
  expect([...folding].map((match) => match[1])).toEqual(SECTIONS.map((section) => section.title));
});
