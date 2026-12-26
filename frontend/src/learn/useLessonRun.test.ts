import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { LESSONS } from "./lessons";
import { useRealEngine } from "./testEngine";
import type { Scenario } from "./types";
import { forgetLessonRuns, runScenario, useLessonRun } from "./useLessonRun";

useRealEngine();
beforeEach(forgetLessonRuns);

const scenario = LESSONS[0]!.steps[0]!.scenario;
/** The same system for a different time, so each is a run of its own. */
const variant = (seconds: number): Scenario => ({ ...scenario, durationMs: seconds * 1000 });

it("has no run once there is no scenario", async () => {
  const hook = renderHook(({ asked }: { asked: Scenario | null }) => useLessonRun(asked), { initialProps: { asked: scenario as Scenario | null } });
  await waitFor(() => expect(hook.result.current.run).not.toBeNull());
  hook.rerender({ asked: null });
  expect(hook.result.current).toEqual({ run: null, pending: false });
});

it("keeps warming the runs around a step while its baseline is read", async () => {
  const [step, baseline, ...around] = [1, 2, 3, 4, 5].map(variant) as [Scenario, Scenario, ...Scenario[]];
  await runScenario(step);
  await runScenario(baseline);
  const asked = vi.fn(fetch);
  vi.stubGlobal("fetch", asked);
  renderHook(() => { useLessonRun(step, around); useLessonRun(baseline); });
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(3));
});
