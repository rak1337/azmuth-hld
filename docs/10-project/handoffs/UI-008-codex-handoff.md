# UI-008 Codex handoff

**Status:** reviewed candidate; not integrated or DONE. 2026-09-23.

Owner: Codex / desktop / current task. Worktree: `/Users/5thdimension/Documents/ChatGPT/azmuth-hld/.worktrees/codex-canvas`. Branch: `codex/canvas-clarity`. Base: `065d038720d2413e31c4273b64d9d48e317a2586`. Code candidate: `8cc9ad13089e2969a1744412cce08820779e3a06`. Subsequent changes are review/evidence metadata only. No uncommitted product changes remain.

## Read before resuming

Read [the Codex review](../reviews/2026-09-23-codex-canvas-review.md), then [UI-008](../tasks/UI-008.md). Acknowledge the seven implementation decisions and the unresolved follow-ups before coding. The review contains the actual verdict, fixed findings, verification, and limitations. It does not approve the earlier simulation/structural stack.

User authorization: improve the rejected UI and relationship readability using the three provided repositories, followed by repeated continue instructions. Pre-code scope was approved in `0356e5c`; post-code approval names the exact code SHA above. Existing graph/domain ADRs and Rust ownership remain unchanged. No engine, contract, cloud or dependency work was added.

## Delivered

Compact cards and grouped canvas, selected interiors, quiet focus labels, position-aware routes, discoverable editing actions, drag-to-pan, keyboard guidance, steady inspector, preserved detailed exports and visible validation states. Type/lint/unit/build/contracts/repository checks pass. Rust fmt/clippy/tests passed. Final focused browser suite: 11 passing tests; earlier clipping/ribbon/resize and smoke checks also passed. [Evidence](../evidence/ui-008-codex/README.md) includes both themes/sizes, reduced motion, selected detail, a larger graph and all-speed playback measurements.

## Preview ownership

This task owns web `http://127.0.0.1:5187` and API `http://127.0.0.1:8087`, both from this worktree. Existing previews were not killed or modified. The actual repository is `azmuth-hld`; the old `VisuLog` directory is not the current main checkout.

To restart these task-owned previews, first inspect listeners and process cwd. If the ports are free, run these in separate terminals from this worktree:

```sh
AZMUTH_HLD_API_ADDR=127.0.0.1:8087 cargo run -p azmuth-hld-api
AZMUTH_HLD_API_PROXY_TARGET=http://127.0.0.1:8087 pnpm --filter @azmuth-hld/web dev --port 5187
```

The local verification override `.agent-runtime/ui008.config.ts` targets these owned processes. It is ignored scratch, not a shared runtime manager. Standard reproduction on free default ports: `pnpm exec playwright test ui008-canvas.spec.ts validation-boundary.spec.ts`. The repository Playwright configuration starts its own servers and refuses occupied ports.

## Exact next action

Receiving owner: the next DeepSeek implementation session and designated integrator. Compare this candidate with the separate `deepseek/ui-008` branch at `1caa8ad`. They overlap; do not cherry-pick both without resolving their competing card, router and export implementations. Prepare a reconciliation packet, preserve both histories, run combined checks, and return the resulting SHA to Codex for review before integration. Reconcile shared `PROJECT_STATE.yaml` and ownership through the integrator; this task did not impersonate that role.

Outstanding: collision guidance for overlapping manually moved cards, broader large-graph benchmarks/collapsible groups, exhaustive animation inspection at 10% speed, additional browsers/mobile/accessibility verification. These are explicitly unverified or follow-up scope, not hidden passes. No remote deployment was attempted.
