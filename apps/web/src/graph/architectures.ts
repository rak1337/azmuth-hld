/**
 * The reference architectures KNOW-002 produced, as documents the workbench can open.
 *
 * They are read from `content/architectures/*.json` rather than copied, so the workbench cannot drift
 * from the validated files: the same bytes the repository's own checks validate are the ones a first-time
 * visitor opens. Nothing here rewrites a document — the picker hands the graph to the same
 * `validateWithDomain` path the built-in example uses, and an unreachable validator is never acceptance.
 *
 * Provenance travels with each entry: the file's own `note` says what the architecture is and what it is
 * not, and the counts are read from the document's own arrays rather than written here.
 */

import type { Graph } from "@azmuth-hld/contracts";

import cloudControlPlane from "../../../../content/architectures/cloud-control-plane.json";
import codeHosting from "../../../../content/architectures/code-hosting.json";
import llmApiProduct from "../../../../content/architectures/llm-api-product.json";
import llmChatProduct from "../../../../content/architectures/llm-chat-product.json";
import streamingService from "../../../../content/architectures/streaming-service.json";
import videoPlatform from "../../../../content/architectures/video-platform.json";

/** One reference architecture the workbench can open. */
export interface ArchitectureTemplate {
  /** The document's own id, which is what makes the pick stable. */
  readonly id: string;
  /** A short name for the button. */
  readonly label: string;
  /** The document's own provenance note, or an empty string when it carries none. */
  readonly note: string;
  readonly components: number;
  readonly relationships: number;
  readonly graph: Graph;
}

/** Reads a document's own provenance note without asserting a shape the contract does not fix. */
function noteOf(graph: Graph): string {
  const provenance = graph.provenance as { readonly note?: unknown } | undefined;
  return typeof provenance?.note === "string" ? provenance.note : "";
}

function template(label: string, graph: unknown): ArchitectureTemplate {
  const document = graph as Graph;
  return {
    id: document.graph_id,
    label,
    note: noteOf(document),
    components: document.nodes.length,
    relationships: document.edges.length,
    graph: document,
  };
}

/** The six reference architectures, in the order the picker lists them. */
export const ARCHITECTURE_TEMPLATES: readonly ArchitectureTemplate[] = [
  template("Video platform", videoPlatform),
  template("Streaming service", streamingService),
  template("Cloud control plane", cloudControlPlane),
  template("Code hosting", codeHosting),
  template("LLM chat product", llmChatProduct),
  template("LLM API product", llmApiProduct),
];
