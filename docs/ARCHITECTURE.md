# Architecture — Nourish

High-level design of the app. Read this first for the _why_ and the shape of the
system; read [CODEBASE.md](CODEBASE.md) for the file-by-file map and
[FEATURES.md](FEATURES.md) for what each feature does.

## One-paragraph summary

Nourish is an **offline-first single-page app**. A pure, framework-agnostic
**nutrition core** (`src/core/`, no React, no DOM) does all the math — targets,
filters, totals, planning, recipe nutrition. A thin React UI (`src/features/`)
renders it. State lives in a single **Zustand store** persisted to
`localStorage`; reference data (foods, recipes, RDA) is **baked JSON** fetched at
startup. There is **no backend** and **no runtime third-party API calls**.

## Layered design

```
┌──────────────────────── React UI (src/features/, src/components/) ─────────┐
│  onboarding · dashboard · planner · foods · recipes · exercise · yoga · data│
│  Reads/writes the store; renders pure-core outputs. No business logic here.│
└───────────────┬────────────────────────────────────────────────────────────┘
                │ selectors + actions
┌───────────────▼──────────────── Zustand store (src/store/) ────────────────┐
│  reference data (defaultFoods/Recipes/Exercises/Asanas, rda) — not persisted│
│  user data (profile, custom*/overrides, plans, fitness, routines,           │
│  sequences, activityLog) → localStorage; export/import as a Zod Backup      │
└───────────────┬────────────────────────────────────────────────────────────┘
                │ calls pure functions
┌───────────────▼──────────────── Pure core (src/core/) ─────────────────────┐
│  nutrition: schema · nutrition-engine · planner · filters · totals · recipes│
│  movement:  activity/ (shared MET engine) · exercise/ · yoga/ · fitness     │
│  Pure, deterministic, unit-tested. No React, no DOM, no fetch.              │
└───────────────┬────────────────────────────────────────────────────────────┘
                │ reads
┌───────────────▼──────────────── Seed data (public/data/) ──────────────────┐
│  foods · recipes · rda · exercises · asanas (default JSON)                   │
└──────────────────────────────────────────────────────────────────────────┘
```

**Rule of thumb:** business logic and math go in `src/core/` (and get a test);
the React layer only orchestrates and displays. If you're tempted to compute
nutrition inside a component, add a function to `core/` instead.

## Key decisions & rationale

- **DOM-free `core/`** — so the same engine can power a future **React Native
  (Expo) mobile app**. Keep `core/` free of React/`window`/`fetch`.
- **Baked JSON, no runtime APIs** — nutrient data is curated at build time and
  shipped as JSON. The app works fully offline; no API keys to leak.
- **Single source of truth for filters** — `core/filters.ts` `applyFilters`/
  `dietAllows` are used by the food list, the planner's auto-generate, _and_
  recipe filtering. Diet/exclusion rules can never diverge.
- **One totals engine** — meals, plans and recipe-per-serving nutrition all go
  through `core/totals.ts` (`nutrientsForQuantity` + `sumVectors`). No duplicated
  summation math.
- **Zod everywhere at the boundary** — schemas validate seed JSON on load, food/
  recipe edits before save, and imported backups. The TS types are inferred from
  the same schemas (`z.infer`), so there is one definition per concept.
- **Exercise and Yoga are two bounded domains** (`core/exercise/`, `core/yoga/`)
  that never import each other. They share exactly one thing: the MET-based
  calorie engine in `core/activity/` (`metCalories` — one source of truth for
  "calories burned"). Difficulty and the activity-log shape also live there.
  New muscle groups, equipment and asana families are added as **data** (a key
  list), not code branches (open/closed).
- **Movement prefs are decoupled from the diet profile** — `FitnessProfile`
  (`core/fitness.ts`) is a separate persisted field, so the nutrition engine
  stays unaware of exercise/yoga concepts.
