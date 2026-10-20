import type { RequestJourney } from './frame';

export interface FlowStep {
  request: number;
  stationId: string;
  toStationId: string | null;
  kind: 'wait' | 'process' | 'transfer' | 'finish' | 'unknown' | 'reject' | 'retry' | 'ack' | 'handoff' | 'admission' | 'consumer_ack' | 'redelivery' | 'limited' | 'lease_expired' | 'read_quorum';
  /** Actual expired attempts still processing at this step timestamp. */
  expiredProcessing?: number;
  measuredMs: number | null;
  timeMs: number;
  durationMs: number;
  endProgress?: number;
}

/** Readable presentation of reported visits. Transfer duration is visual pacing, never model latency. */
export function flowSteps(journey: RequestJourney): FlowStep[] {
  const steps: FlowStep[] = [];
  for (const [i, visit] of journey.visits.entries()) {
    const processingUnknown=visit.processingReported===false || visit.serviceStartMs!==null && visit.servedMs===null;
    const base = { request:visit.request,stationId: visit.stationId, toStationId: null };
    if (visit.admissionPhase) steps.push({ ...base,kind:'admission',measuredMs:visit.admissionPhase.endMs===null ? null : visit.admissionPhase.endMs-visit.admissionPhase.startMs,timeMs:visit.admissionPhase.startMs,durationMs:1300 });
    const admittedWait=visit.waitedMs==null ? null : visit.waitedMs-(visit.admissionPhase?.endMs!=null ? visit.admissionPhase.endMs-visit.admissionPhase.startMs : 0);
    if ((admittedWait ?? 0)>0) steps.push({ ...base,kind:'wait',measuredMs:admittedWait,timeMs:visit.admissionPhase?.endMs ?? visit.arrivalMs,durationMs:1300 });
    if (!visit.hopLimited && !visit.retainedBroker && ((!visit.rejected && !visit.attemptFailed) || visit.serviceStartMs !== null)) steps.push({ ...base, kind: processingUnknown ? 'unknown' : visit.consumerAckPhase && visit.servedMs!==null ? 'process' : visit.rejected && visit.servedMs !== null ? 'process' : visit.completionKnown === false || visit.arrivalKnown === false && visit.servedMs === null ? 'unknown' : 'process', measuredMs: processingUnknown ? null : visit.consumerAckPhase && visit.servedMs!==null ? visit.servedMs : visit.rejected && visit.servedMs !== null ? visit.servedMs : visit.completionKnown === false ? null : visit.servedMs ?? (visit.arrivalKnown === false ? null : visit.dwellMs), timeMs: visit.serviceStartMs ?? visit.arrivalMs, durationMs: 1100 });
    if (visit.asyncAcceptedMs != null) steps.push({ ...base,kind:'handoff',measuredMs:0,timeMs:visit.asyncAcceptedMs,durationMs:1100 });
    if (visit.consumerAckPhase) steps.push({ ...base,kind:'consumer_ack',measuredMs:visit.consumerAckPhase.endMs===null ? null : visit.consumerAckPhase.endMs-visit.consumerAckPhase.startMs,timeMs:visit.consumerAckPhase.startMs,durationMs:1300 });
    if (visit.readQuorumPhase) steps.push({ ...base,kind:'read_quorum',measuredMs:visit.readQuorumPhase.endMs===null?null:visit.readQuorumPhase.endMs-visit.readQuorumPhase.startMs,timeMs:visit.readQuorumPhase.startMs,durationMs:1300 });
    if (visit.writeAckPhase) steps.push({ ...base,kind:'ack',measuredMs:visit.writeAckPhase.endMs === null ? null : visit.writeAckPhase.endMs-visit.writeAckPhase.startMs,timeMs:visit.writeAckPhase.startMs,durationMs:1300 });
    if (visit.cancelledTransfer) steps.push({ ...base,toStationId:visit.cancelledTransfer.toStationId,kind:'transfer',measuredMs:visit.cancelledTransfer.endMs-visit.cancelledTransfer.startMs,timeMs:visit.cancelledTransfer.startMs,durationMs:1000,endProgress:visit.cancelledTransfer.progress });
    if (visit.visibilityExpiredMs != null) {
      const processing=steps.find(step => step.request===visit.request && step.kind==='process');
      if (processing?.kind==='process' && visit.serviceStartMs!==null) processing.measuredMs=Math.max(0,Math.min(visit.physicalServiceEndMs ?? visit.visibilityExpiredMs,visit.visibilityExpiredMs)-visit.serviceStartMs);
      steps.push({ ...base,kind:'lease_expired',measuredMs:0,timeMs:visit.visibilityExpiredMs,durationMs:1300 });
    }
    if (visit.retryPhase) steps.push({ ...base,stationId:visit.consumerRedelivery ? visit.redeliveryBrokerId ?? '' : base.stationId,kind:visit.consumerRedelivery ? 'redelivery' : 'retry',measuredMs:visit.retryPhase.endMs-visit.retryPhase.startMs,timeMs:visit.retryPhase.startMs,durationMs:1300 });
    const next = journey.visits[i + 1];
    if (next && !visit.retryPhase) steps.push({ ...base, toStationId: next.stationId, kind: 'transfer', measuredMs: visit.completionKnown === false || next.arrivalKnown === false ? null : Math.max(0, next.arrivalMs - visit.serviceEndMs), timeMs: visit.serviceEndMs, durationMs: 1000 });
  }
  const last = journey.visits.at(-1);
  if (last) steps.push({ request:last.request,stationId: last.stationId, toStationId: last.cancelledTransfer?.toStationId ?? null,endProgress:last.cancelledTransfer?.progress, kind: journey.hopLimited ? 'limited' : last.rejected ? 'reject' : 'finish', measuredMs: (journey.complete || journey.hopLimited) && journey.visits.every(visit => visit.arrivalKnown !== false && visit.completionKnown !== false) ? journey.totalMs : null, timeMs: last.serviceEndMs, durationMs: 1300 });
  for (const step of steps) step.expiredProcessing=journey.visits.filter(visit => visit.visibilityExpiredMs!=null && visit.serviceStartMs!==null && visit.serviceStartMs<visit.visibilityExpiredMs && visit.visibilityExpiredMs<=step.timeMs && (visit.physicalServiceEndMs==null || step.timeMs<visit.physicalServiceEndMs)).length;
  return steps;
}

export function flowStepAt(steps: readonly FlowStep[], elapsed: number): { index: number; progress: number } {
  let start = 0;
  for (const [index, step] of steps.entries()) {
    if (elapsed < start + step.durationMs) return { index, progress: Math.max(0, (elapsed - start) / step.durationMs) };
    start += step.durationMs;
  }
  return { index: Math.max(0, steps.length - 1), progress: 1 };
}
