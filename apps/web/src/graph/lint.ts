/**
 * Design checks, as you work.
 *
 * Rust owns validation: the authoritative validator decides whether a document is legal, and nothing
 * here replaces it. What this module adds is the same class of answer *before* an action fails — the
 * drawing tools this workbench is measured against lint while you draw, and a surface that only reports a
 * problem after a refused save teaches nothing.
 *
 * Every check names the rule it implements, in the message, so a reader can go and read the rule. The
 * rules are the contract's own (`packages/contracts` generates the permitted configuration keys, their
 * bounds and the relationship matrix) plus the graph-shape rules the engine's own routing implies. A
 * check that cannot be derived from the document is not here: no check guesses at a run's numbers.
 */

import type { Graph, NodeId, NodeKind } from "@azmuth-hld/contracts";

import { derivedIngress } from "../sim/frame";
import { CONFIG_NUMERIC_BOUNDS, PERMITTED_CONFIG_KEYS } from "./model";

/** One named design check one component fails. */
export interface DesignCheck {
  readonly nodeId: NodeId;
  /** The rule's own name, which is the first thing in `message`. */
  readonly rule: string;
  readonly message: string;
}

/** Every check the document fails, and the same checks keyed by component. */
export interface DesignChecks {
  readonly checks: readonly DesignCheck[];
  readonly byNode: ReadonlyMap<NodeId, readonly string[]>;
  /** Checks that are about the document rather than one component. */
  readonly documentChecks: readonly string[];
}

/** Kinds whose whole purpose is to choose between successors. */
const BALANCING_KINDS: readonly NodeKind[] = [
  "load_balancer",
  "network_load_balancer",
  "application_load_balancer",
];

/**
 * Runs every check over one document.
 *
 * Pure and total: the same document always produces the same checks, so the list is a property of the
 * document rather than of the moment it was drawn.
 */
export function lintDocument(graph: Graph): DesignChecks {
  const checks: DesignCheck[] = [];
  const documentChecks: string[] = [];
  const incoming = new Map<NodeId, number>();
  const outgoing = new Map<NodeId, NodeId[]>();
  for (const node of graph.nodes) {
    incoming.set(node.id, 0);
    outgoing.set(node.id, []);
  }
  for (const edge of graph.edges) {
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.get(edge.source)?.push(edge.target);
  }

  // Rule: isolated-component. A component nothing routes into or out of cannot be exercised by any run,
  // so it is either a mistake or a note to self — and the surface says which it looks like.
  for (const node of graph.nodes) {
    if ((incoming.get(node.id) ?? 0) === 0 && (outgoing.get(node.id) ?? []).length === 0) {
      checks.push({
        nodeId: node.id,
        rule: "isolated-component",
        message: "isolated-component: nothing routes into or out of it, so no run can exercise it",
      });
    }
  }

  // Rule: unreachable-from-ingress. The engine derives ingress as the components no relationship targets,
  // so a component the walk never reaches can never be arrived at either.
  const ingress = derivedIngress(graph);
  if (ingress.length === 0 && graph.nodes.length > 0) {
    documentChecks.push(
      "no-ingress: every component is the target of a relationship, so the engine derives no ingress and no request can enter",
    );
  }
  const reached = new Set<NodeId>();
  const queue = [...ingress];
  while (queue.length > 0) {
    const id = queue.pop();
    if (id === undefined || reached.has(id)) {
      continue;
    }
    reached.add(id);
    for (const next of outgoing.get(id) ?? []) {
      if (!reached.has(next)) {
        queue.push(next);
      }
    }
  }
  for (const node of graph.nodes) {
    if (!reached.has(node.id)) {
      checks.push({
        nodeId: node.id,
        rule: "unreachable-from-ingress",
        message:
          "unreachable-from-ingress: no path reaches it from a component the engine derives as ingress",
      });
    }
  }

  for (const node of graph.nodes) {
    // Rule: balancer-with-one-successor. A load balancer's whole job is choosing between successors, so
    // one successor is a fan-out that cannot balance.
    if (BALANCING_KINDS.includes(node.kind) && (outgoing.get(node.id) ?? []).length === 1) {
      checks.push({
        nodeId: node.id,
        rule: "balancer-with-one-successor",
        message:
          "balancer-with-one-successor: it has a single successor, so it cannot spread load however it is configured",
      });
    }

    // Rules the contract states: configuration a kind does not permit, and numeric configuration outside
    // the bounds the contract declares.
    const permitted = PERMITTED_CONFIG_KEYS[node.kind] ?? [];
    for (const [key, value] of Object.entries(node.configuration as Record<string, unknown>)) {
      if (value === null || value === undefined) {
        continue;
      }
      if (!(permitted as readonly string[]).includes(key)) {
        checks.push({
          nodeId: node.id,
          rule: "configuration-not-permitted",
          message: `configuration-not-permitted: ${key} is not a configuration key the contract permits for ${node.kind}`,
        });
        continue;
      }
      if (key === "replicas" || key === "concurrency") {
        const bounds = CONFIG_NUMERIC_BOUNDS[key];
        if (typeof value === "number" && (value < bounds.min || value > bounds.max)) {
          checks.push({
            nodeId: node.id,
            rule: "configuration-out-of-range",
            message: `configuration-out-of-range: ${key} ${String(value)} is outside the contract's ${String(bounds.min)}–${String(bounds.max)}`,
          });
        }
      }
    }
  }

  const byNode = new Map<NodeId, string[]>();
  for (const check of checks) {
    const list = byNode.get(check.nodeId);
    if (list === undefined) {
      byNode.set(check.nodeId, [check.message]);
    } else {
      list.push(check.message);
    }
  }
  return { checks, byNode, documentChecks };
}
