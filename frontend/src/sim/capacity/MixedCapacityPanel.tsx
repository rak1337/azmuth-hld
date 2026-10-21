import { physicalReadSummary } from '../physicalReadSummary';
import { supportsOutcomeComparison } from '../comparisons/outcomeComparison';
import { MixedScalingTrial } from '../comparisons/MixedScalingTrial';
import { asyncHandoffSummary } from '../asyncHandoffSummary';
import { writeAckSummary } from '../writeAckSummary';
import { CircuitEvidence } from '../evidence/CircuitEvidence';
import { ReplicationEvidence } from '../evidence/ReplicationEvidence';
import { ShardEvidence } from '../evidence/ShardEvidence';
import { workloadFailures } from '../workloadFailures';
import { useEffect, useRef, useState } from 'react';
import type { Graph } from '@azmuth-hld/contracts';
import type { SimulationReport } from '../types';
import type { RunSettings } from '../runInputs';
import { compareMixedWorkloads, runMixedSweep, type MixedSweepPoint } from '../mixedSweep';
export function MixedCapacityPanel({ graph, settings }: { graph: Graph; settings: RunSettings }) {
  const [result,setResult] = useState<{ key:string; points:MixedSweepPoint[] } | null>(null);
  const [running,setRunning] = useState(false);
  const [error,setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const key = JSON.stringify({ graph,settings });
  useEffect(() => { controller.current?.abort(); setRunning(false); return () => controller.current?.abort(); },[key]);
  const points = result?.key === key ? result.points : [];
  const run = async () => {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setRunning(true); setError(''); setResult(null);
    try { const answers = await runMixedSweep(graph,settings,request.signal); if (!request.signal.aborted) setResult({ key,points:answers }); }
    catch (cause) { if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'The sweep could not finish.'); }
    finally { if (controller.current === request) setRunning(false); }
  };
  return <details className="capacity-shell"><summary className="sim-panel__subtitle">Mixed-load sweep</summary>
    <p>Compare ½×, 1×, 2× and 4× demand across all selected paths. Steady and burst intervals scale together; service, queues, wires, failures, seed and observation stay fixed. Intervals round up to whole milliseconds, with a minimum of 1 ms.</p>
    <button type="button" disabled={running} onClick={() => { void run(); }}>{running ? 'Running mixed sweep…' : 'Run mixed-load sweep'}</button>
    {running ? <button type="button" onClick={() => { controller.current?.abort(); setRunning(false); }}>Cancel sweep</button> : null}
    {error ? <p role="alert">{error}</p> : null}
    {result && result.key !== key ? <p>Inputs changed. Run again to compare the current mix.</p> : null}
    {points.length ? <div className="sim-evidence-table" role="region" aria-label="Demand sweep comparison" tabIndex={0}><table aria-label="Mixed-load sweep results"><thead><tr><th>Demand</th><th>Entered</th><th>Done</th><th>Rejected</th><th>Active</th><th>p95</th><th>Status</th></tr></thead><tbody>{points.map(({ factor,attempt }) => {
      if (attempt.outcome !== 'completed') return <tr key={factor}><th>{factor}×</th><td colSpan={6}>{attempt.outcome === 'unreachable' ? attempt.message : attempt.refusal.message}</td></tr>;
      const report = attempt.report;
      const complete = supportsOutcomeComparison(report);
      return <tr key={factor}><th>{factor}×<small>{report.model.run.workloads?.map(workload => `${workload.id}: ${workload.arrival_interval_ms} ms`).join('; ')}</small></th><td>{report.network.ingress_arrivals}</td><td>{report.network.completed}</td><td>{report.network.rejected}</td><td>{report.network.in_system}</td><td>{report.network.end_to_end_latency.status === 'available' ? `${report.network.end_to_end_latency.p95_ms} ms` : 'Unavailable'}</td><td>{report.network.truncated_journeys>0 ? `${report.network.truncated_journeys} hop limited` : complete ? 'Complete' : 'Incomplete'} · {report.covered_ms} ms<SweepEvidence report={report} graph={graph} factor={factor} baseline={points.find(point => point.factor === 1)?.attempt} attempt={attempt} /></td></tr>;
    })}</tbody></table></div> : null}
    <MixedScalingTrial graph={graph} settings={settings} />
    <small>Counts and latency come from the Rust engine. Budget-stopped and hop-limited runs must not be treated as comparable workflow capacity evidence. This sweep does not claim a safe capacity limit or recommend scaling.</small>
  </details>;
}

