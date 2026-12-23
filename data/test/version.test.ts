import { describe, expect, it } from "vite-plus/test";
import { bumpLevel, bumpVersion, compareVersions, higherLevel, isVersion } from "#src/version.ts";

describe("versions", () => {
  it("are three whole numbers with dots between", () => {
    expect(isVersion("1.0.0")).toBe(true);
    expect(isVersion("12.3.40")).toBe(true);
    for (const x of [1, "1", "1.0", "1.0.0.0", "01.0.0", "1.0.x", "v1.0.0"])
      expect(isVersion(x)).toBe(false);
  });

  it("go up a major step for a breaking change, the rest back to 0", () => {
    expect(bumpVersion("1.4.2", "major")).toBe("2.0.0");
  });

  it("go up a minor step for an addition or a change of data, the patch back to 0", () => {
    expect(bumpVersion("1.4.2", "minor")).toBe("1.5.0");
  });

  it("go up a patch for a change of words", () => {
    expect(bumpVersion("1.4.2", "patch")).toBe("1.4.3");
  });

  it("are ordered by number, not as text", () => {
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersions("2.0.0", "10.0.0")).toBeLessThan(0);
    expect(compareVersions("1.2.3", "1.2.3")).toBe(0);
  });

  it("go up a minor step, not to 1.0.0, for a breaking change before 1.0.0", () => {
    expect(bumpVersion("0.3.1", bumpLevel("0.3.1", "major"))).toBe("0.4.0");
    expect(bumpLevel("0.3.1", "minor")).toBe("minor");
    expect(bumpLevel("0.3.1", "patch")).toBe("patch");
    expect(bumpLevel("1.2.0", "major")).toBe("major");
  });

  it("take the higher of two levels", () => {
    expect(higherLevel("patch", "minor")).toBe("minor");
    expect(higherLevel("major", "minor")).toBe("major");
  });
});
