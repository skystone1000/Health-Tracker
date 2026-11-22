/**
 * Backup fixtures for the Android port: real web backup files the Kotlin `BackupCodec` must import.
 *
 * Each fixture is written to `spec/vectors/backup/<name>.json` exactly as the web would save it. Files
 * the web accepts also get `<name>.expected.json`: `BackupSchema.parse(file)`, i.e. the file with every
 * Zod default applied and unknown keys stripped, which is what Android must decode it to.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BackupSchema } from "../backup";
import type { ActivityLogEntry } from "../activity/schema";
import { generateRoutine } from "../exercise/routine-engine";
import type { Exercise } from "../exercise/schema";
import type { FitnessProfile } from "../fitness";
import type { Medicine, MedicineStockEntry } from "../medicine/schema";
import type { FoodItem, Recipe } from "../schema";
import { generateSequence } from "../yoga/sequence-engine";
import type { Asana } from "../yoga/schema";
import { VECTORS_DIR, isWriteMode } from "./write";

const DATA = resolve(__dirname, "../../../public/data");
const OUT = resolve(VECTORS_DIR, "backup");
const seed = <T>(file: string): T[] => JSON.parse(readFileSync(resolve(DATA, file), "utf-8"));

const foods = seed<FoodItem>("foods.default.json");
const recipes = seed<Recipe>("recipes.default.json");
const exercises = seed<Exercise>("exercises.default.json");
const asanas = seed<Asana>("asanas.default.json");
const medicines = seed<Medicine>("medicines.default.json");

const fitness: FitnessProfile = {
  experience: "beginner",
  daysPerWeek: 3,
  equipment: ["bodyweight", "dumbbell"],
  goal: "general",
  splitPreference: "fullBody",
  limitations: ["knee"],
  yogaGoal: "flexibility",
  yogaLevel: "beginner",
};

const food0 = foods[0];
const recipe0 = recipes[0];
const exercise0 = exercises[0];
const asana0 = asanas[0];
const medicine0 = medicines[0];

const activityLog: ActivityLogEntry[] = [
  { id: "act-1", date: "2026-03-02", kind: "exercise", refId: "routine-x", label: "Day A", durationMin: 8, estimatedKcal: 41.3, note: "3/9 sets" },
  { id: "act-2", date: "2026-03-03", kind: "yoga", refId: "seq-y", label: "Morning flow", durationMin: 20, estimatedKcal: 55 },
];

const stock: MedicineStockEntry[] = [
  { medicineId: medicine0.id, owned: true, quantity: 2, unit: "strips", expiryDate: "2026-12-31", notes: "Top shelf" },
  { medicineId: "custom-med", owned: true, quantity: 0, unit: "ml" },
];

/** Every slice populated, written the way `exportBackup` writes it (defaults already applied). */
const webFull = {
  version: 1,
  exportedAt: "2026-03-04T09:15:00.000Z",
  profile: {
    id: "local", name: "Asha", age: 34, sex: "female", heightCm: 162, weightKg: 58.5,
    activityLevel: "moderate", workType: "desk", goal: "maintain", dietType: "veg",
    exclusions: ["peanut"], plannerMode: "mealBuilder",
  },
  customFoods: [{ ...food0, id: `${food0.id}-2`, name: `${food0.name} (home)` }],
  foodOverrides: { [food0.id]: { ...food0, nutrients: { ...food0.nutrients, energy_kcal: food0.nutrients.energy_kcal + 10 } } },
  customRecipes: [{ ...recipe0, id: `${recipe0.id}-2`, name: `${recipe0.name} (mine)` }],
  plans: [
    {
      id: "plan-2026-03-02",
      date: "2026-03-02",
      meals: [
        { name: "Breakfast", items: [{ foodId: food0.id, quantity: 1.5 }] },
        { name: "Lunch", items: [] },
      ],
    },
    { id: "plan-2026-03-03", date: "2026-03-03", meals: [] },
  ],
  fitness,
  customExercises: [{ ...exercise0, id: `${exercise0.id}-2`, name: `${exercise0.name} (custom)` }],
  exerciseOverrides: { [exercise0.id]: { ...exercise0, metValue: exercise0.metValue + 0.5 } },
  customAsanas: [{ ...asana0, id: `${asana0.id}-2`, englishName: `${asana0.englishName} (custom)` }],
  asanaOverrides: { [asana0.id]: { ...asana0, defaultHoldSec: 45 } },
  workoutRoutines: [generateRoutine(fitness, exercises)],
  yogaSequences: [generateSequence(fitness, asanas)],
  activityLog,
  customMedicines: [{ ...medicine0, id: "custom-med", name: "Custom balm" }],
  medicineOverrides: { [medicine0.id]: { ...medicine0, notes: "Edited note" } },
  medicineStock: stock,
};

