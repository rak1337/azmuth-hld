import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ViewportPortal } from '@xyflow/react';
import type { Node, NodeId } from '@azmuth-hld/contracts';
import { NODE_HEIGHT, NODE_WIDTH, pointAlongRoute } from '../graph/layout';
import type { Point } from '../graph/model';
import { buildFrame, journeyOf, type FrameIndex } from './frame';

import { flowSteps, flowStepAt } from './flowReplayPlan';
import { useSimulation } from './SimulationProvider';
import './flowReplay.css';

import { workloadReplayRequest } from './workloadReplay';

type Props = { layout: Readonly<Record<NodeId, Point>>; hopRoutes: ReadonlyMap<string, readonly Point[]>; nodes: readonly Node[] };

export function FlowReplay(props: Props) {
  const { lens, frameIndex, selectedRequest, selectRequest, runCount, pause } = useSimulation();
  const [workload, setWorkload] = useState<string | null>(null);
  const workloadIds = frameIndex?.report.model.run.workloads?.map(item => item.id) ?? [];
  const selectedWorkload = selectedRequest === null ? undefined : frameIndex?.trace.find(event => event.request === selectedRequest)?.workload_id;
  const effectiveWorkload = selectedWorkload ?? (workload !== null && workloadIds.includes(workload) ? workload : null);
  const request = useMemo(() => frameIndex === null ? null : selectedRequest ?? workloadReplayRequest(frameIndex, effectiveWorkload), [frameIndex, selectedRequest, effectiveWorkload]);
  if (lens !== 'flow' || frameIndex === null) return null;
  const picker = workloadIds.length ? <select aria-label="Replay workload" value={effectiveWorkload ?? ''} onChange={event => { pause(); selectRequest(null); setWorkload(event.target.value || null); }}>
    <option value="">Any workload</option>
    {workloadIds.map(id => <option key={id} value={id}>{id}</option>)}
  </select> : null;
  if (request === null) return createPortal(<section className="flow-replay" aria-label="Request replay controls">{picker}<span>No visits for this workload are retained in the replay trace.</span></section>, document.body);
  return <Replay key={`${runCount}:${request}`} {...props} index={frameIndex} request={request} picker={picker} />;
}

