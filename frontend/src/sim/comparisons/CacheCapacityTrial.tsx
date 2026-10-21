import { cacheCapacityComparison,largerCacheTrial } from './cacheCapacityComparison';
import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';

export function CacheCapacityTrial({ report,previous=null,stationId,settings,onSettings,stale=false }:{ report:SimulationReport;previous?:SimulationReport | null;stationId:string;settings?:RunSettings;onSettings?:(settings:RunSettings) => void;stale?:boolean }) {
  const cache=report.stations.find(station => station.station_id===stationId)?.cache;
  if (!cache) return null;
  const comparison=cacheCapacityComparison(report,previous,stationId);
  const trial=settings ? largerCacheTrial(settings,stationId) : null;
  return <details><summary>Cache capacity trial</summary>
    <p>Double this cache’s declared key capacity and rerun the same workloads. CPU workers, traffic, TTL, write behaviour, wires and failures stay fixed. The drawing is unchanged.</p>
    {cache.evictions>0 && trial && onSettings ? <button type="button" disabled={stale} onClick={() => onSettings(trial)}>Try twice the cache keys</button> : <p>{cache.evictions===0 ? 'No LRU evictions were observed in this run.' : 'A participating content cache must fit twice its key capacity within the model limit.'}</p>}
    {comparison ? <>
      <p>Observed key capacity {comparison.before.capacity_entries} → {comparison.after.capacity_entries}; read hits {comparison.before.hits} → {comparison.after.hits}, misses {comparison.before.misses} → {comparison.after.misses}, LRU evictions {comparison.before.evictions} → {comparison.after.evictions}.</p>
      <ul>{comparison.workloads.map(workload => <li key={workload.id}>{workload.description}</li>)}</ul>
      <small>Equal observation coverage and per-workload ingress. Cache counters cover actual lookups, which may change when routing or progress changes. Completed-request latency excludes failed and unfinished work. This trial changes logical key capacity; it does not establish a production memory budget or safe capacity limit.</small>
    </> : previous ? <p>Comparison unavailable unless capacity alone doubled with complete equal coverage, the same workload ingress and the required cache evidence.</p> : null}
  </details>;
}
