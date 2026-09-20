# ADR-0005: Codex before-and-after review

Status: Accepted by user
Date: 2026-09-20

## Context

The user supplied the complete product blueprint, selected Rust and requested preparation without application implementation.

## Decision

Apply REVIEW_POLICY.md to every implementation task. Persist exact plan/base and candidate revisions, findings and dispositions. Treat stale approval as invalid.

## Alternatives and consequences

Implicit chat approval and per-harness memory do not survive handoff.

## Revisit conditions

Only an explicit user instruction can change the reviewer requirement.
