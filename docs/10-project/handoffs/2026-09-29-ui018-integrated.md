# UI-018 integrated ownership handoff

**Status:** current. UI-018 scoped candidate integrated into main; loaded-graph route clarity remains open.

**Task / owner / timestamp:** UI-018, Codex desktop sole owner, 2026-09-29 Asia/Kolkata. Main checkout `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`, `main`, integrated SHA `4355aac9fe4082865410ca2edef46ec769cca44d`, reviewed code SHA `faa438a67f70ddb0787377f802ac55e214b52e68`, original base `77f6142bd424945fce780bc5b3ccd42ae1ffcc1a`. No dirty changes at integration.

**Authorization and review:** user resumed implementation after REPO-005. [UI-018 packet](../tasks/UI-018.md), ADR-0003, [UI design standard](../../02-ui/DESIGN_STANDARD.md), [pre-code review](../reviews/2026-09-29-ui018-pre-code.md), [placement amendment](../reviews/2026-09-29-ui018-plan-amendment.md), [exact-code post-code review](../reviews/2026-09-29-ui018-post-code.md). Distinct same-session reviews, not independent review.

**Completed:** visible Read from start and Whole map controls for large graphs, placed clear of graph cards. Fast-forwarded reviewed branch to main. `python3 scripts/check_repo.py` passed on integrated main; web `http://127.0.0.1:5195/` and local API `/health` returned HTTP 200. In a fresh browser tab on main, the video reference loaded 25 components and 46 relationships; both camera buttons were present. Pushed main to origin and verified `refs/heads/main` equals `4355aac9fe4082865410ca2edef46ec769cca44d`. Temporary candidate preview on port 5196 stopped; user main preview remains on port 5195.

**Candidate checks:** typecheck, lint, build, repo integrity and eight focused UI-012/UI-013 Chromium journeys passed. UI-007 clipping journeys passed before final CSS placement fix and were not rerun. **Failed:** none on final candidate. **Not run:** full Rust/contract/API/browser suites on integrated main; no changes to Rust, contract or API. **Not applicable:** motion playback measurement. Vite large-chunk warning persists.

**Open:** loaded-graph path reading, route hierarchy and drill-down need further design work; see [pending work](../../../PENDING_WORK.md). This integration does not establish whole-product DONE. Public exposure remains gated. No reserved paths, dirty snapshots or external dependencies.

**Next action / receiving owner:** Codex desktop inspects the loaded reference and user-shared UI samples, writes a bounded route-hierarchy task packet and plan review, then implements and verifies it without adding superficial unit tests.