function SweepEvidence({ report, graph, factor, baseline, attempt }: { report: SimulationReport; graph: Graph; factor: number; baseline:MixedSweepPoint["attempt"] | undefined; attempt:MixedSweepPoint["attempt"] }) {
  const comparisons = factor === 1 ? [] : compareMixedWorkloads(baseline,attempt);
  const percent = (value:number) => `${(value*100).toFixed(1)}%`;
  const label = (id:string) => graph.nodes.find(node => node.id === id)?.label ?? id;
  const queues = report.series.map(series => ({ series,peak:Math.max(0,...series.buckets.map(bucket => bucket.max_queue_depth)) })).filter(item => item.peak > 0).sort((a,b) => b.peak - a.peak).slice(0,5);
  const wires = [...(report.links ?? [])].filter(link => link.waiting > 0).sort((a,b) => b.waiting - a.waiting).slice(0,5);
  return <details><summary>Evidence at {factor}×</summary>
    {report.network.truncated_journeys>0 ? <p>Ending counts include {report.network.truncated_journeys} hop-limited closures, not successful full workflows. This point cannot support capacity advice.</p> : null}
    {factor === 1 ? null : comparisons.length ? <><ul aria-label={`Changes versus 1× at ${factor}×`}>{comparisons.map(item => <li key={item.id}><strong>{item.id}</strong>: completed throughput {item.baseline.completedPerSecond.toFixed(1)} → {item.current.completedPerSecond.toFixed(1)} journeys/s; entered {item.baseline.enteredPerSecond.toFixed(1)} → {item.current.enteredPerSecond.toFixed(1)} journeys/s. Rejected {percent(item.baseline.rejected)} → {percent(item.current.rejected)} of entered journeys; active at cutoff {percent(item.baseline.active)} → {percent(item.current.active)}. Completed-journey p95 {item.baseline.p95Ms === null ? "unavailable" : `${item.baseline.p95Ms} ms`} → {item.current.p95Ms === null ? "unavailable" : `${item.current.p95Ms} ms`}.{item.throughputLimited ? " More entered traffic produced no completion-throughput gain and a larger failed or unfinished share. Inspect the component, wire and dependency evidence below before choosing a change." : ""}</li>)}</ul><small>Compared with 1× over the same observed duration; throughput divides engine-reported journey counts by that full window, including drain time. Latency excludes unfinished and rejected journeys; a lower p95 alone does not establish improvement. These observations do not identify a scaling remedy.</small></> : <p>Comparison with 1× is unavailable: both runs need complete equal observation coverage, no hop-limited endings and matching workloads with entered journeys.</p>}
    {report.workloads?.length ? <ul aria-label={`Workload outcomes at ${factor}×`}>{report.workloads.map(workload => <li key={workload.id}><strong>{workload.id}</strong>: {workload.completed} {report.network.truncated_journeys>0 ? "ended" : "completed"}, {workload.rejected} rejected, {workload.in_system} active of {workload.ingress_arrivals} entered. {workloadFailures(workload)}. {asyncHandoffSummary(workload,report.network.truncated_journeys>0)} {report.model.run.workloads?.find(input => input.id===workload.id)?.physical_read_quorum ? physicalReadSummary(workload) : null} {report.model.run.workloads?.find(input => input.id===workload.id)?.write_ack_copies != null ? writeAckSummary(workload) : null} {workload.retries_scheduled ?? "Unavailable"} retries scheduled; {workload.failovers ?? "Unavailable"} failovers. p95 {workload.end_to_end_latency.status === 'available' ? `${workload.end_to_end_latency.p95_ms} ms` : 'unavailable'}.</li>)}</ul> : null}
    {queues.length ? <ul aria-label={`Component queues at ${factor}×`}>{queues.map(({ series,peak }) => <li key={series.station_id}>{label(series.station_id)}: peak waiting queue {peak}. {report.stations.find(station => station.station_id === series.station_id)?.rejected ?? 0} rejected arrivals.</li>)}</ul> : <p>{report.series.length ? "No component waiting queue was observed." : "Component queue observations are unavailable."}</p>}
    {wires.length ? <ul aria-label={`Wire queues at ${factor}×`}>{wires.map(link => <li key={`${link.from}:${link.to}`}>{label(link.from)} → {label(link.to)}: {link.waiting} waiting for bandwidth at the observation boundary. More component workers cannot increase this wire’s configured bandwidth.</li>)}</ul> : <p>{report.links === undefined ? "Wire queue observations are unavailable." : "No wire bandwidth queue remained at the observation boundary."}</p>}
    <CircuitEvidence report={report} /><ReplicationEvidence report={report} /><ShardEvidence report={report} />
    <small>Showing up to five largest component queue peaks and five wire queues. Queue peaks cover the observed run; wire waiting is a snapshot at its end. These are different measurements, not a single pressure score.</small>
  </details>;
}
