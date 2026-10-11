# BOOT-001 — Executable foundation

**Status:** INTEGRATED historical candidate d20fb270 on main (ancestry verified); original bootstrap review history preserved. Not whole-product DONE.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
Historical packet status: IN_PROGRESS on branch `deepseek/boot-001` (worktree `.worktrees/boot-001`). A user-granted pre-code override is recorded in `docs/10-project/reviews/BOOT-001-pre-code-override.md`; no Codex pre-code review exists.
Release: R0; milestone M0.1; priority P0.
Owner: DeepSeek session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`. Integrator: the same session (recorded in `coordination/ASSIGNMENTS.json`).
Base SHA: `add2cfd78c4abd39b5364ed39a5a8e53365e05a3` (branch `main`, clean worktree at packet time).
Merge base with `main` for the candidate: `ec2993e739ececaf4a4de0e8827442c7f7e7d5bd`.
Candidate SHA: `d20fb270a683e5b8838b0b9dc57f691824cb7d18` on branch `deepseek/boot-001` — built and verified, **not reviewed and not integrated**. Evidence and deviations: `docs/10-project/reviews/BOOT-001-post-code-review-request.md`; session handoff: `docs/10-project/handoffs/BOOT-001-handoff.md`.
Plan revision: the commit that adds this file; resolve with
`git log -1 --format=%H -- docs/10-project/tasks/BOOT-001.md`.

## Authorization

The user issued an explicit instruction to begin implementation on 2026-09-20 in the active session
("begin implementation"), then confirmed the exact scope as this packet and selected a recorded
pre-code review override for BOOT-001 only.

`AGENTS.md` states that an instruction to begin records scope in state but is "not permission to
bypass the pause or reviews"; the override is what authorizes starting without a Codex pre-code
review. It is valid only because the user granted it — `REVIEW_POLICY.md` forbids agents from
authoring their own overrides. `PROJECT_STATE.yaml` and `coordination/ASSIGNMENTS.json` now record
`AUTHORIZED_SCOPE_BOOT-001`, the integrator and this assignment.

Recorded review override: `docs/10-project/reviews/BOOT-001-pre-code-override.md`. Codex post-code
review remains required before integration and DONE.

## Goal

Create a reproducible, validated, minimal executable development foundation for R0/M0.1: pinned
toolchains, real Rust and browser workspaces, executable format/lint/type/test checks, a minimal
runnable boundary between them, and real (defined) CI — so that later domain, contract, UI and
simulation tasks start from a verified base rather than an unverified scaffold.

## Scope

### In scope

1. **Toolchain pins.** `rust-toolchain.toml` (Rust 1.94.0 with `rustfmt` and `clippy`), `.nvmrc` and
   `package.json#engines` (Node 26.8.2), `packageManager` field for pnpm 12.5.1.
2. **Cargo workspace** at repository root with members `crates/domain`, `crates/simulation`,
   `apps/api`; edition 2024; shared `[workspace.dependencies]`; committed `Cargo.lock`.
3. **`crates/domain`** — minimal library: crate docs, a version constant and one unit test. No System
   Graph schema, types or validation (that is GRAPH-001 / M0.2).
4. **`crates/simulation`** — minimal pure library with one unit test, depending only on `domain`-free
   pure code. No scheduler, metrics or model (that is SIM-001 / M0.5). No tokio, wall clock or I/O
   dependency.
5. **`apps/api`** — Axum 0.8.9 composition root over tokio 1.53.1: `GET /health` returning typed JSON
   (`status`, `service`, `version`) via serde; `tracing` + `tracing-subscriber` logging; explicit
   bound on request body size; one handler test through the router. No database, auth, graph routes or
   business logic.
6. **pnpm workspace** (`pnpm-workspace.yaml`) with `apps/web`, `packages/ui`, `packages/contracts`;
   committed `pnpm-lock.yaml`.
7. **`apps/web`** — Vite 8.3.0 + React 19.3.0 + TypeScript browser shell: semantic landmarks and a
   composed workbench skeleton (header, system-tree, canvas, inspector, timeline regions) labelled as
   empty placeholders. No fake graph data, no invented metrics. It renders a health indicator that
   calls the API through a Vite dev proxy (`/api` → `127.0.0.1:8080`, avoiding permissive CORS).
   Keyboard-reachable primary controls; no color-only status signal.
