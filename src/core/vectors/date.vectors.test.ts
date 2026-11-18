import { describe, it } from "vitest";
import { addDays, dayLabel, shortDayName, startOfWeek, weekRangeLabel } from "../date";
import { writeVectors } from "./write";

const SPEC = 1;

type Case = { name: string; input: Record<string, unknown>; expected: unknown };

describe("date golden vectors", () => {
  it("dates", () => {
    const cases: Case[] = [];

    const shifts: [string, number][] = [
      ["2026-01-31", 1],
      ["2026-02-28", 1],
      ["2028-02-28", 1],
      ["2028-02-28", 2],
      ["2028-02-29", 1],
      ["2028-03-01", -1],
      ["2028-03-01", -2],
      ["2026-12-31", 1],
      ["2027-01-01", -1],
      ["2026-11-02", 0],
      ["2026-11-02", 7],
      ["2026-11-02", -30],
      ["2026-03-29", 1],
      ["2026-10-25", 1],
      ["2026-11-02", 400],
    ];
    for (const [iso, days] of shifts) {
      cases.push({
        name: `addDays ${iso} ${days}`,
        input: { op: "addDays", iso, days },
        expected: addDays(iso, days),
      });
    }

    // 2026-11-01 is a Sunday; the seven days after it cover every weekday.
    for (let i = 0; i < 7; i++) {
      const iso = addDays("2026-11-01", i);
      for (const weekStartsOn of [0, 1] as const) {
        cases.push({
          name: `startOfWeek ${iso} ${weekStartsOn}`,
          input: { op: "startOfWeek", iso, weekStartsOn },
          expected: startOfWeek(iso, weekStartsOn),
        });
      }
    }
    // Default weekStartsOn (Monday) plus month/year crossing.
    for (const iso of ["2026-12-31", "2027-01-01", "2028-02-29", "2028-03-01"]) {
      cases.push({
        name: `startOfWeek ${iso} default`,
        input: { op: "startOfWeek", iso },
        expected: startOfWeek(iso),
      });
    }

    for (let i = 0; i < 7; i++) {
      const iso = addDays("2026-11-01", i);
      cases.push({
        name: `shortDayName ${iso}`,
        input: { op: "shortDayName", iso },
        expected: shortDayName(iso),
      });
    }

    for (const iso of ["2026-01-01", "2026-09-21", "2026-12-31", "2028-02-29", "2026-11-09"]) {
      cases.push({
        name: `dayLabel ${iso}`,
        input: { op: "dayLabel", iso },
        expected: dayLabel(iso),
      });
    }

    const ranges: [string, number | undefined][] = [
      ["2026-09-21", undefined],
      ["2026-12-28", undefined],
      ["2028-02-26", undefined],
      ["2026-11-02", 1],
      ["2026-11-02", 3],
      ["2026-11-02", 14],
    ];
    for (const [startDate, days] of ranges) {
      cases.push({
        name: `weekRangeLabel ${startDate} ${days ?? "default"}`,
        input: { op: "weekRangeLabel", startDate, ...(days === undefined ? {} : { days }) },
        expected: days === undefined ? weekRangeLabel(startDate) : weekRangeLabel(startDate, days),
      });
    }

    writeVectors("dates", SPEC, cases);
  });
});
