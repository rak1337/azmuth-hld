# UI-021 integrated handoff

**Status:** current state handoff, 2026-09-30 Asia/Kolkata. The next owner follows the user's direction and `PROJECT_STATE.yaml`; this record grants no new scope.

## Identity and authority

- **Task and owner:** UI-021, Codex desktop implementation, distinct same-session plan and exact-code review, and integration. Neither review is an independent attestation.
- **Worktrees:** root `/Users/5thdimension/Documents/ChatGPT/azmuth-hld` on `main`; isolated candidate `.worktrees/codex-repo-002` on `codex/ui-021-connection-hierarchy`. Base `9d3c1982a9d075fb2f5caaab802191c6dde597ba`; approved product-code candidate `7346260d0d1aa703f6178c9865f37f2693a483af`; review-metadata integration `1fe3df15acb6f0d5260770bcbff4a85aa939478f`. This handoff and live-state reconciliation are a later metadata-only main commit; check Git for the final SHA.
- **Authority:** [UI-021 task](../tasks/UI-021.md), [pre-code review](../reviews/2026-09-30-ui021-pre-code.md), [exact-code review](../reviews/2026-09-30-ui021-post-code.md), ADR-0003, [UI design standard](../../02-ui/DESIGN_STANDARD.md), and the user's 2026-09-30 continuation.

## Completed and remaining work

UI-021 groups reachable components by directed hop count from the chosen source. A component appears once under one shortest declared chain; document order breaks ties. The reader can expand deeper levels with Enter or Space and choose a destination. A chosen chain keeps its cards and edges legible while unrelated cards quiet down to 50% opacity. Closing restores the map. The panel explicitly separates document structure from the existing simulated Trace. Graph documents, layout, contracts, Rust semantics and animation did not change. A single traversal unit case and the existing two browser journeys were extended for the changed behavior; no broad test suite was added.

The loaded 25-component map remains dense and the explorer remains an overlay. Broader visual composition and parity against the recorded comparable GitHub projects remain open. The next bounded task should review the entire loaded-graph composition at 1440×900 and 1280×720 in both themes, then address the strongest remaining issue. The short queue is [PENDING_WORK.md](../../../PENDING_WORK.md).

## Checks and limitations

- **Passed on exact candidate:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (web 362, contracts 19, UI 9), `pnpm build`, `python3 scripts/check_repo.py`, `git diff --cached --check`, focused journeys 2/2, and full Chromium **104/104 in 3.4 minutes**. The 1280 journey used reduced motion. Four ignored screenshots at `.worktrees/codex-repo-002/test-results/ui-021/` were inspected.
- **Passed on integrated main at `1fe3df1`:** `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm contracts:check`, `pnpm build`, and `python3 scripts/check_repo.py`. Run repository integrity once more after this handoff is indexed.
- **Earlier failed attempt:** two old UI-004 journeys timed out in an intermediate full run; both passed when retried alone and in the final full suite. An intermediate keyboard attempt found Space interception; the final candidate fixes and verifies it.
- **Not verified:** screen-reader speech, 200% zoom, 10% Animations panel inspection. No new motion was added or new playback frame-rate claim made. Deployment and public exposure were not authorized or attempted.
- **Known warning:** Vite reports a 972.73 kB JavaScript chunk. Measure load cost before splitting. Broad visual parity and public API authentication/rate limiting remain open. No unresolved UI-021 review findings.

## Runtime and next action

The prior 5195 browser tab may still be open, but previews from both worktrees were not listening at the final local check; inspect listeners and health before reuse. Playwright started and stopped its own API and Vite servers for the final browser run. No path is reserved for another agent. The candidate branch was clean after its review commit, and main was clean before this metadata reconciliation. The receiving owner reads `AGENTS.md`, `PROJECT_STATE.yaml`, `docs/README.md`, this handoff and `PENDING_WORK.md`, verifies Git and process state, then writes a bounded packet and distinct pre-code review for the next UI issue. Pull Shark still requires legitimate merged PRs through the user's GitHub account; direct pushes do not qualify.
