import { validPhysicalReadShape } from './settings/physicalReadSettings';
import { validBrokerRestarts } from './settings/brokerRestartSettings';
import { workloadHops } from './workloadWiring';
import type { Workload, TrafficWindow, CacheRule, LinkDelay, DependencyOutage } from "@azmuth-hld/contracts";
import type { RunSettings } from './runInputs';

export interface WorkloadProfile {
  name: string;
  readQuorumCopies?:number;
  physicalReadQuorum?:Workload["physical_read_quorum"];
  consumerRedelivery?:Workload["consumer_redelivery"];
  consumerAckTimeoutMs?:number;
  consumerVisibilityMs?:number;
  consumerAckDelayMs?:number;
  backpressure?:string[];
  asyncHandoff?:string;
  writeAckCopies?:number;
  synchronousCallers?:string[];
  circuitBreakers?:Workload["circuit_breakers"];
  failover?:Workload["failover"];
  retry?:Workload["retry"];
  deadlineMs?:number;
  sharded?: boolean;
  readConsistency?:Workload["read_consistency"];
  replication?: Workload["replication"];
  partitionKey?: string;
  partitionKeySpace?: number;
  partitionHotKeyPermille?: number;
  operation?: Workload["operation"];
  queueTimeoutMs?: number;
  path?: string[];
  trafficWindows?: TrafficWindow[];
  cacheRules?: CacheRule[];
  linkDelays?: LinkDelay[];
  outages?: DependencyOutage[];
  brokerRestarts?: NonNullable<Workload["broker_restarts"]>;
  source?: string;
  target?: string;
  arrivalIntervalMs: number;
  durationMs: number;
}
const key = (graphId: string) => `azmuth:workloads:v1:${graphId}`;
const whole = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
function valid(value: unknown): value is WorkloadProfile {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<WorkloadProfile>;
  if (p.brokerRestarts!==undefined && !validBrokerRestarts(p.brokerRestarts,p.path)) return false;
  if (p.consumerRedelivery != null && ((p.consumerAckTimeoutMs===undefined && p.consumerVisibilityMs===undefined) || !Number.isInteger(p.consumerRedelivery.max_redeliveries) || p.consumerRedelivery.max_redeliveries<1 || p.consumerRedelivery.max_redeliveries>8 || !whole(p.consumerRedelivery.backoff_ms) || p.consumerRedelivery.backoff_ms>86400000)) return false;
  if (p.consumerVisibilityMs !== undefined && (!whole(p.consumerVisibilityMs) || p.consumerVisibilityMs>86400000 || p.consumerAckDelayMs===undefined || p.consumerRedelivery==null || p.consumerAckTimeoutMs!==undefined)) return false;
  if (p.consumerAckTimeoutMs !== undefined && (!whole(p.consumerAckTimeoutMs) || p.consumerAckTimeoutMs>86400000 || p.consumerAckDelayMs===undefined)) return false;
  if (p.consumerAckDelayMs !== undefined && (!Number.isSafeInteger(p.consumerAckDelayMs) || p.consumerAckDelayMs<0 || p.consumerAckDelayMs>86400000 || !p.asyncHandoff || p.path?.at(-2)!==p.asyncHandoff)) return false;
  if (p.backpressure !== undefined && (!Array.isArray(p.backpressure) || !p.path || new Set(p.backpressure).size!==p.backpressure.length || p.backpressure.some(id => typeof id!=="string" || !p.path!.slice(1).includes(id) || p.path!.filter(node => node===id).length!==1))) return false;
  if (p.asyncHandoff !== undefined && (typeof p.asyncHandoff !== "string" || !p.path || (!p.path.slice(1,-1).includes(p.asyncHandoff) && !(p.operation==='write' && p.path[0]===p.asyncHandoff && p.cacheRules?.some(rule => rule.node_id===p.asyncHandoff && rule.write_policy==='write_back'))) || p.path.filter(id => id===p.asyncHandoff).length!==1)) return false;
  if (p.physicalReadQuorum != null && (!validPhysicalReadShape(p.physicalReadQuorum,p.path) || p.operation==='write' || p.readQuorumCopies!=null || p.readConsistency==='primary_at_arrival' || p.asyncHandoff!=null || p.retry!=null || p.failover?.length || p.circuitBreakers?.length || p.backpressure?.length)) return false;
  if (p.readQuorumCopies !== undefined && (!whole(p.readQuorumCopies) || p.readQuorumCopies>4294967295 || p.operation==="write")) return false;
  if (p.writeAckCopies !== undefined && (!whole(p.writeAckCopies) || p.writeAckCopies>4294967295 || p.operation!=="write")) return false;
  if (p.synchronousCallers !== undefined && (!Array.isArray(p.synchronousCallers) || !p.path || p.synchronousCallers.some(id => typeof id !== "string" || !p.path!.slice(0,-1).includes(id) || !(p.path!.filter(candidate => candidate === id).length === 1 || p.path![0] === id && p.path!.at(-1) === id && p.path!.filter(candidate => candidate === id).length === 2)) || new Set(p.synchronousCallers).size !== p.synchronousCallers.length)) return false;
  if (p.retry != null && (!Number.isInteger(p.retry.max_retries) || p.retry.max_retries<1 || p.retry.max_retries>8 || !whole(p.retry.backoff_ms) || p.retry.backoff_ms>86400000 || p.operation==='write')) return false;
  if (p.deadlineMs !== undefined && (!whole(p.deadlineMs) || p.deadlineMs>86400000)) return false;
  if (p.sharded !== undefined && typeof p.sharded !== "boolean") return false;
  if (p.readConsistency !== undefined && p.readConsistency !== "eventual" && p.readConsistency !== "primary_at_arrival") return false;
  if (p.replication !== undefined && (!Array.isArray(p.replication) || p.replication.length>32 || !p.replication.every(rule => rule != null && typeof rule.primary==='string' && rule.primary.length>0 && typeof rule.replica==='string' && rule.replica.length>0 && rule.primary!==rule.replica && Number.isSafeInteger(rule.lag_ms) && rule.lag_ms>=0 && rule.lag_ms<=86400000))) return false;
  if (p.partitionHotKeyPermille !== undefined && (!Number.isInteger(p.partitionHotKeyPermille) || p.partitionHotKeyPermille<0 || p.partitionHotKeyPermille>1000 || (p.partitionKeySpace ?? 0)<2)) return false;
  if (p.partitionKeySpace !== undefined && (!whole(p.partitionKeySpace) || p.partitionKeySpace > 1000000 || p.partitionKey !== undefined)) return false;
  if (p.partitionKey !== undefined && (typeof p.partitionKey !== "string" || p.partitionKey.length === 0 || new TextEncoder().encode(p.partitionKey).length > 128)) return false;
  if (p.operation !== undefined && p.operation !== "read" && p.operation !== "write") return false;
  if (p.queueTimeoutMs !== undefined && (!whole(p.queueTimeoutMs) || p.queueTimeoutMs > 86400000)) return false;
  if (p.path !== undefined && (!Array.isArray(p.path) || p.path.length < 2 || p.path.length > 64 || !p.path.every(id => typeof id === 'string' && id.length > 0) || p.path[0] !== p.source || p.path.at(-1) !== p.target)) return false;
  if (p.failover !== undefined && (!Array.isArray(p.failover) || p.failover.length>32 || !p.path || !p.failover.every(rule => rule != null && typeof rule.primary==='string' && typeof rule.backup==='string' && rule.backup.length>0 && p.path!.indexOf(rule.primary)>0 && p.path!.filter(id => id===rule.primary).length===1 && !p.path!.includes(rule.backup)) || new Set(p.failover.map(rule => rule.primary)).size!==p.failover.length)) return false;
  if (p.circuitBreakers !== undefined && (!p.path || !Array.isArray(p.circuitBreakers) || p.circuitBreakers.length>32 || !p.circuitBreakers.every(rule => rule != null && typeof rule.node_id==='string' && (p.path!.slice(1).includes(rule.node_id) || p.failover?.some(item => item.backup===rule.node_id)) && Number.isInteger(rule.failure_threshold) && rule.failure_threshold>=1 && rule.failure_threshold<=1000 && whole(rule.cooldown_ms) && rule.cooldown_ms<=86400000) || new Set(p.circuitBreakers.map(rule => rule.node_id)).size!==p.circuitBreakers.length)) return false;
  if (p.trafficWindows !== undefined) {
    if (!p.path || !Array.isArray(p.trafficWindows) || p.trafficWindows.length > 32) return false;
    let previous = 0;
    for (const window of p.trafficWindows) {
      if (!window || !Number.isSafeInteger(window.start_ms) || window.start_ms < previous || !whole(window.end_ms) || window.end_ms <= window.start_ms || !whole(window.arrival_interval_ms) || !whole(p.durationMs) || window.end_ms > p.durationMs) return false;
      previous = window.end_ms;
    }
  }
  if (p.cacheRules !== undefined) {
    if (!p.path || !Array.isArray(p.cacheRules) || p.cacheRules.length > p.path.length) return false;
    const nodes = new Set<string>();
    for (const rule of p.cacheRules) {
      if (rule?.node_id===p.asyncHandoff && (p.operation!=='write' || rule.write_policy!=='write_back')) return false;
      if (rule?.write_policy !== undefined && (!['invalidate','write_through','write_back'].includes(rule.write_policy) || rule.write_policy!=='invalidate' && rule.capacity_entries==null || rule.write_policy==='write_back' && p.operation==='write' && p.asyncHandoff!==rule.node_id)) return false;
      if (rule?.ttl_ms != null && (!whole(rule.ttl_ms) || rule.ttl_ms>86400000 || rule.capacity_entries==null)) return false;
      if (rule?.capacity_entries != null && (!whole(rule.capacity_entries) || rule.capacity_entries>10000 || rule.hit_permille!==0)) return false;
      if (rule?.hit_return_to != null && (typeof rule.hit_return_to !== 'string' || rule.hit_return_to !== p.path.at(-1))) return false;
      if (!rule || typeof rule.node_id !== 'string' || !p.path.slice(0, -1).includes(rule.node_id) || nodes.has(rule.node_id) || !Number.isSafeInteger(rule.hit_permille) || rule.hit_permille < 0 || rule.hit_permille > 1000) return false;
      nodes.add(rule.node_id);
    }
  }
  if (p.linkDelays !== undefined) {
    if (!p.path || !Array.isArray(p.linkDelays) || p.linkDelays.length > workloadHops({ physical_read_quorum:p.physicalReadQuorum,path:p.path,cache_rules:p.cacheRules,failover:p.failover }).length) return false;
    const links = new Set<string>();
    for (const link of p.linkDelays) {
      if (!link || typeof link.from !== 'string' || typeof link.to !== 'string' || !workloadHops({ physical_read_quorum:p.physicalReadQuorum,path:p.path,cache_rules:p.cacheRules,failover:p.failover }).some(hop => hop.from===link.from && hop.to===link.to) || !Number.isSafeInteger(link.latency_ms) || link.latency_ms < 0 || link.latency_ms > 86_400_000) return false;
      const payload = link.payload_bytes ?? 0;
      const region = link.cross_region_ms ?? 0;
      const bandwidth = link.bandwidth_bytes_per_sec;
      if (!Number.isSafeInteger(payload) || payload < 0 || payload > 1_073_741_824 || !Number.isSafeInteger(region) || region < 0 || region > 86_400_000 || (bandwidth != null && (!whole(bandwidth) || Math.ceil(payload * 1000 / bandwidth) > 86_400_000))) return false;
      const pair = JSON.stringify([link.from, link.to]);
      if (links.has(pair)) return false;
      links.add(pair);
    }
  }
  if (p.outages !== undefined) {
    if (!p.path || !Array.isArray(p.outages) || p.outages.length > 32) return false;
    for (const outage of p.outages) {
      if (!outage || !(p.path.includes(outage.node_id) || p.failover?.some(rule => rule.backup===outage.node_id) || p.replication?.some(rule => rule.primary===outage.node_id || rule.replica===outage.node_id)) || !Number.isSafeInteger(outage.start_ms) || outage.start_ms < 0 || !whole(outage.end_ms) || outage.end_ms <= outage.start_ms || outage.end_ms > 86_400_000) return false;
    }
  }
  return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.length <= 80 && whole(p.arrivalIntervalMs) && whole(p.durationMs) &&
    (p.source === undefined || typeof p.source === 'string') && (p.target === undefined || typeof p.target === 'string') && Boolean(p.source) === Boolean(p.target);
}
export function readProfiles(graphId: string): WorkloadProfile[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key(graphId)) ?? '[]');
    return Array.isArray(raw) ? raw.filter(valid).slice(0, 30) : [];
  } catch { return []; }
}
/** Read the latest storage before modifying it, rather than overwriting another tab's saved profiles. */
export function saveProfile(graphId: string, settings: RunSettings): WorkloadProfile[] {
  const profile: WorkloadProfile = { name: settings.id.trim(), source: settings.pathSource, target: settings.pathTarget, arrivalIntervalMs: settings.arrivalIntervalMs, durationMs: settings.durationMs };
  return saveRecord(graphId, profile);
}

