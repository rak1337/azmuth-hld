# UI-005 handoff — the request-first workbench: Trace, Pressure and Levers

**Task:** [UI-005](../tasks/UI-005.md) · **Design:** [The workbench, redesigned](../../02-ui/WORKBENCH_REDESIGN.md), binding
**Branch:** `deepseek/ui-005` · **Worktree:** `.worktrees/ui-005`
**Base:** `8a10cce` (`main`, "design(ui): the request is the protagonist"), which already carried UI-004's
palette, tiers, interiors and request path, GRAPH-003's 34-kind contract, SIM-003's capacity route and
UI-003's playback.
**Candidate:** `5bc757e` on `deepseek/ui-005`. Every tested change is in `5bc757e` and its ancestors; the
only commit after it records this handoff and the packet's Evidence section, and changes no code and no
test. (`git log -1 --format=%H` at review time is the authority if a further commit has landed.)
**Status:** implemented, tested and evidenced. No DONE and no integration is claimed; review at the
recorded SHA is the next gate.

## What this task was

The user rejected the UI-004 surface in one sentence each: clunky, not smooth, the animation sucks, *cannot
see what happens to a request at all*, too over the top with too many things, and *slowing down isn't
working*. They rated it 1/100 and asked for an original design. `docs/02-ui/WORKBENCH_REDESIGN.md` is that
design, and it is binding: the object is **a request**, and there are three lenses on it. This task makes
the design real.

Mid-task the parent added four items from a comparison with three open-source drawing tools that never
simulate — the engine, the capacity analysis and the traces stay this project's reason to exist, but craft
on first contact is where it was losing. All four are in, in the order given: a template picker over
KNOW-002's six reference architectures, a `?` sheet, the canvas table stakes (minimap, snap, multi-select
with align, context menus, Escape), and design checks surfaced inline as you work. Export, share links and
an icon overhaul were explicitly out of scope and are untouched.

## What was built, in one screen

- **Trace.** Requests are dots. One click (or `T`, `F` for the slowest, `X` for the one that waited
  longest) follows one; every card and edge off its path fades to 4%; the followed dot carries a ring and
  its id. The **ribbon** is one row at the bottom of the canvas: that request's life to scale in time,
  hollow where it waited, solid where it was served, hatched where the trace retained no service start.
  Each segment is clickable and moves the canvas to that station at that instant and lists, by request id,
  what it was queued behind.
- **Follow on slowdown.** 0.05×–8×. At 0.5× and below the playhead stops being a clock: it lands on the
  boundaries of the selected request's own ribbon and holds at each hop, longer the slower the speed, so
  the ribbon fills segment by segment. This is the thing the user said did not work.
- **Pressure.** Waiting is a stack of chips that grows on the station that is queueing, with the previous
  run's stack behind it as a ghost. One sentence in the largest type names the single binding constraint
  with the capacity response's own numbers; under it exactly three one-line pieces of evidence — the
  queue's growth from the trace, what the response re-simulated as a projection, and **what would not
  help**, naming a station the response shows below the threshold.
- **Levers.** A handle on the selected station's card: replicas where the contract has the field,
  otherwise its service time, with "not modelled" where the kind declares nothing. A drag re-simulates
  under the playhead; there is no Run button.
- **Chrome.** Five permanent regions became two: the canvas and one bar. The palette is a command palette
  (`/`, space or the bar) over commands, the document's own components and the contract's 34 kinds; the
  inspector is an overlay anchored to the selected card; the system tree is the palette's search; the
  timeline and the run panel are drawers.
- **Motion.** One canvas, one rAF loop, positions from a per-run index, no per-event DOM, no frame that
  rebuilds the React Flow node list. Measured at 60.4–60.6 fps at 1× and 63.2–63.7 fps at 8×.

## What a reviewer should run

```
pnpm typecheck && pnpm lint && pnpm test && pnpm build
python3 scripts/check_repo.py
cargo test --workspace                       # untouched: nothing under crates/** or apps/api/** changed
pnpm exec playwright test --config playwright.ui005.config.ts
```

`playwright.ui005.config.ts` runs the workbench on **5193** and its own API on **5194** with
`reuseExistingServer: true`, so the user's preview on 5173/8080 is never touched. It carries the
`chromium-reduced-motion` project the reduced-motion pass needs. The API binary is the worktree's shared
`target/debug/azmuth-hld-api`; if it is missing, `cargo build -p azmuth-hld-api` first.

