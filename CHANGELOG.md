# Changelog

## Unreleased — 2026-09-20

### BOOT-001 executable foundation (candidate, not integrated)

- Pinned Rust 1.94.0 (rustfmt, Clippy), Node 26.8.2 and pnpm 12.5.1; committed `Cargo.lock` and `pnpm-lock.yaml`.
- Cargo workspace: `visulog-domain`, `visulog-simulation` and `visulog-api`, which serves `GET /health` as typed JSON.
- pnpm workspace: `@visulog/web` (React/Vite workbench shell with explicit empty states), `@visulog/ui` (design tokens and one primitive) and `@visulog/contracts` (placeholder only; generator unresolved per ADR-0003).
- Executable checks: Rust format, Clippy and tests; web typecheck, lint, unit tests and a Playwright smoke journey; repository integrity check; CI workflow defined for Rust, web and integrity jobs.
- Retired the preparation-only guard and recorded the user-granted pre-code review override for BOOT-001.
- No graph contract, simulation engine or canvas: those remain with GRAPH-001, SIM-001 and UI-001.

### Preparation — 2026-09-20

- Prepared Rust-first project documentation, structure, coordination, review gates and skills.
