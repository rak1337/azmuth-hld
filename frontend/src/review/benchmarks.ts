/**
 * Benchmark fixtures: small runs whose right answer is known from queueing theory, so a reader can see
 * how far the engine's numbers can be trusted before trusting them on their own design.
 *
 * Each fixture is one server behind an entry, with a fixed service time D. With even arrivals (D/D/1) no
 * request ever waits. With random (Poisson) arrivals at rate λ it is the M/D/1 queue, whose waiting-time
 * distribution is exact (Erlang, 1909):
 *
 *     P(W ≤ t) = (1 − ρ) · Σ_{k=0}^{⌊t/D⌋} (λ(kD − t))^k / k! · e^{−λ(kD − t)},   ρ = λD
 *
 * A request's time at the server is its wait plus D, so the percentiles the engine reports for that server
 * can be read against this. The busy share should be ρ.
 */
import type { Graph } from "@azmuth-hld/contracts";

import { parseNotation } from "../graph/notation";
import { simulate } from "../sim/client";
import { buildRunRequest, defaultRunSettings, type RunSettings } from "../sim/runInputs";

export interface Fixture {
  readonly id: string;
  readonly title: string;
  /** Milliseconds between arrivals, on average when random. */
  readonly intervalMs: number;
  readonly serviceMs: number;
  readonly random: boolean;
}

export const FIXTURES: readonly Fixture[] = [
  { id: "dd1", title: "Even arrivals, half busy (D/D/1)", intervalMs: 20, serviceMs: 10, random: false },
  { id: "md1-50", title: "Random arrivals, half busy (M/D/1)", intervalMs: 20, serviceMs: 10, random: true },
  { id: "md1-80", title: "Random arrivals, 80% busy (M/D/1)", intervalMs: 20, serviceMs: 16, random: true },
];

/**
 * Ten minutes of arrivals: some 30 000 samples a fixture, which still runs in well under a second. Over
 * two minutes the p99 of the busy queue moved by up to 15% from one seed to the next.
 */
export const FIXTURE_DURATION_MS = 600_000;

/**
 * The series alternates in sign and its terms grow like (λt)^k / k!, so past λt ≈ 20 the cancellation
 * loses every digit. The fixtures stay well inside it; this refuses rather than return a wrong share.
 */
export const MAX_STABLE_RATE_TIME = 20;

/** P(W ≤ t) for the M/D/1 queue; `rate` per millisecond, `service` in milliseconds. */
export function md1WaitCdf(t: number, rate: number, service: number): number {
  if (t < 0) return 0;
  if (rate * t > MAX_STABLE_RATE_TIME) throw new RangeError(`The M/D/1 series is not stable this far out (λt = ${(rate * t).toFixed(1)}).`);
  const rho = rate * service;
  let sum = 0;
  let factorial = 1;
  for (let k = 0; k <= Math.floor(t / service); k++) {
    if (k > 0) factorial *= k;
    const x = rate * (k * service - t);
    sum += (x ** k / factorial) * Math.exp(-x);
  }
  return Math.min(1, Math.max(0, (1 - rho) * sum));
}

/** The smallest time at the server (wait + service) whose share of requests reaches `quantile`. */
export function theoreticalTime(fixture: Fixture, quantile: number): number {
  if (!fixture.random) return fixture.serviceMs;
  const rate = 1 / fixture.intervalMs;
  // The CDF rises monotonically; bisect to a hundredth of a millisecond.
  let low = 0;
  let high = fixture.serviceMs;
  while (md1WaitCdf(high, rate, fixture.serviceMs) < quantile) high *= 2;
  while (high - low > 0.01) {
    const mid = (low + high) / 2;
    if (md1WaitCdf(mid, rate, fixture.serviceMs) < quantile) low = mid;
    else high = mid;
  }
  return high + fixture.serviceMs;
}

export interface Comparison {
  readonly quantity: string;
  readonly theory: number;
  readonly engine: number;
  /** Unit for display: "ms" or "%". */
  readonly unit: "ms" | "%";
  /** Whether the engine is within the stated tolerance of the theory. */
  readonly agrees: boolean;
}

