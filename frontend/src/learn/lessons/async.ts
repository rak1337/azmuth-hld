import type { Lesson, Scenario } from "../types";

const PATH = ["users", "api", "jobs-queue", "worker", "db"] as const;
const queued = (workers: number): Scenario => ({
  notation: `users -> api -> jobs queue\n${workers === 1 ? "worker" : `worker x${String(workers)}`} -consumes-> jobs queue\nworker -> db`,
  rate: 25,
  path: PATH,
  workload: { async_handoff: "jobs-queue" },
});

export const asyncWork: Lesson = {
  id: "async-work",
  track: "scaling",
  title: "Do it later",
  minutes: 7,
  level: "Intermediate",
  summary: "Answer the user as soon as the work is safely queued, and let workers catch up behind.",
  objectives: [
    { id: "blocking", text: "See slow work make the user wait" },
    { id: "handoff", text: "Hand work to a queue and answer straight away" },
    { id: "backlog", text: "Size workers so the backlog does not grow" },
  ],
  steps: [
    {
      id: "inline",
      label: "In line",
      tag: "problem",
      title: "The user waits for the slow part",
      body: [
        "Each request needs a 50 ms job, such as resizing a photo. A worker does it while the user waits.",
        "One worker does 20 a second, 25 arrive, and everyone queues behind it.",
      ],
      scenario: { notation: "users -> api -> worker -> db", rate: 25 },
      focus: "worker",
      teaches: ["blocking"],
    },
    {
      id: "queue",
      label: "Queue it",
      tag: "technique",
      title: "Queue the job, answer now",
      body: [
        "Now the server puts the job on a **queue** and answers at once. A worker takes jobs off the queue on its own time.",
        "The user's wait is just the server and the queue. The job still takes as long; it just isn't the user's problem.",
      ],
      callouts: [{ tone: "key", text: "Async turns latency the user feels into a backlog you manage. The work does not get smaller." }],
      scenario: queued(1),
      focus: "jobs-queue",
      teaches: ["handoff"],
    },
    {
      id: "try",
      label: "Workers",
      tag: "try",
      title: "Enough workers?",
      body: ["With one worker the queue fills up behind it, even though users are answered quickly. Add workers until the backlog clears."],
      scenario: queued(1),
      control: {
        label: "Workers",
        options: [
          { value: 1, label: "1" },
          { value: 2, label: "2" },
          { value: 3, label: "3" },
        ],
        initial: 1,
        vary: queued,
      },
      callouts: [{ tone: "warn", text: "A backlog that grows all day is an outage that has not happened yet. Watch the queue, not just the reply time." }],
      teaches: ["backlog"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "Answer now, work later",
      body: ["Queues take slow work off the user's path. Size the workers for the arrival rate, or the queue only delays the overload."],
      scenario: queued(2),
    },
  ],
};
