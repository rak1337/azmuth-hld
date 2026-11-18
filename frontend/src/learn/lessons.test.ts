import { describe, expect, it } from "vitest";

import { LESSONS, lessonById, nextLesson } from "./lessons";
import { useRealEngine } from "./testEngine";
import type { Scenario } from "./types";
import { runScenario, type LessonRun } from "./useLessonRun";

useRealEngine();

async function ran(scenario: Scenario): Promise<Extract<LessonRun, { kind: "ran" }>> {
  const run = await runScenario(scenario);
  if (run.kind !== "ran") throw new Error(run.message);
  return run;
}

function step(lessonId: string, stepId: string) {
  const found = lessonById(lessonId)?.steps.find((candidate) => candidate.id === stepId);
  if (found === undefined) throw new Error(`no step ${lessonId}/${stepId}`);
  return found;
}

describe("the course", () => {
  it("has unique ids and a next lesson for all but the last", () => {
    const ids = LESSONS.map((lesson) => lesson.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const lesson of LESSONS) {
      const stepIds = lesson.steps.map((candidate) => candidate.id);
      expect(new Set(stepIds).size, lesson.id).toBe(stepIds.length);
    }
    expect(nextLesson(ids[ids.length - 1] ?? "")).toBeUndefined();
    expect(nextLesson(ids[0] ?? "")?.id).toBe(ids[1]);
  });

  it("teaches every objective it promises, and nothing it does not", () => {
    for (const lesson of LESSONS) {
      const promised = new Set(lesson.objectives.map((objective) => objective.id));
      const taught = new Set(lesson.steps.flatMap((candidate) => candidate.teaches ?? []));
      for (const id of taught) expect(promised.has(id), `${lesson.id} teaches unknown ${id}`).toBe(true);
      for (const id of promised) expect(taught.has(id), `${lesson.id} never teaches ${id}`).toBe(true);
    }
  });

  it("runs every step and every control option on the real engine", async () => {
    for (const lesson of LESSONS) {
      for (const candidate of lesson.steps) {
        const scenarios = candidate.control === undefined
          ? [candidate.scenario]
          : candidate.control.options.map((option) => candidate.control!.vary(option.value));
        if (candidate.control !== undefined) {
          expect(candidate.control.options.some((option) => option.value === candidate.control!.initial), `${lesson.id}/${candidate.id} initial`).toBe(true);
        }
        for (const scenario of scenarios) {
          const run = await runScenario(scenario);
          expect(run.kind === "ran" ? "ran" : run.message, `${lesson.id}/${candidate.id}`).toBe("ran");
          if (run.kind === "ran") expect(run.reading.finished, `${lesson.id}/${candidate.id}`).toBeGreaterThan(0);
          if (candidate.focus !== undefined && run.kind === "ran") {
            expect(run.built.graph.nodes.some((node) => node.id === candidate.focus), `${lesson.id}/${candidate.id} focus`).toBe(true);
          }
        }
      }
    }
  }, 120_000);
});

describe("what the lessons claim, the engine reports", () => {
  it("queues: past capacity the api is the limit; under it nothing is", async () => {
    expect((await ran(step("queues", "over").scenario)).reading.diagnosis.limit?.id).toBe("api");
    expect((await ran(step("queues", "under").scenario)).reading.diagnosis.limit).toBeNull();
  });

  it("copies: three copies carry 100 rps that one could not", async () => {
    expect((await ran(step("copies", "stuck").scenario)).reading.diagnosis.limit).not.toBeNull();
    expect((await ran(step("copies", "copies").scenario)).reading.diagnosis.limit).toBeNull();
  });

  it("caching: a warm cache is faster than a cold one", async () => {
    const cold = (await ran(step("caching", "cold").scenario)).reading;
    const warm = (await ran(step("caching", "warm").scenario)).reading;
    expect(warm.p95Ms ?? Infinity).toBeLessThan(cold.p95Ms ?? 0);
  });

  it("replicas: one replica takes the database off the limit", async () => {
    const control = step("replicas", "try").control!;
    expect((await ran(control.vary(0))).reading.diagnosis.limit?.id).toBe("primary-db");
    expect((await ran(control.vary(1))).reading.diagnosis.limit).toBeNull();
  });

  it("async work: users are answered before the background work finishes", async () => {
    const reading = (await ran(step("async-work", "queue").scenario)).reading;
    expect(reading.handoff).not.toBeNull();
    expect(reading.handoff!.ackP95Ms ?? Infinity).toBeLessThan(reading.p95Ms ?? 0);
  });
});
