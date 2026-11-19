import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { filterRecipes, recipeNutritionPerServing, recipesForFood, type RecipeFilter } from "../recipes";
import { DIET_TYPES, type FoodItem, type Recipe } from "../schema";
import { writeVectors } from "./write";

const SPEC = 1;
const DATA = resolve(__dirname, "../../../public/data");
const FOODS_FILE = "foods.default.json";
const RECIPES_FILE = "recipes.default.json";
const FOODS_REF = { $seed: FOODS_FILE };
const RECIPES_REF = { $seed: RECIPES_FILE };
const foods: FoodItem[] = JSON.parse(readFileSync(resolve(DATA, FOODS_FILE), "utf-8"));
const recipes: Recipe[] = JSON.parse(readFileSync(resolve(DATA, RECIPES_FILE), "utf-8"));
const byId = new Map(foods.map((f) => [f.id, f]));

type Case = { name: string; input: unknown; expected: unknown };

describe("recipes golden vectors", () => {
  it("recipeNutritionPerServing", () => {
    const cases: Case[] = [];
    // Every seed recipe as shipped.
    for (const recipe of recipes)
      cases.push({
        name: `seed ${recipe.id}`,
        input: { foods: FOODS_REF, recipe },
        expected: recipeNutritionPerServing(recipe, byId),
      });
    // One recipe at servings 0 (treated as 1) through 6, and with a missing ingredient.
    const base = recipes.find((r) => r.ingredients.length > 2) ?? recipes[0];
    for (const servings of [0, 1, 2, 3, 4, 5, 6]) {
      const recipe = { ...base, servings };
      cases.push({
        name: `${base.id} servings ${servings}`,
        input: { foods: FOODS_REF, recipe },
        expected: recipeNutritionPerServing(recipe, byId),
      });
    }
    const missing = { ...base, ingredients: [...base.ingredients, { foodId: "no-such-food", quantity: 250 }] };
    cases.push({
      name: `${base.id} missing ingredient`,
      input: { foods: FOODS_REF, recipe: missing },
      expected: recipeNutritionPerServing(missing, byId),
    });
    writeVectors("recipeNutritionPerServing", SPEC, cases);
  });

  it("recipesForFood", () => {
    const foodIds = [...new Set(recipes.flatMap((r) => [...r.baseFoodIds, ...r.ingredients.map((i) => i.foodId)]))]
      .sort()
      .filter((_, i) => i % 5 === 0);
    const cases: Case[] = [...foodIds, "no-such-food"].map((foodId) => ({
      name: foodId,
      input: { recipes: RECIPES_REF, foodId },
      expected: recipesForFood(recipes, foodId).map((r) => r.id),
    }));
    writeVectors("recipesForFood", SPEC, cases);
  });

  it("filterRecipes", () => {
    const cases: Case[] = [];
    const add = (name: string, criteria: RecipeFilter) =>
      cases.push({
        name,
        input: { recipes: RECIPES_REF, foods: FOODS_REF, criteria },
        expected: filterRecipes(recipes, byId, criteria).map((r) => r.id),
      });
    for (const dietType of DIET_TYPES) {
      add(`${dietType}`, { dietType });
      add(`${dietType} foodId`, { dietType, foodId: recipes[0].baseFoodIds[0] ?? recipes[0].ingredients[0].foodId });
      add(`${dietType} foodId ingredient`, { dietType, foodId: recipes[3].ingredients[recipes[3].ingredients.length - 1].foodId });
      add(`${dietType} exclude ingredient`, { dietType, exclusions: ["dairy", "peanut"] });
      add(`${dietType} exclude by recipe name`, { dietType, exclusions: [recipes[1].name.split(" ")[0]] });
      add(`${dietType} blank exclusion`, { dietType, exclusions: ["  "] });
      add(`${dietType} search`, { dietType, search: "  Dal " });
      add(`${dietType} search cuisine`, { dietType, search: recipes[0].cuisine.toLowerCase() });
    }
    add("combined", { dietType: "veg", exclusions: ["egg"], search: "a", foodId: recipes[2].ingredients[0].foodId });
    writeVectors("filterRecipes", SPEC, cases);
  });
});
