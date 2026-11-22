import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { metCalories } from "../activity/calories";
import { DIFFICULTIES, type ActivityLogEntry } from "../activity/schema";
import { entriesForDate, summarizeActivity } from "../activity/summary";
import { applyExerciseFilters, type ExerciseFilter } from "../exercise/filters";
import { generateRoutine } from "../exercise/routine-engine";
import { BODY_REGIONS, EQUIPMENT, MUSCLE_GROUPS, SPLIT_TYPES, type Equipment, type Exercise } from "../exercise/schema";
import { dayEstimatedKcal, dayVolume } from "../exercise/volume";
import { FITNESS_GOALS, YOGA_GOALS, type FitnessProfile } from "../fitness";
import { suggestCounters } from "../yoga/counterpose";
import { sequenceEstimatedKcal, sequenceTotals } from "../yoga/duration";
import { applyAsanaFilters, type AsanaFilter } from "../yoga/filters";
import { ASANA_FAMILIES, YOGA_FOCI, YOGA_STYLES, type Asana } from "../yoga/schema";
import { generateSequence } from "../yoga/sequence-engine";
import { writeVectors } from "./write";

const SPEC = 1;
const DATA = resolve(__dirname, "../../../public/data");
const EXERCISES_FILE = "exercises.default.json";
const ASANAS_FILE = "asanas.default.json";
const EXERCISES_REF = { $seed: EXERCISES_FILE };
const ASANAS_REF = { $seed: ASANAS_FILE };
const exercises: Exercise[] = JSON.parse(readFileSync(resolve(DATA, EXERCISES_FILE), "utf-8"));
const asanas: Asana[] = JSON.parse(readFileSync(resolve(DATA, ASANAS_FILE), "utf-8"));
const exercisesById = new Map(exercises.map((e) => [e.id, e]));

type Case = { name: string; input: unknown; expected: unknown };

const baseFitness: FitnessProfile = {
  experience: "intermediate",
  daysPerWeek: 3,
  equipment: ["bodyweight"],
  goal: "general",
  splitPreference: "fullBody",
  limitations: [],
  yogaGoal: "flexibility",
  yogaLevel: "beginner",
};

const EQUIPMENT_SETS: Equipment[][] = [["bodyweight"], ["bodyweight", "dumbbell"], [...EQUIPMENT]];
const LIMITATIONS: string[][] = [[], ["lower back"], ["knee", "shoulder"]];

function entry(id: string, date: string, durationMin: number, estimatedKcal: number): ActivityLogEntry {
  return { id, date, kind: "exercise", refId: "pushup", label: "Push-up", durationMin, estimatedKcal };
}

