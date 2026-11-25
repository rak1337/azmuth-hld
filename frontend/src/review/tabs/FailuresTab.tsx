/** The failures tab: drills that take one component down and report what the engine saw. */

import { useMemo } from "react";

import { Button } from "@azmuth-hld/ui";
import { type Graph } from "@azmuth-hld/contracts";

import { useSimulation } from "../../sim/SimulationProvider";
import {
  failureDrills,
  planDrills,
  STUDY_DURATION_MS,
  withWorkload,
  type DrillResult,
} from "../studies";
import { formatPercentile, formatShare } from "../summary";

import { failed, useStudy } from "./shared";

export function FailuresTab({ document }: { readonly document: Graph }) {
  const { settings, updateSettings, armReplay } = useSimulation();
  const plan = useMemo(() => planDrills(document, settings), [document, settings]);
  const drills = useStudy<readonly DrillResult[]>();
  const label = (id: string) => document.nodes.find((node) => node.id === id)?.label ?? id;

  if (plan === null) {
    return <div className="review-tab"><p className="review-hint">Wire at least two components to run failure drills.</p></div>;
  }
  return (
    <div className="review-tab">
      <section className="review-section" aria-labelledby="review-drills">
        <h3 id="review-drills">Failure drills</h3>
        <p className="review-hint">
          Sends your traffic along the longest path, {plan.path.map(label).join(" → ")}, and breaks its last component, {label(plan.dependency)}, in different ways. Each drill is a {STUDY_DURATION_MS / 1000}-second engine run.
          {plan.backup === null ? ` Add a second ${document.nodes.find((node) => node.id === plan.dependency)?.kind.replace(/_/g, " ") ?? "copy"} wired from ${label(plan.caller)} to drill failover too.` : ""}
        </p>
        <div className="review-actions">
          <Button size="sm" variant="primary" icon="alert" disabled={drills.pending} data-testid="drills-run" onClick={() => drills.start((signal) => failureDrills(document, settings, plan, signal))}>
            {drills.pending ? "Running drills…" : drills.result ? "Run the drills again" : "Run the drills"}
          </Button>
        </div>
        {drills.result ? (
          <ol className="review-drills" data-testid="drill-results">
            {drills.result.map((drill) => (
              <li key={drill.id} className="review-drill" data-testid={`drill-${drill.id}`}>
                <div className="review-drill__head">
                  <strong>{drill.title}</strong>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="play"
                    onClick={() => {
                      armReplay();
                      updateSettings({ ...withWorkload(settings, drill.workload), maxTraceEvents: settings.maxTraceEvents, bucketMs: settings.bucketMs });
                    }}
                  >
                    Watch
                  </Button>
                </div>
                <p className="review-hint">{drill.change}</p>
                {drill.run.ok ? (
                  <dl className="review-facts ui-tabular">
                    <div><dt>p99</dt><dd>{formatPercentile(drill.run.summary.p99, drill.run.summary)}</dd></div>
                    <div><dt>Turned away</dt><dd>{drill.run.summary.rejected.toLocaleString()} ({formatShare(drill.run.summary.errorPermille)})</dd></div>
                    {drill.retries ? <div><dt>Retries</dt><dd>{drill.retries.toLocaleString()}</dd></div> : null}
                    {drill.circuitBlocked ? <div><dt>Blocked by breaker</dt><dd>{drill.circuitBlocked.toLocaleString()}</dd></div> : null}
                    {drill.deadlineExpired ? <div><dt>Past deadline</dt><dd>{drill.deadlineExpired.toLocaleString()}</dd></div> : null}
                    {drill.timedOut ? <div><dt>Calls timed out</dt><dd>{drill.timedOut.toLocaleString()}</dd></div> : null}
                    {drill.failovers ? <div><dt>Failed over</dt><dd>{drill.failovers.toLocaleString()}</dd></div> : null}
                  </dl>
                ) : failed(drill.run)}
              </li>
            ))}
          </ol>
        ) : null}
        <p className="review-hint">
          {plan.wire === null
            ? `Set a timeout and retries on the wire from ${label(plan.caller)} to ${label(plan.dependency)} and the retry storm runs against that wire instead of retrying the outage.`
            : `Every drill runs the ${String(plan.wire.timeoutMs)} ms timeout declared on the wire from ${label(plan.caller)} to ${label(plan.dependency)}. A timed-out call keeps running at ${label(plan.dependency)} and is not counted.`}
        </p>
      </section>
    </div>
  );
}
