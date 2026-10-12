# Azmuth HLD local-model transition

**Status:** current integration and ownership handoff, 2026-09-29 Asia/Kolkata. The user plans to switch to a local model after this chat. The next implementing model must read this record and verify live Git/process state before acting; this record does not grant a new scope beyond `PROJECT_STATE.yaml` and the user's direction.

## Identity and source of truth

- **Task / owner:** UI-019, Codex desktop sole owner and integrator for this integration. A user-selected local model is the prospective receiving implementer; no model has been pre-appointed to review its own future changes independently.
- **Repository:** `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`, branch `main`, SSH remote `git@github.com:rak1337/azmuth-hld.git`. Read root `AGENTS.md`, `PROJECT_STATE.yaml`, `docs/README.md`, this handoff, `PENDING_WORK.md`, the current task packet and the review policy before coding.
- **Worktree / base / reviewed code / integration:** `.worktrees/codex-repo-003` on `codex/ui-019-route-reading`; base `cbe00c315a27597b40bb31790d5e0f8b0ef37780`; exact approved code `158e9a490703af2fb472011cf1d2309abea65e63`; fast-forward integration `a7ccc846a49952b5fc1251de4c238626f1e47484` before this handoff metadata. Branch and main were clean when integrated. Git history preserves prior restructuring and candidate records.
- **Requirements and decisions:** [UI-019 packet](../tasks/UI-019.md), [pre-code review](../reviews/2026-09-29-ui019-pre-code.md), [plan amendment](../reviews/2026-09-29-ui019-plan-amendment.md), [exact-code review](../reviews/2026-09-29-ui019-post-code.md), ADR-0003, [UI design standard](../../02-ui/DESIGN_STANDARD.md). Codex's plan and post-code passes were distinct within one session and are explicitly not independent review.

## What is integrated

REPO-005 simplified repository navigation, the live state, skill set and integrity script before UI-018/019. The frontend is `apps/web`, Rust API `apps/api`, Rust domain/simulation `crates`, generated contract types `packages/contracts`, and shared controls/tokens `packages/ui`. UI-018 added visible Read from start and Whole map cameras. UI-019 makes unselected links quieter on a large loaded graph, exposes a full-link toggle and component walk, and lets a reader activate a declared incoming/outgoing relationship to jump to its other component. Link jumps focus the new heading. The map controls hide during the walk to avoid covering the active card. Graph data and simulation semantics are unchanged. No new unit test cases were added.

The user's similar-project references are named in [WORKBENCH_REDESIGN.md](../../02-ui/WORKBENCH_REDESIGN.md): `ozers/system-design-canvas`, `mingrammer/diagrams`, and `mallahyari/system-design-visualizer`. Do not claim the current UI matches them. The 25-component/46-relationship video reference still needs a stronger route hierarchy and clearer drill-down. UI-019 is a meaningful reading improvement, not a complete redesign.

## Verification on integrated main

- **Passed:** `python3 scripts/check_repo.py`; `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings`; `cargo test --workspace`; `pnpm typecheck`; `pnpm lint`; `pnpm test` (web 359, contracts 19, shared UI 9); `pnpm contracts:check`; `pnpm build`. The build still warns about a roughly 966 kB JavaScript chunk.
- **Browser:** fifteen focused Chromium journeys passed on the candidate, including 1280×720 and 1440×900 dark/light, keyboard relationship navigation, presentation spotlight, and reduced motion. A 1440 dark/light screenshot of the loaded graph and component walk was inspected; the component walk body scrolls and the active card is not covered. The full integrated Chromium suite passed: 102 journeys in 3.3 minutes against the main preview using a temporary Playwright config pointed at port 5195; that temporary config was removed after the run. The standard `pnpm e2e` config starts its own servers and requires its default ports to be free.
- **Not applicable:** simulation motion and frame-rate changes; UI-019 adds no trace event or playback animation. Historical browser journeys include measured playback rates, but this handoff does not claim a fresh animation-panel 10% inspection for UI-019.
- **Failed:** none on the final scoped candidate. Interim failures were a presentation-card overlap (fixed by bounded body scroll), a test locator choosing a pointer-hovered edge (fixed to choose an unselected edge), and two concurrent Playwright runs clashing in `test-results` (serial rerun passed). These are recorded in the exact-code review.

## Runtime, risk and next action

The user-facing Vite preview at `http://127.0.0.1:5195/` and local API at `http://127.0.0.1:8080/health` are existing processes. Do not kill or restart them without inspecting ownership. The temporary candidate preview on port 5196 was stopped, and temporary browser tabs were closed; the user's 5195 tab remains open. There are no reserved paths, dirty changes or saved snapshots required for continuation.

Use root [PENDING_WORK.md](../../../PENDING_WORK.md) for the queue. Next, inspect the loaded graph against the recorded references and write a bounded task packet for genuine path exploration and route hierarchy. Derive every connection from the document; do not label a graph connection as a simulated request route without trace evidence. Verify dark/light, selected/hovered, keyboard and reduced-motion states in the browser. The public API still needs authentication and rate limiting before any exposure, and deployment is not authorized. Historical task statuses need careful reconciliation; a scoped approval is not whole-product DONE.