- **Counter-poses are id references, not object graphs** — an asana's
  `counterAsanaIds` link to other asanas exactly like recipe→food ids, with a
  referential-integrity test in `core/yoga/data.test.ts`. Counter logic lives in
  `core/yoga/counterpose.ts`; the sequence engine uses it to insert gentle
  counters after backbends.
- **Yoga theory is structured, cited data** — `core/yoga/{theory,styles}.ts`
  hold the Learn-page curriculum and traditions as typed, content-integrity-
  tested data (not hardcoded JSX). Patanjali's eight limbs are reference content,
  kept distinct from the Ashtanga *Vinyasa* style.
- **Calories burned are informational in v1** — shown beside intake; nutrition
  targets are unchanged. The dashboard depends only on one narrow aggregation
  (`summarizeForDate` over `activityLog`), so "eat-back calories" can later be
  switched on in one place.
- **One backup aggregator** — `core/backup.ts` `BackupSchema` composes the
  persisted slices of every domain (nutrition + movement). It lives apart from
  `schema.ts` to avoid a cycle (domain schemas import `schema.ts` for `Evidence`).
- **Food taxonomy is strict on seed data, permissive on user data.**
  `FOOD_CATEGORIES` is a real enum, but `FoodItemSchema.category` stays
  `z.string()`: a hard enum would make a user's persisted custom food fail to
  parse and lose their whole `localStorage` blob. The enum is enforced only by
  `core/data.test.ts`, against the default seed file.
- **Facets are data, not code branches.** `mealTypes`, `region`, `prep` and
  `itemType` are optional enum-backed fields; `core/grouping.ts` groups by any of
  them from a single table. Adding a facet value is a one-line schema edit —
  filters, grouping and the UI follow automatically.
- **Cooking inputs are excluded from auto-generate.** `NON_PLANNABLE_CATEGORIES`
  (Fats & Oils, Spices & Condiments) is filtered out of the planner's buckets:
  oil and sugar are energy- and carb-dense by mass, so the carb bucket would
  otherwise serve turmeric as a meal. They stay fully usable in recipes.
- **A dish is both a food and a recipe.** The food carries a measured panel (one
  tap to log); the recipe carries ingredients and method. They share an `id`, and
  the recipe's `yieldGrams` (cooked weight) makes them comparable — `data.test.ts`
  fails the build if the two disagree by more than 25 %.
- **Citations must resolve to the item.** Evidence and reference URLs point at a
  record or an item-specific search, never a bare homepage; the evidence
  threshold is tied to the claim (`verified` ≥3, `needsReview` ≥2) so weakly
  sourced items ship badged rather than with invented citations.
- **The planner is four layers, not three.** `targetsOnly` → `mealBuilder` →
  `autoGenerate` (one day) → `weekly` (seven days). Layer 4 reuses Layer 3.5
  (`day-planner.ts`) once per day, threading a shared usage history; nothing is
  duplicated.
- **A week is seven dated `Plan`s, not a new entity.** No new persisted slice, so
  the five-place wiring rule is untouched, and each generated day appears on the
  dashboard under its own date automatically.
- **Randomness is seeded and lives in `core/random.ts`.** `core/` must stay
  deterministic and testable, so the seed is an argument: same seed ⇒ same week;
  the UI passes a fresh seed per click, which is what makes "regenerate" dynamic.
  Three candidates are generated per press and `scoreWeek` keeps the best, so
  variation never costs quality.
- **Food-group balance comes from ICMR-NIN "My Plate for the Day" (2024)**,
  scaled linearly to the user's calorie target (`core/food-groups.ts`). The app
  already uses ICMR-NIN RDAs, so the nutrient targets and the plate advice come
  from one authority. Vegan/omnivore adaptations are ours and are labelled as
  such in the code.
- **Repeat caps are per plate group, not global.** Staples (cereals, dairy) may
  recur daily because that is what a dietician expects; vegetables, dals and
  sweets rotate. A global "no repeats" rule would be nutritionally wrong.
