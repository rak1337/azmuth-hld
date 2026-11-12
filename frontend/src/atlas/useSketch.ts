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

/** The sketch for this graph, or `undefined` while it is being worked out. */
export function useSketch(graph: Graph): Sketch | undefined {
  const [state, setState] = useState(() => ({ graph, sketch: drawn.get(graph) }));
  useEffect(() => {
    const cached = drawn.get(graph);
    if (cached !== undefined) {
      setState({ graph, sketch: cached });
      return;
    }
    let live = true;
    void requestSketch(graph).then((sketch) => { if (live) setState({ graph, sketch }); });
    return () => { live = false; };
  }, [graph]);
  return state.graph === graph ? state.sketch : drawn.get(graph);
}
