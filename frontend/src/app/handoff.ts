/**
 * "Open this in the Lab": a lesson hands its system and run settings to the workbench, which picks them
 * up once when it mounts. Held in memory only; a reload opens the Lab as it was.
 */

import type { Graph } from "@azmuth-hld/contracts";

import type { RunSettings } from "../sim/runInputs";

export interface LabHandoff {
  readonly graph: Graph;
  readonly label: string;
  readonly settings: RunSettings;
  readonly focus?: string;
}

let pending: LabHandoff | null = null;

export function setLabHandoff(handoff: LabHandoff): void {
  pending = handoff;
}

/** The waiting hand-off, cleared as it is taken so it is applied once. */
export function takeLabHandoff(): LabHandoff | null {
  const handoff = pending;
  pending = null;
  return handoff;
}
