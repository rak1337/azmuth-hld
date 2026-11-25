import type { Lesson, Scenario } from "../types";

const CHAIN = "users -> api -> db";
const bounded = (room: number): Scenario => ({ notation: CHAIN, rate: 100, queueCapacity: room < 0 ? null : room });

export const queues: Lesson = {
  id: "queues",
  track: "foundations",
  title: "When the line explodes",
  minutes: 7,
  level: "Beginner",
  summary: "Past capacity a queue never settles. Bounding it trades waiting for turning requests away.",
  objectives: [
    { id: "grows", text: "See an overloaded queue grow for the whole run" },
    { id: "bound", text: "Bound a queue and read what it turns away" },
    { id: "choose", text: "Choose between slow answers and fast refusals" },
  ],
  steps: [
    {
      id: "under",
      label: "Under capacity",
      tag: "problem",
      title: "Under capacity, nobody waits",
      body: [
        "At 40 requests a second, one arrives every 25 ms and the server needs 20 ms for each. Every request finds it free.",
        "Real traffic is lumpier than this, so real queues do form below capacity, but they drain again.",
      ],
      scenario: { notation: CHAIN, rate: 40 },
      focus: "api",
      teaches: ["grows"],
    },
    {
      id: "over",
      label: "Over capacity",
      tag: "problem",
      title: "A long line never does",
      body: [
        "At 100 a second, twice what the server can do, every second adds about 50 requests it cannot reach. Watch the ticks pile up beside it.",
        "The slowest requests are not slow because the server got slower. They are slow because of everyone ahead of them.",
      ],
      callouts: [{ tone: "key", text: "Past capacity, waiting grows the whole time the overload lasts. There is no steady state to wait for." }],
      scenario: { notation: CHAIN, rate: 100 },
      focus: "api",
      teaches: ["grows"],
    },
    {
      id: "bound",
      label: "Bound it",
      tag: "technique",
      title: "Give the queue a size",
      body: [
        "Let each part hold at most 10 waiting requests. When the queue is full, a new one is **turned away** at once.",
        "The ones that get in now wait much less, and the ones turned away hear so immediately instead of timing out later.",
      ],
      scenario: bounded(10),
      focus: "api",
      teaches: ["bound"],
    },
    {
      id: "try",
      label: "Size it",
      tag: "try",
      title: "How much room?",
      body: ["Change the queue's room. A small queue turns more away; a big one makes the unlucky wait longer. Neither adds capacity."],
      scenario: bounded(10),
      control: {
        label: "Room in each queue",
        options: [
          { value: 2, label: "2" },
          { value: 10, label: "10" },
          { value: 25, label: "25" },
          { value: -1, label: "No limit" },
        ],
        initial: 10,
        vary: bounded,
      },
      callouts: [{ tone: "warn", text: "A queue only hides overload. The fix is more capacity or less work, which is what Scaling out is about." }],
      teaches: ["choose"],
    },
    {
      id: "recap",
      label: "Recap",
      tag: "recap",
      title: "Lines and limits",
      body: ["Under capacity, queues are short and harmless. Over it, they grow without end, so real systems bound them and turn work away early."],
      scenario: bounded(10),
    },
  ],
};
