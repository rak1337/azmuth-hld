import { failureCauses, failureLabels, terminalFailureCounts } from '../evidence/failureEvidence';
import type { WorkloadMetrics } from '@azmuth-hld/contracts';

export function workloadFailureComparison(before: WorkloadMetrics, after: WorkloadMetrics, runs: readonly [string, string] = ['current', 'doubled workers']): string {
  const a=terminalFailureCounts(before),b=terminalFailureCounts(after);
  if (!a || !b) return `Terminal failure breakdown: ${runs[0]} ${a ? 'available' : 'unavailable'}, ${runs[1]} ${b ? 'available' : 'unavailable'}. Causes are not reconstructed from replay or component attempts.`;
  const changes=failureCauses.filter(key => a[key]>0 || b[key]>0).map(key => `${failureLabels[key].comparison}: ${a[key]} → ${b[key]}`);
  return changes.length ? `Terminal failures — ${changes.join('; ')}. Recovered attempts are excluded.` : 'No terminal failures in either run.';
}
