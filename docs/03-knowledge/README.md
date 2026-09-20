# Knowledge

**Status:** living index.

The knowledge area holds curated technology entries that the product can attach to graph nodes. It is
content, not application code: it ships as Markdown under `content/` and as documentation here.

| Document | Purpose |
| --- | --- |
| [CONTENT_POLICY.md](CONTENT_POLICY.md) | The content contract: what every entry must contain and how sources must be treated. |
| [ENTRY_SCHEMA.md](ENTRY_SCHEMA.md) | The machine-checkable entry schema (version 1) that `scripts/check_knowledge.py` enforces. |
| [comparison.md](comparison.md) | Cross-entry comparison on the axes the schema captures. |

Entries themselves live under `content/`, one file per entry at `content/<category>/<id>.md`. The task
packet is [../10-project/tasks/KNOW-001.md](../10-project/tasks/KNOW-001.md); the handoff is
[../10-project/handoffs/KNOW-001-handoff.md](../10-project/handoffs/KNOW-001-handoff.md).

Run `python3 scripts/check_knowledge.py` from the repository root to validate every entry.

## Reference architectures (KNOW-002)

A reference architecture is a pair: a real System Graph contract document under
`content/architectures/<name>.json`, and a rationale here at `docs/03-knowledge/architectures/<name>.md`.
Every one is an **informed reference architecture, not a claim about how the named company builds its
system**, and every one says so in its first paragraph. Each document was submitted to the
authoritative validator (`POST /graphs/validate`) and records the actual response; a document that did
not return `outcome: valid` is not listed as finished.

| Architecture | Document | Rationale |
| --- | --- | --- |
| Video platform (upload, transcoding, CDN delivery, recommendation) | `content/architectures/video-platform.json` | [video-platform.md](architectures/video-platform.md) |
| Streaming service (catalogue, licensing, per-title encoding, regional delivery) | `content/architectures/streaming-service.json` | [streaming-service.md](architectures/streaming-service.md) |
| Cloud control plane (API front door, identity, service control planes, regional data plane) | `content/architectures/cloud-control-plane.json` | [cloud-control-plane.md](architectures/cloud-control-plane.md) |
| Code hosting (git storage, CI runners, event fan-out, search indexing) | `content/architectures/code-hosting.json` | [code-hosting.md](architectures/code-hosting.md) |
| LLM chat product (gateway, session store, inference fleet, vector retrieval) | `content/architectures/llm-chat-product.json` | [llm-chat-product.md](architectures/llm-chat-product.md) |
| LLM API product (key management, rate limiting, batch and streaming inference, usage accounting) | `content/architectures/llm-api-product.json` | [llm-api-product.md](architectures/llm-api-product.md) |

None of these documents carries a numeric configuration value. A number that is not published is an
invented figure, so the documents leave every numeric key unset and record the published figures they
do use — with the source's own date and scope — in the rationale's Applicability section.

Wiring these documents into the workbench (a load menu, a catalogue endpoint, layout verification) is a
follow-on task and is **not** part of KNOW-002.

## Deferred

A knowledge UI is deliberately not built: it would collide with the concurrent workbench rebuild.
There is no AI, embedding, database or runtime network dependency anywhere in this area.
