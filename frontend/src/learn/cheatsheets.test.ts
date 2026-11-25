import { describe, expect, it } from "vitest";

import { sheetRows, sheetRules } from "./Cheatsheets";
import { LESSONS, lessonById } from "./lessons";
import { SHEETS } from "../app/route";
import { MAX_CACHED } from "./useLessonRun";

describe("cheatsheets", () => {
  it("runs every step but the recaps, and every setting of a Try it step", () => {
    const caching = lessonById("caching");
    if (caching === undefined) throw new Error("caching chapter missing");
    const rows = sheetRows(caching);
    const tryStep = caching.steps.find((step) => step.control !== undefined);
    expect(tryStep?.control).toBeDefined();
    const settings = rows.filter((row) => row.under === tryStep?.control?.label);
    expect(settings).toHaveLength(tryStep?.control?.options.length ?? 0);
    expect(rows.some((row) => caching.steps.find((step) => step.id === row.key)?.tag === "recap")).toBe(false);
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
  });

  it("gathers each chapter's key ideas and warnings, and every chapter has something to remember", () => {
    for (const lesson of LESSONS) {
      const rules = sheetRules(lesson);
      expect(rules.keys.length + rules.warnings.length, lesson.id).toBeGreaterThan(0);
    }
  });

  it("keeps the sheets address free of any lesson id", () => {
    expect(LESSONS.some((lesson) => lesson.id === SHEETS)).toBe(false);
  });

  it("fits every sheet's runs in the run cache", () => {
    const total = LESSONS.reduce((sum, lesson) => sum + sheetRows(lesson).length, 0);
    expect(total).toBeGreaterThan(0);
    expect(total * 2).toBeLessThanOrEqual(MAX_CACHED);
  });
});
