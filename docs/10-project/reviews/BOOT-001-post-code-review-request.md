# BOOT-001 post-code review request

Status: **REQUEST — NO REVIEW VERDICT EXISTS.** This file is a packet prepared by the implementer for
a reviewer. It is not a review, not an approval and not evidence of review. Only a Codex reviewer may
issue the required post-code attestation, and no Codex provider is reachable from the implementing
harness.

Prepared: 2026-09-20
Prepared by: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`
Reviewer: **UNASSIGNED**
Phase: post-code
Task: BOOT-001 — Executable foundation (`docs/10-project/tasks/BOOT-001.md`)

| Revision | Value |
|---|---|
| Base SHA (merge-base with `main`) | `ec2993e739ececaf4a4de0e8827442c7f7e7d5bd` |
| Candidate SHA | `d20fb270a683e5b8838b0b9dc57f691824cb7d18` |
| Task branch | `deepseek/boot-001` |
| Worktree | `.worktrees/boot-001` |
| Pre-code status | Overridden by the user for BOOT-001 only — `docs/10-project/reviews/BOOT-001-pre-code-override.md` |

Diff scope to inspect: `git diff ec2993e..d20fb27`. The candidate tree is clean; no uncommitted
product change exists.

## Pre-code override context

The user granted an explicit, scope-limited override of the Codex pre-code review for BOOT-001 only
("Explicit override for BOOT-001 only"), because the active harness has only `DEEPSEEK_API_KEY`
configured. No pre-code finding list exists, so **this packet is the reviewer's first opportunity to
challenge the design**. The override does not cover post-code review, integration or DONE.

The implementer also acted as integrator and changed shared policy/state files on `main` in commit
`ec2993e` (part of the base above): the `AGENTS.md` scope gate, `README.md`,
`docs/09-engineering/TESTING.md`, `docs/09-engineering/LOCAL_DEVELOPMENT.md`, `BACKLOG.md`,
`MILESTONES.md`, `ROADMAP.md`, `PROJECT_STATE.yaml`, `coordination/ASSIGNMENTS.json`, the override
record, and the replacement of `scripts/check_preparation.py` with `scripts/check_repo.py`. A
reviewer should inspect that commit deliberately: an implementing model edited its own governing
contract. The user's scope confirmation and integrator designation were recorded, but this remains a
conflict-of-interest surface worth an explicit verdict.

## Claimed scope (what was built)

- Rust workspace (`Cargo.toml`, `resolver = 3`, edition 2024, `rust-version = 1.94`) with
  `crates/domain`, `crates/simulation`, `apps/api`; committed `Cargo.lock`.
- `azmuth-hld-domain`: skeleton crate, dependency-free, one test asserting no approved contract exists.
- `azmuth-hld-simulation`: skeleton crate depending on `azmuth-hld-domain`, pure, one test proving the
  dependency edge compiles.
- `azmuth-hld-api`: Axum router with `GET /health` returning typed JSON, `TraceLayer`, graceful Ctrl-C
  shutdown, configurable bind address; two integration tests through the real router.
- pnpm workspace with `apps/web`, `packages/ui`, `packages/contracts`; committed `pnpm-lock.yaml`.
- `@azmuth-hld/web`: React 19 + Vite 8 + TypeScript shell with semantic landmarks, four explicit empty
  regions (system tree, canvas, inspector, causal timeline) and a health indicator that reaches the
  API through the dev proxy; unit tests for the shell and the health client.
- `@azmuth-hld/ui`: design tokens (light/dark, reduced-motion) and one accessible `Button` primitive with
  tests; consumed by the web shell to prove the workspace edge.
- `@azmuth-hld/contracts`: package placeholder with no source (generator unresolved per ADR-0003).
- Checks: Rust fmt/clippy/test; web typecheck/lint/unit/build; Playwright smoke journey against real
  servers; repo integrity check; CI workflow for Rust, web and integrity jobs.
- Docs: `README.md`, `LOCAL_DEVELOPMENT.md`, `TESTING.md`, `CHANGELOG.md`, directory READMEs and an
  ADR-0002 implementation note (status deliberately left `Proposed`, not self-accepted).

## Declared deviations from the reviewed plan

1. **TypeScript 6.0.3 instead of 7.0.2.** `typescript-eslint@8.70.0` declares
   `typescript: ">=4.8.4 <6.1.0"`, so TypeScript 7 is unsupported by the pinned lint stack. The packet
   anticipated this fallback; the dependency-set change is declared here rather than silently applied.
2. **Request body bound not implemented.** The packet listed a body-size bound on the API. With only a
   `GET /health` route, a limit layer would guard nothing, so `tower-http` is included with the `trace`
   feature only. Bounded parsing belongs to GRAPH-001, which introduces body-accepting import routes.
3. **Added `tower` 0.5.3 as an API dev-dependency** to drive `ServiceExt::oneshot` in router tests.
4. **Added `pnpm build`** to the check set, plus a `no-console` lint rule and jest-dom setup files.
5. **CI actions are tag-pinned, not SHA-pinned** (`actions/checkout@v4`, `dtolnay/rust-toolchain@1.94.0`,
   `Swatinem/rust-cache@v2`, `pnpm/action-setup@v4`, `actions/setup-node@v4`). SHA pinning remains
   hardening work.
6. **Integration tests were not run on a merged result**; only the task branch was verified.

## Acceptance evidence (executed at candidate `d20fb27`)

| Check | Command | Result |
|---|---|---|
| Repo integrity | `python3 scripts/check_repo.py` | PASSED (state, links, adapters, assignments) |
| Rust format | `cargo fmt --all -- --check` | PASSED, exit 0 |
| Rust lint | `cargo clippy --workspace --all-targets -- -D warnings` | PASSED, exit 0, no warnings |
| Rust tests | `cargo test --workspace` | PASSED — 2 API integration + 1 domain + 1 simulation |
| API boundary | `cargo run -p azmuth-hld-api` then `curl` | `200`, `content-type: application/json`, body `{"status":"ok","service":"azmuth-hld-api","version":"0.0.0"}`; `/graph` → `404` |
| Web install | `pnpm install` | PASSED, 213 packages, lockfile committed |
| Types | `pnpm typecheck` | PASSED, exit 0 |
| Web lint | `pnpm lint` | PASSED, exit 0 |
| Unit tests | `pnpm test` | PASSED — 2 (ui) + 8 (web) = 10 tests |
| Web build | `pnpm build` | PASSED, bundle emitted |
| Browser journey | `pnpm e2e` | PASSED — 2 Playwright journeys against real API + dev server, keyboard traversal, zero console errors |
| Server cleanup | `pgrep -fl 'azmuth-hld-api\|vite'` | none left running |

Toolchain actually used: rustc/cargo 1.94.0 (`rust-toolchain.toml`), Node 26.8.2, pnpm 12.5.1,
Playwright Chromium headless shell 153.0.8010.12, Python 3.14.6.

## Not verified / not applicable

- **CI: NOT RUN.** No Git remote is configured, so `.github/workflows/ci.yml` has never executed.
  Runtime Node 26.8.2 on `actions/setup-node` is likewise unverified.
- **No combined integration test** on a merge of this branch with `main`.
- **No deployment, container, cloud or external-provider check** exists or was attempted.
- **Accessibility: not audited.** Only landmark, label and keyboard-traversal assertions ran; no
  contrast measurement, screen-reader test, reduced-motion test or axe scan.
- **Performance: not measured.** No latency or frame budget is claimed.
- **`@azmuth-hld/contracts` has no typecheck/test script**, so `pnpm -r` skips it.
- **pnpm package-manager provisioning** used a global npm install, which required a sandbox
  escalation to write outside the workspace. The pinned version is verified by `pnpm --version`.

## Risks and conflicts for the reviewer

- An implementing model wrote the resume record, rewrote the scope gate and retired the
  preparation-only guard, then implemented the plan. Reviewer scrutiny of that sequence is warranted.
- The preparation checker's "no application artifacts" guarantee is now deliberately gone; nothing
  else enforces that product scope stays within an approved task.
- The web health client hand-writes a provisional transport shape. ADR-0003 forbids hand-maintained
  domain models; this was kept local, minimal and marked for deletion, but a reviewer may still judge
  it premature.
- Ports 8080/5173 were free at build time only; no ownership mechanism exists.

## Conditions that invalidate this packet

Any change to the candidate SHA, the dependency set, the base revision, the pnpm/Rust/Node pins, or
the declared scope; also a materially different `main` beyond metadata-only commits.

## Requested verdict

A persisted review record with findings (ID, P0–P3, file/line, impact, required resolution,
validation) and an explicit **APPROVED / CHANGES_REQUESTED / BLOCKED** verdict against
`d20fb270a683e5b8838b0b9dc57f691824cb7d18`. Integration into `main` and any DONE claim stay blocked
until that verdict exists.
