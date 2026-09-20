# KNOW-001 — Knowledge spike

Status: IN_PROGRESS
Release: R0; milestone M0.4; priority P1; owner deepseek-flash (DSH delegated subagent).
Harness: DeepSeek Harness (DSH), delegated subagent session; parent session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`. Integrator: UNKNOWN at time of writing.

Base SHA: `ca705c18d9b036eaeb4193d00ddad099db16a096` (integrated `main`).
Worktree: `.worktrees/know-001`; branch `deepseek/know-001`.
Plan revision/digest: the delegating instruction of 2026-09-20 (see User authorization); no separate plan artifact. Digest NOT_APPLICABLE.

## Goal

Prove that the deferred knowledge area is real and machine-checkable: define the entry schema, write
three deep technology entries against it, validate them with a repository-local checker, and compare
them on the axes the schema captures — so a later milestone can build on a contract rather than on
prose.

## Scope

- `docs/03-knowledge/**` — the schema that every entry must satisfy.
- `content/**` — three deep entries: PostgreSQL (database), Redis (cache), and one message queue.
- `scripts/check_knowledge.py` — schema validation, standard library only.
- `docs/03-knowledge/comparison.md` — cross-entry comparison on the schema's axes.
- This packet and `docs/10-project/handoffs/KNOW-001-handoff.md`.

## Non-goals

No knowledge UI (it would collide with the concurrent workbench rebuild — recorded as a follow-on). No
AI, embeddings, vector search, or generated summaries. No database, no persistence layer, no network
calls from the application. No broad shallow catalog: three deep entries, not thirty thin ones. No
changes to `apps/**`, `packages/**`, `crates/**` or the root `package.json`.

## Queue choice and its justification

The product's built-in example topology declares a `queue` node ("Job queue", `ordering: fifo`)
consumed by a `worker` (docs/10-project/tasks/UI-002.md). It names no vendor, so the choice is ours.

**Chosen: Kafka.** Justification, in the order that matters:

1. **Schema-axis contrast.** The three entries must exercise every axis of the schema differently. A
   cache eviction policy, database MVCC/isolation and a partitioned append-only log with retention and
   replay are three genuinely different models of "what happens to data after you write it". RabbitMQ
   (work queues, per-message acknowledgement) would have run much closer to the Redis/cache story and
   made the comparison shallow.
2. **A precise, checkable constraint.** The example graph declares `ordering: fifo`. Kafka guarantees
   ordering *per partition*, not per topic, and a rebalance can break even that across consumers. That
   gap between the example's configuration field and the real guarantee is exactly the kind of honest
   applicability note the content policy demands.
3. **Primary sources exist.** Apache Kafka's own documentation, the protocol guide and the original
   LinkedIn/Kreps paper are stable primary sources, which the source rules require.

**Alternative, recorded rather than discarded:** RabbitMQ. If the product later simulates a task queue
with per-message retry and dead-lettering as first-class nodes, RabbitMQ's model is the closer fit and
should get its own entry rather than replacing this one.

## Dependencies

- `docs/03-knowledge/CONTENT_POLICY.md` (the contract this spike implements).
- `docs/10-project/templates/TASK.md`, `docs/10-project/templates/HANDOFF.md` (record style).
- `scripts/check_repo.py` (style reference for `scripts/check_knowledge.py`).
- Web tools for source verification. No runtime, service or credential dependency.

## Reserved paths / contracts

`content/**`, `scripts/check_knowledge.py`, `docs/03-knowledge/**`,
`docs/10-project/tasks/KNOW-001.md`, `docs/10-project/handoffs/KNOW-001-handoff.md`.
Three other agents own `apps/**`, `packages/**`, `crates/**` and the root `package.json` concurrently.

## Acceptance criteria

| # | Criterion | Verification |
| --- | --- | --- |
| AC1 | `docs/10-project/tasks/KNOW-001.md` exists in the style of the task template and is committed before any research | `git log --oneline -- docs/10-project/tasks/KNOW-001.md`; file contents |
| AC2 | The schema file enumerates every field `CONTENT_POLICY.md` requires, plus the source-record subfields | `docs/03-knowledge/ENTRY_SCHEMA.md`; checker rule list |
| AC3 | Three deep entries exist: PostgreSQL, Redis, one message queue | three files under `content/` |
| AC4 | Each entry is committed in its own commit, not batched | `git log --oneline` |
| AC5 | `scripts/check_knowledge.py` uses only the Python 3 standard library and fails on missing field, malformed source record, empty required section, duplicate ID | `scripts/check_knowledge.py`; `python3 scripts/check_knowledge.py` |
| AC6 | Comparison across the three entries on the axes the schema captures | `docs/03-knowledge/comparison.md` |
| AC7 | Every cited source is a real URL opened and verified during this spike; no invented date, statistic, benchmark or anecdote | source records; session evidence in `## Evidence` |
| AC8 | `python3 scripts/check_repo.py` passes | command output in `## Evidence` |
| AC9 | `## Evidence` records the candidate SHA, exact commands and real output, and each criterion's disposition | `## Evidence` in this file |
| AC10 | Handoff exists | `docs/10-project/handoffs/KNOW-001-handoff.md` |

## Required validation

1. `python3 scripts/check_knowledge.py` (FAIL on any schema violation).
2. `python3 scripts/check_repo.py` (repository-wide invariant check).
3. Adversarial self-check of the checker: a deliberately broken entry copy must be rejected (missing
   field, malformed source record, empty section, duplicate ID) — otherwise the checker proves nothing.

## Docs and ADRs affected

`docs/03-knowledge/CONTENT_POLICY.md` is *not* edited: its line "Deferred area: KNOW-001 is not
authorized" becomes stale once this spike lands, and flipping it is the integrator's call, not the
worker's (the file is outside the reserved paths). No ADR is needed: no stack decision changes. See
`docs/10-project/handoffs/KNOW-001-handoff.md` for the follow-on list (knowledge UI, policy status
line, further entries).

## Risks / blockers

- **Fabrication** is the dominant risk in technology content. Mitigated by opening every source with
  the web tools before citing it, refusing to state unknown dates, and marking unverifiable claims
  `UNKNOWN` rather than guessing.
- **Stale applicability.** Vendor architecture is period- and scale-bound. Mitigated by recording
  period, scale and constraints per entry and marking applicability honestly rather than as timeless
  advice.
- **Concurrent worktree activity.** Other agents own the application paths; this spike touches none of
  them, so no rebase is expected. If `main` moves, the candidate SHA in `## Evidence` is the
  authority.
- Blockers encountered: none at the time of writing.

## User authorization reference

Delegating instruction from the human operator, 2026-09-20: implement the KNOW-001 knowledge spike in
the Azmuth HLD project, autonomous execution, file policy `danger-full-access`, do not clone.

## Codex pre-review reference and acknowledgement

None. NOT_RUN — no independent review has been requested or performed for this spike. `## Evidence`
dispositions reflect the author's own runs only.

## Candidate SHA / post-review reference

Candidate SHA: recorded in `## Evidence` (appended after the final run).
Post-review reference: NOT_RUN.

## Finding dispositions and integration evidence

Integrator's section. Populated in `## Evidence` and in the handoff; not claimed by the author.
