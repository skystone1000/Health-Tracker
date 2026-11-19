import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import {
  clampPortion,
  dailyQuotas,
  isPlannable,
  plateGroup,
  portionBounds,
  quantityForKcal,
} from "../food-groups";
import { DIET_TYPES, type FoodItem } from "../schema";
import { writeVectors } from "./write";

const SPEC = 1;
const FOODS_FILE = "foods.default.json";
const FOODS_REF = { $seed: FOODS_FILE };
const foods: FoodItem[] = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/data", FOODS_FILE), "utf-8"),
);

/** Every 7th seed food plus one of each item type, inlined per case. */
const SAMPLE = foods.filter((_, i) => i % 7 === 0);

type Case = { name: string; input: unknown; expected: unknown };

describe("food-groups golden vectors", () => {
  it("dailyQuotas", () => {
    const cases: Case[] = [];
    for (const dietType of DIET_TYPES)
      for (const targetCalories of [-100, 0, 1400, 2000, 3200])
        cases.push({
          name: `${dietType} ${targetCalories}`,
          input: { targetCalories, dietType },
          expected: dailyQuotas(targetCalories, dietType),
        });
    writeVectors("dailyQuotas", SPEC, cases);
  });

  it("plateGroup / isPlannable / portionBounds", () => {
    writeVectors("plateGroup", SPEC, [
      {
        name: "every seed food",
        input: { foods: FOODS_REF },
        expected: foods.map((f) => ({
          id: f.id,
          group: plateGroup(f),
          plannable: isPlannable(f),
          bounds: portionBounds(f),
        })),
      },
    ]);
  });

  it("quantityForKcal", () => {
    const cases: Case[] = [];
    for (const food of SAMPLE)
      for (const kcal of [0, 1, 50, 333, 700])
        cases.push({ name: `${food.id} ${kcal}`, input: { food, kcal }, expected: quantityForKcal(food, kcal) });
    writeVectors("quantityForKcal", SPEC, cases);
  });

  it("clampPortion", () => {
    const cases: Case[] = [];
    for (const food of SAMPLE)
      for (const grams of [0, 3, 7.5, 12.5, 52.5, 137.5, 1000])
        cases.push({ name: `${food.id} ${grams}`, input: { food, grams }, expected: clampPortion(food, grams) });
    writeVectors("clampPortion", SPEC, cases);
  });
});
