import type { FrameStation } from './frame';
import type { SimulationReport } from './types';
import { consumerAckExplanation } from './consumerAckExplanation';

/** Separate live occupancy, full-run failed attempts and terminal journey outcomes. */
export function queueExplanation(report: SimulationReport, station: FrameStation): readonly string[] {
  const metrics = report.stations.find(item => item.station_id === station.id);
  if (!metrics) return ['This run has no metrics for this component.'];
  const facts: string[] = [];
  if (metrics.broker_retained!=null) facts.push(`Broker retained-message inventory at the observation boundary: ${metrics.broker_retained}. This is accepted job retention, separate from this component's local waiting depth and consumer worker occupancy.`);
  else if (report.model.run.workloads?.some(workload => workload.async_handoff===station.id) && report.model.stations.find(item => item.id===station.id)?.kind==='queue') facts.push('Queue-level retained-message inventory is unavailable in this report; it is not inferred from the local waiting line.');
  const restart=metrics.broker_restarts;
  if (restart) facts.push(`Physical broker across the observed run: ${restart.crashes} crashes, ${restart.recoveries} restart completions, ${restart.message_survivals} retained-message survivals across crashes, ${restart.message_losses ?? 'unavailable'} lost records and ${restart.interrupted_visits} unaccepted visits interrupted. Delivered completions after loss: ${restart.orphaned_completions ?? 'unavailable'}; ACKs ignored after loss: ${restart.ignored_acks ?? 'unavailable'}. These physical counts are not summed across workload summaries.`);
  else if (report.model.run.workloads?.some(workload => workload.broker_restarts?.some(window => window.node_id===station.id))) facts.push('Queue-level broker restart evidence is unavailable in this report; requested crash windows do not establish executed crashes or message survival.');

  const backpressure=report.model.run.workloads?.some(workload => workload.backpressure?.length) ?? false;
  const target=report.model.run.workloads?.some(workload => workload.backpressure?.includes(station.id) || workload.failover?.some(rule => rule.backup===station.id && workload.backpressure?.includes(rule.primary))) ?? false;
  if (metrics.pass_through) facts.push('Traffic passes through when available; this component has no waiting line or worker capacity.');
  else {
    if (station.lowerBound) facts.push('Live queue and worker occupancy are unavailable: no station observation is retained at this time.');
    else if (station.queueDepth > 0) facts.push(`${station.queueDepth} waiting; ${station.busyServers} of ${station.servers} workers occupied at this model time.`);
    else facts.push(`No waiting work at this model time; ${station.busyServers} of ${station.servers} workers occupied.`);
    const limit = report.model.run.queue_capacity;
    if (target && limit!==null) facts.push(`The waiting line accepts up to ${limit} requests. Selected admission-backpressure workloads wait outside a full queue while retaining the sender worker; other arrivals that need to wait are rejected.`);
    else facts.push(limit === null ? 'The waiting line is unbounded in this model; overload accumulates as backlog.' : `The waiting line accepts up to ${limit} requests. An arrival that needs to wait is rejected when it is full; a configured read retry may schedule another attempt.`);
  }
  const throughput = !metrics.pass_through && report.covered_ms > 0 ? (metrics.completed * 1000 / report.covered_ms).toFixed(1) : null;
  facts.push(`${metrics.arrivals} component attempts, ${metrics.completed} service completions and ${metrics.rejected} failed or cancelled visits over ${report.covered_ms} ms${throughput === null ? '.' : ` (${throughput} completions/s).`} These are visits, not terminal journey totals.`);
  if ((metrics.hop_limited ?? 0)>0) facts.push(`Across the observed run, ${metrics.hop_limited} visits ended here at the hop limit before local service. These closed visits are excluded from remaining component inventory at the observation boundary.`);
  else if (metrics.hop_limited==null && report.network.truncated_journeys>0) facts.push('The whole-run hop-limited visit breakdown is unavailable in this older report; remaining component inventory at the observation boundary cannot be confirmed.');
  if (metrics.cache) {
    const cache=metrics.cache;
    facts.push(`Logical cache across the observed run: hits ${cache.hits}, misses ${cache.misses}, successful read fills ${cache.fills}, LRU evictions ${cache.evictions}, expirations ${cache.expired ?? 'unavailable'}. At the observation boundary, ${cache.entries} of ${cache.capacity_entries} keys are resident; pending fills: ${cache.pending_fills}.`);
    facts.push(`Participating writes: ${cache.writes}; resident-key invalidations: ${cache.invalidations}; discarded fills after intervening writes or during cache outages: ${cache.discarded_fills}; fills abandoned by failed or hop-limited journeys: ${cache.abandoned_fills}. Fills are logical state changes, not reported network packets or stored values.`);
    if (cache.write_back) facts.push(`Write-back across the observed run: ${cache.write_back.accepted} writes accepted into the cache; ${cache.write_back.completed} downstream origin jobs completed, ${cache.write_back.failed} failed and ${cache.write_back.pending} remain pending. Acceptance may precede origin completion; failed origin jobs do not roll back resident cache keys. These are independent jobs using the actual wired path, not durable persistence or coalesced flushes.`);
    const writes=cache.write_through;
    if (writes) facts.push(`Logical write-through across the observed run: successful write fills ${writes.filled}; pending fills ${writes.pending}; fills discarded after intervening writes or cache outages ${writes.discarded}; fills abandoned by failed or hop-limited write journeys ${writes.abandoned}. These populate logical keys; they are separate from read misses and do not establish stored-value consistency or an atomic cache/origin transaction.`);
    else if (report.model.run.workloads?.some(workload => workload.cache_rules?.some(rule => rule.node_id===station.id && rule.write_policy==='write_through'))) facts.push('Logical write-through evidence is unavailable in this report; successful write fills are not inferred from service completions.');
  } else if (report.model.run.workloads?.some(workload => workload.cache_rules?.some(rule => rule.node_id===station.id && rule.capacity_entries!=null))) facts.push('Logical cache-content evidence is unavailable in this report; contents and fills are not inferred from the retained replay.');
  const counts=metrics.rejection_counts;
  if (counts) {
    if (counts.consumer_visibility_timeout) facts.push(`${counts.consumer_visibility_timeout} delivered visits left the waiting line when their visibility leases expired. This is separate from the retained job's terminal outcome.`);
    if (counts.queue_full) facts.push(`${counts.queue_full} ${counts.queue_full === 1 ? "attempt" : "attempts"} refused by queue capacity. A larger waiting line stores more backlog; it does not add workers or increase their processing capacity.`);
    if (counts.queue_timeout) facts.push(`${counts.queue_timeout} waiting attempts expired before a worker was reserved. A longer waiting deadline changes abandonment, not processing capacity.`);
    if (counts.unavailable) facts.push(`${counts.unavailable} attempts refused during declared outages. More workers do not remove the outage admission window.`);
    if (counts.deadline) facts.push(`${counts.deadline} component visits cancelled by end-to-end deadlines.`);
  } else if (metrics.rejected > 0) facts.push('Failure breakdown unavailable in this report; causes are not reconstructed from the replay trace.');
  if (metrics.retries_scheduled !== undefined && metrics.retries_scheduled > 0) facts.push(`${metrics.retries_scheduled} retry attempts scheduled after failures at this component; they may still be pending at the observation boundary.`);
  else if (metrics.retries_scheduled === undefined && report.model.run.workloads?.some(workload => workload.retry && (workload.path.includes(station.id) || workload.failover?.some(rule => rule.backup === station.id)))) facts.push('Component retry count unavailable in this report.');
  facts.push(backpressure ? 'Selected stop-and-wait admission paths retain sender workers until the next component accepts the request. Transfers outside full queues are separate from local waiting depth; queue timeouts and workflow deadlines still apply. Acceptance feedback is instantaneous.' : 'This run does not block upstream producers: admission backpressure is not enabled. Bounded read retries can recover failed attempts; terminal outcomes are reported per journey.');
  facts.push(...consumerAckExplanation(report,station.id));
  return facts;
}
