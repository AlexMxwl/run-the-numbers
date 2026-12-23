import { data } from "@rtn/data";
import { describe, expect, it } from "vite-plus/test";
import "@rtn/domain";
import "#src/index.ts";

describe("the bundled dataset", () => {
  it("has no value that the code does not read", () => {
    // Every default is read when its module loads, so after loading the domain and the
    // generators, a value still unread is one nothing uses.
    expect(data.unread()).toEqual([]);
  });
});
