import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import {
  balanceDay,
  emptyHistory,
  generateDayPlan,
  startDay,
  type UsageHistory,
} from "../day-planner";
import { dailyQuotas } from "../food-groups";
import { macroTargets } from "../nutrition-engine";
import { autoGeneratePlan } from "../planner";
import { mulberry32 } from "../random";
import type { FoodItem, Plan, UserProfile } from "../schema";
import {
  generateWeekPlan,
  plannablePool,
  regenerateDayInWeek,
  scoreWeek,
  type WeekPlan,
  type WeekPlanOptions,
  type WeekTargets,
} from "../week-planner";
import { writeVectors } from "./write";

const SPEC = 1;
const FOODS_FILE = "foods.default.json";
const FOODS_REF = { $seed: FOODS_FILE };
const foods: FoodItem[] = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/data", FOODS_FILE), "utf-8"),
);
const byId = new Map(foods.map((f) => [f.id, f]));

type Case = { name: string; input: unknown; expected: unknown };

const profile = (over: Partial<UserProfile>): UserProfile => ({
  id: "local",
  name: "Vec",
  age: 32,
  sex: "female",
  heightCm: 160,
  weightKg: 58,
  activityLevel: "moderate",
  workType: "desk",
  goal: "maintain",
  dietType: "veg",
  exclusions: [],
  plannerMode: "mealBuilder",
  ...over,
});

/** The five planner profiles, each with its calorie target; protein comes from the engine's macro split. */
const PROFILES: [string, UserProfile, number][] = [
  ["veg-female-1600", profile({ dietType: "veg", sex: "female" }), 1600],
  ["nonveg-male-2600", profile({ dietType: "nonveg", sex: "male", heightCm: 178, weightKg: 78 }), 2600],
  ["vegan-female-1900", profile({ dietType: "vegan", sex: "female", weightKg: 62 }), 1900],
  ["veg-male-excl", profile({ dietType: "veg", sex: "male", weightKg: 72, exclusions: ["peanut", "Dairy"] }), 2200],
  ["nonveg-female-lose", profile({ dietType: "nonveg", sex: "female", goal: "lose", weightKg: 70 }), 1500],
];

const targetsFor = (p: UserProfile, calories: number): WeekTargets => ({
  calories,
  protein: macroTargets(calories, p).protein_g,
});

const SEEDS = Array.from({ length: 20 }, (_, i) => (i * 2654435761 + 12345) % 4294967296);
const START_DATES = ["2026-03-09", "2026-12-28", "2024-02-26"];

/** Usage history as JSON: maps/sets as [key, value] entries in insertion order. */
const historyJson = (h: UsageHistory) => ({
  dayIndex: h.dayIndex,
  lastUsedDay: [...h.lastUsedDay.entries()],
  useCount: [...h.useCount.entries()],
  usedToday: [...h.usedToday],
  gramsToday: [...h.gramsToday.entries()],
});

const weekCases: { name: string; profile: UserProfile; targets: WeekTargets; options: WeekPlanOptions; week: WeekPlan }[] = [];

