import { describe, expect, it } from "vitest";

import recorded from "../sim/fixtures/ui-002-example-simulate.json";
import type { SimulationReport, SimulationResponse, StationMetrics } from "../sim/types";

import { diagnose } from "./diagnosis";

const base = (recorded as unknown as SimulationResponse).result;
if (base === undefined) throw new Error("the fixture must hold a completed run");
const recordedReport: SimulationReport = base;
const names = new Map([["primary", "Primary database"], ["api", "Application tier"]]);

/** The recorded run with some stations' counts replaced, so each case states only what it changes. */
function withStations(changes: Record<string, Partial<StationMetrics>>): SimulationReport {
  return {
    ...recordedReport,
    stations: recordedReport.stations.map((station) => ({ ...station, ...changes[station.station_id] }) as StationMetrics),
  };
}

describe("diagnose", () => {
  it("reads the recorded run the way the engine reported it", () => {
    const result = diagnose(recordedReport, names);
    expect(result.limit).toMatchObject({ id: "primary", name: "Primary database", permille: 969, arrivals: 41, completed: 32, stuck: 9 });
    expect(result.alsoOverloaded).toEqual([]);
    expect(result).toMatchObject({ durationMs: 1000, arrivals: 150, completed: 137, rejected: 0, inFlight: 13, p95Ms: 221 });
  });

  it("names the part where work piled up, not the busiest part that kept up", () => {
    // A part busy the whole run but with nothing waiting is not what is holding requests back.
    const result = diagnose(withStations({ api: { utilisation_permille: 1000, in_system: 0 } }), names);
    expect(result.limit?.id).toBe("primary");
    expect(result.alsoOverloaded.map((part) => part.id)).toEqual(["api"]);
    expect(result.busiest?.id).toBe("api");
  });

  it("breaks a tie at full load by how much was left unfinished, not by station order", () => {
    const result = diagnose(withStations({ api: { utilisation_permille: 1000, in_system: 4 }, primary: { utilisation_permille: 1000, in_system: 30 } }), names);
    expect(result.limit?.id).toBe("primary");
  });

  it("counts turned-away requests as unfinished work", () => {
    const result = diagnose(withStations({ api: { utilisation_permille: 700, rejected: 40, in_system: 0 } }), names);
    expect(result.limit).toMatchObject({ id: "api", rejected: 40 });
  });

  it("finds no limit when every part has slack, and still says which was busiest", () => {
    const result = diagnose(withStations({ primary: { utilisation_permille: 600, in_system: 0 } }), names);
    expect(result.limit).toBeNull();
    expect(result.busiest).toMatchObject({ id: "replica", permille: 720 });
  });

  it("leaves pass-through parts out, since they never queue", () => {
    // The recorded cdn has no utilisation, so give it one: only its being pass-through may leave it out.
    const result = diagnose(withStations({ cdn: { utilisation_permille: 1000, in_system: 50 } }), names);
    expect(result.busiest?.id).not.toBe("cdn");
    expect([result.limit, ...result.alsoOverloaded].map((part) => part?.id)).not.toContain("cdn");
  });
});
