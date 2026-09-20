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

## Deferred

A knowledge UI is deliberately not built: it would collide with the concurrent workbench rebuild.
There is no AI, embedding, database or runtime network dependency anywhere in this area.
