/**
 * The diagnostics drawer.
 *
 * Every piece of developer-facing explanation lives here rather than on a product surface: what the
 * validator is, what it cannot express, and the raw document.
 */

import type { Graph } from "@azmuth-hld/contracts";
import { Drawer, Section } from "@azmuth-hld/ui";

import { CONTRACT_LIMITS, SCHEMA_VERSION } from "../graph/model";
import { UNCHECKED_SEMANTIC_RULES } from "../graph/persistence";
import { VALIDATE_ENDPOINT } from "../graph/validation";

/** Props for the diagnostics drawer. */
export interface DiagnosticsDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly document: Graph;
}

/** Developer detail, deliberately out of the way. */
export function DiagnosticsDrawer({ open, onClose, document }: DiagnosticsDrawerProps) {
  return (
    <Drawer open={open} title="Diagnostics" onClose={onClose}>
      <Section title="Validator">
        <p className="diagnostics__text">
          {`The Rust domain validator is authoritative. The browser posts the document to ${VALIDATE_ENDPOINT} and `
            + "uses a report only when its shape and versions match this client. A local structural check against the committed System Graph "
            + "JSON Schema runs first as a convenience only, and a document it rejects is never sent."}
        </p>
        <p className="diagnostics__text">
          {`When validation is unavailable, semantic rules are NOT verified. Unchecked rules: ${
            UNCHECKED_SEMANTIC_RULES.join(", ")
          }.`}
        </p>
      </Section>
      <Section title="Contract">
        <dl className="diagnostics__list">
          <dt>Schema version</dt>
          <dd className="ui-tabular">{SCHEMA_VERSION}</dd>
          <dt>Graph id</dt>
          <dd className="ui-tabular">{document.graph_id}</dd>
          <dt>Revision</dt>
          <dd className="ui-tabular">{document.revision}</dd>
          <dt>Node limit</dt>
          <dd className="ui-tabular">{String(CONTRACT_LIMITS.max_nodes)}</dd>
          <dt>Edge limit</dt>
          <dd className="ui-tabular">{String(CONTRACT_LIMITS.max_edges)}</dd>
          <dt>Document byte limit</dt>
          <dd className="ui-tabular">{String(CONTRACT_LIMITS.max_document_bytes)} bytes</dd>
        </dl>
        <p>These limits apply independently. A document below the node and edge limits can still exceed the byte limit.</p>
      </Section>
      <Section title="Document">
        <pre className="diagnostics__pre ui-tabular">{JSON.stringify(document, null, 2)}</pre>
      </Section>
    </Drawer>
  );
}
