/**
 * The node card.
 *
 * Kind is carried three ways so it never depends on colour alone: an icon, a colour token, and the kind
 * name as text. The card reserves a state area for UI-003, which will fill it with live queue and server
 * figures from a run trace; until a run exists the area is not rendered at all rather than showing an
 * empty box, and `data-state-area` marks the mount point.
 */

import { Handle, Position, type NodeProps, type Node as FlowNode } from "@xyflow/react";
import type { CSSProperties } from "react";

import type { NodeKind } from "@azmuth-hld/contracts";
import { Badge, Icon } from "@azmuth-hld/ui";

import { NODE_KIND_CAPTIONS, NODE_KIND_COLOR_VAR, NODE_KIND_ICONS, NODE_KIND_SOFT_VAR } from "../graph/model";

/** Live per-node figures a run supplies. UI-003 owns the producer of this value. */
export interface NodeStateSummary {
  /** Queue depth at the playback position. */
  readonly queueDepth: number;
  /** Servers currently busy, and how many exist. */
  readonly busyServers: number;
  readonly servers: number;
  /** Utilisation band used for the colour cue, always accompanied by the figure as text. */
  readonly band: "idle" | "busy" | "saturated";
}

/** Data carried by a canvas node. */
export interface GraphNodeData extends Record<string, unknown> {
  readonly label: string;
  readonly kind: NodeKind;
  readonly badge: string | null;
  readonly state?: NodeStateSummary;
}

/** A canvas node in this workbench. */
export type CanvasFlowNode = FlowNode<GraphNodeData, "workbench">;

/** One node card. */
export function GraphNode({ data, selected }: NodeProps<CanvasFlowNode>) {
  const style = {
    "--node-accent": `var(${NODE_KIND_COLOR_VAR[data.kind]})`,
    "--node-accent-soft": `var(${NODE_KIND_SOFT_VAR[data.kind]})`,
  } as CSSProperties;

  return (
    <div className="graph-node" data-selected={selected ? "true" : undefined} style={style}>
      <Handle type="target" position={Position.Top} />
      <div className="graph-node__head">
        <span className="graph-node__icon">
          <Icon name={NODE_KIND_ICONS[data.kind]} size={14} />
        </span>
        <span className="graph-node__label" title={data.label}>
          {data.label}
        </span>
      </div>
      <div className="graph-node__meta">
        <span className="graph-node__kind">{NODE_KIND_CAPTIONS[data.kind]}</span>
        {data.badge === null ? null : <Badge>{data.badge}</Badge>}
      </div>
      <div className="graph-node__state" data-state-area="reserved">
        {data.state === undefined ? null : (
          <>
            <Badge tone={data.state.band === "saturated" ? "error" : data.state.band === "busy" ? "warn" : "ok"} dot>
              {`util ${data.state.band}`}
            </Badge>
            <span className="ui-tabular graph-node__figure">{`queue ${String(data.state.queueDepth)}`}</span>
            <span className="ui-tabular graph-node__figure">{`${String(data.state.busyServers)}/${String(data.state.servers)}`}</span>
          </>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