8. **`packages/ui`** — design tokens as CSS custom properties (surfaces, borders, text, status,
   spacing, radii, motion; light and dark) plus one accessible primitive with a test. No dashboard-card
   grid; shadcn primitives are added only where this shell needs them, if at all.
9. **`packages/contracts`** — package placeholder only. The generator is unresolved (ADR-0003), so it
   ships no hand-written transport types and no System Graph model.
10. **Checks and CI.** Rust: `cargo fmt --all`, `cargo fmt --all -- --check`,
    `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`. Web:
    `pnpm -r typecheck`, `pnpm -r lint`, `pnpm -r test` (Vitest 5.0.1 + Testing Library), and a
    Playwright 1.63.0 smoke journey that starts both servers, asserts the shell and landmarks render,
    the health indicator reaches `ok`, no console errors occur, and keyboard traversal reaches the
    primary controls. Add `.github/workflows/ci.yml` and retire the preparation-only guard per
    `TESTING.md` (retire the preparation-only guard: `scripts/check_preparation.py` was replaced by
    `scripts/check_repo.py`, keeping state-reference, link and skill-adapter validation and dropping
    the "must be PAUSED / no app artifacts" assertions).
11. **Documentation.** Update `README.md`, `LOCAL_DEVELOPMENT.md`, `TESTING.md`, `CHANGELOG.md` and
    the reserved-directory READMEs with exact commands, pins and ports. Propose ADR-0002 status moving
    `Proposed` → `Accepted` for the UI stack (Rust already accepted by the user).
12. **State reconciliation (integrator only).** `PROJECT_STATE.yaml`, `BACKLOG.md`, `MILESTONES.md`
    and `ROADMAP.md` updates are prepared but applied only by the designated integrator.

### Non-goals

System Graph schema, codegen or validation (GRAPH-001); simulation semantics (SIM-001); knowledge
content (KNOW-001); React Flow canvas, layout or design work (UI-001) — `@xyflow/react` and ELK are
deliberately **not** added here; persistence/PostgreSQL; authentication/authorization; AI advisor;
telemetry; billing; repository ingestion; digital twin; 3D; deployment or any external provider
account; microservices or a second backend. No speculative abstraction for a deferred release.

## Proposed dependency set

Registry and local versions verified 2026-09-20. Exact transitive versions are frozen by the committed
lockfiles at execution; changing the direct dependency set requires re-review.

| Area | Pin |
|---|---|
| Rust | rustc/cargo 1.94.0 (present locally), rustup 1.29.0 |
| Crates | axum 0.8.9, tokio 1.53.1, serde 1.0.229, serde_json 1.0.151, thiserror 2.0.20, tower-http 0.7.1, tracing 0.1.44, tracing-subscriber 0.3.23 |
| Node / npm | Node 26.8.2 (present locally), npm 11.19.1 |
| Web | react 19.3.0, react-dom 19.3.0, vite 8.3.0, @vitejs/plugin-react 6.1.1, typescript 7.0.2 |
| Styling | tailwindcss 4.3.3 with `@tailwindcss/vite` (patch pinned at execution) |
| Lint/format | eslint 10.11.0, @eslint/js 10.0.1, typescript-eslint 8.70.0, prettier 3.9.8 |
| Test | vitest 5.0.1, @testing-library/react 16.3.3, @testing-library/jest-dom 7.0.1, jsdom 30.1.0, @playwright/test 1.63.0, @types/react 19.3.0, @types/react-dom 19.3.0 |
| Package manager | pnpm 12.5.1 — **not installed locally**; `corepack` is also absent, so provisioning is a decision below |

## Acceptance criteria

1. `rust-toolchain.toml`, `.nvmrc`, `package.json` engines and `packageManager` pins are committed and
   resolvable from a clean checkout.
2. `cargo fmt --all -- --check` exits 0; `cargo clippy --workspace --all-targets -- -D warnings` exits
   0; `cargo test --workspace` passes with `Cargo.lock` committed.
3. `cargo run -p <api>` serves `GET /health` on the chosen port with typed JSON, verified by an
   automated test and one recorded manual request.
4. `pnpm install --frozen-lockfile` succeeds from a clean checkout; `pnpm -r typecheck`, `pnpm -r lint`
   and `pnpm -r test` pass with the lockfile committed.
