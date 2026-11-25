import type { Lesson, Scenario } from "../types";

const REPLICA_NAMES = ["replica db", "second replica db"] as const;
const withReplicas = (count: number): Scenario => ({
  notation: ["users -> gateway -> api x3 -> primary db", ...REPLICA_NAMES.slice(0, count).map((name) => `api -> ${name}`)].join("\n"),
  rate: 50,
  serviceMs: { database: 30 },
});

export const replicas: Lesson = {
  id: "replicas",
  track: "scaling",
  title: "Copy the database",
  minutes: 6,
  level: "Intermediate",
  summary: "When one database is the limit, copy its data to replicas and spread the reads.",
  objectives: [
    { id: "db", text: "Recognise a database as the bottleneck" },
    { id: "split", text: "Spread reads across replicas" },
    { id: "writes", text: "Know what replicas do not fix" },
  ],
  steps: [
    {
      id: "full",
      label: "One database",
      tag: "problem",
      title: "The database is full",
      body: [
        "Three application servers have plenty of room, but every one of them reads from the same database, and each query takes 30 ms.",
        "That is about 33 a second, and 50 arrive.",
      ],
      scenario: withReplicas(0),
      focus: "primary-db",
      teaches: ["db"],
    },
    {
      id: "replica",
      label: "Add a replica",
      tag: "technique",
      title: "A second copy for reads",
      body: [
        "A **read replica** holds a copy of the data and answers reads. The servers now split their reads between the primary and the replica.",
        "Each database sees half the queries, and both keep up.",
      ],
      scenario: withReplicas(1),
      focus: "replica-db",
      teaches: ["split"],
    },
    {
      id: "try",
      label: "How many",
      tag: "try",
      title: "Choose the number of replicas",
      body: ["Each replica takes an equal share of the reads. Watch how busy each database is as you add them."],
      scenario: withReplicas(1),
      control: {
        label: "Read replicas",
        options: [
          { value: 0, label: "None" },
          { value: 1, label: "1" },
          { value: 2, label: "2" },
        ],
        initial: 1,
        vary: withReplicas,
      },
      callouts: [
        { tone: "warn", text: "Every write still goes to the primary, and replicas trail it by a moment. A user may not see their own write if they read from a replica." },
      ],
      teaches: ["writes"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "Reads scale, writes do not",
      body: ["Replicas multiply read capacity. When writes are the limit you need a different move, such as splitting the data into shards."],
      scenario: withReplicas(1),
    },
  ],
};
