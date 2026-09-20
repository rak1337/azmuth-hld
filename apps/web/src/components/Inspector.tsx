/**
 * Inspector for the selected node.
 *
 * It shows the selected node's id, kind, label and permitted configuration, and offers rename, kind
 * change, configuration editing and deletion. Kind changes reset configuration exactly as the
 * reducer does — to the permitted set for the new kind with no value chosen.
 *
 * When nothing is selected the region says so explicitly. When a selected document contains
 * configuration keys its kind does not permit (the JSON Schema does not catch that; Rust does), the
 * inspector reports it rather than hiding it.
 */

import { useState, type FormEvent } from "react";

import type { Node, NodeConfiguration, NodeId, NodeKind } from "@azmuth-hld/contracts";
import { Button } from "@azmuth-hld/ui";

import {
  CONFIG_ENUM_OPTIONS,
  CONFIG_KEYS,
  CONFIG_NUMERIC_BOUNDS,
  NODE_KINDS,
  NODE_KIND_LABELS,
  PERMITTED_CONFIG_KEYS,
  kindLabel,
  type ConfigKey,
  type NodeConfigurationInput,
} from "../graph/model";

/** Props for the inspector region. */
export interface InspectorProps {
  /** The selected node, or `undefined` when nothing is selected. */
  readonly node: Node | undefined;
  readonly onRename: (id: NodeId, label: string) => void;
  readonly onChangeKind: (id: NodeId, kind: NodeKind) => void;
  readonly onConfigure: (id: NodeId, configuration: NodeConfigurationInput) => void;
  readonly onDelete: (id: NodeId) => void;
}

function valueText(node: Node, key: ConfigKey): string {
  const value = node.configuration[key];
  return value === undefined || value === null ? "" : String(value);
}

function isNumericKey(key: ConfigKey): key is "replicas" | "concurrency" {
  return key === "replicas" || key === "concurrency";
}

function configurationSummary(configuration: NodeConfiguration): string {
  const parts: string[] = [];
  for (const key of CONFIG_KEYS) {
    const value = configuration[key];
    if (value !== undefined && value !== null) {
      parts.push(`${key}=${String(value)}`);
    }
  }
  return parts.length === 0 ? "no values set" : parts.join(", ");
}

