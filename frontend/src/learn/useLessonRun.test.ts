import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";

import { LESSONS } from "./lessons";
import { useRealEngine } from "./testEngine";
import type { Scenario } from "./types";
import { forgetLessonRuns, useLessonRun } from "./useLessonRun";

useRealEngine();
beforeEach(forgetLessonRuns);

const scenario = LESSONS[0]!.steps[0]!.scenario;
it("has no run once there is no scenario", async () => {
  const hook = renderHook(({ asked }: { asked: Scenario | null }) => useLessonRun(asked), { initialProps: { asked: scenario as Scenario | null } });
  await waitFor(() => expect(hook.result.current.run).not.toBeNull());
  hook.rerender({ asked: null });
  expect(hook.result.current).toEqual({ run: null, pending: false });
});
