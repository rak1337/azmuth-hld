# UI-020 integrated handoff

**Status:** current state handoff, 2026-09-30 Asia/Kolkata. The user continued with Codex for this task and plans to choose a local model later. The receiving owner must follow the user's next direction; this record grants no scope beyond `PROJECT_STATE.yaml`.

## Identity and requirements

- **Task and owner:** UI-020, Codex desktop implementation, distinct same-session plan and exact-code review, and integration. The reviews are not independent attestations.
- **Repository and worktree:** `/Users/5thdimension/Documents/ChatGPT/azmuth-hld` on `main`; candidate checkout `.worktrees/codex-repo-003` on `codex/ui-020-path-explorer`. Base `2bb9839fe3548aacd20203757fb11690154091da`; approved product-code candidate `d6f13b45a8a13bc7f685697902ed572467cd00af`; review-metadata fast-forward integration `a735d42ede5aadc62cde23002765a738f36961d6`. This handoff and live-state reconciliation are a later metadata-only main commit; verify its final SHA from Git.
- **Authority:** [UI-020 packet](../tasks/UI-020.md), [plan review](../reviews/2026-09-30-ui020-pre-code.md), [exact-code review](../reviews/2026-09-30-ui020-post-code.md), ADR-0003 and the [UI design standard](../../02-ui/DESIGN_STANDARD.md). The user's 2026-09-30 “continue” authorized the next item in `PENDING_WORK.md`.

## Completed and remaining work

UI-020 adds a Connections disclosure on large loaded graphs. A reader chooses From and To, sees direct outgoing relationships and one shortest directed declared chain, and can select a component from the chain. Edges on the chain are highlighted while unrelated edges quiet down. Escape and Close restore focus. The panel says the chain is document structure; only the existing simulation Trace can report a request's actual route. Traversal is deterministic, cycle-safe and ignores missing endpoints. No Rust, transport, graph document, or simulation semantics changed. A useful two-case traversal unit test and two real browser journeys were added; no broad unit suite was written.

The 25-component map remains dense, and the open explorer is an intentional overlay. The next bounded UI task should deepen the branch hierarchy and improve map focus/composition against the recorded comparable UIs, with dark/light browser review. Do not claim visual parity or a whole-product DONE verdict. The rest of the queue is in [PENDING_WORK.md](../../../PENDING_WORK.md).

## Verification and limitations

- **Passed on exact code candidate:** repository integrity, Git diff check, Rust format/Clippy/workspace tests, pnpm typecheck/lint/test (web 361, contracts 19, shared UI 9), contract drift and build. Full Chromium suite: **104 passed in 3.3 minutes**, zero skips, against the candidate Vite preview via a temporary config pointed to port 5195. That config was removed. Focused UI-012 map geometry and UI-020 dark/light journeys at 1440×900 and 1280×720 passed; 1280 used reduced motion. Four ignored local screenshots are under `.worktrees/codex-repo-003/test-results/ui-020/` and were inspected.
- **Passed after fast-forward on main:** Rust format/Clippy/workspace tests, pnpm typecheck/lint/test, contract drift and build. The product/build/test inputs on main match the reviewed code candidate; the later commits only add or update review and project metadata. Repository integrity must also pass after this handoff is indexed.
- **Not verified for this task:** screen-reader speech, 200% zoom, and 10% speed Animations panel inspection. UI-020 added no animation or simulation playback changes, and makes no fresh frame-rate claim. The full browser suite still includes prior playback frame-rate journeys. Deployment and public exposure were neither authorized nor attempted.
- **Known warning:** Vite emits a 970.56 kB JavaScript chunk warning. Actual load cost has not been measured for a split decision.

## Runtime, ownership and next action

The candidate worktree started its own local Rust API at `127.0.0.1:8080` and Vite preview at `http://127.0.0.1:5195/` for verification. Inspect listeners and health before using or stopping them; do not assume another process owns the same port later. The browser tab opened for this task points to 5195 and should remain available to the user. No path is reserved for another agent, and the candidate/main checkouts were clean before this metadata reconciliation.

The next owner reads root `AGENTS.md`, `PROJECT_STATE.yaml`, `docs/README.md`, this handoff and `PENDING_WORK.md`, verifies Git/process state, then writes a bounded packet and a distinct plan review before deeper UI code. API authentication/rate limiting remains a prerequisite for public exposure; no deployment is authorized. Pull Shark still requires legitimate merged PRs under the user's GitHub account; this integration was a direct fast-forward, and `gh` was unavailable locally.
