import { supportsBoundedWindowComparison } from './outcomeComparison';
import type { LinkMetrics } from '@azmuth-hld/contracts';
import type { RunSettings } from './runInputs';
import type { SimulationReport } from './types';
import { updateSharedLinks } from './sharedWireSettings';
export function doubledWireSettings(settings: RunSettings, link: LinkMetrics): RunSettings | null {
  const rate = link.bandwidth_bytes_per_sec;
  if (rate == null || rate <= 0 || !Number.isSafeInteger(rate * 2)) return null;
  const workloads = settings.workloads ?? [];
  const owner = workloads.find(workload => workload.link_delays?.some(item => item.from === link.from && item.to === link.to));
  if (!owner) return null;
  const links = owner.link_delays!.map(item => item.from === link.from && item.to === link.to ? { ...item,bandwidth_bytes_per_sec:rate * 2 } : item);
  return { ...settings,workloads:updateSharedLinks(workloads,owner.id,links) };
}
/** Compare actual runs only when all inputs except this wire's bandwidth match. */
export function wireComparison(current: SimulationReport, previous: SimulationReport | null, from: string, to: string): string | null {
  if (!previous || !supportsBoundedWindowComparison(previous) || !supportsBoundedWindowComparison(current) || current.model.graph_id !== previous.model.graph_id || current.model.revision !== previous.model.revision || current.covered_ms !== previous.covered_ms) return null;
  const baseline = previous.links?.find(link => link.from === from && link.to === to);
  const now = current.links?.find(link => link.from === from && link.to === to);
  if (!baseline || !now || baseline.bandwidth_bytes_per_sec === now.bandwidth_bytes_per_sec) return null;
  const signature = (report: SimulationReport) => JSON.stringify({ ...report.model,run:{ ...report.model.run,workloads:report.model.run.workloads?.map(workload => ({ ...workload,link_delays:workload.link_delays?.map(link => link.from === from && link.to === to ? { ...link,bandwidth_bytes_per_sec:null } : link) })) } });
  if (signature(current) !== signature(previous)) return null;
  return `Actual comparison: wire waiting ${baseline.waiting} → ${now.waiting}; processed deliveries ${baseline.deliveries} → ${now.deliveries}; completed journeys ${previous.network.completed} → ${current.network.completed}, rejected ${previous.network.rejected} → ${current.network.rejected}, active ${previous.network.in_system} → ${current.network.in_system}. Same model, traffic, seed and observation window; only this wire's bandwidth changed. These are observed-window counters, not a safe capacity limit.`;
}
