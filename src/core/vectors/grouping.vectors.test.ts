import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { GROUP_KEYS, groupFoods } from "../grouping";
import type { FoodItem } from "../schema";
import { writeVectors } from "./write";

const SPEC = 1;
const FOODS_FILE = "foods.default.json";
const FOODS_REF = { $seed: FOODS_FILE };
const foods: FoodItem[] = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/data", FOODS_FILE), "utf-8"),
);

const zero = {
  energy_kcal: 0,
  macros: { protein_g: 0, carbs_g: 0, fiber_g: 0, fat_g: 0, sugar_g: 0 },
  vitamins: {
    vit_a_ug: 0, vit_c_mg: 0, vit_d_ug: 0, thiamin_b1_mg: 0, riboflavin_b2_mg: 0,
    niacin_b3_mg: 0, folate_b9_ug: 0, vit_b12_ug: 0, vit_e_mg: 0, vit_k_ug: 0,
  },
  minerals: {
    calcium_mg: 0, iron_mg: 0, magnesium_mg: 0, potassium_mg: 0, sodium_mg: 0,
    zinc_mg: 0, phosphorus_mg: 0, selenium_ug: 0,
  },
};

/** A user's food: custom category, no region, prep or meal type (lands in Unclassified). */
const custom = (id: string, category: string): FoodItem =>
  ({
    id,
    name: id,
    aliases: [],
    category,
    dietTypes: ["veg"],
    allergens: [],
    servingUnit: "g",
    referenceQuantity: 100,
    nutrients: zero,
    evidences: [],
    verification: { status: "unverified", confidence: "low" },
    source: "user",
    editable: true,
    mealTypes: [],
    itemType: "dish",
  }) as unknown as FoodItem;

const customs = [custom("my-zeta", "zeta Bakes"), custom("my-alpha", "Andhra snacks"), custom("my-beta", "beta mix")];

type Case = { name: string; input: unknown; expected: unknown };

const shape = (groups: ReturnType<typeof groupFoods>) =>
  groups.map((g) => ({ key: g.key, label: g.label, foods: g.foods.map((f) => f.id) }));

describe("grouping golden vectors", () => {
  it("groupFoods", () => {
    const cases: Case[] = [];
    for (const key of GROUP_KEYS) {
      cases.push({ name: `seed by ${key}`, input: { foods: FOODS_REF, key }, expected: shape(groupFoods(foods, key)) });
      cases.push({
        name: `seed + custom by ${key}`,
        input: { foods: FOODS_REF, extra: customs, key },
        expected: shape(groupFoods([...foods, ...customs], key)),
      });
      cases.push({ name: `empty by ${key}`, input: { foods: [], key }, expected: shape(groupFoods([], key)) });
    }
    writeVectors("groupFoods", SPEC, cases);
  });
});
