/** The targets tab: the run judged against the latency, error and cost targets the reader sets. */

import { useState } from "react";

import { Button, Icon } from "@azmuth-hld/ui";
import { type Graph } from "@azmuth-hld/contracts";

import { useSimulation } from "../../sim/SimulationProvider";
import { pinBaseline, useBaseline } from "../baseline";
import { compareRows, compareWarnings } from "../compare";
import { estimateCost } from "../cost";
import { summarize } from "../summary";
import { browserDownload } from "../../export/download";
import { ciCheckFile, ciCheckFilename } from "../ciCheck";
import { allPass, checkTargets, loadTargets, saveTargets, type Targets } from "../targets";
import { loadPrices, NumberInput, Verdict } from "./shared";

export function TargetsTab({ document }: { readonly document: Graph }) {
  const { report, settings } = useSimulation();
  const graphId = document.graph_id;
  const [targets, setTargets] = useState<Targets>(() => loadTargets(graphId));
  const baseline = useBaseline(graphId);
  const update = (change: Partial<Targets>) => {
    const next = { ...targets, ...change };
    setTargets(next);
    saveTargets(graphId, next);
  };
  const summary = report ? summarize(report) : null;
  const checks = summary ? checkTargets(summary, targets) : [];
  const verdict = allPass(checks);
  const prices = loadPrices();

  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-targets">
        <h3 id="review-targets">Service-level targets</h3>
        <p className="review-hint">Saved in this browser for this design. Leave a field empty to stop checking it.</p>
        <div className="review-grid">
          <NumberInput label="p99 latency at most" unit="ms" value={targets.p99Ms} onChange={(p99Ms) => update({ p99Ms })} testId="target-p99" />
          <NumberInput
            label="Turned away at most"
            unit="%"
            step={0.01}
            value={targets.maxErrorPermille === null ? null : Number((targets.maxErrorPermille / 10).toFixed(4))}
            onChange={(share) => update({ maxErrorPermille: share === null ? null : share * 10 })}
            testId="target-errors"
          />
          <NumberInput label="Throughput at least" unit="/s" value={targets.minThroughputPerS} onChange={(minThroughputPerS) => update({ minThroughputPerS })} testId="target-throughput" />
        </div>
        <div className="review-actions">
          <Button
            size="sm"
            variant="secondary"
            icon="download"
            data-testid="download-ci-check"
            onClick={() => {
              const file = ciCheckFile(document, settings, targets);
              browserDownload.save(ciCheckFilename(document), new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: "application/json;charset=utf-8" }));
            }}
          >
            Download CI check
          </Button>
        </div>
        <p className="review-hint">The file holds this design, these settings and these targets. Commit it and run <code>azmuth-check</code> in CI to fail a change that misses a target.</p>
        {summary === null ? (
          <p className="review-hint">Run the simulation to check these targets.</p>
        ) : (
          <>
            <p className="review-verdict" data-testid="review-verdict" data-pass={verdict === null ? "none" : String(verdict)}>
              <Verdict pass={verdict} /> {verdict === null ? (checks.length ? "Not every target can be judged from this run." : "No target can be judged from this run.") : verdict ? "This run meets every target." : "This run misses at least one target."}
            </p>
            <table className="review-table">
              <thead><tr><th>Target</th><th>Wanted</th><th>This run</th><th /></tr></thead>
              <tbody>
                {checks.map((check) => (
                  <tr key={check.id} data-testid={`target-row-${check.id}`}>
                    <th scope="row">{check.label}</th>
                    <td className="ui-tabular">{check.target}</td>
                    <td className="ui-tabular">{check.actual}</td>
                    <td><Verdict pass={check.pass} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section className="review-section" aria-labelledby="review-compare">
        <h3 id="review-compare">Compare with a baseline</h3>
        <p className="review-hint">Pin this run, change the design or the settings, and read both side by side. Keep the seed and the traffic the same for a fair comparison.</p>
        <div className="review-actions">
          <Button
            size="sm"
            variant="secondary"
            icon="tag"
            disabled={report === null}
            data-testid="pin-baseline"
            onClick={() => {
              if (report) pinBaseline({ graphId, label: `Run at ${new Date().toLocaleTimeString()}`, report, settings });
            }}
          >
            {baseline ? "Pin this run instead" : "Pin this run as baseline"}
          </Button>
          {baseline ? <Button size="sm" variant="ghost" onClick={() => pinBaseline(null)}>Unpin</Button> : null}
        </div>
        {baseline && summary && report ? (
          <>
            {compareWarnings(summarize(baseline.report), summary).map((warning) => (
              <p key={warning} className="review-warning" role="note"><Icon name="warn" size={13} /> {warning}</p>
            ))}
            <table className="review-table" data-testid="compare-table">
              <thead><tr><th>Measure</th><th>Baseline</th><th>Now</th></tr></thead>
              <tbody>
                {compareRows(summarize(baseline.report), summary, {
                  baseline: estimateCost(baseline.report, prices).monthly,
                  current: estimateCost(report, prices).monthly,
                }).map((row) => (
                  <tr key={row.label} data-better={row.better === null ? undefined : String(row.better)}>
                    <th scope="row">{row.label}</th>
                    <td className="ui-tabular">{row.baseline}</td>
                    <td className="ui-tabular">{row.current}{row.better === null ? null : row.better ? " ▲" : " ▼"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="review-hint">▲ better, ▼ worse than the baseline. Pinned: {baseline.label}.</p>
          </>
        ) : null}
      </section>
    </div>
  );
}
