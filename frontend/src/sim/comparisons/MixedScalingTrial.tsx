import { useEffect,useRef,useState } from 'react';
import type { Graph } from '@azmuth-hld/contracts';
import type { RunSettings } from '../runInputs';
import type { SimulationAttempt } from '../client';
import { compareMixedScaling,runMixedScaling,scalingCandidate } from '../mixedScaling';

export function MixedScalingTrial({ graph,settings }:{ graph:Graph;settings:RunSettings }) {
  const candidates=graph.nodes.filter(node => settings.workloads?.some(workload => workload.path.includes(node.id)) && scalingCandidate(graph,node.id));
  const [selected,setSelected]=useState('');
  const id=candidates.some(node => node.id===selected) ? selected : candidates[0]?.id ?? '';
  const key=JSON.stringify({ graph,settings,id });
  const [result,setResult]=useState<{ key:string;attempts:SimulationAttempt[] } | null>(null);
  const [running,setRunning]=useState(false);
  const [error,setError]=useState('');
  const controller=useRef<AbortController | null>(null);
  useEffect(() => { controller.current?.abort();setRunning(false);setError('');return () => controller.current?.abort(); },[key]);
  const run=async () => {
    controller.current?.abort();
    const request=new AbortController();controller.current=request;
    setRunning(true);setError('');setResult(null);
    try { const attempts=await runMixedScaling(graph,settings,id,request.signal);if (!request.signal.aborted) setResult({ key,attempts }); }
    catch (cause) { if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'Scaling trial failed.'); }
    finally { if (controller.current===request) setRunning(false); }
  };
  const attempts=result?.key===key ? result.attempts : [];
  const comparison=compareMixedScaling(attempts[0],attempts[1],id);
  const effort=(count:number | null,accepted:number | null) => count===null || accepted===null || accepted<=0 ? 'unavailable' : (count/accepted).toFixed(2);
  const refusal=attempts.find(attempt => attempt.outcome!=='completed');
  return <details><summary>Try twice the workers</summary>
    <p>Run the same workload mix twice, doubling one component’s service replicas or worker concurrency. Demand, queues, wires, failures, seed and observation stay fixed. The drawing is unchanged.</p>
    <label>Component<select aria-label="Mixed scaling component" value={id} disabled={running || !candidates.length} onChange={event => setSelected(event.target.value)}>{candidates.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}</select></label>
    <button type="button" disabled={running || !id} onClick={() => { void run(); }}>{running ? 'Running scaling trial…' : 'Compare current and doubled workers'}</button>
    {running ? <button type="button" onClick={() => { controller.current?.abort();setRunning(false); }}>Cancel scaling trial</button> : null}
    {!candidates.length ? <p>No participating service or worker can be doubled within model limits.</p> : null}
    {error ? <p role="alert">{error}</p> : null}
    {refusal ? <p>{refusal.outcome==='unreachable' ? refusal.message : refusal.outcome==='refused' ? refusal.refusal.message : 'Trial unavailable'}</p> : null}
    {comparison ? <><p>{comparison.verdict==='improved' ? 'Observed improvement with no measured workload regression.' : comparison.verdict==='tradeoff' ? 'Some workload outcomes worsened. Scaling is not a clear improvement.' : 'No measured benefit from doubling this component.'}</p>
      <div className="sim-evidence-table" role="region" aria-label="Worker scaling comparison" tabIndex={0}><table aria-label="Mixed scaling workload comparison"><thead><tr><th>Workload</th><th>Done</th><th>Rejected</th><th>Active</th><th>Completed p95</th></tr></thead><tbody>{comparison.workloads.map(item => <tr key={item.id}><th>{item.id}{item.before.producerAccepted!==null ? <small>Producer accepted {item.before.producerAccepted} → {item.after.producerAccepted ?? 'unknown'}; acknowledgement p95 {item.before.producerP95 ?? 'unknown'} → {item.after.producerP95 ?? 'unknown'} ms</small> : null}{item.before.redeliveries!==null ? <small>Additional deliveries {item.before.redeliveries} → {item.after.redeliveries ?? 'unknown'}; per accepted job {effort(item.before.redeliveries,item.before.producerAccepted)} → {effort(item.after.redeliveries,item.after.producerAccepted)}.</small> : null}{item.before.acknowledgementTimeouts!==null ? <small>Missed acknowledgements {item.before.acknowledgementTimeouts} → {item.after.acknowledgementTimeouts ?? 'unknown'}; per accepted job {effort(item.before.acknowledgementTimeouts,item.before.producerAccepted)} → {effort(item.after.acknowledgementTimeouts,item.after.producerAccepted)}.</small> : null}</th><td>{item.before.completed} → {item.after.completed}</td><td>{item.before.rejected} → {item.after.rejected}<small>{item.failureExplanation}</small></td><td>{item.before.active} → {item.after.active}</td><td>{item.before.p95 ?? 'unknown'} → {item.after.p95 ?? 'unknown'} ms</td></tr>)}</tbody></table></div>
      <small>Each pair shows current → doubled workers over equal coverage. Completed-request latency excludes failed and unfinished work. Redelivery and acknowledgement-timeout effort are compared per accepted job when both runs accepted work. This is one controlled trial, not a safe capacity limit or cost recommendation.</small></> : attempts.length===2 ? <p>Comparison unavailable: the runs need complete equal coverage without hop-limited endings, identical demand, a single verified capacity change and the counters required by configured acknowledgement/redelivery policies.</p> : null}
    {result && result.key!==key ? <p>Inputs changed. Run the scaling trial again.</p> : null}
  </details>;
}