- **Dates are local, never UTC.** `core/date.ts` builds `YYYY-MM-DD` from local
  calendar parts: `toISOString()` files anything before 05:30 IST under the
  previous day, which would put a plan on the wrong date.
- **Medicine is a fourth bounded domain** (`core/medicine/`) — a reference
  library (allopathy/homeopathy/biochemic) plus a personal stock/expiry layer.
  It imports no other domain and is deliberately informational: no dosing/
  recommender/interaction logic, and no effect on nutrition targets or the
  activity log. Categories are **system-scoped data** (a Zod refinement), added
  as key lists, not code branches.

- **Golden vectors for the Android port** — the Kotlin client re-implements
  `core/` rather than running it, so parity is enforced by data: Vitest tests
  export input/expected cases to `spec/vectors/<fn>.json` (with the git sha
  and sha256 of any seed files used). `npm run vectors` writes them; plain
  `npm test` *checks* them and fails when core logic changed without
  regenerated vectors. The Android repo syncs `spec/` and replays every case.

## Data flow examples

- **Onboarding → targets:** form → `UserProfileSchema` validate → store
  `profile` → `useTargets()` calls `computeTargets(profile, rda)` → dashboard/
  planner render rings + `NutrientTable`.
- **Auto-generate plan:** `autoGeneratePlan(profile, calories, foods)` (filters
  internally) → `Plan` → `planTotals` vs targets → UI.
- **Add recipe to plan:** `addRecipeToPlan(recipe, meal)` scales ingredients to
  one serving and appends to today's `Plan` in the store.
- **Generate a week:** `computeTargets` → `{calories, protein}` →
  `generateWeekPlan(profile, targets, foods, {seed, startDate, lockedDates})` →
  best of 3 candidates by `scoreWeek` → 7 `Plan`s → `savePlans` → `plans[]` →
  each day renders on the dashboard for its own date.
- **Generate a workout:** `FitnessProfile` → `generateRoutine(fitness, exercises)`
  (filters by equipment/difficulty/limitations internally) → `WorkoutRoutine` →
  `saveRoutine`. Logging a day → `dayEstimatedKcal` (via `metCalories`) →
  `activityLog` → dashboard `Activity today` card.
- **Generate a yoga flow:** `FitnessProfile` → `generateSequence(fitness, asanas)`
  (level + contraindication filtered, safely ordered) → `Sequence`; logging →
  `sequenceEstimatedKcal` → `activityLog`.

## Tech stack

React 18 · Vite · TypeScript (strict) · Tailwind (shadcn-style hand-built
primitives in `src/components/ui.tsx`) · Zustand · Zod · Recharts · Vitest.

## Testing strategy

The core is covered by Vitest unit tests (`src/core/*.test.ts`) including a
**data-integrity test** (`data.test.ts`) that validates the seed JSON against the
schemas, enforces the ≥3-evidence rule for foods, and checks every recipe
references a real food id. Run `npm test`. UI is verified manually / via the
preview browser tooling.

## Constraints to preserve

1. Don't import React/DOM/`fetch` into `src/core/`.
2. Any new persisted state must be wired in **five** places: the store state +
   `partialize`, `core/backup.ts` `BackupSchema`, `exportBackup`, `importBackup`,
   and `resetUserData`. (Currently: profile, custom foods/overrides, recipes,
   plans, fitness, custom exercises/overrides, custom asanas/overrides, workout
   routines, yoga sequences, activityLog, custom medicines/overrides, medicine
   stock.)
3. New nutrients must be added to `NUTRIENT_KEYS`/`NUTRIENT_META` and the grouped
   schemas — they then flow through totals, targets and the editor automatically.
   New food categories/facet values go in the enums in `core/schema.ts` and flow
   through `core/grouping.ts`, `core/filters.ts` and the Food database UI.
4. Keep the exercise and yoga domains independent of each other; put anything
   they both need in `core/activity/` (the shared movement primitive).