function ConfigurationField({ node, keyName }: { readonly node: Node; readonly keyName: ConfigKey }) {
  const value = valueText(node, keyName);
  const inputId = `inspector-config-${keyName}`;

  if (isNumericKey(keyName)) {
    const bounds = CONFIG_NUMERIC_BOUNDS[keyName];
    return (
      <div className="field">
        <label htmlFor={inputId}>{keyName}</label>
        <input
          id={inputId}
          name={keyName}
          type="number"
          inputMode="numeric"
          min={bounds.min}
          max={bounds.max}
          step={1}
          defaultValue={value}
        />
        <span className="field-hint">
          Whole number {bounds.min}–{bounds.max}. Leave blank for “not set”.
        </span>
      </div>
    );
  }

  const options: readonly string[] = CONFIG_ENUM_OPTIONS[keyName];
  return (
    <div className="field">
      <label htmlFor={inputId}>{keyName}</label>
      <select id={inputId} name={keyName} defaultValue={value}>
        <option value="">Not set</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The inspector region. */
export function Inspector({ node, onRename, onChangeKind, onConfigure, onDelete }: InspectorProps) {
  /**
   * The pending kind choice, tagged with the node it belongs to.
   *
   * The tag is what keeps an unsubmitted draft from leaking: a draft made for node A simply does not
   * apply to node B, so selecting another node shows that node's real kind without any effect having to
   * clear state. Resetting on a React `key` alone would not work, because the draft lives here.
   */
  const [kindDraft, setKindDraft] = useState<{ readonly nodeId: NodeId; readonly kind: NodeKind } | null>(
    null,
  );

  if (node === undefined) {
    return (
      <p className="empty-state">
        Empty. Select a node in the system tree or on the canvas to see and edit it here.
      </p>
    );
  }

  const permitted = PERMITTED_CONFIG_KEYS[node.kind];
  const unexpectedKeys = CONFIG_KEYS.filter(
    (key) =>
      !permitted.includes(key) &&
      node.configuration[key] !== undefined &&
      node.configuration[key] !== null,
  );
  const selectedKind = kindDraft !== null && kindDraft.nodeId === node.id ? kindDraft.kind : node.kind;

  const handleRename = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const raw = data.get("label");
    if (typeof raw !== "string") {
      return;
    }
    const label = raw.trim();
    if (label.length === 0 || label === node.label) {
      return;
    }
    onRename(node.id, label);
  };

  const handleKindChange = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (selectedKind !== node.kind) {
      onChangeKind(node.id, selectedKind);
      setKindDraft(null);
    }
  };

  const handleConfigure = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next: NodeConfigurationInput = {};
    for (const key of permitted) {
      const raw = data.get(key);
      next[key] = typeof raw === "string" ? raw : null;
    }
    onConfigure(node.id, next);
  };

  return (
    <div className="inspector-body">
      <p className="inspector-fact">
        Node id: <code>{node.id}</code>
      </p>
      <p className="inspector-fact">Kind: {NODE_KIND_LABELS[node.kind]}</p>
      <p className="inspector-fact">Label: {node.label}</p>
      <p className="inspector-fact">
        Configuration: {configurationSummary(node.configuration)}
      </p>

      <form className="inspector-form" onSubmit={handleRename} key={`rename:${node.id}:${node.label}`}>
        <h3>Rename</h3>
        <div className="field">
          <label htmlFor="inspector-label">Label</label>
          <input id="inspector-label" name="label" type="text" defaultValue={node.label} />
        </div>
        <Button type="submit">Rename node</Button>
      </form>

      <form className="inspector-form" onSubmit={handleKindChange} key={`kind:${node.id}:${node.kind}`}>
        <h3>Kind</h3>
        <div className="field">
          <label htmlFor="inspector-kind">Kind</label>
          <select
            id="inspector-kind"
            name="kind"
            value={selectedKind}
            onChange={(event) => {
              const next = NODE_KINDS.find((candidate) => candidate === event.target.value);
              if (next !== undefined) {
                setKindDraft({ nodeId: node.id, kind: next });
              }
            }}
          >
            {NODE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kindLabel(kind)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">Change kind</Button>
        <p className="field-hint">
          Changing kind clears the configuration back to the permitted defaults for the new kind.
        </p>
      </form>

      <form
        className="inspector-form"
        onSubmit={handleConfigure}
        key={`config:${node.id}:${node.kind}:${JSON.stringify(node.configuration)}`}
      >
        <h3>Configuration</h3>
        {permitted.length === 0 ? (
          <p className="empty-state">
            Empty. Kind “{NODE_KIND_LABELS[node.kind]}” permits no configuration keys in contract v0.
          </p>
        ) : (
          <>
            {permitted.map((keyName) => (
              <ConfigurationField key={keyName} node={node} keyName={keyName} />
            ))}
            <Button type="submit">Apply configuration</Button>
          </>
        )}
        {unexpectedKeys.length > 0 ? (
          <p className="warning-text">
            This document sets {unexpectedKeys.join(", ")}, which kind “
            {NODE_KIND_LABELS[node.kind]}” does not permit. The committed JSON Schema rejects a non-null
            value there and Rust validation would too, so this document cannot have passed either check.
            Applying configuration here drops those keys.
          </p>
        ) : null}
      </form>

      <div className="inspector-danger">
        <h3>Delete</h3>
        <p>
          Deleting this node also deletes every edge that touches it. A node that contains other nodes
          cannot be deleted until those nodes are moved or deleted first.
        </p>
        <Button onClick={() => onDelete(node.id)}>Delete node</Button>
      </div>
    </div>
  );
}
