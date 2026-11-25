/**
 * The node card.
 *
 * Kind is carried three ways so it never depends on colour alone: an icon, a colour token, and the kind
 * name as text.
 *
 * UI-003 fills the state area the card reserved: live queue depth and busy server count from the run
 * frame, with the utilisation band beside them. Every animated or coloured state also reads as a number,
 * as DESIGN_STANDARD requires, and a figure derived from a truncated trace is marked as a lower bound
 * rather than being presented as a total.
 */

import { Handle, Position, useStore, type NodeProps, type Node as FlowNode } from "@xyflow/react";
import { memo, useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";

import type { NodeKind } from "@azmuth-hld/contracts";
import { Icon } from "@azmuth-hld/ui";

import { NODE_KIND_CAPTIONS } from "../graph/model";
import { kindColorVar, kindSoftVar, NODE_KIND_ICONS } from "../graph/families";
import { useSimulation, useSimulationFrame } from "../sim/SimulationProvider";
import { liveBand } from "../sim/stationPressure";
import { useRenderProbe } from "../sim/renderProbe";

/** Keyboard activation follows React Flow's existing click-to-connect path and validation. */
function activatePort(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault(); event.stopPropagation(); event.currentTarget.click();
  }
}

/** Live component figures supplied by the current simulation frame. */
export interface NodeStateSummary {
  readonly outageDeclared?: boolean;
  readonly dependencyWaiters?: number | null;
  readonly passThrough?: boolean;
  /** Queue depth at the playback position. */
  readonly queueDepth: number;
  readonly previousQueueDepth?: number;
  /** Servers currently busy, and how many exist. */
  readonly busyServers: number;
  readonly servers: number;
  /** Utilisation band used for the colour cue, always accompanied by the figure as text. */
  readonly band: "idle" | "busy" | "saturated" | "unknown";
  /** Whether the figures are a lower bound, which they are when the trace is a retained suffix. */
  readonly lowerBound: boolean;
}

/** Data carried by a canvas node. */
export interface GraphNodeData extends Record<string, unknown> {
  readonly label: string;
  readonly naming?: boolean;
  readonly onRename?: (id: string, label: string, finishAdding: boolean) => void;
  readonly onConfigure?: (id: string) => void;
  readonly canConnect?: (source: string, target: string) => boolean;
  readonly kind: NodeKind;
  readonly badge: string | null;
  /** Whether the engine reports this station as the most utilised in the run. */
  readonly bottleneck?: boolean;
  readonly state?: NodeStateSummary;
  /** Whether the card is off the followed request's path, and is drawn at 4%. */
  readonly dimmed?: boolean;
  /** Quiet off-chain cards while reading a declared document connection. */
  readonly connectionMuted?: boolean;
  /** The named design checks this component fails, from the document alone. */
  readonly lint?: readonly string[];
}

/** A canvas node in this workbench. */
export type CanvasFlowNode = FlowNode<GraphNodeData, "workbench">;

function focusNameInput(input: HTMLInputElement | null): void { input?.focus(); input?.select(); }

/**
 * The band a station's live state falls into.
 *
 * It comes from the same frame-derived figures the card prints beside it, so the colour and the number
 * cannot disagree. The station's aggregate utilisation band is a different quantity and appears in the
 * drill-down, named as utilisation.
 */


/**
 * One node card.
 *
 * The card reads its own live figures from the simulation context instead of receiving them as props.
 * That is deliberate: React Flow re-measures a node whose object it is handed anew, so a gauge that
 * arrived through the node list would hide the card on every animation frame. Reading the frame here
 * keeps the canvas node list stable and the figures live.
 */
