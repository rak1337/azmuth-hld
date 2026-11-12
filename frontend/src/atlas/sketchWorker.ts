/** Works out sketches off the page's main thread; the crossing search behind each one is the slow part. */

import type { Graph } from "@azmuth-hld/contracts";

import { drawSketch, type Sketch } from "./sketch";

interface Job { readonly id: number; readonly graph: Graph }
const worker = self as unknown as {
  onmessage: ((event: MessageEvent<Job>) => void) | null;
  postMessage: (answer: { id: number; sketch?: Sketch; error?: string }) => void;
};
worker.onmessage = ({ data }) => {
  try {
    worker.postMessage({ id: data.id, sketch: drawSketch(data.graph) });
  } catch (error) {
    worker.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
