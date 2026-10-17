import type { ShardMetrics } from '@azmuth-hld/contracts';
export interface ShardDiagnosis { stationId:string; waiting:number; unused:number; lanes:number }
/** Only diagnose canonical capacity-bound keyed waiting plus lanes unused for the entire observation. */
export function shardDiagnoses(shards: readonly ShardMetrics[]): ShardDiagnosis[] {
  const stations=new Map<string,ShardMetrics[]>();
  for (const lane of shards) { const group=stations.get(lane.station_id) ?? [];group.push(lane);stations.set(lane.station_id,group); }
  return [...stations].flatMap(([stationId,lanes]) => {
    if (lanes.some(lane => lane.capacity_waiting === undefined)) return [];
    const waiting=lanes.reduce((sum,lane) => sum+(lane.capacity_waiting ?? 0),0);
    const unused=lanes.filter(lane => lane.busy_ms===0 && lane.utilisation_permille===0).length;
    return waiting>0 && unused>0 ? [{ stationId,waiting,unused,lanes:lanes.length }] : [];
  });
}
