# UI-008 — Codex canvas review and implementation guidance

**Status:** APPROVED for the bounded candidate below; not integrated and not whole-product approval.

Reviewer: Codex, current desktop task, 2026-09-23. This is a distinct post-commit inspection by the implementing Codex session, not an independent second-model attestation. Base: `065d038720d2413e31c4273b64d9d48e317a2586`. Reviewed code candidate: `8cc9ad13089e2969a1744412cce08820779e3a06`, branch `codex/canvas-clarity`. The pre-code input was recorded in commit `0356e5c` and is preserved in [UI-008](../tasks/UI-008.md). Implementation acknowledged that scope; no Rust semantics, contracts or dependencies were changed.

## What the next model must read first

The user rejected the visual hierarchy and interaction, not merely the colour palette. Keep the diagram readable before adding controls or metrics. The references were [system-design-canvas](https://github.com/ozers/system-design-canvas), [system-design-visualizer](https://github.com/mallahyari/system-design-visualizer), and [diagrams](https://github.com/mingrammer/diagrams). Their useful common pattern is compact identifiable components, quiet connections, grouping, and details when requested. No reference source or assets were copied.

Preserve these decisions in any follow-up:

1. Keep cards at 96px tall, with icon, name, kind and one live busy-server summary. Full interiors, model limitations and configuration belong in the selected component panel. Long names retain full titles and editable names.
2. Render relationship labels only on hover, edge selection or selected-node incident edges. Avoid routine numeric labels on every traffic edge. Keep pressure and trace visually distinct.
3. Route against actual positions after dragging. The example and all six supplied architectures clear cards and do not increase crossings against the previous router on the same layout. Shared handles are excluded from crossing counts, as in the existing test definition. This is not a claim of zero crossings or globally optimal routing.
4. Keep Add component, Arrange and Fit visible. Blank-canvas drag pans; Shift-drag selects. Preserve undo, editable relationships, and the stable right-side inspector.
5. Keep validation outcomes visible. Design lint passing does not mean Rust semantic validation succeeded. Never hide unreachable/unchecked states as visual clutter.
6. Keep export geometry independent: the detailed SVG card remains 200x264; canvas cards are 208x96. Tests must inspect actual exported geometry, not assume the old canvas dimensions.
7. Do not put per-station series computation back into every card on every playback frame. Do not change simulation numbers to improve presentation.

## Findings and disposition

| ID / severity | Location | Impact and disposition | Evidence |
|---|---|---|---|
| C01 / P2, fixed | `apps/web/src/styles.css`, header status rules | An early version hid the validation badge with redundant selection text. Restore all validator outcomes; only selection text is suppressed. | Three real-browser validation-boundary tests pass. |
| C02 / P2, fixed | `apps/web/src/graph/readableRoutes.ts` | The first short-route version increased example crossings from 2 to 3. Added bounded crossing relief while checking obstacles. | Nine routing tests cover seven diagrams, moved obstacles, parallel edges and deterministic output. |
| C03 / P2, fixed | `apps/web/src/export/svg.ts` | Shrinking shared constants compressed the detailed export. Separate export dimensions and expand its vertical spacing before routing. | All 15 SVG export tests pass, including text and card-clearance checks. |
| C04 / P2, fixed | `apps/web/src/styles.css`, playback figures | Centred status text shifted when digit counts changed. Reserve widths and anchor elapsed time at the start. | Browser geometry regression and playback observer; see measurement artifact. |
| C05 / P3, follow-up | Router fallback, `readableRoutes.ts:130` | Overlapping manually positioned cards can enclose a handle. The bounded fallback cannot promise obstacle clearance for impossible arrangements. Arrange is the recovery; add a collision hint in a subsequent reviewed task. | Supported templates and separated moved-card fixtures pass. Owner: next UI implementer; track under UI-008 follow-up. |
| C06 / P3, follow-up | Large-graph viewport | A 25-node whole-graph overview at 1280x720 necessarily has smaller text; select or zoom for detail. Larger graph performance and collapsible groups remain unverified. | Video-platform capture and inspection test. Owner: next UI implementer; review a separate group-collapse proposal before coding. |

## Design verification

| Severity | Location | Before | After | Why |
|---|---|---|---|---|
| HIGH, resolved | `components/GraphNode.tsx`, `sim/SelectedInterior.tsx` | 264px cards with interiors on every node | 96px cards, one live summary, selected detail | Information hierarchy; architecture fits without a table on each node. |
| HIGH, resolved | `components/GraphEdge.tsx`, `graph/readableRoutes.ts` | All labels visible, remote detours | Focus labels, tested local corridors and bounded detours | Relationships can be followed without overlapping labels everywhere. |
| HIGH, resolved | `components/Canvas.tsx`, `styles.css` | Actions buried, crowded bottom shell | Visible actions, separate document header and transport | Discoverability and stable interaction. |
| MEDIUM, resolved | `styles.css`, lens controls | Accent-contrast text on a soft background | Accent text on soft background | Selected lens remains readable in both themes. |
| LOW, not verified | Whole surface | Prior standard requests exhaustive state and 10%-speed Animations-panel inspection | Dark/light, selected, empty smoke and reduced motion exercised; exhaustive 10%-speed replay not performed | Do not present this as complete craft certification. Owner: next visual QA pass. |

Design disposition: **Approve** within the inspected desktop scope; no open HIGH finding. Responsive mobile layout, touch, Safari/Firefox, screen-reader certification and arbitrary maximum-sized graphs are not certified.

## Checks and limits

- `pnpm typecheck`, `pnpm lint`, `pnpm test`: pass; 379 unit tests (352 web, 18 contracts, 9 UI primitives).
- `pnpm build`: pass. Existing large-bundle warning remains (about 949 kB uncompressed JS); no new dependency was introduced.
- `pnpm contracts:check`, `python3 scripts/check_repo.py`: pass.
- `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`: pass on this branch. Rust is unchanged by this candidate.
- Final targeted browser run: 11 passed, covering four theme/size combinations, pan/drag/undo/rename/edge editing, reduced motion, large architecture, playhead geometry, and validation success/unreachable/save refusal.
- Earlier broader browser run: smoke plus 12 clipping/resize/ribbon tests passed. Seven legacy review-regression tests are already skipped; they were not counted as validation. The full historical browser suite was not certified.
- [Screenshots and performance evidence](../evidence/ui-008-codex/README.md) record local Chromium, Apple M4, eight-node/ten-edge example and all eight playback speeds. This does not establish performance on other hardware or the 500-node benchmark.

## Integration boundary

`main` remains at the reviewed base. A separate `deepseek/ui-008` candidate exists at `1caa8ad`, touching the same files. It was only inspected for overlap here, not given a full review or approval. Do not merge both implementations blindly. The integrator must select/reconcile the desired changes, preserve the existing branch, run combined checks, and request Codex review of the resulting SHA. The earlier R01–R09 stacked review is not superseded by this UI-only approval.

Before further coding, DeepSeek/Claude/Cursor must acknowledge this record and the [handoff](../handoffs/UI-008-codex-handoff.md). Any substantive code change requires a new scoped post-code review.
