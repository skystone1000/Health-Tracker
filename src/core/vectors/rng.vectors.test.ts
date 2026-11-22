import { describe, it } from "vitest";
import { hashSeed, mulberry32, pickWeighted, shuffle } from "../random";
import { writeVectors } from "./write";

const SPEC = 1;

describe("rng golden vectors", () => {
  it("mulberry32", () => {
    const seeds = [0, 1, 42, 4294967295, 2147483647, 2147483648, hashSeed("2026-11-02"), hashSeed("")];
    writeVectors(
      "mulberry32",
      SPEC,
      seeds.map((seed) => {
        const rng = mulberry32(seed);
        // rng() * 2**32 is exact: it recovers the raw uint32.
        const expected = Array.from({ length: 1000 }, () => rng() * 2 ** 32);
        return { name: `seed ${seed}`, input: { seed }, expected };
      }),
    );
  });

  it("hashSeed", () => {
    const strings = ["", "a", "2026-11-02", "plan-2026-11-02", "पोहा", "kaddu🎃"];
    writeVectors(
      "hashSeed",
      SPEC,
      strings.map((s) => ({ name: JSON.stringify(s), input: { text: s }, expected: hashSeed(s) })),
    );
  });

  const seeds = [1, 42, 99];

  it("shuffle", () => {
    const cases = [];
    for (const seed of seeds) {
      for (const n of [0, 1, 10]) {
        const items = Array.from({ length: n }, (_, i) => i * 3 + 1);
        cases.push({
          name: `seed ${seed} n ${n}`,
          input: { seed, items },
          expected: shuffle(items, mulberry32(seed)),
        });
      }
    }
    writeVectors("shuffle", SPEC, cases);
  });

  it("pickWeighted", () => {
    // Weights are JSON numbers; null stands for NaN and "Infinity" for Infinity (JSON has neither).
    const pools: { name: string; items: { id: string; w: number | null | "Infinity" }[] }[] = [
      { name: "empty", items: [] },
      { name: "single", items: [{ id: "a", w: 2 }] },
      {
        name: "ten",
        items: Array.from({ length: 10 }, (_, i) => ({ id: `i${i}`, w: i + 1 })),
      },
      {
        name: "zero-negative-nan",
        items: [
          { id: "zero", w: 0 },
          { id: "neg", w: -5 },
          { id: "nan", w: null },
          { id: "ok1", w: 3 },
          { id: "ok2", w: 1.5 },
        ],
      },
      {
        // An infinite weight is unusable like NaN: it would swallow every roll.
        name: "infinite",
        items: [
          { id: "inf", w: "Infinity" },
          { id: "ok1", w: 2 },
          { id: "ok2", w: 1 },
        ],
      },
      {
        name: "all-unusable",
        items: [
          { id: "zero", w: 0 },
          { id: "neg", w: -1 },
          { id: "nan", w: null },
        ],
      },
    ];
    const cases = [];
    for (const seed of seeds) {
      for (const pool of pools) {
        const rng = mulberry32(seed);
        const expected = Array.from(
          { length: 8 },
          () => pickWeighted(pool.items, (it) => (it.w === null ? NaN : it.w === "Infinity" ? Infinity : it.w), rng)?.id ?? null,
        );
        cases.push({
          name: `seed ${seed} ${pool.name}`,
          input: { seed, items: pool.items, draws: 8 },
          expected,
        });
      }
    }
    writeVectors("pickWeighted", SPEC, cases);
  });
});
