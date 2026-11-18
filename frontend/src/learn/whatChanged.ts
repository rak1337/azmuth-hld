/**
 * What changed between two lesson runs, said in a short list.
 *
 * Every line compares two numbers the engine reported. A line is "better" or "worse" only where the
 * direction is not a matter of opinion: lower latency, more requests finished, fewer turned away.
 */

import type { Graph } from "@azmuth-hld/contracts";

import { count, inSentence } from "../atlas/stressRun";
import type { Reading } from "./reading";

export type Direction = "better" | "worse" | "same" | "note";

export interface Change {
  readonly id: string;
  readonly direction: Direction;
  readonly text: string;
}

const ms = (value: number) => `${count(Math.round(value))} ms`;
const share = (reading: Reading) => (reading.arrivals === 0 ? 0 : reading.finished / reading.arrivals);
const pct = (value: number) => `${String(Math.round(value * 100))}%`;

function parts(graph: Graph): Map<string, string> {
  return new Map(graph.nodes.map((node) => [node.id, node.label]));
}

/** A relative change smaller than this reads as "about the same". */
const NOISE = 0.03;

export function diffReadings(before: { reading: Reading; graph: Graph }, after: { reading: Reading; graph: Graph }): Change[] {
  const changes: Change[] = [];
  const a = before.reading;
  const b = after.reading;

  const was = parts(before.graph);
  const now = parts(after.graph);
  const added = [...now].filter(([id]) => !was.has(id)).map(([, name]) => name);
  const removed = [...was].filter(([id]) => !now.has(id)).map(([, name]) => name);
  if (added.length > 0) changes.push({ id: "added", direction: "note", text: `Added ${added.map(inSentence).join(", ")}.` });
  if (removed.length > 0) changes.push({ id: "removed", direction: "note", text: `Removed ${removed.map(inSentence).join(", ")}.` });

  if (a.arrivals !== b.arrivals) {
    changes.push({ id: "traffic", direction: "note", text: `Traffic went from ${count(a.arrivals)} to ${count(b.arrivals)} requests.` });
  }

  if (a.p95Ms !== null && b.p95Ms !== null) {
    const delta = b.p95Ms - a.p95Ms;
    const relative = Math.abs(delta) / Math.max(1, a.p95Ms);
    changes.push({
      id: "p95",
      direction: relative < NOISE ? "same" : delta < 0 ? "better" : "worse",
      text: relative < NOISE ? `Slowest 5% still take about ${ms(b.p95Ms)}.` : `Slowest 5% now take ${ms(b.p95Ms)}, was ${ms(a.p95Ms)}.`,
    });
  } else if (b.p95Ms !== null) {
    changes.push({ id: "p95", direction: "better", text: `Requests now finish: the slowest 5% take ${ms(b.p95Ms)}.` });
  }

  const shareA = share(a);
  const shareB = share(b);
  if (Math.abs(shareB - shareA) >= 0.01) {
    changes.push({
      id: "finished",
      direction: shareB > shareA ? "better" : "worse",
      text: `${pct(shareB)} of requests finished, was ${pct(shareA)}.`,
    });
  }

  if (a.rejected !== b.rejected) {
    changes.push({
      id: "rejected",
      direction: b.rejected < a.rejected ? "better" : "worse",
      text: b.rejected === 0 ? "Nothing was turned away." : `${count(b.rejected)} turned away, was ${count(a.rejected)}.`,
    });
  }

  const limitA = a.diagnosis.limit;
  const limitB = b.diagnosis.limit;
  if (limitA?.id !== limitB?.id) {
    if (limitB === null) {
      changes.push({ id: "limit", direction: "better", text: `The ${inSentence(limitA?.name ?? "")} keeps up now. Nothing is overloaded.` });
    } else if (limitA === null) {
      changes.push({ id: "limit", direction: "worse", text: `The ${inSentence(limitB.name)} can't keep up any more.` });
    } else {
      changes.push({ id: "limit", direction: "note", text: `The bottleneck moved from the ${inSentence(limitA.name)} to the ${inSentence(limitB.name)}.` });
    }
  }

  return changes;
}
