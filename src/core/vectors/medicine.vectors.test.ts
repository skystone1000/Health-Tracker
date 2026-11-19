import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { applyMedicineFilters, type MedicineFilter } from "../medicine/filters";
import {
  CATEGORIES_BY_SYSTEM,
  MEDICINE_CATEGORIES,
  MEDICINE_SYSTEMS,
  categoriesForSystem,
  type Medicine,
  type MedicineStockEntry,
} from "../medicine/schema";
import { cabinetSummary, expired, expiringSoon, lowStock } from "../medicine/stock";
import { writeVectors } from "./write";

const SPEC = 1;
const DATA = resolve(__dirname, "../../../public/data");
const MEDICINES_FILE = "medicines.default.json";
const MEDICINES_REF = { $seed: MEDICINES_FILE };
const medicines: Medicine[] = JSON.parse(readFileSync(resolve(DATA, MEDICINES_FILE), "utf-8"));

type Case = { name: string; input: unknown; expected: unknown };

function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A cabinet relative to `today`: expiry −1, 0, 1, 30, 31 days and none; quantity 0/1/2; one not owned. */
function cabinet(today: string): MedicineStockEntry[] {
  const e = (id: string, quantity: number, offset: number | null, owned = true): MedicineStockEntry => ({
    medicineId: id,
    owned,
    quantity,
    unit: "strips",
    ...(offset === null ? {} : { expiryDate: addDays(today, offset) }),
  });
  return [
    e("expired-yesterday", 2, -1),
    e("expires-today", 2, 0),
    e("expires-tomorrow", 2, 1),
    e("expires-in-30", 2, 30),
    e("expires-in-31", 2, 31),
    e("no-expiry-q2", 2, null),
    e("no-expiry-q1", 1, null),
    e("no-expiry-q0", 0, null),
    e("expires-in-31-q0", 0, 31),
    e("expired-q0", 0, -40),
    e("not-owned", 0, -1, false),
    e("not-owned-ok", 5, null, false),
  ];
}

const ids = (s: MedicineStockEntry[]) => s.map((e) => e.medicineId);
// Explicit `today`s, two of them at a month end (Jan → Feb, and Feb in a non-leap year), one at a year end.
const TODAYS = ["2026-01-31", "2026-02-28", "2026-06-15", "2026-12-31"];
const OPTS: [string, { soonDays?: number; lowThreshold?: number }][] = [
  ["defaults", {}],
  ["soon 7", { soonDays: 7 }],
  ["soon 0", { soonDays: 0 }],
  ["low 0", { lowThreshold: 0 }],
  ["low 2", { lowThreshold: 2 }],
];

describe("medicine golden vectors", () => {
  it("cabinetSummary", () => {
    const cases: Case[] = [];
    for (const today of TODAYS)
      for (const [label, opts] of OPTS) {
        const s = cabinetSummary(cabinet(today), today, opts);
        cases.push({
          name: `${today} ${label}`,
          input: { stock: cabinet(today), today, soonDays: opts.soonDays ?? null, lowThreshold: opts.lowThreshold ?? null },
          expected: { expired: ids(s.expired), expiringSoon: ids(s.expiringSoon), lowStock: ids(s.lowStock), ok: ids(s.ok) },
        });
      }
    cases.push({ name: "empty cabinet", input: { stock: [], today: "2026-06-15", soonDays: null, lowThreshold: null }, expected: { expired: [], expiringSoon: [], lowStock: [], ok: [] } });
    writeVectors("cabinetSummary", SPEC, cases);
  });

  it("expired, expiringSoon and lowStock", () => {
    const exp: Case[] = [];
    const soon: Case[] = [];
    const low: Case[] = [];
    for (const today of TODAYS) {
      exp.push({ name: today, input: { stock: cabinet(today), today }, expected: ids(expired(cabinet(today), today)) });
      for (const days of [0, 1, 30, 31])
        soon.push({ name: `${today} ${days}d`, input: { stock: cabinet(today), today, days }, expected: ids(expiringSoon(cabinet(today), today, days)) });
    }
    for (const threshold of [0, 1, 2, 5])
      low.push({ name: `threshold ${threshold}`, input: { stock: cabinet("2026-06-15"), threshold }, expected: ids(lowStock(cabinet("2026-06-15"), threshold)) });
    writeVectors("expired", SPEC, exp);
    writeVectors("expiringSoon", SPEC, soon);
    writeVectors("lowStock", SPEC, low);
  });

  it("categoriesForSystem", () => {
    const cases: Case[] = MEDICINE_SYSTEMS.map((system) => ({ name: system, input: { system }, expected: [...categoriesForSystem(system)] }));
    writeVectors("categoriesForSystem", SPEC, cases);
  });

  it("applyMedicineFilters", () => {
    const owned = medicines.slice(0, 3).map((m) => m.id);
    const filters: [string, MedicineFilter, string[]][] = [
      ["none", {}, []],
      ...MEDICINE_SYSTEMS.map((s): [string, MedicineFilter, string[]] => [`system ${s}`, { system: s }, []]),
      ...MEDICINE_CATEGORIES.map((c): [string, MedicineFilter, string[]] => [`category ${c}`, { category: c }, []]),
      ["ownedOnly", { ownedOnly: true }, owned],
      ["ownedOnly, nothing owned", { ownedOnly: true }, []],
      ["owned ids without ownedOnly", {}, owned],
      ...["para", "  CROCIN ", "fever", "xyz", ""].map((q): [string, MedicineFilter, string[]] => [`search "${q}"`, { search: q }, []]),
      ...MEDICINE_SYSTEMS.map((s): [string, MedicineFilter, string[]] => [`system ${s} + first category`, { system: s, category: CATEGORIES_BY_SYSTEM[s][0] }, []]),
      ["system allopathy + homeopathy category", { system: "allopathy", category: CATEGORIES_BY_SYSTEM.homeopathy[0] }, []],
    ];
    const cases: Case[] = filters.map(([name, filter, ownedIds]) => ({
      name,
      input: { medicines: MEDICINES_REF, filter, ownedIds },
      expected: applyMedicineFilters(medicines, filter, new Set(ownedIds)).map((m) => m.id),
    }));
    writeVectors("applyMedicineFilters", SPEC, cases);
  });
});
