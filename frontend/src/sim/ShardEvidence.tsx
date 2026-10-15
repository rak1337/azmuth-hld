import { memo } from 'react';
import type { SimulationReport } from './types';
export const ShardEvidence = memo(function ShardEvidence({ report }: { report:SimulationReport }) {
  if (!report.shards?.length) return null;
  const lanes=[...report.shards].sort((a,b) => b.keyed_waiting-a.keyed_waiting || (b.utilisation_permille ?? 0)-(a.utilisation_permille ?? 0)).slice(0,20);
  return <details><summary>Database shard evidence</summary>
    <table aria-label="Database shard evidence"><thead><tr><th>Database / shard</th><th>Occupancy</th><th>Service completions</th><th>Keyed waiting</th></tr></thead><tbody>{lanes.map(lane => <tr key={`${lane.station_id}:${lane.shard}`}><th>{lane.station_id} / {lane.shard+1}</th><td>{lane.utilisation_permille == null ? 'Unavailable' : `${lane.utilisation_permille/10}%`}</td><td>{lane.completed}</td><td>{lane.keyed_waiting}</td></tr>)}</tbody></table>
    <small>Showing up to 20 lanes with the most keyed waiting and occupancy. Occupancy covers the observed run; waiting is measured at its end. Unkeyed requests waiting for any lane remain in the shared component queue and are not assigned here. These are processing lanes, not replicas or consistency measurements.</small>
  </details>;
});
