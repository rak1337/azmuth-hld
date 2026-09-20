# UI-002 implementation handoff

**Status:** record. The workbench rebuild is implemented on `deepseek/ui-002`; nothing is integrated.

## Identity

- Branch `deepseek/ui-002`, base `3159597631ca1948b4fd4ad989dba38eaa9a4cfd`.
- Built in a clone at `/Users/5thdimension/Documents/ChatGPT/VisuLog/ui-002-work` because the
  implementer's session could not write to `.worktrees/ui-002`. The worktree was never modified.
- Screenshots (outside version control): `/Users/5thdimension/Documents/ChatGPT/VisuLog/ui-002-shots/`.

## What changed

- `packages/ui`: dark-first `oklch` tokens, the primitive set from the packet (Button, IconButton,
  Select, TextField, Card, Panel, Badge, Toolbar, SplitPane, EmptyState, Drawer, Toast, Tooltip), a
  30-icon set on one stroke rule, and `useToasts`.
- `apps/web`: full-viewport shell, an always-mounted canvas with an in-canvas empty state, node cards
  with kind icon and colour, edge authoring by pointer and by keyboard with matrix refusals, a
  deterministic layered layout with Tidy up / Reset layout, a seven-kind palette that places nodes at
  the current viewport centre, inspector forms for node and edge configuration, toasts instead of an
  audit region, a diagnostics drawer holding all developer prose, and the reserved UI-003 transport bar
  and node state area.
- Tests: the token-literal gate, layered-layout determinism, edge-authoring refusals, the example
  topology, surface outcome tests, and 15 browser journeys that include the R04/R05/R06 review
  findings ported to the new surface.

## What is deliberately not here

Simulation playback, traffic animation and result rendering are UI-003: the engine returns no trace
yet. The transport bar is present, disabled and says so, and the node card exposes a reserved
`data-state-area` mount point. No figure is invented anywhere.

## Known issues

1. The JS bundle is ~596 kB (183 kB gzipped). The packet's non-goals exclude code splitting work; it is
   recorded rather than hidden.
2. Motion was not replayed at 10% speed in a browser Animations panel; see the evidence section.
3. The packet states the example has two in-degree-zero ingress nodes. The ten edges it specifies
   actually leave three (`cdn`, `lb`, `worker`), because `worker -consumes_from-> queue` points away
   from the worker. The specified edges are used exactly as written and the difference is recorded.
4. `pnpm e2e` uses the project config, which starts its own servers on 5173/8080 with
   `reuseExistingServer: false`; it cannot start while another process holds those ports. The suite
   passes under `playwright.ui002.config.ts` (5193/5194).

## Exact next action

1. Fetch the branch (bundle at `/Users/5thdimension/Documents/ChatGPT/VisuLog/ui-002.bundle`, or fetch
   from the clone path above) into a scratch ref and reset `.worktrees/ui-002` onto it.
2. Apply the two documents from the clone's `delivery/` folder to the main checkout.
3. Run the gate in the main checkout, including `python3 scripts/check_repo.py`, which does not exist on
   this branch.
4. Codex post-code review at the recorded candidate SHA before any integration.
