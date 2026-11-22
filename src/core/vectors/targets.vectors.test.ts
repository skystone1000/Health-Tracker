import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { computeTargets, macroTargets, microTargets, type MacroSplit } from "../nutrition-engine";
import type { ActivityLevel, RdaTable, UserProfile } from "../schema";
import { writeVectors } from "./write";

const SPEC = 1;
const RDA_FILE = "rda.icmr-nin-2020.json";
const RDA_REF = { $seed: RDA_FILE };
const rda: RdaTable = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/data", RDA_FILE), "utf-8"),
);

type Case = { name: string; input: Record<string, unknown>; expected: unknown };

const SEXES = ["male", "female"] as const;
const ACTIVITIES: ActivityLevel[] = ["sedentary", "light", "moderate", "active", "veryActive"];
const GOALS = ["lose", "maintain", "gain"] as const;
const WORK_TYPES = ["desk", "onFeet", "physicalLabor", "athlete"] as const;
// 2/120 are the schema limits; 17/18, 50/51 are bracket edges for female and
// male-adolescent; 51 starts the female 51+ bracket.
const AGES = [2, 17, 18, 30, 50, 51, 70, 120];
const WEIGHTS = [35, 56, 120];

const profile = (over: Partial<UserProfile>): UserProfile => ({
  id: "local",
  name: "Vec",
  age: 30,
  sex: "male",
  heightCm: 170,
  weightKg: 70,
  activityLevel: "moderate",
  workType: "desk",
  goal: "maintain",
  dietType: "veg",
  exclusions: [],
  plannerMode: "mealBuilder",
  ...over,
});

const SPLITS: MacroSplit[] = [
  { proteinPct: 20, fatPct: 35, carbsPct: 45 },
  { proteinPct: 30, fatPct: 25, carbsPct: 45 },
  { proteinPct: 10, fatPct: 60, carbsPct: 30 },
  { proteinPct: 25, fatPct: 0, carbsPct: 75 },
  { proteinPct: 40, fatPct: 30, carbsPct: 30 },
  // Fat and carbs both 0: the fat share is 0/0, so fat and carbs grams are NaN (written as null).
  { proteinPct: 100, fatPct: 0, carbsPct: 0 },
];

describe("targets golden vectors", () => {
  it("computeTargets", () => {
    const cases: Case[] = [];
    let n = 0;
    for (const sex of SEXES)
      for (const activityLevel of ACTIVITIES)
        for (const goal of GOALS)
            for (const age of AGES)
              for (const weightKg of WEIGHTS) {
                // Rotate work type deterministically so every value is exercised.
                const workType = WORK_TYPES[n % WORK_TYPES.length];
                const heightCm = sex === "male" ? 150 + (n % 7) * 5 : 145 + (n % 7) * 5;
                n++;
                const p = profile({ sex, activityLevel, goal, age, weightKg, heightCm, workType });
                cases.push({
                  name: `${sex} ${activityLevel} ${goal} age${age} ${weightKg}kg ${workType}`,
                  input: { profile: p, rda: RDA_REF },
                  expected: computeTargets(p, rda),
                });
              }

    // Every work type against every activity level / goal (protein floor branches).
    for (const workType of WORK_TYPES)
      for (const activityLevel of ACTIVITIES)
        for (const goal of GOALS) {
          const p = profile({ workType, activityLevel, goal, weightKg: 95, age: 40 });
          cases.push({
            name: `workType ${workType} ${activityLevel} ${goal}`,
            input: { profile: p, rda: RDA_REF },
            expected: computeTargets(p, rda),
          });
        }

    // Bracket boundaries (male 13/18/19/59/60, female 18/19/50/51) and below-table ages.
    for (const sex of SEXES)
      for (const age of [2, 12, 13, 18, 19, 50, 51, 59, 60, 120]) {
        const p = profile({ sex, age, activityLevel: "light", goal: "lose" });
        cases.push({
          name: `bracket ${sex} age${age}`,
          input: { profile: p, rda: RDA_REF },
          expected: computeTargets(p, rda),
        });
      }

    // Explicit macro splits.
    for (const split of SPLITS)
      for (const [sex, weightKg, goal] of [
        ["male", 60, "maintain"],
        ["female", 110, "gain"],
        ["male", 120, "lose"],
      ] as const) {
        const p = profile({ sex, weightKg, goal, activityLevel: "active" });
        cases.push({
          name: `split ${split.proteinPct}/${split.fatPct}/${split.carbsPct} ${sex} ${weightKg}kg ${goal}`,
          input: { profile: p, rda: RDA_REF, split },
          expected: computeTargets(p, rda, split),
        });
      }

    writeVectors("computeTargets", SPEC, cases);
  });

  it("macroTargets", () => {
    const cases: Case[] = [];
    const profiles: [string, UserProfile][] = [
      ["desk 70", profile({})],
      ["athlete 80", profile({ workType: "athlete", weightKg: 80 })],
      ["veryActive 65", profile({ activityLevel: "veryActive", weightKg: 65 })],
      ["gain 90", profile({ goal: "gain", weightKg: 90 })],
      ["active 55", profile({ activityLevel: "active", weightKg: 55, sex: "female" })],
      ["heavy 150", profile({ weightKg: 150 })],
    ];
    // Low calories force the per-kg protein floor and the `remaining` clamp to 0.
    for (const calories of [0, 300, 800, 1200, 1500, 1800, 2000, 2500, 3200, 4500])
      for (const [label, p] of profiles) {
        cases.push({
          name: `default ${calories} ${label}`,
          input: { calories, profile: p },
          expected: macroTargets(calories, p),
        });
        for (const split of SPLITS) {
          cases.push({
            name: `split ${split.proteinPct}/${split.fatPct}/${split.carbsPct} ${calories} ${label}`,
            input: { calories, profile: p, split },
            expected: macroTargets(calories, p, split),
          });
        }
      }
    writeVectors("macroTargets", SPEC, cases);
  });

  it("microTargets", () => {
    const cases: Case[] = [];
    for (const sex of SEXES)
      for (const age of [2, 12, 13, 17, 18, 19, 30, 50, 51, 59, 60, 70, 120]) {
        const p = profile({ sex, age });
        cases.push({
          name: `icmr ${sex} age${age}`,
          input: { profile: p, rda: RDA_REF },
          expected: microTargets(p, rda),
        });
      }

    // Inline tables: partial values (fallback), explicit 0 (kept, not a fallback),
    // unknown keys (ignored), overlapping brackets (first match wins), no match.
    const partial: RdaTable = {
      source: "vector",
      brackets: [
        { sex: "male", minAge: 2, maxAge: 18, values: { vit_c_mg: 45, iron_mg: 0, calcium_mg: 1300, not_a_nutrient: 9 } as RdaTable["brackets"][number]["values"] },
        { sex: "male", minAge: 10, maxAge: 120, values: { vit_c_mg: 99, zinc_mg: 7 } },
        { sex: "female", minAge: 19, maxAge: 120, values: {} },
      ],
    };
    const tables: [string, RdaTable][] = [
      ["partial", partial],
      ["empty", { source: "vector", brackets: [] }],
    ];
    for (const [label, table] of tables)
      for (const [sex, age] of [
        ["male", 5],
        ["male", 18],
        ["male", 19],
        ["female", 30],
        ["female", 10],
      ] as const) {
        const p = profile({ sex, age });
        cases.push({
          name: `${label} ${sex} age${age}`,
          input: { profile: p, rda: table },
          expected: microTargets(p, table),
        });
      }
    writeVectors("microTargets", SPEC, cases);
  });
});
