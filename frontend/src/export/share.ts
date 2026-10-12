/**
 * A share link: the document in the URL fragment.
 *
 * A fragment is the one part of an address a browser never sends to a server, so a document carried there
 * leaves the machine only when a person copies the link. Nothing in this module talks to the network, and
 * `export/share.test.ts` asserts the encoded text contains no `/`, `?` or `#` that could turn it into a
 * request line.
 *
 * The payload is the contract document, canonicalised by `projectDocument` — the same projection the JSON
 * export uses, so a link cannot carry a layout position either. Two encodings exist and the prefix says
 * which one was used:
 *
 * - `1.<base64url>` — deflate-raw compressed, and the one every current browser produces. The example's
 *   eight-node document is about 1.1 kB of JSON and about 400 characters of link.
 * - `0.<base64url>` — the document verbatim. It exists because `CompressionStream` is not in every
 *   environment that renders this surface, and a share that silently fails when it is absent would be
 *   worse than a longer link. The reader accepts both, so a link made in either direction opens.
 *
 * Decoding is not acceptance. A decoded document is handed to the authoritative validator by the caller
 * exactly as a template load is, because a fragment is user input and can be edited by hand.
 */

import type { Graph } from "@azmuth-hld/contracts";

import { CONTRACT_LIMITS } from "../graph/model";
import { projectDocument } from "./document";

/** The query key the fragment uses. Short because it is in every address. */
export const SHARE_HASH_KEY = "d";

/** The prefix marking a deflate-raw compressed payload. */
const COMPRESSED = "1";
/** The prefix marking an uncompressed payload. */
const PLAIN = "0";

/** Thrown when a fragment cannot be read as a document. Never thrown for a document that can be read. */
export class ShareLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareLinkError";
  }
}

/** Base64url, which is what a fragment should carry: no `+`, `/` or `=`. */
function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** Decodes base64url back to bytes. */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/");
  const remainder = padded.length % 4;
  const binary = atob(remainder === 0 ? padded : padded + "=".repeat(4 - remainder));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Whether this environment can compress a share payload. */
export function canCompress(): boolean {
  return typeof CompressionStream === "function" && typeof DecompressionStream === "function";
}

/**
 * A one-chunk byte stream.
 *
 * `Blob.prototype.stream` is not present in every environment that renders this surface — jsdom has no
 * implementation — so the byte stream is built from the standard constructor instead of from a `Blob`. A
 * share that silently stopped compressing because of the test environment would be a link that got longer
 * for no stated reason.
 */
function bytesOf(bytes: Uint8Array<ArrayBuffer>): ReadableStream<Uint8Array<ArrayBuffer>> {
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/** Reads a stream to its end, which avoids depending on `Response` for the same reason. */
async function collect(stream: ReadableStream<Uint8Array<ArrayBuffer>>): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (value !== undefined) {
      chunks.push(value);
      total += value.length;
    }
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}

/** Deflate-raw, which is what `CompressionStream("deflate-raw")` produces and what it accepts. */
async function deflate(text: string): Promise<Uint8Array<ArrayBuffer>> {
  return await collect(bytesOf(new TextEncoder().encode(text)).pipeThrough(new CompressionStream("deflate-raw")));
}

/** Inflates a deflate-raw payload. */
async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return new TextDecoder().decode(await collect(bytesOf(bytes).pipeThrough(new DecompressionStream("deflate-raw"))));
}

/**
 * Encodes a document as the value of the share fragment.
 *
 * The document is projected first, so the payload is contract data only.
 */
export async function encodeShareValue(graph: Graph): Promise<string> {
  const json = JSON.stringify(projectDocument(graph));
  if (!canCompress()) {
    return `${PLAIN}.${toBase64Url(new TextEncoder().encode(json))}`;
  }
  try {
    return `${COMPRESSED}.${toBase64Url(await deflate(json))}`;
  } catch {
    // A compression failure must not cost the user their link.
    return `${PLAIN}.${toBase64Url(new TextEncoder().encode(json))}`;
  }
}

/** Whether a document is inside the declared contract limits, so a link cannot smuggle a huge one. */
function withinLimits(value: unknown): value is Graph {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Partial<Graph>;
  return (
    typeof candidate.schema_version === "string" &&
    typeof candidate.graph_id === "string" &&
    typeof candidate.revision === "string" &&
    Array.isArray(candidate.nodes) &&
    Array.isArray(candidate.edges) &&
    candidate.nodes.length <= CONTRACT_LIMITS.max_nodes &&
    candidate.edges.length <= CONTRACT_LIMITS.max_edges &&
    typeof candidate.provenance === "object" &&
    candidate.provenance !== null
  );
}

/**
 * Reads a share value back into a document.
 *
 * # Throws
 *
 * `ShareLinkError` when the value is malformed, when its payload cannot be inflated, or when the decoded
 * JSON is not a document. A decoded document is **not** validation: it is structural shape only, and the
 * caller submits it to the authoritative validator before applying it.
 */
export async function decodeShareValue(value: string): Promise<Graph> {
  const separator = value.indexOf(".");
  if (separator < 1) {
    throw new ShareLinkError("the share link carries no document payload");
  }
  const version = value.slice(0, separator);
  const payload = value.slice(separator + 1);
  if (payload === "") {
    throw new ShareLinkError("the share link carries an empty document payload");
  }
  if (version !== COMPRESSED && version !== PLAIN) {
    throw new ShareLinkError(`the share link was written by a version this surface does not read (${version})`);
  }

  let json: string;
  try {
    const bytes = fromBase64Url(payload);
    json = version === COMPRESSED ? await inflate(bytes) : new TextDecoder().decode(bytes);
  } catch {
    throw new ShareLinkError("the share link's payload is damaged and could not be decoded");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    throw new ShareLinkError("the share link's payload is not JSON");
  }
  if (!withinLimits(parsed)) {
    throw new ShareLinkError("the share link decoded to something that is not a System Graph document");
  }
  return parsed;
}

/** The share fragment for a document, including the leading `#`. */
export async function shareHashFor(graph: Graph): Promise<string> {
  return `#${SHARE_HASH_KEY}=${await encodeShareValue(graph)}`;
}

/** The share value in a hash, or `null` when the hash carries none. */
export function shareValueFromHash(hash: string): string | null {
  const stripped = hash.startsWith("#") ? hash.slice(1) : hash;
  if (stripped === "") {
    return null;
  }
  const value = new URLSearchParams(stripped).get(SHARE_HASH_KEY);
  return value === null || value === "" ? null : value;
}

/** The absolute address a person copies, for the document and the address the page is on. */
export async function shareUrlFor(graph: Graph, href: string): Promise<string> {
  const base = new URL(href);
  base.hash = await shareHashFor(graph);
  return base.toString();
}
