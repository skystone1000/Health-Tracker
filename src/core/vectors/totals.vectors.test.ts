import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { NUTRIENT_KEYS, type FoodItem, type NutrientVector, type Plan } from "../schema";
import {
  mealTotals,
  nutrientsForQuantity,
  planTotals,
  progressVsTarget,
  toVector,
  vectorToNutrients,
} from "../totals";
import { writeVectors } from "./write";

const SPEC = 1;
const FOODS_FILE = "foods.default.json";
const FOODS_REF = { $seed: FOODS_FILE };
const foods: FoodItem[] = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/data", FOODS_FILE), "utf-8"),
);
const byId = new Map(foods.map((f) => [f.id, f]));

/** Every 13th seed food: a spread of categories and densities, inlined per case. */
const SAMPLE = foods.filter((_, i) => i % 13 === 0);

type Case = { name: string; input: unknown; expected: unknown };

const plan = (meals: [string, [string, number][]][]): Plan => ({
  id: "plan-2026-03-09",
  date: "2026-03-09",
  meals: meals.map(([name, items]) => ({ name, items: items.map(([foodId, quantity]) => ({ foodId, quantity })) })),
});

const ids = foods.map((f) => f.id);
const PLANS: [string, Plan][] = [
  ["empty", plan([])],
  ["empty meals", plan([["Breakfast", []], ["Lunch", []], ["Dinner", []], ["Snacks", []]])],
  ["one item", plan([["Lunch", [[ids[0], 150]]]])],
  [
    "many items",
    plan([
      ["Breakfast", [[ids[1], 80], [ids[5], 37.5], [ids[9], 200]]],
      ["Lunch", [[ids[20], 175], [ids[33], 12.5], [ids[47], 100]]],
      ["Dinner", [[ids[60], 250], [ids[75], 1], [ids[90], 333]]],
      ["Snacks", [[ids[110], 45], [ids[128], 0]]],
    ]),
  ],
  ["unknown foodId", plan([["Lunch", [["no-such-food", 100], [ids[3], 60]]]])],
  ["same food twice", plan([["Lunch", [[ids[2], 50], [ids[2], 50]]], ["Dinner", [[ids[2], 100]]]])],
];

describe("totals golden vectors", () => {
  it("toVector / vectorToNutrients", () => {
    const cases: Case[] = SAMPLE.map((food) => {
      const v = toVector(food.nutrients);
      return { name: food.id, input: { nutrients: food.nutrients }, expected: { vector: v, nutrients: vectorToNutrients(v) } };
    });
    writeVectors("toVector", SPEC, cases);
  });

  it("nutrientsForQuantity", () => {
    const cases: Case[] = [];
    for (const food of SAMPLE)
      for (const quantity of [0, 1, 37.5, 100, 1000])
        cases.push({ name: `${food.id} ${quantity}`, input: { food, quantity }, expected: nutrientsForQuantity(food, quantity) });
    writeVectors("nutrientsForQuantity", SPEC, cases);
  });

  it("planTotals", () => {
    const cases: Case[] = PLANS.map(([name, p]) => ({
      name,
      input: { foods: FOODS_REF, plan: p },
      expected: { plan: planTotals(p, byId), meals: p.meals.map((m) => mealTotals(m, byId)) },
    }));
    writeVectors("planTotals", SPEC, cases);
  });

  it("progressVsTarget", () => {
    const totals = planTotals(PLANS[3][1], byId);
    // Targets with zeros (pct 0), below totals (remaining 0) and above totals.
    const targets = (scale: number, zeroEvery: number): NutrientVector => {
      const t = {} as NutrientVector;
      NUTRIENT_KEYS.forEach((k, i) => (t[k] = i % zeroEvery === 0 ? 0 : totals[k] * scale + i));
      return t;
    };
    const cases: Case[] = [
      ["under", targets(2, 7)],
      ["over", targets(0.5, 5)],
      ["exact", totals],
    ].map(([name, t]) => ({
      name: name as string,
      input: { totals, targets: t },
      expected: progressVsTarget(totals, t as NutrientVector),
    }));
    const zero = planTotals(PLANS[0][1], byId);
    cases.push({ name: "nothing eaten", input: { totals: zero, targets: totals }, expected: progressVsTarget(zero, totals) });
    writeVectors("progressVsTarget", SPEC, cases);
  });
});