function Replay({ layout, hopRoutes, nodes, index, request, picker }: Props & { index: FrameIndex; request: number; picker: import("react").ReactNode }) {
  const { state, reducedMotion, pause, play, seek, bottleneck } = useSimulation();
  const stale = state.stale;
  const journey = useMemo(() => journeyOf(index, request), [index, request]);
  const steps = useMemo(() => journey === null ? [] : flowSteps(journey), [journey]);
  const duration = steps.reduce((sum, step) => sum + step.durationMs, 0);
  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  const reportRef = useRef(index);
  const [pace, setPace] = useState(1);
  const { index: stepIndex, progress } = flowStepAt(steps, elapsed);
  const step = steps[stepIndex];
  // The shared transport owns play/pause. Only this presentation clock runs in Data flow.
  useEffect(() => {
    if (!state.playing || stale || duration === 0) return;
    let handle = 0;
    let previous = performance.now();
    if (reportRef.current !== index || elapsedRef.current >= duration) {
      elapsedRef.current = 0;
      reportRef.current = index;
    }
    const tick = (now: number) => {
      elapsedRef.current = Math.min(duration, elapsedRef.current + Math.min(100, now - previous) * pace);
      previous = now;
      setElapsed(elapsedRef.current);
      if (elapsedRef.current >= duration) { pause(); return; }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [state.playing, stale, index, duration, pace, pause]);
  // Update the real engine-time gauges only at a reported boundary, not every animation frame.
  const seekRef = useRef(seek);
  seekRef.current = seek;
  useEffect(() => { if (step) seekRef.current(step.timeMs); }, [step]);
  const frame = useMemo(() => buildFrame(index, step?.timeMs ?? 0), [index, step?.timeMs]);
  if (!step || !journey || stale) return null;
  const name = (id: string) => nodes.find(node => node.id === id)?.label ?? id;
  const at = layout[step.stationId];
  const drawnRoute = step.toStationId === null ? [] : hopRoutes.get(`${step.stationId}->${step.toStationId}`) ?? [];
  const route = drawnRoute.length >= 2 ? drawnRoute : [];
  const dot = route.length > 0 ? pointAlongRoute(route, (step.kind === 'reject' ? 1 : reducedMotion ? 0.5 : progress) * (step.endProgress ?? 1)) : null;

  const gauge = frame.stations.find(station => station.id === step.stationId);
  const visit = index.visitEvents.get(step.request);
  const cacheOutcome = visit?.cacheOutcome;
  const recoveryProbe = step.kind === 'transfer' ? visit?.routeCircuitProbe : step.kind === 'process' ? visit?.arrivalCircuitProbe : false;
  const failedOver = visit?.failoverFrom;
  const rejectionReason = visit?.rejectionReason;
  const requiredVersion = visit?.requiredReplicaVersion;
  const background = journey.visits.some(visit => visit.asyncAcceptedMs != null);
  const description = ((step.expiredProcessing ?? 0)>0 ? `${step.expiredProcessing} expired delivery attempt(s) still processing at this timestamp. ` : '') + (recoveryProbe ? 'Circuit recovery probe. ' : '') + (failedOver && step.kind==='transfer' ? `Failover from ${name(failedOver)}. ` : '') + (cacheOutcome && (step.kind === "finish" || step.kind === "transfer") ? `Cache ${cacheOutcome}. ` : "") + (step.kind === 'read_quorum' ? `Parallel database queries; waiting for ${visit?.readQuorumRequired ?? 'declared'} successful replies. Full run shows individual packets.` : step.kind === 'lease_expired' ? 'Visibility expired; this attempt can no longer acknowledge the job. Processing already underway is not cancelled.' : step.kind === 'limited' ? 'Hop limit reached; remaining processing was not run' : step.kind === 'redelivery' ? 'Broker retained the unacknowledged job; waiting to redeliver. Consumer processing can repeat.' : step.kind === 'consumer_ack' ? 'Consumer processing finished; waiting for logical broker acknowledgement' : step.kind === 'admission' ? 'Waiting outside the full destination queue; the sender worker remains occupied' : step.kind === 'handoff' ? 'Producer acknowledged; background job continues' : step.kind === 'ack' ? `Waiting for ${visit?.writeAckCopies ?? 'declared'} visible copies of committed sequence ${visit?.writeVersion ?? 'unknown'}` : step.kind === 'retry' ? 'Read attempt failed; backing off before retry' : step.kind === 'transfer' ? `Sending to ${name(step.toStationId!)}` : step.kind === 'reject' ? rejectionReason === 'broker_message_lost' ? 'Broker record lost; the job failed. Already delivered processing may continue.' : rejectionReason === 'consumer_visibility_timeout' ? 'Visibility lease expired; delivery budget exhausted' : rejectionReason === 'consumer_ack_timeout' ? 'Consumer acknowledgement deadline expired; processing already finished' : rejectionReason === 'circuit_open' ? 'Circuit open; dependency call skipped' : rejectionReason === 'deadline' ? 'End-to-end deadline expired; request cancelled' : rejectionReason === 'unavailable' ? 'Dependency unavailable; request rejected' : rejectionReason === 'queue_timeout' ? 'Waiting deadline exceeded; request rejected' : rejectionReason === 'queue_full' ? 'Waiting line full; request rejected' : 'Request rejected at this component' : step.kind === 'unknown' ? 'Visit timing unavailable in observed trace' : step.kind === 'wait' ? visit?.requiredReadCopies != null ? `Read requires ${visit.requiredReadCopies} available copies at key version ${requiredVersion ?? 'unknown'}; ${visit.visibleReadCopiesAtArrival ?? 'unknown'} visible at arrival` : requiredVersion != null ? `Queued; required key version ${requiredVersion}` : 'Waiting in the component queue' : step.kind === 'finish' ? journey.hopLimited===undefined && index.report.network.truncated_journeys>0 ? 'Journey ended; hop-limit status unavailable in this trace' : journey.outcome === 'completed' ? journey.complete ? (background ? 'Background job completed' : 'Request completed') : (background ? 'Background job completed; earlier steps unavailable' : 'Request completed; earlier steps unavailable') : journey.complete ? (background ? 'Background job completed' : 'Request completed') : 'End of observed trace' : step.measuredMs === 0 ? 'Passing the request onward' : 'Processing the request');
  const jump = (next: number) => {
    pause();
    elapsedRef.current = steps.slice(0, Math.max(0, next)).reduce((sum, item) => sum + item.durationMs, 0);
    setElapsed(elapsedRef.current);
  };
  return <>
    <ViewportPortal>
      <svg className="flow-replay__drawing" aria-hidden="true">
        {at ? <rect className={`flow-replay__halo flow-replay__halo--${step.kind}`} x={at.x + 2} y={at.y + 2} width={NODE_WIDTH - 4} height={NODE_HEIGHT - 4} rx="18" /> : null}
        {route.length > 0 ? <><polyline className="flow-replay__wire" points={route.map(p => `${p.x},${p.y}`).join(' ')} />{dot ? <circle className="flow-replay__packet" cx={dot.x} cy={dot.y} r="7" /> : null}</> : null}

      </svg>
    </ViewportPortal>
    {createPortal(<section className="flow-replay" aria-label="Request replay controls" data-testid="flow-replay">
      <div className="flow-replay__status">
        <span className="flow-replay__heading">#{request} · {stepIndex + 1}/{steps.length}</span>
        <strong>{name(step.stationId)}</strong>
        <span className="flow-replay__description" aria-live={state.playing ? 'off' : 'polite'}>{description}</span>
      </div>
      <div className="flow-replay__controls">
        {picker}
        <button onClick={() => jump(0)} aria-label="Restart request replay">↺</button>
        <button onClick={() => jump(stepIndex - 1)} disabled={stepIndex === 0} aria-label="Previous">‹</button>
        <button onClick={state.playing ? pause : play}>{state.playing ? 'Pause flow' : 'Play flow'}</button>
        <button onClick={() => jump(stepIndex + 1)} disabled={stepIndex === steps.length - 1} aria-label="Next">›</button>
        <select aria-label="Flow replay pace" value={pace} onChange={event => setPace(Number(event.target.value))}><option value={0.5}>Slow</option><option value={1}>Normal</option><option value={2}>Fast</option></select>
        <details className="flow-replay__details"><summary>Details</summary><div>
          <p>{step.kind === 'transfer' ? step.measuredMs === null ? 'Arrival timing unavailable; illustrative handoff' : `${step.measuredMs} ms measured in transit; paced for readability` : step.measuredMs === null ? "Timing unavailable" : `${step.measuredMs} ms measured`} · {!gauge || gauge.lowerBound ? "unknown" : gauge.queueDepth} waiting · {!gauge || gauge.lowerBound ? "unknown" : gauge.busyServers} working</p>
          {bottleneck ? <p>Bottleneck: {name(bottleneck.station_id)}</p> : null}
          <small>One reported request, paced for readability. Handoff motion is illustrative; measured times stay unchanged.</small>
        </div></details>
      </div>
      <div className="flow-replay__progress"><span style={{ width: `${Math.min(100, elapsed / duration * 100)}%` }} /></div>
    </section>, document.body)}
  </>;
}