export function GraphNode(props: NodeProps<CanvasFlowNode>) {
  useRenderProbe("GraphNode");
  const { state } = useSimulation();
  const { frame, ghostFrame } = useSimulationFrame();
  const station = frame?.stations.find((candidate) => candidate.id === props.id) ?? null;
  const queueDepth = station?.queueDepth;
  const previousStation = ghostFrame?.stations.find(candidate => candidate.id === props.id);
  const previousQueueDepth = previousStation?.lowerBound ? undefined : previousStation?.queueDepth;
  const outageDeclared = station?.outageDeclared;
  const dependencyWaiters = station?.dependencyWaiters;
  const busyServers = station?.busyServers;
  const passThrough = station?.passThrough;
  const servers = station?.servers;
  const band = station === null ? undefined : liveBand(station);
  const lowerBound = station?.lowerBound;
  // A moving request need not redraw a card whose visible station figures did not change.
  const live = useMemo<NodeStateSummary | undefined>(() =>
    queueDepth === undefined || busyServers === undefined || servers === undefined || band === undefined || lowerBound === undefined
      ? undefined : { queueDepth, previousQueueDepth, outageDeclared, dependencyWaiters, busyServers, servers, band, lowerBound, passThrough },
  [queueDepth, previousQueueDepth, outageDeclared, dependencyWaiters, busyServers, servers, band, lowerBound, passThrough]);
  return <GraphNodeCard {...props} live={live} bottleneck={state.bottleneckStationId === props.id} />;
}

