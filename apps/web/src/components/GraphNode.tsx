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

import { Handle, Position, type NodeProps, type Node as FlowNode } from "@xyflow/react";
import type { CSSProperties } from "react";

import type { NodeKind } from "@azmuth-hld/contracts";
import { Badge, Icon } from "@azmuth-hld/ui";

import { NODE_KIND_CAPTIONS } from "../graph/model";
import { familyOf, FAMILY_LABELS, kindColorVar, kindSoftVar, NODE_KIND_ICONS } from "../graph/families";
import { stationMetrics, stationSeries } from "../sim/frame";
import { ComponentInterior } from "../sim/ComponentInterior";
import { useSimulation } from "../sim/SimulationProvider";
import type { FrameStation } from "../sim/frame";

/** Live per-node figures a run supplies. UI-003 owns the producer of this value. */
export interface NodeStateSummary {
  /** Queue depth at the playback position. */
  readonly queueDepth: number;
  /** Servers currently busy, and how many exist. */
  readonly busyServers: number;
  readonly servers: number;
  /** Utilisation band used for the colour cue, always accompanied by the figure as text. */
  readonly band: "idle" | "busy" | "saturated";
  /** Whether the figures are a lower bound, which they are when the trace is a retained suffix. */
  readonly lowerBound: boolean;
}

/** Data carried by a canvas node. */
export interface GraphNodeData extends Record<string, unknown> {
  readonly label: string;
  readonly kind: NodeKind;
  readonly badge: string | null;
  /** Whether the engine reports this station as the most utilised in the run. */
  readonly bottleneck?: boolean;
  readonly state?: NodeStateSummary;
  /** Whether the card is off the followed request's path, and is drawn at 4%. */
  readonly dimmed?: boolean;
  /** The named design checks this component fails, from the document alone. */
  readonly lint?: readonly string[];
}

/** A canvas node in this workbench. */
export type CanvasFlowNode = FlowNode<GraphNodeData, "workbench">;

/**
 * The band a station's live state falls into.
 *
 * It comes from the same frame-derived figures the card prints beside it, so the colour and the number
 * cannot disagree. The station's aggregate utilisation band is a different quantity and appears in the
 * drill-down, named as utilisation.
 */
function liveBand(station: FrameStation): NodeStateSummary["band"] {
  if (station.servers === 0) {
    return "idle";
  }
  if (station.busyServers >= station.servers) {
    return "saturated";
  }
  if (station.busyServers > 0 || station.queueDepth > 0) {
    return "busy";
  }
  return "idle";
}

/**
 * One node card.
 *
 * The card reads its own live figures from the simulation context instead of receiving them as props.
 * That is deliberate: React Flow re-measures a node whose object it is handed anew, so a gauge that
 * arrived through the node list would hide the card on every animation frame. Reading the frame here
 * keeps the canvas node list stable and the figures live.
 */
export function GraphNode({ id, data, selected }: NodeProps<CanvasFlowNode>) {
  const { frame, report, state: simulationState } = useSimulation();
  const station = frame?.stations.find((candidate) => candidate.id === id) ?? null;
  /*
   * The interior's run-wide figures.
   *
   * These are read from the report rather than passed through the React Flow node list, for the reason
   * UI-003 recorded: a node object rebuilt on every animation frame is re-adopted and rendered hidden
   * until it is measured again. The card reads its own figures, so the node list depends only on the
   * document, the layout and the selection.
   */
  const metrics = report === null ? null : stationMetrics(report, id);
  const series = report === null ? null : stationSeries(report, id);
  const live: NodeStateSummary | undefined =
    station === null
      ? undefined
      : {
          queueDepth: station.queueDepth,
          busyServers: station.busyServers,
          servers: station.servers,
          band: liveBand(station),
          // Whether the frame-derived gauge is a lower bound, which it is on a truncated trace.
          lowerBound: station.lowerBound,
        };
  const bottleneck = simulationState.bottleneckStationId === data.id;

  const style = {
    "--node-accent": `var(${kindColorVar(data.kind)})`,
    "--node-accent-soft": `var(${kindSoftVar(data.kind)})`,
  } as CSSProperties;

  return (
    <div
      className="graph-node"
      data-selected={selected ? "true" : undefined}
      data-dimmed={data.dimmed === true ? "true" : undefined}
      /* The named checks this card fails, so a reader and a test can both see there is one. */
      data-lint={(data.lint ?? []).length === 0 ? undefined : String((data.lint ?? []).length)}
      style={style}
    >
      <Handle type="target" position={Position.Left} />
      <div className="graph-node__head">
        <span className="graph-node__icon">
          {/* 2, not the default 1.5: the glyph sits beside the semibold label, and DESIGN_STANDARD
              matches the stroke to the adjacent text weight. */}
          <Icon name={NODE_KIND_ICONS[data.kind]} size={14} strokeWidth={2} />
        </span>
        <span className="graph-node__label" title={data.label}>
          {data.label}
        </span>
      </div>
      <div className="graph-node__meta">
        {/*
          * Two lines, not one. "Client and identity · External" measured 206px inside a 181px content box
          * and painted 17px outside the card; the family gets the row to itself and the kind shares the next
          * one with the badges. Neither is ever ellipsised, and a long family name wraps rather than
          * overflowing.
          */}
        <span className="graph-node__family">{FAMILY_LABELS[familyOf(data.kind)]}</span>
        <span className="graph-node__kind">{NODE_KIND_CAPTIONS[data.kind]}</span>
        {data.badge === null ? null : <Badge>{data.badge}</Badge>}
        {bottleneck ? (
          <Badge tone="warn" dot title="The engine reports this station as the most utilised">
            bottleneck
          </Badge>
        ) : null}
        {(data.lint ?? []).length === 0 ? null : (
          // A design check, inline on the card that fails it, naming the rule it implements. It is the
          // document's own conclusion, not a run's, so it is here before anything is simulated.
          <Badge
            tone="warn"
            dot
            title={(data.lint ?? []).join("\n")}
          >
            {`${String((data.lint ?? []).length)} check${(data.lint ?? []).length === 1 ? "" : "s"}`}
          </Badge>
        )}
      </div>
      <div className="graph-node__state" data-state-area={live === undefined ? "reserved" : "filled"}>
        {live === undefined ? (
          <span className="graph-node__reserved">No run yet, so nothing inside is reported.</span>
        ) : (
          <>
            <Badge
              tone={live.band === "saturated" ? "error" : live.band === "busy" ? "warn" : "ok"}
              dot
              title={`live server state: ${live.band}`}
            >
              {live.band}
            </Badge>
            <ComponentInterior
              kind={data.kind}
              station={station}
              metrics={metrics}
              series={series}
              positionMs={frame?.position ?? 0}
            />
          </>
        )}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