5. The Playwright smoke journey passes against real started servers and is recorded with its command,
   revision and result; keyboard and console-error assertions included.
6. The workbench shell renders semantic landmarks with explicit empty states — no fabricated graph,
   metric or recommendation content.
7. `crates/simulation` has no wall-clock, network or UI dependency (verifiable from its manifest and
   source).
8. The preparation-only guard is replaced; the CI workflow defines Rust and web checks. CI execution
   itself is **NOT RUN** (no Git remote exists) and must not be reported as verified.
9. Docs list exact commands, pins and ports; CHANGELOG updated.
10. Codex post-code review of the exact candidate SHA is recorded before integration; state/backlog
    reconciliation is done by the integrator.

## Required validation

| Check | Command | Expected |
|---|---|---|
| Rust format | `cargo fmt --all -- --check` | exit 0 |
| Rust lint | `cargo clippy --workspace --all-targets -- -D warnings` | exit 0, no warnings |
| Rust tests | `cargo test --workspace` | pass |
| API health | `curl -fsS http://127.0.0.1:8080/health` | typed JSON, HTTP 200 |
| Web install | `pnpm install --frozen-lockfile` | exit 0 |
| Web static | `pnpm -r typecheck && pnpm -r lint` | exit 0 |
| Web unit | `pnpm -r test` | pass |
| Browser | `pnpm exec playwright test` | pass, both servers real |
| Repo integrity | `python3 scripts/check_repo.py` | pass |
| CI workflow | GitHub Actions | **NOT RUN** — no remote configured |

Ports: `8080` (api) and `5173` (web) were free at packet time; `3080` is the local DSH Web GUI and must
not be used. Port ownership must be re-checked at execution and recorded.

## Dependencies and reserved paths

- Dependencies: explicit user scope confirmation; Codex pre-code review; pnpm provisioning decision.
- Reserved paths: `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml`, `crates/**`, `apps/**`,
  `packages/**`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `package.json`, `.nvmrc`, `scripts/**`,
  `.github/workflows/**`.
- Shared-contract changes: none. No System Graph or transport contract is touched, so no serialized
  contract handoff is required from GRAPH-001.

## Risks

| Risk | Mitigation / gate |
|---|---|
| pnpm 12.5.1 not installed and `corepack` absent | Decide provisioning (`npm i -g pnpm@12.5.1` vs standalone); record exact method and version |
| TypeScript 7.0.2 is new; `typescript-eslint` 8.70.0 support unverified | Verify typecheck+lint compatibility first; if unsupported, fall back to the newest 6.x line — a dependency-set change that requires re-review |
| Node 26.8.2 vs Vite 8 / Playwright 1.63 compatibility unverified | Run install+checks early; pin an LTS Node if a tool rejects 26 |
| Playwright browser download is large and needs network | Bounded, declared install step; record outcome; do not claim browser checks verified if download fails |
| No Git remote → CI cannot execute | Define the workflow, mark CI **NOT RUN**, and never describe it as passing |
| Preparation checker hard-fails once app artifacts exist | Replace the preparation-only guard within this task before adding source |
| Scope creep into graph/simulation/canvas | Explicit non-goals; GRAPH-001, SIM-001, UI-001 own that work |
| Fake product content in the shell | Placeholders and empty states only; no invented data or metrics |
| Port collision with the user's running services | Re-check ownership at execution; `3080` reserved for the DSH GUI |

## Gates

- Pre-code: Codex review of this packet at the base and plan revision above. Verdict and findings are
  persisted by the reviewer; the implementer acknowledges each finding. No verdict exists yet.
- Post-code: Codex review of the exact candidate SHA with acceptance evidence, before integration.
- Integration and state reconciliation: designated integrator only.

## Decisions resolved at resumption (2026-09-20)

1. Scope confirmed: BOOT-001 as written in this packet.
2. Pre-code review route: explicit user-granted override for BOOT-001 only, recorded in
   `docs/10-project/reviews/BOOT-001-pre-code-override.md`. Post-code review is not overridden.
3. Integrator: this DeepSeek session (`session-aa07373d-fb85-413b-b445-5ce57a3b4930`), recorded in
   `coordination/ASSIGNMENTS.json`.
4. pnpm provisioning: `npm install -g pnpm@12.5.1` (user-approved).
