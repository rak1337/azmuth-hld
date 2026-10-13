import { useEffect, useMemo, useRef, useState } from 'react';
import { Panel, ViewportPortal } from '@xyflow/react';
import type { Node, NodeId } from '@azmuth-hld/contracts';
import { NODE_HEIGHT, NODE_WIDTH, pointAlongRoute } from '../graph/layout';
import type { Point } from '../graph/model';
import { buildFrame, journeyOf, type FrameIndex } from './frame';

import { flowSteps, flowStepAt } from './flowReplayPlan';
import { useSimulation } from './SimulationProvider';
import './flowReplay.css';

type Props = { layout: Readonly<Record<NodeId, Point>>; hopRoutes: ReadonlyMap<string, readonly Point[]>; nodes: readonly Node[] };

export function FlowReplay(props: Props) {
  const { lens, frameIndex, selectedRequest, runCount } = useSimulation();
  const request = useMemo(() => {
    if (frameIndex === null) return null;
    if (selectedRequest !== null) return selectedRequest;
    // Prefer a complete, long path so the default replay explains more than one component.
    let best: { request: number; visits: number; time: number } | null = null;
    for (const event of frameIndex.trace.filter(event => event.kind === 'journey_end').slice(0, 200)) {
      const candidate = journeyOf(frameIndex, event.request);
      if (candidate && (best === null || candidate.visits.length > best.visits || (candidate.visits.length === best.visits && candidate.totalMs > best.time))) best = { request: event.request, visits: candidate.visits.length, time: candidate.totalMs };
    }
    return best?.request ?? frameIndex.lives[0]?.request ?? null;
  }, [frameIndex, selectedRequest]);
  if (lens !== 'flow' || frameIndex === null || request === null) return null;
  return <Replay key={`${runCount}:${request}`} {...props} index={frameIndex} request={request} />;
}

function Replay({ layout, hopRoutes, nodes, index, request }: Props & { index: FrameIndex; request: number }) {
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
  const target = step.toStationId === null ? null : layout[step.toStationId];
  const route = step.toStationId === null ? [] : hopRoutes.get(`${step.stationId}->${step.toStationId}`) ?? (at && target ? [{ x: at.x + NODE_WIDTH, y: at.y + NODE_HEIGHT / 2 }, { x: target.x, y: target.y + NODE_HEIGHT / 2 }] : []);
  const dot = route.length > 0 ? pointAlongRoute(route, reducedMotion ? 0.5 : progress) : null;

  const gauge = frame.stations.find(station => station.id === step.stationId);
  const description = step.kind === 'transfer' ? `Sending to ${name(step.toStationId!)}` : step.kind === 'wait' ? 'Waiting for an available worker' : step.kind === 'finish' ? journey.complete ? 'Request completed' : 'End of retained trace' : step.measuredMs === 0 ? 'Passing the request onward' : 'Processing the request';
  const jump = (next: number) => {
    pause();
    elapsedRef.current = steps.slice(0, Math.max(0, next)).reduce((sum, item) => sum + item.durationMs, 0);
    setElapsed(elapsedRef.current);
  };
  return <>
    <ViewportPortal>
      <svg className="flow-replay__drawing" aria-hidden="true">
        {frame.stations.filter(station => station.queueDepth > 0 && layout[station.id]).map(station => {
          const point = layout[station.id]!;
          return <text key={station.id} className="flow-replay__queue" x={point.x + NODE_WIDTH / 2} y={point.y + NODE_HEIGHT + 18} textAnchor="middle">{station.queueDepth} waiting</text>;
        })}
        {at ? <rect className={`flow-replay__halo flow-replay__halo--${step.kind}`} x={at.x - 6} y={at.y - 6} width={NODE_WIDTH + 12} height={NODE_HEIGHT + 12} rx="18" /> : null}
        {route.length > 0 ? <><polyline className="flow-replay__wire" points={route.map(p => `${p.x},${p.y}`).join(' ')} />{dot ? <circle className="flow-replay__packet" cx={dot.x} cy={dot.y} r="7" /> : null}</> : null}
        {at ? <text className="flow-replay__node-label" x={at.x + NODE_WIDTH / 2} y={at.y - 16} textAnchor="middle">{step.kind === 'wait' ? 'Waiting' : step.kind === 'transfer' ? 'Sending' : step.kind === 'finish' ? 'Finished' : 'Processing'}</text> : null}
      </svg>
    </ViewportPortal>
    <Panel position="bottom-left" className="flow-replay" data-testid="flow-replay">
      <div className="flow-replay__heading"><span>Request #{request}</span><span>{stepIndex + 1} / {steps.length}</span></div>
      <strong>{name(step.stationId)}</strong>
      <p aria-live={state.playing ? 'off' : 'polite'}>{description}</p>
      <div className="flow-replay__facts"><span>{step.kind === 'transfer' ? 'Visual handoff' : `${step.measuredMs} ms measured`}</span><span>{gauge?.queueDepth ?? 0} waiting · {gauge?.busyServers ?? 0} working</span></div>
      <div className="flow-replay__progress"><span style={{ width: `${Math.min(100, elapsed / duration * 100)}%` }} /></div>
      <div className="flow-replay__controls">
        <button onClick={() => jump(0)} aria-label="Restart request replay">↺</button>
        <button onClick={() => jump(stepIndex - 1)} disabled={stepIndex === 0}>Previous</button>
        <button onClick={state.playing ? pause : play}>{state.playing ? 'Pause flow' : 'Play flow'}</button>
        <button onClick={() => jump(stepIndex + 1)} disabled={stepIndex === steps.length - 1}>Next</button>
        <select aria-label="Flow replay pace" value={pace} onChange={event => setPace(Number(event.target.value))}><option value={0.5}>Slow</option><option value={1}>Normal</option><option value={2}>Fast</option></select>
      </div>
      <details className="flow-replay__explanation"><summary>About this replay</summary><small>One reported request, paced for readability. Handoff motion is illustrative; measured times stay unchanged.</small></details>
      {bottleneck ? <div className="flow-replay__bottleneck">Bottleneck: {name(bottleneck.station_id)} · {bottleneck.utilisation_permille === null ? 'utilisation unavailable' : `${(bottleneck.utilisation_permille / 10).toFixed(1)}% utilisation`}</div> : null}
    </Panel>
  </>;
}
