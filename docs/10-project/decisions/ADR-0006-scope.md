# ADR-0006: Stage delivery and preserve deferrals

Status: Accepted
Date: 2026-09-20

## Context

The user supplied the complete product blueprint, selected Rust and requested preparation without application implementation.

## Decision

Finish preparation first. R0 executable foundation follows explicit resumption. Defer repo ingestion, telemetry, digital twin, 3D and commercial activation to their milestones. Do not provision Supabase, Razorpay or other external services during preparation.

## Alternatives and consequences

The long-term vision is not an immediate build queue.

## Revisit conditions

Revisit with a bounded task, evidence and a reviewed ADR.