/** A backup from before movement and medicine existed: only the nutrition slices, sparse objects. */
const webV1NutritionOnly = {
  version: 1,
  exportedAt: "2025-11-20T18:00:00.000Z",
  profile: { age: 40, sex: "male", heightCm: 175, weightKg: 80, activityLevel: "light" },
  customFoods: [],
  foodOverrides: {},
  customRecipes: [],
  plans: [{ id: "plan-2025-11-20", date: "2025-11-20", meals: [{ name: "Dinner" }] }],
};

/** Keys a future web build might add, at the top level and inside items: Zod strips them. */
const webUnknownKeys = {
  ...webV1NutritionOnly,
  exportedAt: "2026-01-05T07:30:00.000Z",
  theme: "dark",
  futureSlice: [{ a: 1 }],
  profile: { ...webV1NutritionOnly.profile, avatarColor: "teal" },
  medicineStock: [{ medicineId: medicine0.id, quantity: 1, reminder: { at: "08:00" } }],
};

/** What the web accepts but Android's editors never write: a negative nutrient, a blank name, a free-text expiry. */
const webLooseValues = {
  ...webV1NutritionOnly,
  exportedAt: "2026-02-10T12:00:00.000Z",
  customFoods: [
    {
      ...food0,
      id: "home-jaggery",
      name: "Home jaggery",
      nutrients: { ...food0.nutrients, macros: { ...food0.nutrients.macros, sugar_g: -2 } },
    },
  ],
  customRecipes: [{ ...recipe0, id: "untitled-recipe", name: "" }],
  medicineStock: [{ medicineId: medicine0.id, owned: true, quantity: 1, unit: "strips", expiryDate: "soon" }],
};

const webVersion2 = { ...webFull, version: 2, exportedAt: "2027-01-01T00:00:00.000Z" };

const webInvalidProfile = {
  ...webV1NutritionOnly,
  exportedAt: "2026-02-01T10:00:00.000Z",
  profile: { ...webV1NutritionOnly.profile, age: 1 },
};

const FIXTURES: [string, unknown][] = [
  ["web-full", webFull],
  ["web-v1-nutrition-only", webV1NutritionOnly],
  ["web-unknown-keys", webUnknownKeys],
  ["web-loose-values", webLooseValues],
  ["web-version-2", webVersion2],
  ["web-invalid-profile", webInvalidProfile],
];

function writeOrCheck(name: string, data: unknown): void {
  const path = resolve(OUT, `${name}.json`);
  const text = JSON.stringify(data, null, 2) + "\n";
  if (isWriteMode()) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(path, text);
    return;
  }
  if (!existsSync(path) || readFileSync(path, "utf-8") !== text) {
    throw new Error(`spec/vectors/backup/${name}.json is stale — run \`npm run vectors\` and commit it.`);
  }
}

describe("backup fixtures", () => {
  it("web-full populates every slice", () => {
    for (const key of Object.keys(BackupSchema.shape)) {
      const v = (webFull as Record<string, unknown>)[key];
      const empty = v == null || (Array.isArray(v) ? v.length === 0 : typeof v === "object" && Object.keys(v as object).length === 0);
      expect(empty, key).toBe(false);
    }
  });

  it("the web accepts or rejects each fixture as Android must", () => {
    expect(BackupSchema.safeParse(webFull).error?.issues ?? []).toEqual([]);
    expect(BackupSchema.safeParse(webV1NutritionOnly).success).toBe(true);
    expect(BackupSchema.safeParse(webUnknownKeys).success).toBe(true);
    expect(BackupSchema.safeParse(webLooseValues).error?.issues ?? []).toEqual([]);
    expect(BackupSchema.safeParse(webVersion2).success).toBe(false);
    const invalid = BackupSchema.safeParse(webInvalidProfile);
    expect(invalid.success).toBe(false);
    expect(invalid.error?.issues.map((i) => i.path.join("."))).toEqual(["profile.age"]);
  });

  it("writes the fixtures and their parsed forms", () => {
    for (const [name, data] of FIXTURES) {
      writeOrCheck(name, data);
      const parsed = BackupSchema.safeParse(data);
      if (parsed.success) writeOrCheck(`${name}.expected`, parsed.data);
    }
  });
});