describe("planner golden vectors", () => {
  it("generateWeekPlan", () => {
    const cases: Case[] = [];
    const add = (name: string, p: UserProfile, targets: WeekTargets, options: WeekPlanOptions) => {
      const week = generateWeekPlan(p, targets, foods, options);
      weekCases.push({ name, profile: p, targets, options, week });
      cases.push({ name, input: { foods: FOODS_REF, profile: p, targets, options }, expected: week });
    };

    PROFILES.forEach(([label, p, kcal], pi) => {
      const targets = targetsFor(p, kcal);
      SEEDS.forEach((seed, si) => {
        const startDate = START_DATES[(pi + si) % START_DATES.length];
        add(`${label} seed${si}`, p, targets, { seed, startDate });
        // Two days locked from an existing week built from another seed.
        const existing = generateWeekPlan(p, targets, foods, { seed: seed + 1000, startDate }).days;
        const lockedDates = [existing[1].date, existing[4].date];
        add(`${label} seed${si} locked`, p, targets, { seed, startDate, lockedDates, existing });
      });
    });

    // The repair pass (balanceDay) has to work hard: extreme calorie and protein targets.
    PROFILES.forEach(([label, p], pi) => {
      add(`${label} low-1200-repair`, p, { calories: 1200, protein: 110 }, { seed: SEEDS[pi], startDate: START_DATES[0] });
      add(`${label} high-3800-repair`, p, { calories: 3800, protein: 60 }, { seed: SEEDS[pi + 5], startDate: START_DATES[1] });
    });

    // Option edges: short week, single and many candidates, a locked date outside the week.
    const [, p0, k0] = PROFILES[0];
    add("days3 candidates1", p0, targetsFor(p0, k0), { seed: 7, startDate: START_DATES[0], days: 3, candidates: 1 });
    add("days1 candidates5", p0, targetsFor(p0, k0), { seed: 8, startDate: START_DATES[0], days: 1, candidates: 5 });
    add("days0 clamps to 1", p0, targetsFor(p0, k0), { seed: 9, startDate: START_DATES[0], days: 0, candidates: 0 });
    add("locked date not in existing", p0, targetsFor(p0, k0), {
      seed: 10,
      startDate: START_DATES[0],
      lockedDates: ["2026-03-10"],
      existing: [],
    });

    writeVectors("generateWeekPlan", SPEC, cases);
  });

  it("regenerateDayInWeek", () => {
    const cases: Case[] = [];
    for (let i = 0; i < 9; i++) {
      const wc = weekCases[i * 11];
      const date = wc.week.days[i % wc.week.days.length].date;
      const seed = 424242 + i * 31;
      cases.push({
        name: `${wc.name} regen ${date}`,
        input: { foods: FOODS_REF, profile: wc.profile, targets: wc.targets, week: wc.week, date, seed },
        expected: regenerateDayInWeek(wc.profile, wc.targets, foods, wc.week, date, seed),
      });
    }
    const wc = weekCases[0];
    cases.push({
      name: "date outside the week",
      input: { foods: FOODS_REF, profile: wc.profile, targets: wc.targets, week: wc.week, date: "1999-01-01", seed: 5 },
      expected: regenerateDayInWeek(wc.profile, wc.targets, foods, wc.week, "1999-01-01", 5),
    });
    writeVectors("regenerateDayInWeek", SPEC, cases);
  });

  it("scoreWeek", () => {
    const cases: Case[] = weekCases.map((wc) => ({
      name: wc.name,
      input: { foods: FOODS_REF, week: wc.week, targets: wc.targets },
      expected: scoreWeek(wc.week, byId, wc.targets),
    }));
    const empty: WeekPlan = { startDate: "2026-03-09", days: [], seed: 1 };
    cases.push({
      name: "empty week, zero targets",
      input: { foods: FOODS_REF, week: empty, targets: { calories: 0, protein: 0 } },
      expected: scoreWeek(empty, byId, { calories: 0, protein: 0 }),
    });
    writeVectors("scoreWeek", SPEC, cases);
  });

  it("generateDayPlan", () => {
    const cases: Case[] = [];
    for (let i = 0; i < 10; i++) {
      const [label, p, kcal] = PROFILES[i % PROFILES.length];
      const targets = targetsFor(p, kcal);
      const pool = plannablePool(p, foods);
      const quotas = dailyQuotas(targets.calories, p.dietType);
      const rng = mulberry32(SEEDS[i]);
      // Run `i % 4` earlier days on the same history so the variety memory is non-empty.
      const history = emptyHistory();
      const priorDays = i % 4;
      for (let d = 0; d < priorDays; d++) {
        startDay(history, d);
        generateDayPlan({
          date: `2026-03-0${d + 1}`, profile: p, targetCalories: targets.calories,
          targetProtein: targets.protein, foods: pool, quotas, history, rng,
        });
      }
      startDay(history, priorDays);
      const before = historyJson(history);
      const date = `2026-03-0${priorDays + 1}`;
      // The rng has been advanced by the prior days; the vector replays them from `seed` + `priorDays`.
      const plan = generateDayPlan({
        date, profile: p, targetCalories: targets.calories, targetProtein: targets.protein,
        foods: pool, quotas, history, rng,
      });
      cases.push({
        name: `${label} prior${priorDays}`,
        input: { foods: FOODS_REF, profile: p, targets, seed: SEEDS[i], priorDays, historyBefore: before },
        expected: { plan, historyAfter: historyJson(history) },
      });
    }
    writeVectors("generateDayPlan", SPEC, cases);
  });

  it("balanceDay", () => {
    const cases: Case[] = [];
    const add = (name: string, plan: Plan, targetCalories: number, targetProtein: number) =>
      cases.push({
        name,
        input: { foods: FOODS_REF, plan, targetCalories, targetProtein },
        expected: balanceDay(plan, byId, targetCalories, targetProtein),
      });
    PROFILES.forEach(([label, p, kcal]) => {
      const raw = autoGeneratePlan(p, kcal, foods, { date: "2026-03-09" });
      add(`${label} auto plan`, raw, kcal, macroTargets(kcal, p).protein_g);
    });
    const [, p0, k0] = PROFILES[0];
    const raw = autoGeneratePlan(p0, k0, foods, { date: "2026-03-09" });
    add("way under calories", raw, 4000, 150);
    add("way over calories", raw, 800, 40);
    add("zero target calories", raw, 0, 60);
    add("zero target protein", raw, 1600, 0);
    const odd: Plan = {
      id: "plan-2026-03-09",
      date: "2026-03-09",
      meals: [
        { name: "Lunch", items: [{ foodId: "no-such-food", quantity: 100 }, ...raw.meals[1].items] },
        { name: "Empty", items: [] },
      ],
    };
    add("unknown food and empty meal", odd, 1600, 70);
    writeVectors("balanceDay", SPEC, cases);
  });

  it("autoGeneratePlan", () => {
    const cases: Case[] = PROFILES.map(([label, p, kcal]) => ({
      name: label,
      input: { foods: FOODS_REF, profile: p, targetCalories: kcal, date: "2026-03-09" },
      expected: autoGeneratePlan(p, kcal, foods, { date: "2026-03-09" }),
    }));
    const [, p0, k0] = PROFILES[0];
    const mealNames = ["Breakfast", "Lunch", "Supper"];
    cases.push({
      name: "custom meal names",
      input: { foods: FOODS_REF, profile: p0, targetCalories: k0, date: "2026-03-10", mealNames },
      expected: autoGeneratePlan(p0, k0, foods, { date: "2026-03-10", mealNames }),
    });
    const nothing = profile({ dietType: "vegan", exclusions: ["a", "e", "i", "o", "u"] });
    cases.push({
      name: "everything excluded",
      input: { foods: FOODS_REF, profile: nothing, targetCalories: 2000, date: "2026-03-11" },
      expected: autoGeneratePlan(nothing, 2000, foods, { date: "2026-03-11" }),
    });
    writeVectors("autoGeneratePlan", SPEC, cases);
  });
});
