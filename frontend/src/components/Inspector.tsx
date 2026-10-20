/**
 * The inspector.
 *
 * Everything that changes the document is a real control here, which keeps the canvas optional: the
 * same edits are reachable with the keyboard alone. Bounds come from the contract limits, and options
 * come from the generated relationship matrix, so the inspector cannot propose something the validator
 * would reject.
 */

import { useEffect, useMemo, useState } from "react";

import type { Edge, Graph, Node, NodeId, NodeKind, Relationship } from "@azmuth-hld/contracts";
import { Button, EmptyState, Icon, Select, TextField } from "@azmuth-hld/ui";

import { NODE_KIND_ICONS } from "../graph/families";
import { allowedRelationships } from "../graph/matrix";
import {
  BEHAVIOR_BOUNDS,
  BEHAVIOR_LABELS,
  CONFIG_ENUM_OPTIONS,
  CONFIG_NUMERIC_BOUNDS,
  CONFIG_KEYS,
  NODE_KINDS,
  NODE_KIND_LABELS,
  PERMITTED_CONFIG_KEYS,
  relationshipLabel,
  type BehaviorKey,
  type ConfigKey,
  type EdgeBehaviorInput,
  type NodeConfigurationInput,
  type Selection,
} from "../graph/model";
import { edgeAddRefusal, relationshipForPair } from "../graph/reducer";

/** Props for the inspector. */
export interface InspectorProps {
  readonly directEditing?: boolean;
  readonly document: Graph;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onRename: (id: NodeId, label: string) => void;
  readonly onChangeKind: (id: NodeId, kind: NodeKind) => void;
  readonly onConfigure: (id: NodeId, configuration: NodeConfigurationInput) => void;
  readonly onAddEdge: (source: NodeId, target: NodeId, relationship: Relationship) => void;
  readonly onUpdateEdge: (
    id: string,
    change: { readonly relationship?: Relationship; readonly behavior?: EdgeBehaviorInput },
  ) => void;
  readonly onDeleteNode: (id: NodeId) => void;
  readonly onDeleteEdge: (id: string) => void;
}

const ENUM_LABELS: Record<string, string> = {
  postgres: "PostgreSQL",
  mysql: "MySQL",
  sqlite: "SQLite",
  other: "Other",
  lru: "Least recently used",
  lfu: "Least frequently used",
  ttl: "Time to live",
  none: "No eviction",
  fifo: "First in first out",
  priority: "Priority",
  round_robin: "Round robin",
  least_connections: "Least connections",
  random: "Random",
};

const NOT_SET = "__unset";

function labelForOption(value: string): string {
  return ENUM_LABELS[value] ?? value.replace(/_/g, " ");
}

