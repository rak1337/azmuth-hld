---
name: azmuth-hld-contracts
description: Review or change Azmuth HLD graph schemas, API transport and cross-language compatibility.
---

# azmuth-hld-contracts

Read docs/01-architecture/SYSTEM_GRAPH.md and ADR-0003. Distinguish draft from frozen contract. Resolve ID, enum, units, null/default, bounds and unknown-version semantics before implementation. Rust is intended semantic authority; choose one reviewed generation path and never independently hand-maintain equivalent domain types. Test invalid references, containment cycles versus valid dependency cycles, integer limits and semantic round-trips. Schema or shared-contract changes require pre-review and invalidate dependent approvals when material.

Paths above are relative to the Azmuth HLD repository root. Read the referenced canonical files rather than copying policies into this skill.
