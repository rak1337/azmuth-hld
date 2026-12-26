/**
 * The sketch of a system, worked out once per visit.
 *
 * The layout is the canvas's full crossing search, too heavy for the page's main thread while the front door
 * paints and the visitor starts dragging. A worker works it out and the answer is kept for the rest of the
 * visit, so switching back to a system is instant.
 */

import { useEffect, useState } from "react";
import type { Graph } from "@azmuth-hld/contracts";

import { drawSketch, type Sketch } from "./sketch";

const drawn = new WeakMap<Graph, Sketch>();
const pending = new WeakMap<Graph, Promise<Sketch>>();
let sketchWorker: Worker | null | undefined;
let nextJob = 0;
const waiting = new Map<number, { resolve: (sketch: Sketch) => void; reject: (error: Error) => void }>();

function worker(): Worker | null {
  if (sketchWorker !== undefined) return sketchWorker;
  if (typeof Worker !== "function") return (sketchWorker = null);
  try {
    sketchWorker = new Worker(new URL("./sketchWorker.ts", import.meta.url), { type: "module" });
  } catch {
    return (sketchWorker = null);
  }
  sketchWorker.onmessage = ({ data }: MessageEvent<{ id: number; sketch?: Sketch; error?: string }>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.sketch !== undefined) job?.resolve(data.sketch);
    else job?.reject(new Error(data.error ?? "No sketch"));
  };
  // A script that never loads answers no job. Hand every job back, and draw the rest of the visit on the page.
  sketchWorker.onerror = () => {
    sketchWorker = null;
    for (const job of waiting.values()) job.reject(new Error("The sketch worker did not load"));
    waiting.clear();
  };
  return sketchWorker;
}

/** The sketch for a graph: from this visit's cache, the worker, or the page as a last resort. */
export function requestSketch(graph: Graph): Promise<Sketch> {
  const known = pending.get(graph);
  if (known !== undefined) return known;
  const target = worker();
  const promise = (target === null
    ? Promise.resolve().then(() => drawSketch(graph))
    : new Promise<Sketch>((resolve, reject) => {
        const id = nextJob++;
        waiting.set(id, { resolve, reject });
        target.postMessage({ id, graph });
      }).catch(() => drawSketch(graph))
  ).then((sketch) => {
    drawn.set(graph, sketch);
    return sketch;
  });
  pending.set(graph, promise);
  return promise;
}

/** A sketch together with the graph it was drawn from, so labels and kinds are read from the same graph. */
export interface DrawnSketch {
  readonly graph: Graph;
  readonly sketch: Sketch;
}

/**
 * The sketch for this graph. While a new one is being worked out, the last one stays up (with its own graph),
 * so the drawing changes once instead of blinking out on every edit. An empty graph has nothing to draw.
 */
export function useSketch(graph: Graph): DrawnSketch | undefined {
  const [shown, setShown] = useState<DrawnSketch | undefined>(() => {
    const cached = drawn.get(graph);
    return cached === undefined ? undefined : { graph, sketch: cached };
  });
  useEffect(() => {
    if (graph.nodes.length === 0) {
      setShown(undefined);
      return;
    }
    const cached = drawn.get(graph);
    if (cached !== undefined) {
      setShown({ graph, sketch: cached });
      return;
    }
    let live = true;
    void requestSketch(graph).then((sketch) => { if (live) setShown({ graph, sketch }); });
    return () => { live = false; };
  }, [graph]);
  if (graph.nodes.length === 0) return undefined;
  if (shown?.graph === graph) return shown;
  const cached = drawn.get(graph);
  return cached === undefined ? shown : { graph, sketch: cached };
}
