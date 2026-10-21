import { distributedKeyTrial, shardComparison } from '../comparisons/shardComparison';
import type { RunSettings } from '../runInputs';
import { shardDiagnoses } from '../shardDiagnosis';
import { memo } from 'react';
import type { SimulationReport } from '../types';
export const ShardEvidence = memo(function ShardEvidence({ report, previous=null, settings, onSettings, stale=false }: { report:SimulationReport; previous?:SimulationReport | null; settings?:RunSettings; onSettings?:(settings:RunSettings) => void; stale?:boolean }) {
  if (!report.shards?.length) return null;
  const lanes=[...report.shards].sort((a,b) => b.keyed_waiting-a.keyed_waiting || (b.utilisation_permille ?? 0)-(a.utilisation_permille ?? 0)).slice(0,20);
  const capacityKnown=lanes.some(lane => lane.capacity_waiting !== undefined);
  const diagnoses=shardDiagnoses(report.shards);
  const trials=(settings?.workloads ?? []).filter(workload => workload.partition_key!=null && diagnoses.some(item => workload.path.includes(item.stationId)) || workload.partition_hot_key_permille!=null && report.shards?.some(lane => workload.path.includes(lane.station_id) && (lane.capacity_waiting ?? 0)>0));
  const comparisons=(report.model.run.workloads ?? []).map(workload => shardComparison(report,previous,workload.id)).filter(Boolean);
  return <details><summary>Database shard evidence</summary>
    {comparisons.map(comparison => <p key={comparison}>{comparison}</p>)}
    {onSettings && settings ? trials.slice(0,5).map(workload => <p key={workload.id}><button type="button" disabled={stale} onClick={() => { const next=distributedKeyTrial(settings,workload.id); if (next) onSettings(next); }}>{workload.partition_key!=null ? 'Try 64 keys' : 'Try uniform keys'}: {workload.id}</button> {workload.partition_key!=null ? 'Changes this workload’s fixed-key assumption to a seeded 64-key space' : 'Removes this workload’s hot-key share within its existing key space'}; keeps demand and shard count fixed.</p>) : null}
    {diagnoses.slice(0,5).map(item => <p key={item.stationId}><strong>{item.stationId}: keyed contention</strong>. {item.waiting} keyed requests ready for service are held by occupied lanes while {item.unused} of {item.lanes} lanes recorded no busy time during the observed window. Those unused lanes cannot process a key bound to another lane. Compare key distribution or per-key demand in a fresh run; adding shards alone does not guarantee higher throughput for one key.</p>)}
    <table aria-label="Database shard evidence"><thead><tr><th>Database / shard</th><th>Occupancy</th><th>Service completions</th><th>Keyed waiting</th>{capacityKnown ? <th>Capacity wait</th> : null}</tr></thead><tbody>{lanes.map(lane => <tr key={`${lane.station_id}:${lane.shard}`}><th>{lane.station_id} / {lane.shard+1}</th><td>{lane.utilisation_permille == null ? 'Unavailable' : `${lane.utilisation_permille/10}%`}</td><td>{lane.completed}</td><td>{lane.keyed_waiting}</td>{capacityKnown ? <td>{lane.capacity_waiting ?? "Unavailable"}</td> : null}</tr>)}</tbody></table>
    <small>Showing up to 20 lanes with the most keyed waiting and occupancy. Occupancy covers the observed run; waiting is measured at its end. Unkeyed requests waiting for any lane remain in the shared component queue and are not assigned here. Capacity waiting excludes requests blocked on replica freshness or paused by an outage. Older reports without this classification cannot establish hot-key contention. These are processing lanes, not replicas or consistency measurements.</small>
  </details>;
});
