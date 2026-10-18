import type { SimulationReport } from './types';

/** Whole-run workflow evidence belongs to the declared final consumer, not its broker. */
export function consumerAckExplanation(report: SimulationReport, stationId: string): string[] {
  const facts: string[] = [];
  for (const policy of report.model.run.workloads ?? []) {
    if (!policy.async_handoff || policy.consumer_ack_delay_ms == null || policy.path.at(-1) !== stationId) continue;
    const ack = report.workloads?.find(workload => workload.id === policy.id)?.async_handoff?.consumer_ack;
    const scope = `Workload “${policy.id}”, across the observed run:`;
    if (!ack) {
      facts.push(`${scope} consumer acknowledgement evidence is unavailable; it is not inferred from service completions or retained replay events.`);
      continue;
    }
    facts.push(`${scope} ${ack.acknowledged} consumer acknowledgements recorded, ${ack.pending} still waiting at the observation boundary, ${ack.expired} acknowledgement waits cancelled by the workflow deadline. These waits occur after processing and do not occupy this worker.`);
    if (ack.timed_out) facts.push(`${scope} ${ack.timed_out} acknowledgement ${ack.timed_out === 1 ? 'attempt missed' : 'attempts missed'} the separate post-processing budget. These are attempts, not failed-job totals; a later delivery may recover the job. Adding queue space or workers does not change the declared acknowledgement delay or broker outage.`);
    if (ack.redeliveries) facts.push(`${scope} ${ack.redeliveries} additional ${ack.redeliveries === 1 ? 'delivery' : 'deliveries'} scheduled for retained jobs. Processing may repeat; the model does not roll back or deduplicate earlier side effects.`);
  }
  return facts;
}