/** The relationship and behaviour form for one edge. */
function EdgeForm({
  document,
  edge,
  onUpdate,
  onDelete,
}: {
  readonly document: Graph;
  readonly edge: Edge;
  readonly onUpdate: InspectorProps["onUpdateEdge"];
  readonly onDelete: (id: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const source = document.nodes.find((node) => node.id === edge.source);
  const target = document.nodes.find((node) => node.id === edge.target);
  const allowed = useMemo(
    () => (source === undefined || target === undefined ? [] : allowedRelationships(source.kind, target.kind)),
    [source, target],
  );
  const behavior = edge.behavior ?? {};

  return (
    <div className="inspector">
      <header className="inspector__head">
        <span className="inspector__icon">
          <Icon name="link" size={15} />
        </span>
        <div>
          <p className="inspector__title">Relationship</p>
          <p className="inspector__subtitle">
            {`${source?.label ?? edge.source} → ${target?.label ?? edge.target}`}
          </p>
        </div>
      </header>

      <Select
        label="Kind of relationship"
        value={edge.relationship}
        options={allowed.map((relationship) => ({
          value: relationship,
          label: relationshipLabel(relationship),
        }))}
        onChange={(event) => onUpdate(edge.id, { relationship: event.target.value as Relationship })}
        hint={
          source === undefined || target === undefined
            ? undefined
            : `Permitted from ${NODE_KIND_LABELS[source.kind]} to ${NODE_KIND_LABELS[target.kind]}.`
        }
      />

      <p className="inspector__group">Declared behaviour</p>
      <p className="inspector__note">
        All optional. Unset means the contract declares nothing, which is different from zero.
      </p>
      {(["timeout_ms", "retries", "backoff_ms", "concurrency", "payload_bytes"] as const).map((key: BehaviorKey) => {
        const bounds = BEHAVIOR_BOUNDS[key as keyof typeof BEHAVIOR_BOUNDS];
        const value = behavior[key];
        return (
          <TextField
            key={key}
            label={BEHAVIOR_LABELS[key]}
            numeric={key !== "payload_bytes"}
            inputMode="numeric"
            type={key === "payload_bytes" ? "text" : "number"}
            min={bounds?.min}
            max={bounds?.max}
            placeholder="not set"
            value={value == null ? "" : String(value)}
            hint={bounds === undefined ? "Decimal string; may exceed 2^53." : `Between ${String(bounds.min)} and ${String(bounds.max)}.`}
            onChange={(event) => onUpdate(edge.id, { behavior: { [key]: event.target.value } })}
          />
        );
      })}

      <div className="inspector__danger">
        {confirming ? (
          <div className="inspector__confirm" role="alert">
            <p>{`Delete this relationship? Components are not affected.`}</p>
            <div className="inspector__confirm-actions">
              <Button size="sm" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="danger" icon="trash" onClick={() => onDelete(edge.id)}>
                Delete relationship
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="danger" icon="trash" onClick={() => setConfirming(true)}>
            Delete relationship
          </Button>
        )}
      </div>
    </div>
  );
}

/** The rename, kind, configuration, connection and delete form for one node. */
function NodeForm({
  directEditing = false,
  document,
  node,
  onRename,
  onChangeKind,
  onConfigure,
  onAddEdge,
  onDelete,
}: {
  readonly document: Graph;
  readonly node: Node;
  readonly directEditing?: boolean;
  readonly onRename: InspectorProps["onRename"];
  readonly onChangeKind: InspectorProps["onChangeKind"];
  readonly onConfigure: InspectorProps["onConfigure"];
  readonly onAddEdge: InspectorProps["onAddEdge"];
  readonly onDelete: (id: NodeId) => void;
}) {
  const [label, setLabel] = useState(node.label);
  const [target, setTarget] = useState<string>("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setLabel(node.label);
    setTarget("");
    setConfirming(false);
  }, [node.id, node.label]);

  const candidates = document.nodes.filter((candidate) => candidate.id !== node.id);
  const targetNode = candidates.find((candidate) => candidate.id === target);
  const allowed = targetNode === undefined ? [] : allowedRelationships(node.kind, targetNode.kind);
  const inferred =
    targetNode === undefined ? null : relationshipForPair(document, node.id, targetNode.id);
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const chosen = relationship ?? inferred;

  useEffect(() => {
    setRelationship(null);
  }, [target]);

  const refusal =
    targetNode === undefined || chosen === null
      ? null
      : edgeAddRefusal(document, node.id, targetNode.id, chosen);
  const incident = document.edges.filter((edge) => edge.source === node.id || edge.target === node.id);

  return (
    <div className="inspector">
      <header className="inspector__head">
        <span className="inspector__icon">
          {/* 2 beside the semibold title, per DESIGN_STANDARD's stroke-matches-text rule. */}
          <Icon name={NODE_KIND_ICONS[node.kind]} size={15} strokeWidth={2} />
        </span>
        <div>
          <p className="inspector__title">{node.label}</p>
          <p className="inspector__subtitle">{NODE_KIND_LABELS[node.kind]}</p>
        </div>
      </header>

      {directEditing ? null : (
      <TextField
        label="Name"
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        onBlur={() => onRename(node.id, label)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            onRename(node.id, label);
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            setLabel(node.label);
            event.currentTarget.blur();
          }
        }}
      />
      )}

      <Select
        label="Kind"
        value={node.kind}
        options={NODE_KINDS.map((kind) => ({ value: kind, label: NODE_KIND_LABELS[kind] }))}
        onChange={(event) => onChangeKind(node.id, event.target.value as NodeKind)}
      />

      <p className="inspector__group">{`Configuration (${String(PERMITTED_CONFIG_KEYS[node.kind].length)} allowed)`}</p>
      {PERMITTED_CONFIG_KEYS[node.kind].length === 0 ? (
        <p className="inspector__note">{`The contract declares no configuration keys for ${NODE_KIND_LABELS[node.kind].toLowerCase()}.`}</p>
      ) : null}
      {PERMITTED_CONFIG_KEYS[node.kind].map((key: ConfigKey) => {
        const isNumeric = key === "replicas" || key === "concurrency" || key === "shards";
        if (isNumeric) {
          const bounds = CONFIG_NUMERIC_BOUNDS[key as "replicas" | "concurrency" | "shards"];
          const value = node.configuration[key];
          return (
            <TextField
              key={key}
              label={key === "replicas" ? "Replicas" : key === "shards" ? "Shards" : "Concurrency"}
              type="number"
              numeric
              min={bounds.min}
              max={bounds.max}
              placeholder="not set"
              value={value == null ? "" : String(value)}
              hint={`Between ${String(bounds.min)} and ${String(bounds.max)}.`}
              onChange={(event) => onConfigure(node.id, { [key]: event.target.value })}
            />
          );
        }
        const options = CONFIG_ENUM_OPTIONS[key as keyof typeof CONFIG_ENUM_OPTIONS];
        const value = node.configuration[key];
        return (
          <Select
            key={key}
            label={key === "engine" ? "Engine" : key === "eviction" ? "Eviction" : key === "ordering" ? "Ordering" : "Algorithm"}
            value={value ?? NOT_SET}
            options={[
              { value: NOT_SET, label: "Not set" },
              ...options.map((option) => ({ value: option, label: labelForOption(option) })),
            ]}
            onChange={(event) =>
              onConfigure(node.id, { [key]: event.target.value === NOT_SET ? null : event.target.value })
            }
          />
        );
      })}

      {directEditing ? null : <>
      <p className="inspector__group">Connect</p>
      <p className="inspector__note">
        Pick a component and the relationship follows the contract matrix. No pointer required.
      </p>
      <Select
        label="Relationship to"
        value={target}
        options={[{ value: "", label: "Choose a component" }, ...candidates.map((candidate) => ({ value: candidate.id, label: candidate.label }))]}
        onChange={(event) => setTarget(event.target.value)}
        hint={candidates.length === 0 ? "Add another component first." : undefined}
      />
      {targetNode === undefined ? null : allowed.length === 0 ? (
        <p className="inspector__refusal" role="alert">
          <Icon name="alert" size={12} />
          {`No relationship is permitted from ${NODE_KIND_LABELS[node.kind]} to ${NODE_KIND_LABELS[targetNode.kind]}.`}
        </p>
      ) : (
        <Select
          label="As"
          value={chosen ?? allowed[0]}
          options={allowed.map((item) => ({ value: item, label: relationshipLabel(item) }))}
          onChange={(event) => setRelationship(event.target.value as Relationship)}
          hint={`Permitted from ${NODE_KIND_LABELS[node.kind]} to ${NODE_KIND_LABELS[targetNode.kind]}.`}
        />
      )}
      {refusal === null ? null : (
        <p className="inspector__refusal" role="alert">
          <Icon name="alert" size={12} />
          {refusal}
        </p>
      )}
      <Button
        variant="primary"
        icon="link"
        disabled={targetNode === undefined || chosen === null || refusal !== null}
        onClick={() => {
          if (targetNode !== undefined && chosen !== null) {
            onAddEdge(node.id, targetNode.id, chosen);
            setTarget("");
          }
        }}
      >
        Add relationship
      </Button>

      </>}

      <p className="inspector__group">{`Relationships (${String(incident.length)})`}</p>
      {incident.length === 0 ? (
        <p className="inspector__note">Nothing connects to this component yet.</p>
      ) : (
        <ul className="inspector__incident">
          {incident.map((edge) => (
            <li key={edge.id}>
              <span>
                {edge.source === node.id
                  ? `→ ${document.nodes.find((candidate) => candidate.id === edge.target)?.label ?? edge.target}`
                  : `← ${document.nodes.find((candidate) => candidate.id === edge.source)?.label ?? edge.source}`}
              </span>
              <span className="inspector__incident-kind">{relationshipLabel(edge.relationship)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="inspector__danger">
        {confirming ? (
          <div className="inspector__confirm" role="alert">
            <p>
              {incident.length === 0
                ? `Delete ${node.label}?`
                : `Delete ${node.label} and the ${String(incident.length)} relationship(s) that touch it?`}
            </p>
            <div className="inspector__confirm-actions">
              <Button size="sm" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="danger" icon="trash" onClick={() => onDelete(node.id)}>
                Delete component
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="danger" icon="trash" onClick={() => setConfirming(true)}>
            Delete component
          </Button>
        )}
      </div>
    </div>
  );
}

/** The inspector for whatever is selected. */
export function Inspector(props: InspectorProps) {
  const { document, selection } = props;

  if (selection === null) {
    return (
      <EmptyState
        icon="cursor"
        title="Nothing selected"
        body="Select a component or relationship on the canvas. Use Commands to find a component by name."
      />
    );
  }

  if (selection.kind === "edge") {
    const edge = document.edges.find((candidate) => candidate.id === selection.id);
    if (edge === undefined) {
      return <EmptyState icon="cursor" title="Nothing selected" body="That relationship is no longer in the document." />;
    }
    return (
      <EdgeForm
        document={document}
        edge={edge}
        onUpdate={props.onUpdateEdge}
        onDelete={(id) => props.onDeleteEdge(id)}
      />
    );
  }

  const node = document.nodes.find((candidate) => candidate.id === selection.id);
  if (node === undefined) {
    return <EmptyState icon="cursor" title="Nothing selected" body="That component is no longer in the document." />;
  }
  return (
    <NodeForm
      directEditing={props.directEditing}
      document={document}
      node={node}
      onRename={props.onRename}
      onChangeKind={props.onChangeKind}
      onConfigure={props.onConfigure}
      onAddEdge={props.onAddEdge}
      onDelete={(id) => props.onDeleteNode(id)}
    />
  );
}

export { CONFIG_KEYS };
