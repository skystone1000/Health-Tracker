import { describe, expect, it } from "vitest";
import { collectSeedRefs } from "./write";

describe("collectSeedRefs", () => {
  it("finds $seed refs nested in objects and arrays", () => {
    const out = new Set<string>();
    collectSeedRefs({ a: { $seed: "foods.default.json" }, b: [{ c: { $seed: "yoga.json" } }, 1, null] }, out);
    expect([...out].sort()).toEqual(["foods.default.json", "yoga.json"]);
  });

  it("ignores objects with extra keys next to $seed and plain values", () => {
    const out = new Set<string>();
    collectSeedRefs({ x: 1, y: "s", z: [], ref: { $seed: "foods.default.json", note: "not a ref" } }, out);
    collectSeedRefs({ $seed: 42 }, out);
    expect(out.size).toBe(0);
  });
});
