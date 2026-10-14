import { journeyOf, type FrameIndex } from './frame';

/** Select an observed journey; never borrow a request from another named workload. */
export function workloadReplayRequest(index: FrameIndex, workloadId: string | null): number | null {
  const candidates = index.trace.filter(event => workloadId === null || event.workload_id === workloadId);
  let best: { request: number; visits: number; time: number } | null = null;
  for (const event of candidates.filter(event => event.kind === 'journey_end').slice(0, 200)) {
    const journey = journeyOf(index, event.request);
    if (journey?.complete && (best === null || journey.visits.length > best.visits || (journey.visits.length === best.visits && journey.totalMs > best.time))) {
      best = { request: event.request, visits: journey.visits.length, time: journey.totalMs };
    }
  }
  // A suffix can still show a partial visit; the existing replay marks its timing unavailable.
  return best?.request ?? candidates[0]?.request ?? null;
}
