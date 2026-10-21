import { writeBackComparison,writeBackTrial } from './writeBackComparison';
import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';

export function WriteBackTrial({ report,previous=null,stationId,settings,onSettings,stale=false }:{ report:SimulationReport;previous?:SimulationReport | null;stationId:string;settings?:RunSettings;onSettings?:(settings:RunSettings) => void;stale?:boolean }) {
  const cache=report.stations.find(station => station.station_id===stationId)?.cache;
  if (!cache?.write_through && !cache?.write_back) return null;
  const trial=settings ? writeBackTrial(settings,stationId) : null;
  const comparison=writeBackComparison(report,previous,stationId);
  return <details><summary>Write-back trade-off</summary>
    <p>Compare write-through with cache acceptance followed by origin work on the same wiring. Traffic, workers, capacity, TTL and failures stay fixed. Acceptance does not establish persistence.</p>
    {trial && onSettings ? <button type="button" disabled={stale} onClick={() => onSettings(trial)}>Try write-back</button> : null}
    {comparison ? <><ul>{comparison.map((fact,index) => <li key={index}>{fact}</li>)}</ul><small>Equal observation windows and per-workload ingress. Acceptance latency includes accepted writes; successful-journey latency excludes failed and unfinished work. These are separate populations, not a speedup estimate or durability guarantee.</small></> : previous ? <p>Comparison unavailable unless write policy and its cache acceptance point are the only changed executable inputs, with equal complete coverage, matching workload ingress and reconciled counters.</p> : null}
  </details>;
}
