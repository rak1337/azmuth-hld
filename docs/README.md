# Azmuth HLD documentation map

**Status:** living index. Machine-checked by `scripts/check_repo.py`.

Read this file first, then only the documents you need. Every document under `docs/` is reachable from
here or from a directory index, and the integrity check fails if one is not.

## What lives where

| Area | Start with | Status | Read it when |
|---|---|---|---|
| Product | [BLUEPRINT.md](00-product/BLUEPRINT.md) | canonical authority | you need the vision, features or requirements |
| Original brief | [ORIGINAL_BRIEF.md](reference/ORIGINAL_BRIEF.md) | historical reference, do not act on it | you need to check what was originally asked for |
| Architecture | [SYSTEM_OVERVIEW.md](01-architecture/SYSTEM_OVERVIEW.md) | canonical | you need the boundaries between crates and apps |
| System Graph | [SYSTEM_GRAPH.md](01-architecture/SYSTEM_GRAPH.md) | current 0.3.0 explanation; Rust code and generated artifacts are canonical | you need contract vocabulary, compatibility and validation boundaries |
| UI | [DESIGN_STANDARD.md](02-ui/DESIGN_STANDARD.md), [STACK_ASSESSMENT.md](02-ui/STACK_ASSESSMENT.md) | design standard is binding; stack assessment has historical composition notes | you are building or reviewing any browser surface |
| Workbench redesign | [WORKBENCH_REDESIGN.md](02-ui/WORKBENCH_REDESIGN.md) | historical UI-005 direction, superseded in shell by UI-010 | you need the origin of Trace, Pressure and Levers |
| Knowledge | [CONTENT_POLICY.md](03-knowledge/CONTENT_POLICY.md) | living, area deferred | KNOW-001 work happens |
| Simulation | [CONTRACT.md](04-simulation/CONTRACT.md) | living, partly implemented | you touch simulation semantics or metrics |
| AI advisor | [ADVISOR_POLICY.md](05-ai/ADVISOR_POLICY.md) | living, area deferred | the advisor milestone is authorized |
| SaaS | [BOUNDARIES.md](06-saas/BOUNDARIES.md) | living, area deferred | accounts or billing is authorized |
| Repository analysis | [SCOPE_GATE.md](07-analysis/SCOPE_GATE.md) | living, area deferred | ingestion is authorized |
| Production | [SCOPE_GATE.md](08-production/SCOPE_GATE.md) | living, area deferred | telemetry or twins are authorized |

## Engineering policy

| Document | Read it when |
|---|---|
| [REVIEW_POLICY.md](09-engineering/REVIEW_POLICY.md) | you are reviewing, or preparing a review packet |
| [CODING_STANDARDS.md](09-engineering/CODING_STANDARDS.md) | you are writing code |
| [TESTING.md](09-engineering/TESTING.md) | you are choosing or reporting verification |
| [COORDINATION.md](09-engineering/COORDINATION.md) | more than one agent or worktree is involved |
| [HARNESSES.md](09-engineering/HARNESSES.md) | you need to know how each harness discovers instructions |
| [LOCAL_DEVELOPMENT.md](09-engineering/LOCAL_DEVELOPMENT.md) | you are running the stack locally |
| [PROTOCOL_AUDIT.md](09-engineering/PROTOCOL_AUDIT.md) | you need the current local HTTP routes, checks and exposure limits |
| [SECURITY.md](09-engineering/SECURITY.md) | you touch data classes, trust boundaries or untrusted input |

## Project state and records

| Path | Status | Notes |
|---|---|---|
| `PROJECT_STATE.yaml` (repository root) | living, authoritative | authorization, candidates, review status, handoff pointer |
| [BACKLOG.md](10-project/BACKLOG.md) | living index | every task, its status and its dependency |
| [ROADMAP.md](10-project/ROADMAP.md), [MILESTONES.md](10-project/MILESTONES.md), [M0.1.md](10-project/milestones/M0.1.md) | living | releases and milestones |
| [RISKS.md](10-project/RISKS.md) | living | open risks |
| [HANDOFF.md](10-project/HANDOFF.md) | archival record | the PREP-001 preparation handoff, kept for history |
| [decisions/](10-project/decisions/README.md) | records and accepted decisions | the ADR series; numbers are the project's, not the blueprint's |
| [tasks/](10-project/tasks/README.md) | living packets and closed packets | one packet per task, written before code |
| [reviews/](10-project/reviews/README.md) | records, immutable | Codex verdicts, authorizations, the UI-001 failure record |
| [handoffs/](10-project/handoffs/README.md) | records, immutable | one handoff per task, newest is the entry point |
| [templates/](10-project/templates/TASK.md) | templates | [TASK](10-project/templates/TASK.md), [ADR](10-project/templates/ADR.md), [REVIEW](10-project/templates/REVIEW.md), [HANDOFF](10-project/templates/HANDOFF.md) |

Skills are indexed separately at [`skills/INDEX.md`](../skills/INDEX.md).

## Structure rules

These are enforced by `python3 scripts/check_repo.py`, so the documentation cannot quietly rot again.

1. **Every document declares a status.** A `**Status:**` or `Status:` line appears in the first 20 lines.
2. **Every document is indexed.** A non-`README.md` document under `docs/` must be reachable from this
   file or from a `README.md` in its own or its parent directory.
3. **Records are append-only.** Files under `reviews/` and `handoffs/` are history: never edit them,
   add a new one.
4. **Decisions are complete.** Every `ADR-NNNN-*.md` file is listed in `PROJECT_STATE.yaml`, and every
   entry there has a file.
5. **Tasks are in the backlog.** Every packet under `tasks/` appears in `BACKLOG.md`.
6. **No unbounded documents.** A document under `docs/` over 1200 lines must be justified as a
   reference; today only `BLUEPRINT.md` and `ORIGINAL_BRIEF.md` are, because one is the amended
   authority and the other its preserved source.
7. **Skills are indexed.** Every directory under `skills/` is listed in `skills/INDEX.md`.

## Reading order by situation

- **Starting a session:** `AGENTS.md` → `PROJECT_STATE.yaml` → this file → the handoff named in state.
- **Implementing a task:** its packet under `tasks/` → the ADRs it cites → the skills it needs.
- **Reviewing:** `REVIEW_POLICY.md` → the packet → the candidate diff and its evidence.
- **Touching the UI:** `DESIGN_STANDARD.md` first, then the vendored `skills/better-ui` family.
- **Touching simulation:** ADR-0004, ADR-0011 and ADR-0012, in that order.

## A numbering note

`docs/00-product/BLUEPRINT.md` and the historical brief contain their own illustrative ADR list
(`ADR-0007 Discrete-event simulation direction`, `ADR-0008 Knowledge content schema`). Those numbers
belong to the brief, not to this project. The project's ADR series is
[`10-project/decisions/`](10-project/decisions/README.md) and its numbers mean different things.
