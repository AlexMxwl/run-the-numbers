import type { Version } from "@rtn/data";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { ReleasePicker } from "#src/sources/ReleasePicker.tsx";

const render = (props: Partial<Parameters<typeof ReleasePicker>[0]> = {}) =>
  renderToStaticMarkup(
    <ReleasePicker
      current="0.10.0"
      simulated="0.10.0"
      asked="0.10.0"
      shown="0.10.0"
      status="ready"
      published={["0.10.0", "0.9.0", "0.2.0"]}
      onChange={() => {}}
      {...props}
    />,
  );
const options = (html: string) =>
  [...html.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
const status = (html: string) => /<p role="status">([^<]*)<\/p>/.exec(html)?.[1];

describe("ReleasePicker", () => {
  it("lists every release once, newest first, and says which is current", () => {
    const published: Version[] = ["0.2.0", "0.10.0", "0.9.0"];
    expect(options(render({ published }))).toEqual(["0.10.0 (current)", "0.9.0", "0.2.0"]);
  });

  it("lists the current and chosen releases before the published ones are known", () => {
    expect(options(render({ published: [], asked: "0.2.0" }))).toEqual([
      "0.10.0 (current)",
      "0.2.0",
    ]);
  });

  it("says when the release shown is not the one the simulation uses", () => {
    expect(status(render())).toBe("");
    expect(status(render({ asked: "0.2.0", shown: "0.2.0" }))).toBe(
      "You are looking at release 0.2.0. The simulation uses release 0.10.0.",
    );
  });

  it("goes by the release the simulation uses, not the current one", () => {
    expect(status(render({ simulated: "0.2.0" }))).toBe(
      "You are looking at release 0.10.0. The simulation uses release 0.2.0.",
    );
    expect(status(render({ simulated: "0.2.0", asked: "0.2.0", shown: "0.2.0" }))).toBe("");
  });

  it("says when a release is loading or could not be loaded", () => {
    expect(status(render({ asked: "0.2.0", status: "loading" }))).toBe(
      "Loading release 0.2.0\u2026",
    );
    expect(status(render({ asked: "0.2.0", status: "failed" }))).toBe(
      "Release 0.2.0 could not be loaded. This is release 0.10.0.",
    );
  });
});
