import type { WorkloadMetrics } from '@azmuth-hld/contracts';
import { failureCauses, failureLabels, terminalFailureCounts } from './evidence/failureEvidence';
/** Never reconstruct full-run causes from a retained trace suffix. */
export function workloadFailures(workload: WorkloadMetrics): string {
  const counts = terminalFailureCounts(workload);
  if (!counts) return 'Rejection breakdown unavailable';
  if (workload.rejected === 0) return 'No rejections';
  return failureCauses.filter(key => counts[key] > 0).map(key => `${counts[key]} ${failureLabels[key].summary}`).join('; ');
}
