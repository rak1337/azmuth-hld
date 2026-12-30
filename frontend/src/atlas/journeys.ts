/**
 * The questions the atlas opens with.
 *
 * A journey is a way in, not a result: it loads a real architecture, sets the traffic assumption it names
 * and opens the view that answers it. Nothing here states an outcome, because the outcome is whatever the
 * engine reports for these inputs.
 */

import type { Graph } from "@azmuth-hld/contracts";

import { ARCHITECTURE_TEMPLATES } from "../graph/architectures";
import { EXAMPLE_GRAPH_LABEL, exampleGraph } from "../graph/example";
import type { Lens } from "../sim/playback";
import { defaultRunSettings, type RunSettings } from "../sim/runInputs";

/** One reference system on the atlas. */
export interface AtlasSystem {
  readonly id: string;
  readonly label: string;
  readonly graph: Graph;
}

/** The web service first, because it is small enough to read at a glance, then the larger references. */
export const ATLAS_SYSTEMS: readonly AtlasSystem[] = [
  {
    id: "web-service",
    label: EXAMPLE_GRAPH_LABEL,
    graph: exampleGraph(),
  },
  ...ARCHITECTURE_TEMPLATES.map((template) => ({
    id: template.id,
    label: template.label,
    graph: template.graph,
  })),
];

/** One opening question. */
export interface Journey {
  readonly id: string;
  readonly question: string;
  readonly detail: string;
  readonly system: AtlasSystem;
  readonly lens: Lens;
  readonly settings: RunSettings;
  /** The part to open when the question is about one part. */
  readonly focus?: string;
}

function requireSystem(label: string): AtlasSystem {
  const system = ATLAS_SYSTEMS.find((candidate) => candidate.label === label);
  if (system === undefined) {
    throw new Error(`The atlas has no system named ${label}`);
  }
  return system;
}

/** Requests per second, as the arrival interval the engine takes. */
function perSecond(rate: number): number {
  return Math.max(1, Math.round(1000 / rate));
}

export const JOURNEYS: readonly Journey[] = [
  {
    id: "one-request",
    question: "What does one request actually do?",
    detail: "Follow a single request, part by part, through a small web app.",
    system: requireSystem(EXAMPLE_GRAPH_LABEL),
    lens: "flow",
    // A gentle load the small app keeps up with, so the request you follow is not stuck behind a queue and
    // "too many people" has a calm baseline to contrast with. The default rate already overloads its database.
    settings: { ...defaultRunSettings(), arrivalIntervalMs: perSecond(10) },
  },
  {
    id: "too-many-people",
    question: "What happens when too many people show up?",
    detail: "Send a small web app far more traffic than it was built for, and watch the queues.",
    system: requireSystem(EXAMPLE_GRAPH_LABEL),
    lens: "trace",
    settings: { ...defaultRunSettings(), arrivalIntervalMs: perSecond(250) },
  },
  {
    id: "video-slows",
    question: "Where does a video platform slow down first?",
    detail: "Replay all its traffic at once and see which part fills up.",
    system: requireSystem("Video platform"),
    lens: "trace",
    settings: { ...defaultRunSettings(), arrivalIntervalMs: perSecond(200) },
  },
  {
    id: "more-capacity",
    question: "Does adding capacity always help?",
    detail: "Change the number of workers on a part and compare what really moves.",
    system: requireSystem(EXAMPLE_GRAPH_LABEL),
    lens: "levers",
    focus: "api",
    settings: { ...defaultRunSettings(), arrivalIntervalMs: perSecond(125) },
  },
];