export interface FixtureResult {
  readonly fixture: Fixture;
  readonly samples: number;
  readonly comparisons: readonly Comparison[];
}

/**
 * Even arrivals have one right answer, so they must match it exactly. Random arrivals carry sampling
 * noise, and a busy queue's samples are correlated (one slow stretch delays everyone behind it), so they
 * are held to 15% or 2 ms, whichever is larger, and the busy share to 2 points.
 */
export const TOLERANCE = { share: 0.15, floorMs: 2, utilisationPoints: 2 } as const;

function withinTolerance(fixture: Fixture, engine: number, theory: number): boolean {
  if (!fixture.random) return engine === theory;
  return Math.abs(engine - theory) <= Math.max(TOLERANCE.floorMs, theory * TOLERANCE.share);
}

/** One entry and one server; the station the fixtures read. */
export const FIXTURE_STATION = "server";
export const FIXTURE_WORKLOAD = "fixture";

export function fixtureGraph(): Graph {
  return parseNotation(`users -> ${FIXTURE_STATION}`).graph;
}

export function fixtureSettings(fixture: Fixture): RunSettings {
  const base = defaultRunSettings();
  return {
    ...base,
    id: `benchmark-${fixture.id}`,
    durationMs: FIXTURE_DURATION_MS,
    arrivalIntervalMs: fixture.intervalMs,
    serviceMs: { ...base.serviceMs, service: fixture.serviceMs },
    jitterMs: 0,
    // One named workload, so the engine reports each journey's whole time, waiting included.
    workloads: [{ id: FIXTURE_WORKLOAD, path: ["users", FIXTURE_STATION], arrival_interval_ms: fixture.intervalMs, duration_ms: FIXTURE_DURATION_MS }],
    ...(fixture.random ? { arrivalProcess: "random" as const } : {}),
  };
}

export async function runFixture(fixture: Fixture, signal?: AbortSignal): Promise<FixtureResult | { readonly fixture: Fixture; readonly error: string }> {
  const attempt = await simulate(buildRunRequest(fixtureGraph(), fixtureSettings(fixture)), signal);
  if (attempt.outcome !== "completed") return { fixture, error: attempt.outcome === "unreachable" ? attempt.message : attempt.refusal.message };
  const station = attempt.report.stations.find((candidate) => candidate.station_id === FIXTURE_STATION);
  const journeys = attempt.report.workloads?.find((candidate) => candidate.id === FIXTURE_WORKLOAD);
  if (station === undefined || journeys === undefined || journeys.end_to_end_latency.status !== "available") return { fixture, error: "The engine reported no journey times for the fixture." };
  const latency = journeys.end_to_end_latency;
  const ms = (quantity: string, quantile: number, engine: number): Comparison => {
    const theory = theoreticalTime(fixture, quantile);
    return { quantity, theory, engine, unit: "ms", agrees: withinTolerance(fixture, engine, theory) };
  };
  const rho = (100 * fixture.serviceMs) / fixture.intervalMs;
  const busy = station.utilisation_permille === null ? NaN : station.utilisation_permille / 10;
  return {
    fixture,
    samples: latency.count,
    comparisons: [
      ms("Median", 0.5, latency.median_ms),
      ms("p95", 0.95, latency.p95_ms),
      ms("p99", 0.99, latency.p99_ms ?? latency.max_ms),
      { quantity: "Busy", theory: rho, engine: busy, unit: "%", agrees: Math.abs(busy - rho) <= TOLERANCE.utilisationPoints },
    ],
  };
}

export type FixtureOutcome = Awaited<ReturnType<typeof runFixture>>;

/** Every fixture in turn, so the engine is never asked for more than one at a time. */
export async function runBenchmarks(signal?: AbortSignal): Promise<readonly FixtureOutcome[]> {
  const outcomes: FixtureOutcome[] = [];
  for (const fixture of FIXTURES) {
    if (signal?.aborted) break;
    outcomes.push(await runFixture(fixture, signal));
  }
  return outcomes;
}
