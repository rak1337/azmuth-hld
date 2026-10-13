import type { FrameStation } from './frame';
import type { SimulationReport } from './types';

/** Explanations of observed queue behaviour, without claiming unmodelled upstream blocking. */
export function queueExplanation(report: SimulationReport, station: FrameStation): readonly string[] {
  const metrics = report.stations.find(item => item.station_id === station.id);
  if (!metrics) return ['This run has no metrics for this component.'];
  if (metrics.pass_through) return ['Traffic passes through immediately; this component has no waiting line or worker capacity.'];
  const facts: string[] = [];
  if (station.lowerBound) facts.push('Live queue and worker occupancy are unavailable: no station observation is retained at this time.');
  else if (station.queueDepth > 0) facts.push(`${station.queueDepth} waiting; ${station.busyServers} of ${station.servers} workers occupied at this model time.`);
  else facts.push(`No waiting work at this model time; ${station.busyServers} of ${station.servers} workers occupied.`);
  const limit = report.model.run.queue_capacity;
  facts.push(limit === null ? 'The waiting line is unbounded in this model; overload accumulates as backlog.' : `The waiting line accepts up to ${limit} requests; an arrival to a full line is rejected, ending that journey.`);
  const throughput = report.covered_ms > 0 ? (metrics.completed * 1000 / report.covered_ms).toFixed(1) : null;
  facts.push(`${metrics.arrivals} station arrivals, ${metrics.completed} completions and ${metrics.rejected} rejections over ${report.covered_ms} ms${throughput === null ? '.' : ` (${throughput} completions/s).`}`);
  facts.push('This model rejects or queues work locally. It does not block upstream producers, retry rejected work, or propagate backpressure.');
  return facts;
}