describe("movement golden vectors", () => {
  it("metCalories", () => {
    const cases: Case[] = [];
    for (const met of [0, -1, 1, 2.5, 3.3, 8, 12.3])
      for (const kg of [0, 35, 60.5, 120])
        for (const minutes of [0, 1, 7.5, 30, 45, 90])
          cases.push({ name: `met ${met} kg ${kg} min ${minutes}`, input: { met, kg, minutes }, expected: metCalories(met, kg, minutes) });
    writeVectors("metCalories", SPEC, cases);
  });

  it("summarizeForDate", () => {
    const entries = [
      entry("a", "2026-03-03", 30, 210.4),
      entry("b", "2026-03-04", 12.5, 80.25),
      entry("c", "2026-03-04", 0.4, 3.3),
      entry("d", "2026-03-05", 45, 300),
      entry("e", "2026-12-31", 20, 99.5),
      entry("f", "2027-01-01", 20, 99.5),
    ];
    const cases: Case[] = ["2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06", "2026-12-31", "2027-01-01"].map((date) => ({
      name: date,
      input: { entries, date },
      expected: summarizeActivity(entriesForDate(entries, date)),
    }));
    cases.push({ name: "empty log", input: { entries: [], date: "2026-03-04" }, expected: summarizeActivity([]) });
    writeVectors("summarizeForDate", SPEC, cases);
  });

  it("applyExerciseFilters", () => {
    const filters: [string, ExerciseFilter][] = [
      ["none", {}],
      ...MUSCLE_GROUPS.map((m): [string, ExerciseFilter] => [`muscle ${m}`, { muscle: m }]),
      ...BODY_REGIONS.map((r): [string, ExerciseFilter] => [`region ${r}`, { region: r }]),
      ...EQUIPMENT.map((e): [string, ExerciseFilter] => [`equipment ${e}`, { equipment: e }]),
      ...DIFFICULTIES.map((d): [string, ExerciseFilter] => [`difficulty ${d}`, { difficulty: d }]),
      ...["squat", "  PUSH ", "chest", "xyz", ""].map((s): [string, ExerciseFilter] => [`search "${s}"`, { search: s }]),
      ["chest + dumbbell + beginner", { muscle: "chest", equipment: "dumbbell", difficulty: "beginner" }],
    ];
    const cases: Case[] = filters.map(([name, filter]) => ({
      name,
      input: { exercises: EXERCISES_REF, filter },
      expected: applyExerciseFilters(exercises, filter).map((e) => e.id),
    }));
    writeVectors("applyExerciseFilters", SPEC, cases);
  });

  it("generateRoutine", () => {
    const cases: Case[] = [];
    for (const split of SPLIT_TYPES)
      for (let days = 1; days <= 7; days++)
        EQUIPMENT_SETS.forEach((equipment, ei) =>
          LIMITATIONS.forEach((limitations, li) => {
            for (const goal of FITNESS_GOALS) {
              const fitness: FitnessProfile = { ...baseFitness, splitPreference: split, daysPerWeek: days, equipment, limitations, goal };
              cases.push({
                name: `${split} ${days}d eq${ei} lim${li} ${goal}`,
                input: { fitness, exercises: EXERCISES_REF },
                expected: generateRoutine(fitness, exercises),
              });
            }
          }),
        );
    writeVectors("generateRoutine", SPEC, cases);
  });

  it("generateRoutine by experience", () => {
    // generateRoutine's difficulty cap (withinDifficulty) at beginner and advanced; the main file fixes intermediate.
    const cases: Case[] = [];
    for (const experience of ["beginner", "advanced"] as const)
      for (const split of SPLIT_TYPES)
        for (const days of [2, 3, 5])
          [LIMITATIONS[0], LIMITATIONS[2]].forEach((limitations, li) => {
            for (const goal of FITNESS_GOALS) {
              const fitness: FitnessProfile = { ...baseFitness, experience, splitPreference: split, daysPerWeek: days, equipment: [...EQUIPMENT], limitations, goal };
              cases.push({
                name: `${experience} ${split} ${days}d lim${li} ${goal}`,
                input: { fitness, exercises: EXERCISES_REF },
                expected: generateRoutine(fitness, exercises),
              });
            }
          });
    writeVectors("generateRoutineByExperience", SPEC, cases);
  });

  it("dayVolume and dayEstimatedKcal", () => {
    const volume: Case[] = [];
    const kcal: Case[] = [];
    for (const split of SPLIT_TYPES)
      for (const goal of FITNESS_GOALS) {
        const routine = generateRoutine({ ...baseFitness, splitPreference: split, daysPerWeek: 3, goal, equipment: [...EQUIPMENT] }, exercises);
        routine.days.forEach((day, i) => {
          volume.push({ name: `${split} ${goal} day ${i + 1}`, input: { day }, expected: dayVolume(day) });
          for (const kg of [35, 72.5, 120])
            kcal.push({ name: `${split} ${goal} day ${i + 1} ${kg} kg`, input: { day, exercises: EXERCISES_REF, kg }, expected: dayEstimatedKcal(day, exercisesById, kg) });
        });
      }
    const missing = { label: "Day 1 · Custom", region: "upper" as const, items: [{ exerciseId: "no-such-exercise", sets: [{ reps: 10 }] }, { exerciseId: exercises[0].id, sets: [{}, { reps: 8 }] }] };
    volume.push({ name: "missing exercise and set without reps", input: { day: missing }, expected: dayVolume(missing) });
    kcal.push({ name: "missing exercise", input: { day: missing, exercises: EXERCISES_REF, kg: 70 }, expected: dayEstimatedKcal(missing, exercisesById, 70) });
    writeVectors("dayVolume", SPEC, volume);
    writeVectors("dayEstimatedKcal", SPEC, kcal);
  });

  it("applyAsanaFilters", () => {
    const tags = [...new Set(asanas.flatMap((a) => a.tags))].sort();
    const filters: [string, AsanaFilter][] = [
      ["none", {}],
      ...ASANA_FAMILIES.map((f): [string, AsanaFilter] => [`family ${f}`, { family: f }]),
      ...YOGA_FOCI.map((f): [string, AsanaFilter] => [`focus ${f}`, { focus: f }]),
      ...YOGA_STYLES.map((s): [string, AsanaFilter] => [`style ${s}`, { style: s }]),
      ...DIFFICULTIES.map((d): [string, AsanaFilter] => [`difficulty ${d}`, { difficulty: d }]),
      ...tags.map((t): [string, AsanaFilter] => [`tag ${t}`, { tag: t }]),
      ...["asana", " Dog ", "trikon", "xyz"].map((s): [string, AsanaFilter] => [`search "${s}"`, { search: s }]),
    ];
    const cases: Case[] = filters.map(([name, filter]) => ({
      name,
      input: { asanas: ASANAS_REF, filter },
      expected: applyAsanaFilters(asanas, filter).map((a) => a.id),
    }));
    writeVectors("applyAsanaFilters", SPEC, cases);
  });

  it("suggestCounters", () => {
    const cases: Case[] = [];
    for (const family of ASANA_FAMILIES) {
      const pose = asanas.find((a) => a.family === family);
      if (!pose) continue;
      for (const limit of [1, 3, 10])
        cases.push({ name: `${family} ${pose.id} limit ${limit}`, input: { poseId: pose.id, asanas: ASANAS_REF, limit }, expected: suggestCounters(pose, asanas, limit).map((a) => a.id) });
    }
    writeVectors("suggestCounters", SPEC, cases);
  });

  it("generateSequence and sequenceTotals", () => {
    const seqCases: Case[] = [];
    const totals: Case[] = [];
    for (const yogaGoal of YOGA_GOALS)
      for (const yogaLevel of DIFFICULTIES)
        for (const style of [undefined, ...YOGA_STYLES])
          for (const limitations of [[], ["knee"]]) {
            const fitness: FitnessProfile = { ...baseFitness, yogaGoal, yogaLevel, limitations };
            const seq = generateSequence(fitness, asanas, style);
            const name = `${yogaGoal} ${yogaLevel} ${style ?? "no style"}${limitations.length ? " knee" : ""}`;
            seqCases.push({ name, input: { fitness, asanas: ASANAS_REF, style: style ?? null }, expected: seq });
            if (!limitations.length) totals.push({ name, input: { sequence: seq }, expected: sequenceTotals(seq) });
          }
    writeVectors("generateSequence", SPEC, seqCases);
    writeVectors("sequenceTotals", SPEC, totals);
  });

  it("sequenceEstimatedKcal", () => {
    // Its own loop and its own rounding (one decimal), so it gets its own vectors rather than riding on metCalories.
    const asanasById = new Map(asanas.map((a) => [a.id, a]));
    const cases: Case[] = [];
    for (const yogaGoal of YOGA_GOALS)
      for (const yogaLevel of DIFFICULTIES)
        for (const style of [undefined, ...YOGA_STYLES]) {
          const seq = generateSequence({ ...baseFitness, yogaGoal, yogaLevel }, asanas, style);
          for (const weightKg of [48.5, 72]) {
            cases.push({
              name: `${yogaGoal} ${yogaLevel} ${style ?? "no style"} ${weightKg}kg`,
              input: { sequence: seq, asanas: ASANAS_REF, weightKg },
              expected: sequenceEstimatedKcal(seq, asanasById, weightKg),
            });
          }
        }
    // A pose whose asana is gone counts nothing; no weight burns nothing.
    const one = generateSequence(baseFitness, asanas);
    const withGap = { ...one, poses: [...one.poses, { asanaId: "no-such-asana", holdSec: 60 }] };
    cases.push({ name: "missing asana", input: { sequence: withGap, asanas: ASANAS_REF, weightKg: 60 }, expected: sequenceEstimatedKcal(withGap, asanasById, 60) });
    cases.push({ name: "zero weight", input: { sequence: one, asanas: ASANAS_REF, weightKg: 0 }, expected: sequenceEstimatedKcal(one, asanasById, 0) });
    writeVectors("sequenceEstimatedKcal", SPEC, cases);
  });
});
