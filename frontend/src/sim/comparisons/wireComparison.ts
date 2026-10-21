import { supportsBoundedWindowComparison } from './outcomeComparison';
import type { LinkMetrics, Workload } from '@azmuth-hld/contracts';
import type { RunSettings } from '../runInputs';
import type { SimulationReport } from '../types';
import { updateSharedLinks } from '../settings/sharedWireSettings';
/** A reply without its own declaration inherits the forward read connection's settings. */
function configuredWire(workloads: readonly Workload[], link: Pick<LinkMetrics, 'from' | 'to' | 'reply'>) {
  const direct=workloads.find(workload => workload.link_delays?.some(item => item.from===link.from && item.to===link.to));
  if (direct) return {owner:direct,from:link.from,to:link.to};
  if (!link.reply) return null;
  const forward=workloads.find(workload => workload.path.at(-2)===link.to && workload.physical_read_quorum?.targets.includes(link.from) && workload.link_delays?.some(item => item.from===link.to && item.to===link.from));
  return forward ? {owner:forward,from:link.to,to:link.from} : null;
}
function hasInheritedReply(workloads: readonly Workload[], from: string, to: string): boolean {
  return workloads.some(workload => workload.path.at(-2)===from && workload.physical_read_quorum?.targets.includes(to)) && !workloads.some(workload => workload.link_delays?.some(link => link.from===to && link.to===from));
}
export function doubledWireSettings(settings: RunSettings, link: LinkMetrics): RunSettings | null {
  const rate = link.bandwidth_bytes_per_sec;
  if (rate == null || rate <= 0 || !Number.isSafeInteger(rate * 2)) return null;
  const workloads = settings.workloads ?? [];
  const wire=configuredWire(workloads,link);
  if (!wire) return null;
  const links = wire.owner.link_delays!.map(item => item.from === wire.from && item.to === wire.to ? { ...item,bandwidth_bytes_per_sec:rate * 2 } : item);
  return { ...settings,workloads:updateSharedLinks(workloads,wire.owner.id,links) };
}
/** Compare actual runs only when all inputs except this wire's bandwidth match. */
export function wireComparison(current: SimulationReport, previous: SimulationReport | null, from: string, to: string): string | null {
  if (!previous || !supportsBoundedWindowComparison(previous) || !supportsBoundedWindowComparison(current) || current.model.graph_id !== previous.model.graph_id || current.model.revision !== previous.model.revision || current.covered_ms !== previous.covered_ms) return null;
  const baseline = previous.links?.find(link => link.from === from && link.to === to);
  const now = current.links?.find(link => link.from === from && link.to === to);
  if (!baseline || !now || baseline.bandwidth_bytes_per_sec === now.bandwidth_bytes_per_sec) return null;
  const wire=configuredWire(current.model.run.workloads ?? [],now),oldWire=configuredWire(previous.model.run.workloads ?? [],baseline);
  if (!wire || !oldWire || wire.from!==oldWire.from || wire.to!==oldWire.to) return null;
  const signature = (report: SimulationReport) => JSON.stringify({ ...report.model,run:{ ...report.model.run,workloads:report.model.run.workloads?.map(workload => ({ ...workload,link_delays:workload.link_delays?.map(link => link.from === wire.from && link.to === wire.to ? { ...link,bandwidth_bytes_per_sec:null } : link) })) } });
  if (signature(current) !== signature(previous)) return null;
  const scope=hasInheritedReply(current.model.run.workloads ?? [],wire.from,wire.to) ? "only this read connection's configured bandwidth changed; its reply channel inherits that bandwidth. Directions serialize independently" : "only this wire's bandwidth changed";
  return `Actual comparison: wire waiting ${baseline.waiting} → ${now.waiting}; processed deliveries ${baseline.deliveries} → ${now.deliveries}; completed journeys ${previous.network.completed} → ${current.network.completed}, rejected ${previous.network.rejected} → ${current.network.rejected}, active ${previous.network.in_system} → ${current.network.in_system}. Same model, traffic, seed and observation window; ${scope}. These are observed-window counters, not a safe capacity limit.`;
}
