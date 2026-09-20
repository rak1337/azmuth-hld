# UI-003 handoff — live simulation, traffic animation and drill-down

**Task:** [UI-003](../tasks/UI-003.md) · **Branch:** `deepseek/ui-003` · **Worktree:** `.worktrees/ui-003`
**Base:** `f0545d4` (the integrator's commit carrying the UI-002 workbench and SIM-002's multi-station
engine) · **Candidate:** the tip of `deepseek/ui-003` at handoff, `git log -1 --format=%H` at review time. Every
tested change is in `58f64f6` and its ancestors; the only commits after it are this handoff and the
packet's evidence, which change no code and no test.
**Status:** implemented, tested and evidenced. No DONE and no integration is claimed; review at the
recorded SHA is the next gate.

## What a reviewer should run

```
pnpm typecheck && pnpm lint && pnpm test && pnpm contracts:check && pnpm build
cargo test --workspace && cargo clippy --workspace --all-targets -- -D warnings && cargo fmt --all -- --check
pnpm exec playwright test --config playwright.ui003.config.ts
```

`playwright.ui003.config.ts` runs the web server on **5193** and its own API on **5194**, with
`reuseExistingServer: true`, so the user's preview on 5173/8080 is never touched. It is the same
placeholder pattern UI-002 established, extended with the `chromium-reduced-motion` project the
reduced-motion pass needs (the preference has to be set before the page loads).

## Where things are

The simulation layer is `apps/web/src/sim/**`. Nothing under `crates/**` or `apps/api/**` was changed:
the engine is SIM-002's and the response is read, never re-derived.

| File | What it owns |
| --- | --- |
| `types.ts` | the wire shapes, mirrored field by field from `apps/api/src/simulate.rs`, `network.rs` and `model.rs` |
| `client.ts` | the one request, and the four outcomes kept apart |
| `frame.ts` | `buildFrameIndex` once per report, `buildFrame(index, position)` as a pure function |
| `playback.ts` | the reducer; transport actions cannot produce a request |
| `runInputs.ts` | the request body and the provenance of every field |
| `SimulationProvider.tsx` | the debounced re-run, the frame index, the playback clock |
| `TrafficCanvas.tsx` | the single drawing surface |
| `StationDrilldown.tsx`, `CausalTimeline.tsx`, `RunPanel.tsx`, `SimulationOverlay.tsx` | the product surfaces |

## The four things that are easy to get wrong here

1. **A hop is not the next arrival in the trace.** The engine emits `route` at the source and schedules
   the destination's `arrival` at the same instant under a **new** request identity, but it can emit a
   dispatch's `service_start` in between. The reconstruction matches on identity birth (an arrival under
   an identity the trace has not shown before) checked against the model's own equal-split rotation.
   `contract.test.ts` asserts all 247 hops against the arrivals the trace actually reports.
2. **A frame must not reach React Flow's node list.** React Flow reuses a node's measured internals only
   when the node object is the same object it handed out last time. Deriving the list from the frame made
   every card `visibility: hidden` for the whole of playback. The live figures are read by `GraphNode`
   from the simulation context; `tests/e2e/simulation.spec.ts:104` guards it frame by frame.
3. **A measurement must come from the surface's own clock.** A second `requestAnimationFrame` loop in a
   test is throttled to the display cadence whether or not the surface kept up. `frameProbe.ts` records
   what the playback clock actually ran; a slow surface shows up as a higher `longestFrameMs` and a lower
   driven window, and the journey asserts both.
4. **A truncated trace makes every instant a lower bound.** `frame.ts` carries that flag into the frame,
   the node card prints `≥queue N`, and the drill-down states it. The bucket series is the engine's own,
   never recomputed.

## Open items carried forward

- **Motion at 10% speed** was not replayed in the DevTools Animations panel: the panel is not reachable
  from a scripted session. Everything added is a `150ms` opacity/colour transition or instant, and no
  keyframe animation was introduced. Recorded as `Not verified` in the packet.
- **`traffic-canvas` draws above React Flow's edges.** The overlay carries the particles and the edge
  volume bands; the edges themselves are React Flow's and remain interactive. If a future task needs the
  bands to follow React Flow's own smooth-step path rather than the station-centre straight line, that is
  a change to `TrafficCanvas.tsx` alone.
- **The drawing cap** is 4 000 particles and the surface states the shortfall when it applies
  (`overlay-drawing-cap`). No run on the example topology reaches it; a run with a much larger window
  would, and the honest reading would then be "drawing 4 000 of N requests" rather than silence.
- **The engine's own open questions** (trace paging, server-side run persistence) are unchanged and are
  recorded in ADR-0012.
