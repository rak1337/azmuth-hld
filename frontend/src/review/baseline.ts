/**
 * The pinned baseline run, kept outside the Review drawer so closing the drawer does not drop it.
 *
 * It lives for the page session only: a baseline is the reader's reference point while they change
 * things, not part of the design.
 */

import { useSyncExternalStore } from "react";

import type { RunSettings } from "../sim/runInputs";
import type { SimulationReport } from "../sim/types";

export interface Baseline {
  readonly graphId: string;
  readonly label: string;
  readonly report: SimulationReport;
  readonly settings: RunSettings;
}

let pinned: Baseline | null = null;
const listeners = new Set<() => void>();

export function pinBaseline(next: Baseline | null): void {
  pinned = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBaseline(graphId: string): Baseline | null {
  const current = useSyncExternalStore(subscribe, () => pinned, () => null);
  return current !== null && current.graphId === graphId ? current : null;
}
