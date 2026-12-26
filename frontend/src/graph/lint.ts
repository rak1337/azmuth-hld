/**
 * Design checks, as you work.
 *
 * Rust owns validation: the authoritative validator decides whether a document is legal, and nothing
 * here replaces it. What this module adds is the same class of answer *before* an action fails — the
 * drawing tools this workbench is measured against lint while you draw, and a surface that only reports a
 * problem after a refused save teaches nothing.
 *
 * Every check names the rule it implements, in the message, so a reader can go and read the rule. The
 * rules are the contract's own (`shared/contracts` generates the permitted configuration keys, their
 * bounds and the relationship matrix) plus the graph-shape rules the engine's own routing implies. A
 * check that cannot be derived from the document is not here: no check guesses at a run's numbers.
 */

import type { Graph, NodeId, NodeKind } from "@azmuth-hld/contracts";

import { CONFIG_KEYS, CONFIG_NUMERIC_BOUNDS, PERMITTED_CONFIG_KEYS } from "./model";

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

/**
 * Kinds that declare a placement scope rather than a participant in a request's path.
 *
 * A region, an availability zone and a virtual network are where things are, not things a request is
 * routed to: the contract's own relationship vocabulary has no edge that carries traffic into one, so
 * "nothing routes into or out of it" is what the document means rather than a fault. They are excluded
 * from the isolation check for exactly that reason.
 */
const PLACEMENT_KINDS: readonly NodeKind[] = ["region", "availability_zone", "virtual_network"];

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
    if (PLACEMENT_KINDS.includes(node.kind)) {
      continue;
    }
    if ((incoming.get(node.id) ?? 0) === 0 && (outgoing.get(node.id) ?? []).length === 0) {
      checks.push({
        nodeId: node.id,
        rule: "isolated-component",
        message: "isolated-component: nothing routes into or out of it, so no run can exercise it",
      });
    }
  }

  /*
   * There is deliberately no reachability check here.
   *
   * The engine derives ingress as the components no relationship targets, and it routes a completion
   * through the successors of its own derived model — which this module cannot see before a run. A walk
   * over the document's declared edges would use a different direction from the engine's for
   * relationships like `consumes_from`, and a check that says "no path reaches this" on that basis is a
   * conclusion the document does not support. DESIGN_STANDARD rule 1: nothing is reported that the
   * engine did not report.
   */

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

    /*
     * Rules the contract states: configuration a kind does not permit, and numeric configuration outside
     * the bounds the contract declares.
     *
     * Only keys this surface's editor knows (contract v0.1.0's `CONFIG_KEYS`) are judged. The 0.2.0
     * contract added thirty more keys — `record_type`, `tls_termination`, `accelerator`, `role`, `shards`
     * — and `PERMITTED_CONFIG_KEYS` mirrors only the older set, so judging an unknown key against it would
     * report a violation on a document the authoritative validator accepts. A key outside this surface's
     * knowledge is left to the validator, which is the only thing that decides legality.
     */
    const permitted = PERMITTED_CONFIG_KEYS[node.kind] ?? [];
    for (const [key, value] of Object.entries(node.configuration as Record<string, unknown>)) {
      if (value === null || value === undefined) {
        continue;
      }
      if (!(CONFIG_KEYS as readonly string[]).includes(key)) {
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
      if (key === "replicas" || key === "concurrency" || key === "shards") {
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
