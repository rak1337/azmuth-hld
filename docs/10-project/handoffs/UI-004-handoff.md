# UI-004 handoff — the palette, the tiered layout, the interiors and the sweep

**Task:** [UI-004](../tasks/UI-004.md) · **Branch:** `deepseek/ui-004` · **Worktree:** `.worktrees/ui-004`
**Base:** `a8e2239` (the integrator's commit carrying UI-003's playback layer, GRAPH-003's 34-kind
contract and SIM-003's capacity route) · **Candidate:** `b134cd09ca4d9744b5f738b93364583dea0ed9b6`
(`b134cd0`). Every tested change is in `b134cd0` and its ancestors; the only commit after it is this
handoff and the packet's Evidence section, which change no code and no test.
**Status:** implemented, tested and evidenced. No DONE and no integration is claimed; review at the
recorded SHA is the next gate.

## Read this first: the worktree was based on the wrong commit

At handoff the branch sat on `51e55c2`, which is an **ancestor of `main`** and carries none of UI-003's
playback layer, none of GRAPH-003's vocabulary and no capacity route. `git log main..HEAD` was empty and
`git log HEAD..main` listed 36 commits. The first action was `git merge --ff-only main` to `a8e2239`; no
commit was lost, because there were none. A reviewer should not assume the worktree was correct as
handed over.

Two processes left over from the UI-003 worktree held 5193 and 5194 at the start. They were stopped, and
this task's own web server and API then took their documented ports.

## What a reviewer should run

```
pnpm typecheck && pnpm lint && pnpm test && pnpm contracts:check && pnpm build
python3 scripts/check_repo.py
cargo test --workspace            # untouched: no file under crates/** or apps/api/** changed
pnpm exec playwright test --config playwright.ui004.config.ts
```

`playwright.ui004.config.ts` runs the workbench on **5193** and its own API on **5194** with
`reuseExistingServer: true`, so the user's preview on 5173/8080 is never touched. It carries the
`chromium-reduced-motion` project the reduced-motion pass needs, because the preference has to be set
before the page loads.

The API binary must exist first: `cargo build -p azmuth-hld-api`, and the web dependencies installed with
`pnpm install --frozen-lockfile`. This worktree had neither when it was handed over.

## Where things are

| File | What it owns |
| --- | --- |
| `packages/contracts/scripts/contract.mjs` | emits `NODE_KINDS` and `RELATIONSHIPS` from the schema alongside the generated types, so `contracts:check` fails if either is hand-edited |
| `packages/contracts/tests/kind-lists.test.ts` | the contract-side drift gate: exported lists ↔ the schema's enumeration ↔ a pinned copy of `NodeKind::ALL` |
| `apps/web/src/graph/kinds.drift.test.ts` | the workbench-side gate: object identity with the contract's arrays, and the service-time table derived rather than restated |
| `apps/web/src/graph/families.ts` | the eight families: tier, hue, glyph, membership. `FAMILY_OF_KIND` is a total `Record<NodeKind, …>` |
| `apps/web/src/graph/interiors.ts` | the eight interiors and, per interior, the quantities the engine reports and the ones it does not, with the engine's own reason |
| `apps/web/src/sim/ComponentInterior.tsx` | the card interior: occupancy, a sparkline of the reported buckets, the reported figures, and the "not modelled" list |
| `apps/web/src/graph/layout.ts` | family tiers on one shared row grid, barycentre ordering, a measured crossing-relief pass, and the single orthogonal path builder the canvas renders and the tests assert against |
| `apps/web/src/sim/frame.ts` | adds `journeyOf`: one request's path end to end, reconstructed from the hops the trace reported |
| `apps/web/src/sim/StationDrilldown.tsx` | the drill-down, now with a request id that opens that path |
| `apps/web/src/sim/capacityTypes.ts`, `capacityClient.ts`, `CapacityPanel.tsx` | the capacity route mirrored field for field, its client, and the sweep panel in the run panel |
| `apps/web/src/sim/TrafficCanvas.tsx` | particles and edge bands drawn along the same polyline the relationship edge uses |

## Decisions a reviewer should look at

- **The drift gate is two gates, not one.** A list can be wrong in the contracts package or wrong in the
  workbench, and the previous failure was in the workbench. `packages/contracts` proves the export equals
  the schema; `apps/web` proves the workbench re-exports the same array object rather than copying it.
- **Tier order is a barycentre sweep plus a measured hill climb.** The sweep alone converges to a local
  optimum that is *worse* than document order on the example (5 edge-to-edge crossings against 3); the
  relief pass measures the polyline the canvas will draw and keeps a swap only when it reduces crossings.
  It is bounded by edge count, passes and a measurement budget, so a large document falls back to the
  bounded order.
- **Channel lanes are below every card, not between two rows.** It costs vertical space and makes the
  no-card-crossing property structural rather than incidental; a lane between rows is only empty until a
  card is dragged into it.
- **The interiors say "not modelled" in words, with the reason on the quantity.** The reasons are the
  response's own `not_modelled` statements where the engine states one, and `interiors.test.ts` asserts
  those strings really are in the recorded response.
- **The sparkline keeps each window's peak when it downsamples.** Averaging would have hidden the peaks
  the packet's interiors exist to show; the point count is capped at 28 whatever the bucket count.
- **The capacity panel computes nothing.** The peak station per point is the maximum the point itself
  reported; every definition the engine echoes travels beside its result.

## Known issues

- **Edge-to-edge crossings are low, not zero.** The example draws two crossings between a channel run and
  the step legs beside it. No edge crosses a card. The count is asserted as a ceiling and as "no worse
  than document order", not as zero, because an orthogonal layered drawing cannot in general reach zero.
- **A large document falls back to the barycentre order** above 48 edges, where the measured relief pass
  is skipped. The colour-swatch rendering-scale seed (`?benchmark=N`) is unaffected: correctness of the
  layout does not depend on the relief pass, only its crossing count.
- **`runInputs.ts::DEFAULT_SERVICE_MS` is still seven kinds.** The document carries no service time and
  the engine cannot execute it, so extending it would mean inventing 27 numbers. The palette offers all
  34 kinds; the service-time form offers the seven the engine documents a default for, and says so.
- **The palette scrolls inside the rail, which also scrolls.** Two scroll regions in a 224px column is a
  usability compromise: one column of 34 full labels is otherwise a thousand pixels tall.

## Exact next action

Review at `b134cd0`: run the commands above, read `docs/10-project/tasks/UI-004.md` Evidence, open the
captures in `docs/10-project/evidence/ui-004/`, and re-run
`pnpm exec playwright test --config playwright.ui004.config.ts`. The receiving owner is the integrator
session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`. Do not integrate and do not mark DONE without
review at the recorded SHA.