export function saveWorkloadProfile(graphId: string, workload: Workload): WorkloadProfile[] {
  return saveRecord(graphId, { name: workload.id, physicalReadQuorum:workload.physical_read_quorum ? { ...workload.physical_read_quorum,targets:[...workload.physical_read_quorum.targets] } : undefined, readQuorumCopies:workload.read_quorum_copies ?? undefined, consumerRedelivery:workload.consumer_redelivery ? { ...workload.consumer_redelivery } : undefined, consumerVisibilityMs:workload.consumer_visibility_ms ?? undefined, consumerAckTimeoutMs:workload.consumer_ack_timeout_ms ?? undefined, consumerAckDelayMs:workload.consumer_ack_delay_ms ?? undefined, backpressure:workload.backpressure ? [...workload.backpressure] : undefined, asyncHandoff:workload.async_handoff ?? undefined, writeAckCopies:workload.write_ack_copies ?? undefined, synchronousCallers:workload.synchronous_callers ? [...workload.synchronous_callers] : undefined, circuitBreakers:workload.circuit_breakers?.map(rule => ({ ...rule })), failover:workload.failover?.map(rule => ({ ...rule })), retry:workload.retry ? { ...workload.retry } : undefined, deadlineMs:workload.deadline_ms ?? undefined, sharded:workload.sharded, readConsistency:workload.read_consistency, replication:workload.replication?.map(rule => ({ ...rule })), partitionKey:workload.partition_key ?? undefined, partitionKeySpace:workload.partition_key_space ?? undefined, partitionHotKeyPermille:workload.partition_hot_key_permille ?? undefined, operation:workload.operation, queueTimeoutMs: workload.queue_timeout_ms ?? undefined, source: workload.path[0], target: workload.path.at(-1), path: [...workload.path], trafficWindows: workload.traffic_windows?.map(window => ({ ...window })), cacheRules: workload.cache_rules?.map(rule => ({ ...rule })), linkDelays: workload.link_delays?.map(link => ({ ...link })), brokerRestarts:workload.broker_restarts?.map(window => ({ ...window })), outages: workload.outages?.map(outage => ({ ...outage })), arrivalIntervalMs: workload.arrival_interval_ms, durationMs: workload.duration_ms });
}

