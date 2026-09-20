import { describe, expect, it } from "vitest";

import type { Graph, Node } from "@azmuth-hld/contracts";

import { exampleGraph } from "../graph/example";
import { NODE_KINDS } from "../graph/model";
import {
  SHARE_HASH_KEY,
  ShareLinkError,
  canCompress,
  decodeShareValue,
  encodeShareValue,
  shareHashFor,
  shareUrlFor,
  shareValueFromHash,
} from "./share";

/**
 * The share link's four claims:
 *
 * 1. **It round-trips.** A document encoded into a link decodes back to the same document, byte for byte,
 *    for the example, for a document of every kind, and for a document carrying a parent, provenance and a
 *    configuration.
 * 2. **It carries no view state.** The payload is the same projection the JSON export uses, so a layout
 *    position cannot travel in a link either.
 * 3. **It is a fragment, so it is never sent anywhere.** The encoded value contains no `/`, `?`, `#` or `&`
 *    that could turn it into a path or a query, and a document's text cannot appear in it.
 * 4. **It fails by name.** Every malformed input — no prefix, an unknown prefix, an empty payload, damaged
 *    base64, JSON that is not a document — throws `ShareLinkError`, and none of them throws anything else.
 */

/** A document with everything a link has to carry: parentage, configuration, behaviour and provenance. */
function richGraph(): Graph {
  const nodes: Node[] = [
    {
      id: "region",
      kind: "region",
      label: "Europe West",
      configuration: {},
    },
    {
      id: "svc",
      kind: "service",
      label: "Application tier",
      configuration: { replicas: 3 },
      parent_id: "region",
    },
    {
      id: "store",
      kind: "vector_store",
      label: "Embedding store",
      configuration: { dimensions: 1536, vector_metric: "cosine" },
      parent_id: "region",
    },
  ];
  return {
    schema_version: "0.2.0",
    graph_id: "graph-share",
    revision: "rev-0042",
    nodes,
    edges: [
      {
        id: "e1",
        source: "svc",
        target: "store",
        relationship: "reads_from",
        behavior: { timeout_ms: 250, retries: 2 },
      },
    ],
    provenance: {
      sources: [{ kind: "document", reference: "https://example.invalid/adr" }],
      note: "Shared through a link.",
      recorded_at: "2026-09-20",
    },
  };
}

describe("the share link", () => {
  it("compresses on this platform, so the link stays short", async () => {
    expect(canCompress()).toBe(true);
    const value = await encodeShareValue(exampleGraph());
    expect(value.startsWith("1.")).toBe(true);
    // The example is about 1.1 kB of JSON; the link must be a fraction of it.
    expect(value.length).toBeLessThan(JSON.stringify(exampleGraph()).length);
  });

  it("round-trips the example document exactly", async () => {
    const graph = exampleGraph();
    const decoded = await decodeShareValue(await encodeShareValue(graph));
    expect(decoded).toEqual(graph);
  });

  it("round-trips parentage, configuration, behaviour and provenance", async () => {
    const graph = richGraph();
    const decoded = await decodeShareValue(await encodeShareValue(graph));
    expect(decoded).toEqual(graph);
    expect(decoded.nodes[1]?.parent_id).toBe("region");
    expect(decoded.nodes[2]?.configuration).toEqual({ dimensions: 1536, vector_metric: "cosine" });
    expect(decoded.edges[0]?.behavior).toEqual({ timeout_ms: 250, retries: 2 });
    expect(decoded.provenance.note).toBe("Shared through a link.");
  });

  it("round-trips a document using every kind in the contract", async () => {
    const graph: Graph = {
      schema_version: "0.2.0",
      graph_id: "graph-all-kinds",
      revision: "rev-0001",
      nodes: NODE_KINDS.map(
        (kind, index): Node => ({ id: `n${String(index)}`, kind, label: `${kind} component`, configuration: {} }),
      ),
      edges: [],
      provenance: {},
    };
    const decoded = await decodeShareValue(await encodeShareValue(graph));
    expect(decoded.nodes.map((node) => node.kind)).toEqual([...NODE_KINDS]);
  });

  it("carries no layout position, even when the caller's document has one", async () => {
    const withLayout = {
      ...exampleGraph(),
      layout: { cdn: { x: 10, y: 20 } },
    } as Graph & { layout: Record<string, { x: number; y: number }> };
    const decoded = await decodeShareValue(await encodeShareValue(withLayout));
    expect(JSON.stringify(decoded)).not.toContain("layout");
    expect(JSON.stringify(decoded)).not.toContain('"x"');
  });

  it("produces a fragment that could not be read as a path, a query or a second fragment", async () => {
    const value = await encodeShareValue(richGraph());
    expect(value).toMatch(/^[0-9A-Za-z_.-]+$/);
    const hash = await shareHashFor(richGraph());
    expect(hash.startsWith(`#${SHARE_HASH_KEY}=`)).toBe(true);
    expect((hash.match(/#/g) ?? []).length).toBe(1);
    // A document's own text cannot appear, because the payload is base64url.
    expect(hash).not.toContain("Embedding store");
  });

  it("builds an absolute address for the document and the page it is on", async () => {
    const url = await shareUrlFor(exampleGraph(), "http://127.0.0.1:5193/?benchmark=4#old=1");
    const parsed = new URL(url);
    expect(parsed.origin).toBe("http://127.0.0.1:5193");
    expect(parsed.search).toBe("?benchmark=4");
    expect(shareValueFromHash(parsed.hash)).not.toBeNull();
    const decoded = await decodeShareValue(shareValueFromHash(parsed.hash) ?? "");
    expect(decoded.graph_id).toBe("graph-web-service-example");
  });

  it("reads its own value out of a hash and nothing out of an unrelated one", () => {
    expect(shareValueFromHash("#d=1.abc")).toBe("1.abc");
    expect(shareValueFromHash("d=1.abc")).toBe("1.abc");
    expect(shareValueFromHash("#other=1.abc")).toBeNull();
    expect(shareValueFromHash("#d=")).toBeNull();
    expect(shareValueFromHash("")).toBeNull();
  });

  it("refuses every malformed payload by name", async () => {
    const cases = ["", "no-prefix", "9.abcdef", "1.", "1.not-base64!!", "1.aGVsbG8", "0.bm90IGpzb24"];
    for (const value of cases) {
      await expect(decodeShareValue(value), value).rejects.toThrow(ShareLinkError);
    }
  });

  it("refuses a payload that decodes to JSON which is not a document", async () => {
    const notADocument = await encodeShareValue(exampleGraph());
    // A well-formed compressed payload whose JSON is an array, reached by encoding a document-shaped object.
    const array = `1.${btoa(JSON.stringify([1, 2, 3])).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
    expect(notADocument).not.toBe(array);
    // An uncompressed array payload is read as JSON and then rejected for not being a document.
    const plainArray = `0.${btoa(JSON.stringify([1, 2, 3])).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
    await expect(decodeShareValue(plainArray)).rejects.toThrow(ShareLinkError);

    const oversized = {
      ...exampleGraph(),
      nodes: Array.from({ length: 5001 }, (_, index) => ({
        id: `n${String(index)}`,
        kind: "service",
        label: "s",
        configuration: {},
      })),
    };
    const plain = `0.${btoa(JSON.stringify(oversized)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
    await expect(decodeShareValue(plain)).rejects.toThrow(ShareLinkError);
  });

  it("reads a link written without compression, so an older or simpler writer still opens", async () => {
    const graph = exampleGraph();
    const plain = `0.${btoa(JSON.stringify(graph)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
    expect(await decodeShareValue(plain)).toEqual(graph);
  });
});
