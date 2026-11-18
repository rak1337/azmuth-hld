import type { Lesson, Scenario } from "../types";

const chain = (rate: number): Scenario => ({ notation: "users -> api -> db", rate });

export const busyVsSlow: Lesson = {
  id: "busy-vs-slow",
  track: "foundations",
  title: "Busy isn't slow",
  minutes: 7,
  level: "Beginner",
  summary: "Latency and throughput are different questions. A system can be fast and full at the same time.",
  objectives: [
    { id: "throughput", text: "Tell latency (how long) from throughput (how many)" },
    { id: "capacity", text: "Work out one server's capacity from its service time" },
    { id: "cliff", text: "See what happens past capacity" },
  ],
  steps: [
    {
      id: "quiet",
      label: "A quiet day",
      tag: "problem",
      title: "Twenty-five requests a second",
      body: [
        "The same three parts, now with steady traffic. The pill over each part says how much of the run it spent working.",
        "Requests are as fast as they were alone: nobody is in anyone's way.",
      ],
      scenario: chain(25),
      focus: "api",
      teaches: ["throughput"],
    },
    {
      id: "capacity",
      label: "Capacity",
      tag: "technique",
      title: "How many can one server take?",
      body: [
        "The application server spends 20 ms on each request, so it can finish at most `1000 / 20 = 50` a second. That is its **capacity**.",
        "At 50 a second it is busy the whole run, so the engine marks it as the limit: it has no time to spare. Yet each request still takes the same time. Busy is not the same as slow.",
      ],
      callouts: [{ tone: "key", text: "Capacity = 1000 ms ÷ service time × copies. Latency tells you how long one request takes; capacity tells you how many fit." }],
      scenario: chain(50),
      focus: "api",
      teaches: ["capacity"],
    },
    {
      id: "push",
      label: "Push it",
      tag: "try",
      title: "Turn the traffic up",
      body: ["Move the slider past the server's capacity and watch what the engine reports: requests start to **wait**, and the waiting grows."],
      scenario: chain(100),
      control: {
        label: "Traffic",
        options: [
          { value: 25, label: "25 / s" },
          { value: 40, label: "40 / s" },
          { value: 50, label: "50 / s" },
          { value: 100, label: "100 / s" },
        ],
        initial: 100,
        vary: chain,
      },
      teaches: ["cliff"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "Two different questions",
      body: [
        "Below capacity, more traffic costs nothing. Past it, every extra request joins a line, and the line is where the time goes.",
        "That line is a **queue**. The next lesson is about why it grows so fast.",
      ],
      scenario: chain(100),
    },
  ],
};