function saveRecord(graphId: string, profile: WorkloadProfile): WorkloadProfile[] {
  if (!valid(profile)) throw new Error('Give the workload a name and valid traffic settings before saving.');
  const profiles = readProfiles(graphId);
  const existing = profiles.findIndex(p => p.name === profile.name);
  if (existing >= 0) profiles[existing] = profile;
  else { if (profiles.length >= 30) throw new Error('This drawing already has 30 profiles. Remove one before saving another.'); profiles.push(profile); }
  localStorage.setItem(key(graphId), JSON.stringify(profiles));
  return profiles;
}
export function removeProfile(graphId: string, name: string): WorkloadProfile[] {
  const profiles = readProfiles(graphId).filter(profile => profile.name !== name);
  localStorage.setItem(key(graphId), JSON.stringify(profiles));
  return profiles;
}
export function applyProfile(settings: RunSettings, profile: WorkloadProfile): RunSettings {
  return { ...settings, workloads: profile.path ? [{ id: profile.name, physical_read_quorum:profile.physicalReadQuorum ? { ...profile.physicalReadQuorum,targets:[...profile.physicalReadQuorum.targets] } : undefined, read_quorum_copies:profile.readQuorumCopies, consumer_redelivery:profile.consumerRedelivery ? { ...profile.consumerRedelivery } : undefined, consumer_visibility_ms:profile.consumerVisibilityMs, consumer_ack_timeout_ms:profile.consumerAckTimeoutMs, consumer_ack_delay_ms:profile.consumerAckDelayMs, backpressure:profile.backpressure ? [...profile.backpressure] : undefined, async_handoff:profile.asyncHandoff, write_ack_copies:profile.writeAckCopies, synchronous_callers:profile.synchronousCallers ? [...profile.synchronousCallers] : undefined, circuit_breakers:profile.circuitBreakers?.map(rule => ({ ...rule })), failover:profile.failover?.map(rule => ({ ...rule })), retry:profile.retry ? { ...profile.retry } : undefined, deadline_ms:profile.deadlineMs, sharded:profile.sharded, read_consistency:profile.readConsistency, replication:profile.replication?.map(rule => ({ ...rule })), partition_key:profile.partitionKey, partition_key_space:profile.partitionKeySpace, partition_hot_key_permille:profile.partitionHotKeyPermille, operation:profile.operation, queue_timeout_ms: profile.queueTimeoutMs, path: [...profile.path], traffic_windows: profile.trafficWindows?.map(window => ({ ...window })), cache_rules: profile.cacheRules?.map(rule => ({ ...rule })), link_delays: profile.linkDelays?.map(link => ({ ...link })), broker_restarts:profile.brokerRestarts?.map(window => ({ ...window })), outages: profile.outages?.map(outage => ({ ...outage })), arrival_interval_ms: profile.arrivalIntervalMs, duration_ms: profile.durationMs }] : undefined, id: profile.name, pathSource: profile.path ? undefined : profile.source, pathTarget: profile.path ? undefined : profile.target, arrivalIntervalMs: profile.arrivalIntervalMs, durationMs: Math.max(profile.durationMs, ...[...(profile.outages ?? []),...(profile.brokerRestarts ?? [])].map(outage => outage.end_ms)) };
}