To check that no journey from an earlier packet was left silently red, a throwaway config with
`testMatch: /.*\.spec\.ts/` on the same servers ran the whole suite once at this SHA: **36 passed, 11
skipped**. The skips are the two UI-002 journeys (`workbench.spec.ts`, `review-regressions.spec.ts`), which
drive the palette rail and the system tree as first-class regions — the two things this task removes by
design. Each file says so at the top and at each skipped test. That config was deleted; it is not part of
the evidence.

## Where things are

| Piece | File | Note |
| --- | --- | --- |
| The per-run index | `apps/web/src/sim/frame.ts` | request lives, station history, edge departures, journey starts; `(request, hop) → route key, t_start, t_end` |
| The ribbon | `apps/web/src/sim/ribbon.ts`, `apps/web/src/components/Ribbon.tsx` | segments are differences of the trace's own timestamps |
| Follow | `apps/web/src/sim/follow.ts` | the plan, the dwell, the pure step the clock calls |
| Pressure | `apps/web/src/sim/pressure.ts`, `PressureHeadline.tsx` | the sentence and its three lines |
| Chip stacks, the ghost, picking | `apps/web/src/sim/TrafficCanvas.tsx` | one canvas; `particleAtPoint` is what a click hit-tests |
| The provider | `apps/web/src/sim/SimulationProvider.tsx` | the followed request, the follow clock, the ghost frame, the capacity sweep |
| The chrome | `apps/web/src/App.tsx`, `components/Bar.tsx`, `CommandPalette.tsx`, `ShortcutSheet.tsx`, `sim/SelectionOverlay.tsx` | two regions and the dialogs |
| Levers | `apps/web/src/sim/Levers.tsx` | replicas where the contract has the field, else service time |
| Templates | `apps/web/src/graph/architectures.ts`, `components/TemplatePicker.tsx` | reads `content/architectures/*.json`; nothing is copied |
| Design checks | `apps/web/src/graph/lint.ts` | the rules, each naming itself |

## Traps a reviewer should know about

1. **The Drawer is modal.** The run panel and the timeline are `Drawer`s, so their scrim covers the bar.
   A journey that opens one must close it (`Escape`, now handled by the surface that opened it) before
   driving the transport. This bit two older journeys while they were being re-pointed.
2. **`data-dimmed` is on `.graph-node`, not on `.react-flow__node`.** The node list carries the flag into
   the card, and the card is the element the CSS dims.
3. **`PERMITTED_CONFIG_KEYS` is a 0.1.0 mirror.** It is the editor's view of what a kind accepts, not the
   contract's. `graph/lint.ts` only judges keys in `CONFIG_KEYS` for that reason; do not widen it without a
   generated per-kind list from `packages/contracts`.
4. **Presence in the frame index is the trace's last-event rule.** It is deliberately *not* "the request is
   between two stations": the engine's own `in_system` aggregate counts an identity whose leg has already
   routed, and `frame.test.ts` holds the two together at nine positions. Changing it changes a reported
   figure.
5. **The follow clock reads its plan from a ref.** The rAF effect depends on `playing` alone, for the reason
   UI-003 recorded: an effect that depended on the whole state rebuilt the loop and reset the frame probe
   on every frame.

## What is not done

- **The 10%-speed Animations-panel replay** of the design standard was not run: the panel is not reachable
  from a scripted session. Every transition added names its properties; no keyframe animation was added.
- **The two UI-002 browser journeys are skipped, not rewritten.** Their subject — the palette rail and the
  system tree as permanent regions — no longer exists. The behaviours they asserted are covered on the new
  surface by `ui005.spec.ts`, and the reducer regressions they leaned on are covered by the unit suite.
- **A frame-rate reading with a request followed at 0.5×** is not recorded as its own number. The clock
  measures only while it is advancing by elapsed time; in follow mode it advances by reported hop
  boundaries, so the reading would be of the dwell rather than of the renderer. The 0.5× row in the
  evidence is continuous playback with nothing followed, and the follow behaviour is asserted by
  `follow.test.ts` and by the browser journey instead.
- **The 25-component reference architectures are dense at fit zoom.** The tiered layout is correct and the
  edges are orthogonal, but a 44-edge graph at a 0.5 zoom reads as a thicket. Left as it is rather than
  inventing a second layout mode; the minimap and the lens dimming are what make it navigable.
