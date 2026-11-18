/**
 * The course's shapes: a lesson is a short run of steps, and every step is a system the engine runs.
 *
 * Nothing in a lesson states a measured figure. A step says what to look at; the numbers on screen are
 * whatever the engine reports for the step's scenario, so a learner who changes the scenario gets a true
 * answer rather than a scripted one.
 */

import type { NodeKind, Workload } from "@azmuth-hld/contracts";

/** What a step is for, shown as its tag. */
export type StepTag = "problem" | "technique" | "try" | "case" | "recap";

export const STEP_TAG_LABELS: Readonly<Record<StepTag, string>> = {
  problem: "Problem",
  technique: "Technique",
  try: "Try it",
  case: "Case",
  recap: "Recap",
};

/** A side note on a step. */
export interface Callout {
  readonly tone: "key" | "good" | "warn";
  readonly text: string;
}

export const CALLOUT_LABELS: Readonly<Record<Callout["tone"], string>> = {
  key: "Key idea",
  good: "Good to know",
  warn: "Watch out",
};

/** Workload fields a lesson may declare. Identity, path and timing come from the scenario itself. */
export type WorkloadExtras = Omit<Partial<Workload>, "id" | "path" | "arrival_interval_ms" | "duration_ms">;

/** One system and the traffic sent through it: everything a single engine run needs. */
export interface Scenario {
  /** The system in the console notation (`users -> api x3 -> db`). */
  readonly notation: string;
  /** The route every request takes, by part id. Without one the engine derives ingress and splits fan-out. */
  readonly path?: readonly string[];
  /** Requests per second. Must divide a second into whole milliseconds. */
  readonly rate: number;
  readonly durationMs?: number;
  /** Service time per kind, over the run defaults. */
  readonly serviceMs?: Readonly<Partial<Record<NodeKind, number>>>;
  /** Room in each part's queue; `null` (the default) is unbounded. */
  readonly queueCapacity?: number | null;
  /** Extra workload declarations: link delays, cache rules, async hand-off, outages, deadlines. */
  readonly workload?: WorkloadExtras;
}

/** A single control on a "Try it" step. Moving it reruns the engine. */
export interface TryControl {
  readonly label: string;
  /** The choices, in order. A slider steps through them. */
  readonly options: readonly { readonly value: number; readonly label: string }[];
  /** The value the step opens on. */
  readonly initial: number;
  /** The scenario for a chosen value. */
  readonly vary: (value: number) => Scenario;
}

export interface Step {
  readonly id: string;
  /** A word or two for the step rail. */
  readonly label: string;
  readonly tag: StepTag;
  readonly title: string;
  /** Paragraphs. `**bold**` and `` `code` `` are the only markup. */
  readonly body: readonly string[];
  readonly callouts?: readonly Callout[];
  readonly scenario: Scenario;
  readonly control?: TryControl;
  /** A part to point at on the stage. */
  readonly focus?: string;
  /** Objectives this step teaches, ticked when it is seen. */
  readonly teaches?: readonly string[];
}

export type Track = "foundations" | "scaling";

export const TRACKS: readonly { readonly id: Track; readonly title: string; readonly blurb: string }[] = [
  { id: "foundations", title: "Under pressure", blurb: "What a request costs, and why busy systems get slow." },
  { id: "scaling", title: "Room to grow", blurb: "The four moves that buy room: copies, caches, replicas and queues." },
];

export interface Objective {
  readonly id: string;
  readonly text: string;
}

export interface Lesson {
  readonly id: string;
  readonly track: Track;
  readonly title: string;
  readonly minutes: number;
  readonly level: "Beginner" | "Intermediate";
  readonly summary: string;
  readonly objectives: readonly Objective[];
  readonly steps: readonly Step[];
}
