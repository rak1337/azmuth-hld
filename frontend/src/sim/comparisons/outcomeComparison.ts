import type { SimulationReport } from '../types';
/** Hop-limited closures preserve inventory accounting but do not establish workflow success. */
export function supportsOutcomeComparison(report:SimulationReport):boolean {
  return (report.stop==='drained' || report.stop==='duration_reached') && report.covered_ms>0 && report.network.truncated_journeys===0;
}

/** A fully observed explicit time cutoff supports raw counter comparison, not capacity advice. */
export function supportsBoundedWindowComparison(report:SimulationReport):boolean {
  const cutoff=Math.min(report.model.run.duration_ms,report.model.run.max_sim_time_ms);
  return report.covered_ms>0 && report.covered_ms===cutoff && report.network.truncated_journeys===0 && (report.stop==='drained' || report.stop==='duration_reached' || report.stop==='time_budget_exhausted');
}
