/** The assumptions tab: how far the answers move with each assumption, and the benchmark fixtures. */

import { Button } from "@azmuth-hld/ui";
import { NOT_MODELLED, type Graph } from "@azmuth-hld/contracts";

import { useSimulation } from "../../sim/SimulationProvider";
import { FIXTURE_DURATION_MS, runBenchmarks, TOLERANCE, type Comparison, type FixtureOutcome } from "../benchmarks";
import {
  sensitivity,
  trafficFactor,
  type SensitivityRow,
} from "../studies";
import { formatPercentile, formatRate, formatShare } from "../summary";

import { useStudy, Verdict } from "./shared";

function formatComparison(comparison: Comparison, value: number): string {
  if (comparison.unit === "%") return `${value.toFixed(1)}%`;
  return `${value.toFixed(value < 100 ? 1 : 0)} ms`;
}

/** Fixtures with a known answer, so a reader can see how closely the engine keeps to queueing theory. */
function Benchmarks() {
  const study = useStudy<readonly FixtureOutcome[]>();
  const outcomes = study.result;
  const verdict = outcomes === null ? null : outcomes.every((outcome) => !("error" in outcome) && outcome.comparisons.every((comparison) => comparison.agrees));
  return (
    <section className="review-section" aria-labelledby="review-benchmarks" data-testid="benchmarks">
      <h3 id="review-benchmarks">Check the engine against theory</h3>
      <p className="review-hint">
        Runs one server with a fixed service time for {String(FIXTURE_DURATION_MS / 60_000)} simulated minutes, where queueing theory knows the answer: even arrivals never wait, and random ones follow the M/D/1 queue. Even arrivals must match exactly; random ones within {String(TOLERANCE.share * 100)}% or {String(TOLERANCE.floorMs)} ms, and the busy share within {String(TOLERANCE.utilisationPoints)} points. Your design is not involved.
      </p>
      <div className="review-actions">
        <Button size="sm" variant="secondary" icon="check" disabled={study.pending} data-testid="benchmarks-run" onClick={() => study.start((signal) => runBenchmarks(signal))}>
          {study.pending ? "Running…" : "Run the benchmarks"}
        </Button>
      </div>
      {outcomes ? (
        <>
          <p className="review-verdict" data-testid="benchmarks-verdict" data-pass={String(verdict)}>
            <Verdict pass={verdict} /> {verdict ? "The engine agrees with theory on every fixture." : "The engine strays from theory on at least one fixture."}
          </p>
          <table className="review-table" data-testid="benchmarks-table">
            <thead><tr><th>Fixture</th><th>Measure</th><th>Theory</th><th>Engine</th><th><span className="ui-visually-hidden">Result</span></th></tr></thead>
            <tbody>
              {outcomes.map((outcome) => "error" in outcome ? (
                <tr key={outcome.fixture.id} data-testid="benchmark-row">
                  <th scope="row">{outcome.fixture.title}</th>
                  <td colSpan={4}>The engine did not run this: {outcome.error}</td>
                </tr>
              ) : outcome.comparisons.map((comparison, index) => (
                <tr key={`${outcome.fixture.id}-${comparison.quantity}`} data-testid="benchmark-row" data-agrees={String(comparison.agrees)}>
                  {index === 0 ? (
                    <th scope="rowgroup" rowSpan={outcome.comparisons.length}>
                      {outcome.fixture.title}
                      <span className="review-benchmarks__samples">{outcome.samples.toLocaleString()} requests</span>
                    </th>
                  ) : null}
                  <td>{comparison.quantity}</td>
                  <td className="ui-tabular">{formatComparison(comparison, comparison.theory)}</td>
                  <td className="ui-tabular">{formatComparison(comparison, comparison.engine)}</td>
                  <td><Verdict pass={comparison.agrees} /></td>
                </tr>
              )))}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

export function AssumptionsTab({ document }: { readonly document: Graph }) {
  const { report, settings } = useSimulation();
  const study = useStudy<readonly SensitivityRow[]>();
  const services = Object.entries(settings.serviceMs).filter((entry): entry is [string, number] => typeof entry[1] === "number");

  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-stated">
        <h3 id="review-stated">What this run assumes</h3>
        <ul className="review-list">
          <li>Service time per kind: {services.map(([kind, ms]) => `${kind.replace(/_/g, " ")} ${String(ms)} ms`).join(", ")}. The design itself carries none; edit them under Settings.</li>
          {(settings.workloads?.length ?? 0) > 0 ? (
            <li data-testid="assumed-arrivals">
              {String(settings.workloads!.length)} {settings.workloads!.length === 1 ? "workload sets" : "workloads set"} the arrivals, {settings.arrivalProcess === "random" ? "randomly spaced" : "evenly spaced"}; the run’s own interval is not used.
              {settings.arrivalProcess === "random" && settings.workloads!.some((workload) => (workload.traffic_windows?.length ?? 0) > 0)
                ? " With random spacing each traffic window sends a random number of requests at random times inside it, so a replay keeps its recorded timing only with even arrivals."
                : ""}
            </li>
          ) : (
            <li data-testid="assumed-arrivals">One arrival every {settings.arrivalIntervalMs} ms ({formatRate(1000 / settings.arrivalIntervalMs)}), {settings.arrivalProcess === "random" ? "randomly spaced" : "evenly spaced"}.</li>
          )}
          <li>{settings.queueCapacity === null ? "Queues never fill." : `Each component queues at most ${String(settings.queueCapacity)} requests.`}</li>
          {(report?.model.assumptions ?? []).map((assumption) => <li key={assumption}>{assumption}</li>)}
        </ul>
      </section>

      <section className="review-section" aria-labelledby="review-sensitivity">
        <h3 id="review-sensitivity">How much the answer leans on them</h3>
        <p className="review-hint">Reruns the design with service times and traffic moved by half in each direction. If p99 or the turned-away count swings a lot, measure that number before trusting the design.</p>
        <div className="review-actions">
          <Button size="sm" variant="secondary" icon="sliders" disabled={study.pending} data-testid="sensitivity-run" onClick={() => study.start((signal) => sensitivity(document, settings, signal))}>
            {study.pending ? "Running…" : "Test sensitivity"}
          </Button>
        </div>
        {study.result ? (
          <table className="review-table" data-testid="sensitivity-table">
            <thead><tr><th>Change</th><th>Arrivals</th><th>p99</th><th>Turned away</th></tr></thead>
            <tbody>
              {study.result.map((row) => {
                const factor = trafficFactor(study.result![0]!.run, row.run);
                return (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.run.ok ? (
                    <>
                      <td className="ui-tabular" data-testid="sensitivity-arrivals">{row.run.summary.arrivals.toLocaleString()}{factor !== null && Math.abs(factor - 1) > 0.005 ? ` (×${factor.toFixed(2)})` : ""}</td>
                      <td className="ui-tabular">{formatPercentile(row.run.summary.p99, row.run.summary)}</td>
                      <td className="ui-tabular">{row.run.summary.rejected.toLocaleString()} ({formatShare(row.run.summary.errorPermille)})</td>
                    </>
                  ) : <td colSpan={3}>{row.run.message}</td>}
                </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </section>

      <Benchmarks />

      <section className="review-section" aria-labelledby="review-not-modelled">
        <h3 id="review-not-modelled">What the engine does not model</h3>
        <ul className="review-list" data-testid="not-modelled">
          {NOT_MODELLED.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </section>
    </div>
  );
}
