import { describe, expect, it } from "vite-plus/test";
import { noteParts, sourcesInNote } from "#src/notes.ts";

describe("noteParts", () => {
  it("splits a note where it marks a source", () => {
    expect(noteParts("About £7,600 {est-solar}, rounded.")).toEqual([
      { text: "About £7,600 " },
      { source: "est-solar" },
      { text: ", rounded." },
    ]);
  });

  it("splits a note where it links to a value or group", () => {
    expect(noteParts("Less the [reserve](battery.reserveFraction) {sunsave}")).toEqual([
      { text: "Less the " },
      { link: "reserve", key: "battery.reserveFraction" },
      { text: " " },
      { source: "sunsave" },
    ]);
  });

  it("reads a long run of brackets that link nowhere without slowing down", () => {
    const text = "[".repeat(100_000);
    const start = Date.now();
    expect(noteParts(text)).toEqual([{ text }]);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it("leaves a note that marks none whole", () => {
    expect(noteParts("A judgement.")).toEqual([{ text: "A judgement." }]);
  });
});

describe("sourcesInNote", () => {
  it("lists each source once, in the order the note first marks them", () => {
    expect(sourcesInNote("One {b}, two {a} and three {b}.")).toEqual(["b", "a"]);
  });
});
