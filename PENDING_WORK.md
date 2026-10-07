# Pending work

**Status:** active. Updated 2026-10-07. Start with the handoff named in `PROJECT_STATE.yaml`. Completed implementation and verification history lives in `docs/10-project/`, not this queue.

Glass Design workspace implemented: horizontal translucent cards, inset parts shelf and single-row tool dock. Remaining priority is dense-flow readability, responsive composition and glass performance, not simulation.

**Priority override:** UI rework first; pause all other queue items until the Design experience is cohesive. UI-048 adds icon-chip cards and bottom drafting tools; UI-049 unifies header, parts shelf, cards, canvas and centred tools. Broader visual approval and responsive/dense coverage remain open.

## Remaining work

1. **Core editor usability and composition:** Flow building is the primary workspace; simulations come later under explicit user direction. Docked persistent icon-tile parts library and calm starting canvas implemented (UI-045); adds retain default names, later double-click/F2 rename (UI-046). Collapsible parts rail and quieter shelf/toolbar implemented (UI-047). Continue refining direct flow building and cohesive visual design before niche features. Direct drag placement and quieter Canvas tools implemented (UI-044); touch and zoomed-drop coverage remain. Loaded-graph visual parity: reduce residual dense route overlaps/crossings and inspect the other four reference templates; improve extreme custom-name handling. Contextual wire labels, common long-name readability and cloud infrastructure inspection are implemented (UI-042). Balanced area arrangement and video25 dark1440×900/1280×720 inspection are implemented (UI-041). Compare with the recorded `ozers/system-design-canvas`, `mingrammer/diagrams` and `mallahyari/system-design-visualizer` references. Keep declared document connections distinct from simulation-reported routes. Visual parity remains unverified.
2. **Review and documentation debt:** reconcile historical task statuses against the integrated tree and exact review evidence. Clarify the independent document-byte and collection maxima. Do not replay superseded branches or infer whole-product approval.
3. **API exposure safeguards:** authentication and rate limiting remain prerequisites for public exposure. Deployment and public exposure require separate authorization.
4. **GitHub Pull Shark:** genuine merged pull requests under the user's GitHub account remain pending, subject to authenticated PR access and suitable reviewable changes.

## Deferred until separately authorized

Repository ingestion, telemetry, digital twins, 3D, billing, deployment and further KNOW-001 work remain gated by `AGENTS.md`.

## Next bounded checkpoint

Direct adding/naming/wiring and dark-only UX (UI-040) are implemented. Balanced area composition (UI-041) is implemented. Contextual labels and overview name readability (UI-042) are implemented. Precise overlapping-wire choice and Enter/Space selection are implemented (UI-043). Next prioritize residual visual route crossings and remaining reference-template review; requested Design detail docking (UI-037) and whole-system entry (UI-038) are implemented. UI-035 hyphenation evaluation stays historical; UI-042 uses width/line allocation instead. Current user direction prioritizes visible implementation and essential visual checks; do not repeatedly run full suites. Reconcile changed start-screen/default-minimap, dark-only and requested-inspector test expectations at the next requested regression milestone.
