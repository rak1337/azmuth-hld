import { afterEach, expect, it, vi } from "vitest";

import { exampleGraph } from "../graph/example";
import { drawSketch } from "./sketch";
import { requestSketch } from "./useSketch";

afterEach(() => vi.unstubAllGlobals());

it("draws on the page when the worker's script does not load", async () => {
  vi.stubGlobal("Worker", class {
    onerror: ((event: unknown) => void) | null = null;
    postMessage() { queueMicrotask(() => this.onerror?.({ message: "" })); }
  });
  const graph = exampleGraph();
  await expect(requestSketch(graph)).resolves.toEqual(drawSketch(graph));
  await expect(requestSketch(exampleGraph())).resolves.toEqual(drawSketch(graph));
});
