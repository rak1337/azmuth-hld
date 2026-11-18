/**
 * A CI check file: the exact engine request for this design and these settings, plus the targets it must
 * meet. `azmuth-check` (backend/engine) runs the request through the same engine and fails the build when a
 * target is missed, so a design kept in git is checked on every change.
 */

import type { Graph } from "@azmuth-hld/contracts";

import { buildRunRequest, type RunSettings } from "../sim/runInputs";
import type { SimulateRequest } from "../sim/types";
import type { Targets } from "./targets";

export interface CiCheckFile {
  readonly azmuth_check: 1;
  readonly name: string;
  readonly request: SimulateRequest;
  readonly targets: {
    readonly p99_ms: number | null;
    readonly max_error_permille: number | null;
    readonly min_throughput_per_s: number | null;
  };
}

export function ciCheckFile(graph: Graph, settings: RunSettings, targets: Targets): CiCheckFile {
  return {
    azmuth_check: 1,
    name: graph.graph_id,
    request: buildRunRequest(graph, settings),
    targets: {
      p99_ms: targets.p99Ms,
      max_error_permille: targets.maxErrorPermille,
      min_throughput_per_s: targets.minThroughputPerS,
    },
  };
}

export function ciCheckFilename(graph: Graph): string {
  const slug = (graph.graph_id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "design"}.azmuth-check.json`;
}
