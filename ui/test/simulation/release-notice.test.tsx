import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { ReleaseNotice } from "#src/simulation/ReleaseNotice.tsx";

const FILLED = [{ key: "cooking.today", group: "Cooking", label: "Today's cooker" }];

const render = (release: Partial<Parameters<typeof ReleaseNotice>[0]["release"]> = {}) =>
  renderToStaticMarkup(
    <ReleaseNotice
      release={{
        current: "0.6.0",
        asked: "0.6.0",
        version: "0.6.0",
        status: "ready",
        filled: [],
        ...release,
      }}
    />,
  );

describe("ReleaseNotice", () => {
  it("says nothing on the current release", () => {
    expect(render()).toBe('<div class="release-notice"><p role="status"></p></div>');
  });

  it("says which release is in use and what it lacks", () => {
    const html = render({ asked: "0.5.0", version: "0.5.0", filled: FILLED });
    expect(html).toContain("The simulation uses dataset release 0.5.0, not the current 0.6.0.");
    expect(html).toContain("<li>Cooking: Today&#x27;s cooker</li>");
  });

  it("leaves out the list when the release lacks nothing", () => {
    expect(render({ asked: "0.5.0", version: "0.5.0" })).not.toContain("<details>");
  });

  it("says when a release could not be loaded, and which is still in use", () => {
    expect(render({ asked: "0.5.0", status: "failed" })).toContain(
      "Dataset release 0.5.0 could not be loaded. The simulation still uses release 0.6.0.",
    );
  });
});
