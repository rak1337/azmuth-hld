/**
 * What the front door's stress test says about one run, read only from what the engine reported.
 *
 * "Busy" is the share of the run a part spent serving. The limit and the other overloaded parts are the
 * workbench's own ({@link overloadedStations}), so the front door and Replay always name the same part.
 */

import { overloadedStations } from "../sim/frame";
import type { SimulationReport, StationMetrics } from "../sim/types";

export interface PartReading {
  readonly id: string;
  readonly name: string;
  readonly permille: number;
  /** Requests that reached this part during the run. */
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  /** Requests still queued or in service here when the run stopped. */
  readonly stuck: number;
}

export interface Diagnosis {
  /** The overloaded part where most work piled up, or `null` when every part kept up. */
  readonly limit: PartReading | null;
  /** Other overloaded parts, most piled-up first. */
  readonly alsoOverloaded: readonly PartReading[];
  /** The busiest part, used to say how much room is left when nothing is overloaded. */
  readonly busiest: PartReading | null;
  readonly durationMs: number;
  readonly arrivals: number;
  readonly completed: number;
  readonly rejected: number;
  /** Requests anywhere in the system when the run stopped. */
  readonly inFlight: number;
  /** 95th-percentile end-to-end time of the requests that finished, when any did. */
  readonly p95Ms: number | null;
}

function reading(station: StationMetrics, names: ReadonlyMap<string, string>): PartReading | null {
  if (station.utilisation_permille === null || station.pass_through) return null;
  return {
    id: station.station_id,
    name: names.get(station.station_id) ?? station.station_id,
    permille: station.utilisation_permille,
    arrivals: station.arrivals,
    completed: station.completed,
    rejected: station.rejected,
    stuck: station.in_system,
  };
}

export function diagnose(report: SimulationReport, names: ReadonlyMap<string, string>): Diagnosis {
  const parts = report.stations.map((station) => reading(station, names)).filter((part): part is PartReading => part !== null);
  const struggling = overloadedStations(report).map((station) => reading(station, names)).filter((part): part is PartReading => part !== null);
  const busiest = [...parts].sort((a, b) => b.permille - a.permille)[0] ?? null;
  const latency = report.network.end_to_end_latency;
  return {
    limit: struggling[0] ?? null,
    alsoOverloaded: struggling.slice(1),
    busiest,
    durationMs: report.model.run.duration_ms,
    arrivals: report.network.ingress_arrivals,
    completed: report.network.completed,
    rejected: report.network.rejected,
    inFlight: report.network.in_system,
    p95Ms: latency.status === "available" ? latency.p95_ms : null,
  };
}
