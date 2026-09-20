# GRAPH-003 — Component and relationship vocabulary expansion

**Status:** authorized by the user on 2026-09-20 ("so much stuff is missing, add them all"); not started.
**Owner:** DeepSeek integrator session-aa07373d-fb85-413b-b445-5ce57a3b4930
**Branch:** `deepseek/graph-003` **Worktree:** `.worktrees/graph-003` **Base:** current `main`

## Why this exists

Contract v0 knows seven node kinds and one flat `load_balancer`. The user's requirement is to model real
systems, and their first example was that a load balancer alone has at least two kinds (network/L4 and
application/L7). A seven-kind palette cannot express a video platform, a streaming service, a cloud
control plane or an LLM product. This is a contract change, so it is a task with its own ADR, not a UI
edit.

## Goal

A vocabulary rich enough to describe real architectures, with the same discipline as v0: one Rust
source of truth, a generated schema, generated browser types, an explicit relationship matrix, declared
units and bounds, and drift gates.

## Scope

### In scope

1. **Node kinds**, grouped and each with a distinct typed configuration:
   - Edge and routing: `dns`, `cdn`, `waf`, `network_load_balancer` (L4), `application_load_balancer`
     (L7), `api_gateway`, `reverse_proxy`.
   - Compute: `service`, `worker`, `serverless_function`, `container_platform` (an orchestrator or
     cluster), `virtual_machine`.
   - Data: `database` (with `role`: primary/replica and `shards`), `cache`, `search_index`,
     `object_storage`, `data_warehouse`, `time_series_store`, `vector_store`.
   - Messaging: `queue`, `event_stream`, `pub_sub_topic`.
   - Machine learning: `model_inference` (accelerator, batching, tokens per second),
     `embedding_service`, `training_job`.
   - Clients and identity: `web_client`, `mobile_client`, `external_system`, `identity_provider`.
2. **Configuration per kind** with units and bounds, following the existing `NodeConfiguration`
   discipline: one flat struct whose permitted keys are declared per kind, so a key used on the wrong
   kind is rejected rather than ignored.
3. **Relationships**: extend the existing six with at least `resolves_to`, `replicates_to`, `shards_to`,
   `streams_to`, `indexes`, `authenticates_with`, `observes`, `serves_from`, `embeds_into`. Each gets
   matrix rows, and the matrix stays a single Rust function that the generated artifacts derive from.
4. **Containment use**: `parent_id` already exists and must be usable for region, availability zone,
   virtual network and cluster membership, with the existing cycle and depth rules unchanged.
5. **Contract version bump** to `0.2.0`, regenerated JSON Schema and browser types, updated drift gates,
   and fixtures covering the new kinds, the new matrix rows and the containers.
6. An ADR recording the vocabulary decision, the rejected alternatives (a tagged union, a plugin
   registry, user-defined kinds) and the compatibility policy for a consumer on `0.1.0`.

### Non-goals

Changing validation semantics beyond what the new fields need. Simulation mapping for every new kind
(SIM-003). UI presentation (UI-004). Any per-kind cost or benchmark claim: a configuration field is
declared, not measured.

## Acceptance criteria

1. Every new kind is representable, validated and round-trips Rust → JSON → TypeScript → Rust.
2. A configuration key used on the wrong kind is rejected with the existing mismatch error.
3. Every new relationship has at least one permitted triple, and an impermissible triple is rejected.
4. Containers work: a region containing a virtual network containing services validates, and a
   containment cycle is still rejected.
5. `cargo test --workspace`, the generator drift gates, `pnpm contracts:check` and `pnpm build` pass.
6. The version bump breaks no existing fixture without an explicit, documented migration note.

## Risks

The matrix grows combinatorially. Mitigation: derive permitted triples from declared capabilities per
kind rather than hand-listing every pair, and test the derivation against representative rows.

## Authorization and review gates

Authorized by the user's direction to add the missing component vocabulary. No integration or DONE
without review at the recorded SHA.
