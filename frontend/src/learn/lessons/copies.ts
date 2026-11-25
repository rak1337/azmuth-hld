import type { Lesson, Scenario } from "../types";

const behindGateway = (rate: number): Scenario => ({ notation: "users -> gateway -> api x3 -> db", rate });

export const copies: Lesson = {
  id: "copies",
  track: "scaling",
  title: "Clone the server",
  minutes: 7,
  level: "Beginner",
  summary: "Run several identical servers and spread requests across them. Then watch the bottleneck move.",
  objectives: [
    { id: "spread", text: "Spread traffic across identical copies" },
    { id: "limit", text: "Find the new limit after scaling" },
    { id: "moves", text: "See the bottleneck move to the next part" },
  ],
  steps: [
    {
      id: "stuck",
      label: "Stuck",
      tag: "problem",
      title: "One server, twice the traffic",
      body: ["One application server, 100 requests a second. It is the part that can't keep up, so it is drawn hatched."],
      scenario: { notation: "users -> api -> db", rate: 100 },
      focus: "api",
    },
    {
      id: "copies",
      label: "Add copies",
      tag: "technique",
      title: "Three copies behind a gateway",
      body: [
        "A **gateway** takes every request and hands each to one of three identical servers in turn.",
        "Each copy now sees a third of the traffic, so none of them fills up and nothing waits.",
      ],
      callouts: [{ tone: "good", text: "Copies only work when any copy can answer any request. Keep session state out of the server, in a shared store." }],
      scenario: behindGateway(100),
      focus: "api",
      teaches: ["spread"],
    },
    {
      id: "try",
      label: "Grow traffic",
      tag: "try",
      title: "How far do three copies go?",
      body: ["Three copies at 50 a second each make 150. Push past that and the hatching comes back."],
      scenario: behindGateway(200),
      control: {
        label: "Traffic",
        options: [
          { value: 100, label: "100 / s" },
          { value: 125, label: "125 / s" },
          { value: 200, label: "200 / s" },
          { value: 250, label: "250 / s" },
        ],
        initial: 200,
        vary: behindGateway,
      },
      teaches: ["limit"],
    },
    {
      id: "moves",
      label: "It moves",
      tag: "case",
      title: "A slow query",
      body: [
        "Now suppose each database query takes 30 ms, not 5. The servers have room to spare, and the database can do about 33 a second.",
        "Adding copies fixed one bottleneck and revealed the next one.",
      ],
      callouts: [{ tone: "key", text: "Scaling one part moves the limit to the next. The database is often where it lands, and it cannot simply be copied." }],
      scenario: { ...behindGateway(100), serviceMs: { database: 30 } },
      focus: "db",
      teaches: ["moves"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "Copies buy room",
      body: ["Identical copies behind a balancer multiply a tier's capacity. The next lessons deal with the database the limit moved to."],
      scenario: behindGateway(100),
    },
  ],
};
