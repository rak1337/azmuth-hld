import type { DependencyOutage,Graph,Workload } from '@azmuth-hld/contracts';
import { validBrokerRestarts } from './brokerRestartSettings';

export function BrokerRestartControls({ graph,workload,onChange }:{ graph:Graph;workload:Workload;onChange:(windows:DependencyOutage[]) => void }) {
  const queues=graph.nodes.filter(node => node.kind==='queue' && workload.path.includes(node.id));
  const windows=workload.broker_restarts ?? [];
  if (!queues.length && !windows.length) return null;
  const start=windows.filter(window => window.node_id===queues[0]?.id).reduce((end,window) => Math.max(end,window.end_ms),Math.floor(workload.duration_ms/4));
  return <details className="workload-burst"><summary>Durable broker restarts</summary>
    {windows.map((window,index) => <fieldset key={index}><legend>Restart {index+1}</legend>
      <label>Queue<select aria-label={`Restart queue ${index+1} in ${workload.id}`} value={window.node_id} onChange={event => onChange(windows.map((item,i) => i===index ? { ...item,node_id:event.target.value } : item))}>{queues.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}</select></label>
      {([['start_ms','Crash',0],['end_ms','Recovery',1]] as const).map(([field,label,min]) => <label key={field}>{label} (ms)<input type="number" aria-label={`${label} for restart ${index+1} in ${workload.id}`} min={min} max={86400000} step={1} value={window[field]} onChange={event => { const value=Number(event.target.value);if (Number.isSafeInteger(value) && value>=min && value<=86400000) onChange(windows.map((item,i) => i===index ? { ...item,[field]:value } : item)); }} /></label>)}
      <button type="button" aria-label={`Remove restart ${index+1} from ${workload.id}`} onClick={() => onChange(windows.filter((_,i) => i!==index))}>Remove restart</button>
    </fieldset>)}
    {!validBrokerRestarts(windows,workload.path) ? <p role="alert">Recovery must follow each crash. Restart windows on the same queue must not overlap.</p> : null}
    <button type="button" disabled={!queues.length || windows.length>=32 || start>=86400000} onClick={() => onChange([...windows,{ node_id:queues[0]!.id,start_ms:start,end_ms:Math.min(86400000,start+Math.max(1,Math.floor(workload.duration_ms/4))) }])}>Add durable broker restart</button>
    <small>Crashes stop unaccepted broker work. Accepted messages survive under a simulated persistence assumption; consumer work already outside the broker continues. Lease clocks and job deadlines keep running. Windows affect all traffic using this queue; the observation window expands through recovery. Save pattern preserves the scenario.</small>
  </details>;
}
