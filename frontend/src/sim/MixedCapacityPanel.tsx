import { useEffect, useRef, useState } from 'react';
import type { Graph } from '@azmuth-hld/contracts';
import type { RunSettings } from './runInputs';
import { runMixedSweep, type MixedSweepPoint } from './mixedSweep';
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
    {points.length ? <table aria-label="Mixed-load sweep results"><thead><tr><th>Demand</th><th>Entered</th><th>Done</th><th>Rejected</th><th>Active</th><th>p95</th><th>Status</th></tr></thead><tbody>{points.map(({ factor,attempt }) => {
      if (attempt.outcome !== 'completed') return <tr key={factor}><th>{factor}×</th><td colSpan={6}>{attempt.outcome === 'unreachable' ? attempt.message : attempt.refusal.message}</td></tr>;
      const report = attempt.report;
      const complete = report.stop === 'duration_reached' || report.stop === 'drained';
      return <tr key={factor}><th>{factor}×<small>{report.model.run.workloads?.map(workload => `${workload.id}: ${workload.arrival_interval_ms} ms`).join('; ')}</small></th><td>{report.network.ingress_arrivals}</td><td>{report.network.completed}</td><td>{report.network.rejected}</td><td>{report.network.in_system}</td><td>{report.network.end_to_end_latency.status === 'available' ? `${report.network.end_to_end_latency.p95_ms} ms` : 'Unavailable'}</td><td>{complete ? 'Complete' : 'Incomplete'} · {report.covered_ms} ms</td></tr>;
    })}</tbody></table> : null}
    <small>Counts and latency come from the Rust engine. Incomplete runs have different observation coverage and must not be treated as comparable capacity evidence. This sweep does not claim a safe capacity limit or recommend scaling.</small>
  </details>;
}
