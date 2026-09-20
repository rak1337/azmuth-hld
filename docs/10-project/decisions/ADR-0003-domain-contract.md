# ADR-0003: Domain and rendering separation

Status: Accepted direction; contract draft
Date: 2026-09-20

## Context

The user supplied the complete product blueprint, selected Rust and requested preparation without application implementation.

## Decision

System Graph semantics belong to Rust domain types with a versioned serialization contract; browser types will be generated. Keep view positions, selection and viewport outside semantic identity. Version migration and transport validation are explicit.

## Alternatives and consequences

Separate hand-written models drift. React Flow objects are not the persisted domain schema.

## Revisit conditions

Choose the generator after a round-trip spike; document canonical type source and compatibility policy before implementation.