const GraphNodeCard = memo(function GraphNodeCard({ id, data, selected, isConnectable, live, bottleneck }: NodeProps<CanvasFlowNode> & {
  readonly live: NodeStateSummary | undefined;
  readonly bottleneck: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  useEffect(() => {
    if (!selected || data.onRename === undefined) return;
    const rename = (event: KeyboardEvent) => {
      if (event.key !== "F2" || document.querySelectorAll(".react-flow__node.selected").length !== 1 || document.querySelector('[role="dialog"]') !== null ||
          (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]'))) return;
      event.preventDefault(); setRenaming(true);
    };
    window.addEventListener("keydown", rename);
    return () => window.removeEventListener("keydown", rename);
  }, [selected, data.onRename]);
  const zoom = useStore((state) => state.transform[2]);
  const connectionFrom = useStore((state) => state.connection.fromNode?.id ?? state.connectionClickStartHandle?.nodeId ?? null);
  const connectionFromType = useStore((state) => state.connection.fromHandle?.type ?? state.connectionClickStartHandle?.type ?? null);
  const connectionTarget = data.canConnect === undefined || connectionFrom === null ? undefined :
    connectionFrom === id ? "source" :
      (connectionFromType === "target" ? data.canConnect(id, connectionFrom) : data.canConnect(connectionFrom, id)) ? "valid" : "blocked";
  const compact = zoom < 0.75 && (data.lint ?? []).length === 0;

  const style = {
    "--node-label-scale": Math.max(1, 1 / zoom),
    "--node-accent": `var(${kindColorVar(data.kind)})`,
    "--node-accent-soft": `var(${kindSoftVar(data.kind)})`,
  } as CSSProperties;

  const outage = live?.outageDeclared === true;
  const outageNotice = "Declared outage: arriving attempts are refused and queued dispatch pauses; active service may finish.";
  const queueText = live === undefined ? data.badge ?? "" : live.band === "unknown" ? "Queue unknown" : live.passThrough ? data.badge ?? "" : `${live.lowerBound ? "≥ " : ""}${live.queueDepth} waiting`;
  const held=live?.dependencyWaiters ?? 0;
  const waiting=live?.queueDepth ?? 0;
  const dependencyNotice=held > 0 ? `${held} occupied worker${held === 1 ? "" : "s"} retained awaiting downstream journey completion; this is dependency waiting, not local processing.` : null;
  const summaryText = outage ? `Outage${live.band === "unknown" ? " · queue unknown" : !live.passThrough && live.queueDepth > 0 ? ` · ${live.queueDepth} waiting` : ""}` : held > 0 ? waiting > 0 ? `${waiting} queued · ${held} held` : "Dependency wait" : queueText;
  const summaryTitle = outage ? outageNotice : dependencyNotice ?? (live?.previousQueueDepth === undefined ? data.badge ?? undefined : `Queue now: ${live.lowerBound ? "at least " : ""}${live.queueDepth}; previous run at this time: ${live.previousQueueDepth}`);
  const activityTitle = outage ? outageNotice : dependencyNotice ?? (live?.passThrough ? "Traffic passes through without queueing or occupying a worker" : live?.band === "unknown" ? "No station observation is retained at this time" : bottleneck ? "Most utilised station in this run; worker occupancy is instantaneous" : "Busy servers at the playhead; queued work determines pressure");

  return (
    <div
      className="graph-node"
      data-overview={compact ? "true" : undefined}
      data-thumbnail={compact && zoom < 0.3 ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      /* The part the engine names as the limit is drawn inverted, as on the home page. */
      data-bottleneck={bottleneck && live !== undefined ? "true" : undefined}
      data-connection-target={connectionTarget}
      data-connection-direction={connectionTarget === undefined ? undefined : connectionFromType}
      data-dimmed={data.dimmed === true ? "true" : undefined}
      data-connection-muted={data.connectionMuted === true ? "true" : undefined}
      /* The named checks this card fails, so a reader and a test can both see there is one. */
      data-lint={(data.lint ?? []).length === 0 ? undefined : String((data.lint ?? []).length)}
      style={style}
    >
      <Handle role={data.canConnect === undefined ? undefined : "button"} tabIndex={data.canConnect !== undefined && isConnectable ? 0 : -1} aria-disabled={!isConnectable} onKeyDown={isConnectable ? activatePort : undefined} aria-label={`Incoming connection for ${data.label}`} isConnectable={isConnectable} isConnectableStart={isConnectable} isConnectableEnd={isConnectable} type="target" position={Position.Left} title="Incoming connection · click or drag from another component" />
      <div className="graph-node__head">
        <span className="graph-node__icon"><Icon name={NODE_KIND_ICONS[data.kind]} size={22} strokeWidth={1.5} /></span>
        <div className="graph-node__identity">
          {data.onRename !== undefined && (renaming || data.naming) ? (
            <input className="graph-node__name-input nodrag nopan nowheel" aria-label="Component name" defaultValue={data.label}
              ref={focusNameInput}
              onClick={(event) => event.stopPropagation()}
              onBlur={(event) => { data.onRename?.(id, event.currentTarget.value, data.naming === true); setRenaming(false); }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                if (event.key === "Escape") { event.preventDefault(); event.currentTarget.value = data.label; event.currentTarget.blur(); }
              }} />
          ) : <span className="graph-node__label" title={data.onRename === undefined ? data.label : `${data.label} · double-click to rename`}
            role={data.onRename === undefined ? undefined : "button"} tabIndex={data.onRename === undefined ? undefined : 0}
            onKeyDown={(event) => { if (data.onRename !== undefined && (event.key === "Enter" || event.key === " " || event.key === "F2")) { event.preventDefault(); event.stopPropagation(); setRenaming(true); } }}
            onDoubleClick={(event) => { if (data.onRename !== undefined) { event.stopPropagation(); setRenaming(true); } }}>{data.label}</span>}
          <span className="graph-node__kind">{NODE_KIND_CAPTIONS[data.kind]}</span>
        </div>
      </div>
      <div className="graph-node__summary">
        <span className={`graph-node__detail${live && live.queueDepth > 0 ? " graph-node__detail--queue" : ""}`} data-outage={outage ? "true" : undefined} title={summaryTitle}>{summaryText}</span>
        {live === undefined ? ((data.lint ?? []).length === 0 ? null :
          <span className="graph-node__check" title={(data.lint ?? []).join("\n")} aria-label="Design checks available"><Icon name="alert" size={13} /></span>) : (
          <span className="graph-node__live ui-tabular" data-band={live.band} data-outage={outage ? "true" : undefined} title={activityTitle}>
            {live.passThrough || live.band === "unknown" || live.servers === 0 ? <span className="graph-node__dot" /> :
              <span className="graph-node__meter" aria-hidden="true"><i style={{ "--busy": Math.min(1, live.busyServers / live.servers) } as CSSProperties} /></span>}
            {live.passThrough ? "Pass-through" : live.band === "unknown" ? "State unknown" : `${live.busyServers}/${live.servers} busy`}
          </span>
        )}
      </div>
      {selected && data.onConfigure !== undefined && !renaming && !data.naming ? <button type="button" className="graph-node__configure nodrag nopan"
        aria-label={`Configure ${data.label}`} title="Advanced settings" onClick={(event) => { event.stopPropagation(); data.onConfigure?.(id); }}><Icon name="sliders" size={14} /></button> : null}
      <Handle role={data.canConnect === undefined ? undefined : "button"} tabIndex={data.canConnect !== undefined && isConnectable ? 0 : -1} aria-disabled={!isConnectable} onKeyDown={isConnectable ? activatePort : undefined} aria-label={`Outgoing connection for ${data.label}`} isConnectable={isConnectable} isConnectableStart={isConnectable} isConnectableEnd={isConnectable} type="source" position={Position.Right} title="Connect to another component · click or drag" />
    </div>
  );
});
