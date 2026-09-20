# KNOW-002 — Reference architecture library

**Status:** authorized by the user on 2026-09-20; blocked on GRAPH-003.
**Owner:** DeepSeek integrator session-aa07373d-fb85-413b-b445-5ce57a3b4930
**Branch:** `deepseek/know-002` **Worktree:** `.worktrees/know-002`

## Why this exists

The user wants to build and visualise real systems — a video platform, a streaming service, a cloud
provider, a code host, an LLM chat product. Today the only bundled example is an eight-node web service.
Loadable, sourced reference architectures turn an empty canvas into a starting point.

## Goal

A library of reference architectures a user can load, inspect, simulate and modify, each honest about
what it is.

## Scope

### In scope

Six examples, each a real contract document validated by the authoritative validator before it is
offered, and each with sourced rationale:

1. Video platform (YouTube-like): upload, transcoding pipeline, CDN delivery, recommendations.
2. Streaming service (Netflix-like): catalogue, playback licensing, per-title encoding, regional CDN.
3. Cloud control plane (AWS-like): API front door, identity, service control planes, regional data plane.
4. Code hosting (GitHub-like): git storage, CI runners, event fan-out, search indexing.
5. LLM chat product (ChatGPT-like): gateway, session store, inference fleet, vector retrieval.
6. LLM API product (Claude-like): key management, rate limiting, batch and streaming inference, usage
   accounting.

Each carries: the graph, a per-component rationale table citing primary engineering sources where they
exist, and a clear statement of what is simplified. Where a design decision is a common practice rather
than a published fact, it says so.

### Non-goals

Claiming any example is how that company actually builds its system. These are informed references, not
leaked blueprints, and every one must say so on its face. No proprietary detail, no invented internal
metrics.

## Acceptance criteria

1. Every example validates with `outcome: valid` against the running validator, and the report is recorded.
2. Every example loads in the workbench and lays out legibly.
3. Each cites its sources, and any figure quoted is attributed with its date and scope.
4. Each states its simplifications.
5. `python3 scripts/check_knowledge.py` still passes, and the structure gate passes.

## Dependencies

GRAPH-003 for the vocabulary: these systems cannot be drawn with seven kinds.

## Authorization and review gates

Authorized by the user's direction. No integration or DONE without review at the recorded SHA.
