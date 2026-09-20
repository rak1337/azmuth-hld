# ADR-0002: Rust core and React browser workbench

Status: Proposed except Rust (Accepted by user)
Date: 2026-09-20

## Implementation status (2026-09-20)

BOOT-001 implements the Axum + React/TypeScript/Vite/Tailwind foundation described here, pinned to
the versions recorded in `docs/10-project/tasks/BOOT-001.md`. React Flow and ELK remain uninstalled
until the UI-001 spike. Implementing the proposed stack is not acceptance: this ADR still requires a
review verdict, and the version pins were changed from the packet's proposal where tooling forced it.

## Context

The user supplied the complete product blueprint, selected Rust and requested preparation without application implementation.

## Decision

Rust owns backend/domain/simulation. Recommend Axum for HTTP, React + TypeScript + Vite for the workbench, Tailwind plus selected shadcn/ui primitives, React Flow for editing and ELK for optional layout. Do not add a second JavaScript backend. PostgreSQL persistence, auth provider and hosting remain future decisions.

## Alternatives and consequences

Next.js remains an option if server rendering/public knowledge SEO becomes an early requirement. A Rust UI framework would trade away the existing React graph ecosystem. shadcn supplies owned component source, not the product design.

## Revisit conditions

Revisit after a reviewed UI spike or concrete SSR/offline requirements. Pin compatible versions only when scaffolding is authorized.
