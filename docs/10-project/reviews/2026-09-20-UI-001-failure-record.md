# UI-001 failure record — 2026-09-20

**Status:** recorded fact. This is not a Codex verdict and it changes nothing about the standing review.

## What happened

The UI-001 candidate (`9a8fc23036ad5dac06299bd4b03b8cf9dd828b9a`) was started locally for the user to
inspect. The user rejected the surface outright: it is not usable and it is not a visualizing tool.

The rejection is a product finding, not a styling preference. The defects below are measured from the
running candidate, not inferred.

## Measured defects

1. **There is no canvas until a node exists.** `apps/web/src/components/Canvas.tsx:71` returns an
   empty-state paragraph instead of the flow surface whenever `nodes.length === 0`. On a fresh load
   the element `.react-flow` is absent from the DOM entirely. The primary surface of a visualizing
   tool does not exist on first open.
2. **Nothing to visualize on first open.** The only seed is the opt-in `?benchmark=<n>` query
   parameter (`apps/web/src/App.tsx:45-60`), whose own comment states it "is not a model of a real
   system". The default experience is four empty panels and four explanatory paragraphs.
3. **No relationship can be authored.** `Canvas.tsx:107` sets `nodesConnectable={false}`, the reducer
   has no edge mutation, and the toolbar exposes only Add node / Undo / Redo / Save / Load. A System
   Graph tool in which no edge can be drawn is a box generator.
4. **The simulation never reaches the surface.** The "Causal timeline" region is a hard-coded empty
   paragraph (`App.tsx:361-367`), no run control exists, and the API exposes only `/health` and
   `POST /graphs/validate` (`apps/api/src/lib.rs:111-116`). The deterministic engine built at SIM-001
   is unreachable from the app.
5. **Developer prose is rendered as product copy.** The toolbar explains the committed JSON Schema
   and that "there is no HTTP route that imports a graph into the API yet"; the subtitle says
   "workbench spike"; the status region narrates `Moved node-1 to x=…, y=…`.
6. **The primary surface is the smallest panel.** At 1440x900 the canvas region measures roughly
   830x230 px while the two mostly-empty rails take equal weight, and a full-width audit region and
   footer consume the rest.
7. **No visual system.** Default React Flow nodes, default controls, 12-13 px type throughout,
   `[ok]`/`[...]` text badges, and no iconography, hierarchy or state colour.

## Why the tests did not catch it

94 JS tests and 10 Chromium journeys passed on this candidate, because they assert the audit text
(empty-state wording, refusal wording, three-state load/save) rather than the product outcome. The
UI-001 packet listed "explicit empty states" and "refusals rendered as text" as exit criteria and put
visual design and edge authoring out of scope, so the packet was satisfied by a surface that cannot do
the job. That is an authorization and acceptance-criteria failure, recorded here so it is not repeated.

## Evidence

Screenshots of the running candidate (empty state and the 500-node seed) were captured at 1440x900 and
live outside version control at `.agent-runtime/ui-empty.png` and `.agent-runtime/ui-benchmark.png`.
The numbers above are from the same capture.

## Consequence

UI-002 replaces this surface. See [UI-002](../tasks/UI-002.md) and
[ADR-0011](../decisions/ADR-0011-graph-to-simulation-model.md). Nothing here revises the outstanding
Codex review of UI-001 (`2026-09-20-codex-stacked-review.md`), which remains in force.
