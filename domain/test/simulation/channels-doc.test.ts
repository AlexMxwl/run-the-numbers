import { describe, expect, it } from "vite-plus/test";
import { CHANNELS } from "#src/simulation/engine.ts";
import markdown from "../../../docs/03-modelling-methodology.md?raw";

// The channels table in the modelling methodology chapter must list exactly the
// channels the engine records, so the documentation cannot drift from the code.
function documentedChannels(): string[] {
  const start = markdown.indexOf("**Table 5 - Data Outputs");
  expect(start).toBeGreaterThanOrEqual(0);
  const rows = markdown.slice(start).split("\n").slice(2);
  const channels: string[] = [];
  for (const row of rows) {
    if (!row.startsWith("|")) break;
    const name = /^\|[^|]*\| `(\w+)` \|/.exec(row)?.[1];
    if (name) channels.push(name);
  }
  return channels;
}

describe("channels table in docs/03-modelling-methodology.md", () => {
  it("lists every channel the engine records, and no others", () => {
    const documented = documentedChannels();
    expect([...documented].sort()).toEqual([...CHANNELS].sort());
    expect(new Set(documented).size).toBe(documented.length);
  });
});
