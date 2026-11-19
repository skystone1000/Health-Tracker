import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { applyFilters, type FilterCriteria } from "../filters";
import { DIET_TYPES, FOOD_CATEGORIES, FOOD_REGIONS, MEAL_TYPES, type FoodItem } from "../schema";
import { writeVectors } from "./write";

const SPEC = 1;
const FOODS_FILE = "foods.default.json";
const FOODS_REF = { $seed: FOODS_FILE };
const foods: FoodItem[] = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/data", FOODS_FILE), "utf-8"),
);

type Case = { name: string; input: unknown; expected: unknown };

describe("filters golden vectors", () => {
  it("applyFilters", () => {
    const cases: Case[] = [];
    const add = (name: string, criteria: FilterCriteria) =>
      cases.push({
        name,
        input: { foods: FOODS_REF, criteria },
        expected: applyFilters(foods, criteria).map((f) => f.id),
      });

    for (const dietType of DIET_TYPES) add(`diet ${dietType}`, { dietType });

    // Exclusions match id, name, alias, allergen and category; blanks never match.
    const EXCLUSIONS: [string, string[]][] = [
      ["id", ["poha"]],
      ["name", ["Paneer"]],
      ["alias", ["kaddu"]],
      ["allergen", ["peanut"]],
      ["category", ["dairy"]],
      ["several", ["egg", "wheat", "  Fish  "]],
      ["blank", ["", "   "]],
      ["none", []],
    ];
    for (const dietType of DIET_TYPES)
      for (const [label, exclusions] of EXCLUSIONS)
        add(`${dietType} exclude ${label}`, { dietType, exclusions });

    // Search: regional alias, name fragment, category text, case and padding, no hit.
    for (const search of ["kaddu", "dal", "Dairy", "  PANEER ", "zzz-nothing", ""])
      add(`search "${search}"`, { dietType: "nonveg", search });

    for (const category of [...FOOD_CATEGORIES, "Homemade"])
      add(`category ${category}`, { dietType: "nonveg", category });
    for (const mealType of MEAL_TYPES) add(`mealType ${mealType}`, { dietType: "nonveg", mealType });
    for (const region of FOOD_REGIONS) add(`region ${region}`, { dietType: "nonveg", region });

    add("combined veg breakfast Maharashtrian minus peanut", {
      dietType: "veg",
      exclusions: ["peanut"],
      mealType: "breakfast",
      region: "Maharashtrian",
    });
    add("combined vegan Grains search rice", {
      dietType: "vegan",
      category: "Grains & Cereals",
      search: "rice",
    });
    add("combined nonveg lunch North Indian exclude milk search a", {
      dietType: "nonveg",
      exclusions: ["milk"],
      mealType: "lunch",
      region: "North Indian",
      search: "a",
    });

    writeVectors("applyFilters", SPEC, cases);
  });
});
