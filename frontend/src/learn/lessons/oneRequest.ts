import type { Lesson, Scenario } from "../types";

const CHAIN = "users -> api -> db";
const PATH = ["users", "api", "db"] as const;

const withDistance = (latencyMs: number): Scenario => ({
  notation: CHAIN,
  rate: 5,
  path: PATH,
  workload: latencyMs === 0 ? {} : { link_delays: [{ from: "users", to: "api", latency_ms: latencyMs }] },
});

export const oneRequest: Lesson = {
  id: "one-request",
  track: "foundations",
  title: "Follow one request",
  minutes: 6,
  level: "Beginner",
  summary: "Follow a single request through a small system and see where every millisecond goes.",
  objectives: [
    { id: "hops", text: "Follow a request part by part" },
    { id: "phases", text: "Split its time into network, waiting and working" },
    { id: "distance", text: "See why distance adds time no server can remove" },
  ],
  steps: [
    {
      id: "meet",
      label: "Meet it",
      tag: "problem",
      title: "Three parts and one request",
      body: [
        "A user asks for a page. The request reaches an **application server**, which reads from a **database**, and the answer goes back.",
        "The stage replays exactly what the engine ran: the dot is that one request, moving when the engine moved it.",
      ],
      callouts: [{ tone: "good", text: "Every number on this page is measured by the simulation engine. Nothing is typed in by hand." }],
      scenario: { notation: CHAIN, rate: 1 },
      focus: "api",
      teaches: ["hops"],
    },
    {
      id: "where",
      label: "Where time goes",
      tag: "technique",
      title: "Where the time goes",
      body: [
        "The bar above the stage splits a typical request's time three ways: **network** (on the wire between parts), **waiting** (queued behind other requests) and **working** (being served).",
        "Here the application server works for 20 ms and the database for 5 ms. Nobody else is in the way, so nothing waits.",
      ],
      callouts: [{ tone: "key", text: "Latency is the sum of the three. To make a request faster, first find which one is large." }],
      scenario: { notation: CHAIN, rate: 5 },
      teaches: ["phases"],
    },
    {
      id: "distance",
      label: "Distance",
      tag: "try",
      title: "Move the user further away",
      body: [
        "Add a delay on the wire from the user to the server. That is the time light and routers need to cover the distance.",
        "Watch the **network** share grow while the work stays the same.",
      ],
      callouts: [{ tone: "warn", text: "A faster server cannot win back time spent on the wire. Moving the work closer can, which is what a CDN or a nearby region does." }],
      scenario: withDistance(40),
      control: {
        label: "Wire delay to the server",
        options: [
          { value: 0, label: "Same room" },
          { value: 10, label: "Same city · 10 ms" },
          { value: 40, label: "Next country · 40 ms" },
          { value: 120, label: "Other side of the world · 120 ms" },
        ],
        initial: 40,
        vary: withDistance,
      },
      teaches: ["distance"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "What a request costs",
      body: [
        "A request's time is network plus waiting plus working, part by part.",
        "So far nothing waited, because the system had one request at a time. Next, what happens when it gets **busy**.",
      ],
      scenario: { notation: CHAIN, rate: 5 },
    },
  ],
};
