import type { Lesson, Scenario } from "../types";

const NOTATION = "users -> api -> cache -calls-> catalog service -> db";
const PATH = ["users", "api", "cache", "catalog-service", "db"] as const;
const hits = (permille: number): Scenario => ({
  notation: NOTATION,
  rate: 40,
  path: PATH,
  serviceMs: { database: 30 },
  workload: { cache_rules: [{ node_id: "cache", hit_permille: permille }] },
});

export const caching: Lesson = {
  id: "caching",
  track: "scaling",
  title: "Remember the answer",
  minutes: 7,
  level: "Intermediate",
  summary: "Answer repeat questions from memory, so the slow parts behind the cache only see the misses.",
  objectives: [
    { id: "miss", text: "See every request pay the full path without a cache" },
    { id: "hit", text: "Read how a hit rate shrinks the load behind a cache" },
    { id: "tail", text: "Explain why the slowest requests are still misses" },
  ],
  steps: [
    {
      id: "cold",
      label: "No hits",
      tag: "problem",
      title: "Every request goes all the way",
      body: [
        "A cache sits in front of a catalog service and its database. Each query takes 30 ms, and the cache has nothing yet, so every request is a **miss** and goes the whole way.",
        "At 40 a second the database can't keep up.",
      ],
      scenario: hits(0),
      focus: "db",
      teaches: ["miss"],
    },
    {
      id: "warm",
      label: "Warm cache",
      tag: "technique",
      title: "Eight in ten answered from memory",
      body: [
        "Now 80% of requests find their answer in the cache, which takes 2 ms. Only the misses reach the service and the database.",
        "The parts behind the cache see a fifth of the traffic, and the overload is gone.",
      ],
      callouts: [{ tone: "key", text: "A cache multiplies the capacity of everything behind it by 1 ÷ (miss rate). 80% hits is five times the room." }],
      scenario: hits(800),
      focus: "cache",
      teaches: ["hit"],
    },
    {
      id: "try",
      label: "Hit rate",
      tag: "try",
      title: "Change the hit rate",
      body: [
        "Slide the hit rate and compare the typical request with the slowest 5%.",
        "Once most requests hit, the typical one is fast, but the slowest are still misses that pay for the whole path.",
      ],
      scenario: hits(500),
      control: {
        label: "Requests answered by the cache",
        options: [
          { value: 0, label: "0%" },
          { value: 500, label: "50%" },
          { value: 800, label: "80%" },
          { value: 950, label: "95%" },
        ],
        initial: 500,
        vary: hits,
      },
      callouts: [{ tone: "warn", text: "A cache is a copy, so it can be out of date. Decide how stale an answer may be before you add one." }],
      teaches: ["tail"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "Fewer trips to the slow part",
      body: ["Caching removes work rather than adding servers. It helps most when the same answers are asked for again and again."],
      scenario: hits(800),
    },
  ],
};
