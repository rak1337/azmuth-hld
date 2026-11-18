import type { Lesson, Scenario } from "../types";

const servers = (copies: number): Scenario => ({ notation: copies === 1 ? "users -> api -> db" : `users -> api x${String(copies)} -> db`, rate: 100 });

export const envelope: Lesson = {
  id: "envelope",
  track: "foundations",
  title: "Napkin math",
  minutes: 6,
  level: "Beginner",
  summary: "Size a system with one division, then let the engine check your sum.",
  objectives: [
    { id: "sum", text: "Estimate how many servers a load needs" },
    { id: "headroom", text: "Leave headroom instead of running flat out" },
    { id: "next", text: "Check the next part in line too" },
  ],
  steps: [
    {
      id: "sum",
      label: "The sum",
      tag: "technique",
      title: "One division",
      body: [
        "You expect 100 requests a second. Each takes 20 ms on an application server, so one server does 50 a second.",
        "`100 ÷ 50 = 2` servers. Here is the system with only one, for comparison.",
      ],
      scenario: servers(1),
      focus: "api",
      teaches: ["sum"],
    },
    {
      id: "try",
      label: "Check it",
      tag: "try",
      title: "Try your answer",
      body: [
        "Pick a number of servers. With exactly two, every one is busy the whole run: correct on paper, with no room for a burst.",
        "With three there is a third spare, and that slack is what absorbs a busy minute.",
      ],
      scenario: servers(2),
      control: {
        label: "Application servers",
        options: [
          { value: 1, label: "1" },
          { value: 2, label: "2" },
          { value: 3, label: "3" },
          { value: 4, label: "4" },
        ],
        initial: 2,
        vary: servers,
      },
      callouts: [{ tone: "key", text: "Plan to run at about 70% busy. Real traffic comes in bursts, and a part at 100% has nothing left for them." }],
      focus: "api",
      teaches: ["headroom"],
    },
    {
      id: "next",
      label: "Next part",
      tag: "case",
      title: "The next part in line",
      body: [
        "The database answers in 5 ms, so it can do 200 a second, well above 100. Its pill confirms it is far from full.",
        "Do the same sum for every part a request touches. The smallest answer is the system's capacity.",
      ],
      scenario: servers(3),
      focus: "db",
      teaches: ["next"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "Sum, then check",
      body: ["Capacity per part is `1000 ÷ service ms × copies`. Size for about 70%, check every part in the path, and let a run confirm it."],
      scenario: servers(3),
    },
  ],
};
