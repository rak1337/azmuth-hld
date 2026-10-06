# Pending work

**Status:** active. Updated 2026-10-06. This is the short queue for the next user-selected owner. Start with the handoff named in `PROJECT_STATE.yaml`. Historical task packets and review records are evidence, not separate instructions to reimplement completed code.

## Repository restructure integrated

1. **REPO-005:** frontend/backend map, documentation navigation, skill adapters and integrity checks simplified. Thirty-two unreferenced evidence files remain in Git history; linked evidence stays in the tree.
2. **Skills:** the pinned `better-*` upstream was unchanged; one current Anthropic `frontend-design` skill was added with its license. Nine focused skills remain, down from twelve. Model-specific output quality remains unverified.
3. **Progress:** `PROJECT_STATE.yaml` is now a short live index; `BACKLOG.md` retains historical candidates. This file is the current queue.
4. **Current integration:** UI-017 improved the first run; UI-018 exposed map cameras; UI-019 quieted large-graph links and exposed the component walk; UI-020 added a document-derived connection chain; UI-021 added reachable hop levels and static path focus. UI-022 docks Connections beside the map, stacks it at narrow canvas widths and prevents the open library covering the reader at the inspected narrow width. The UI-022 candidate passed frontend typecheck/lint/unit/build, repository integrity and 104 Chromium journeys. Integrated main passed Rust format/Clippy/tests, frontend checks, contract drift and build; the UI-022 handoff records that boundary. UI-023 is now integrated with scoped exact-candidate approval: 104 full Chromium journeys from the completed candidate run, 18 fresh focused journeys, and required integrated checks passed. UI-024 preserves family heading space at reading entry/reset; exact candidate 104/104 Chromium and all required integrated checks passed. UI-025 is integrated with 104 Chromium journeys and required main checks passed. The current handoff records evidence boundaries.

## Pending product work

1. **Loaded-graph UI:** the 25-component reference is calmer and now has a docked declared-connection explorer, but the broad map remains visually dense. UI-023 reserves Map views and expanded Canvas tools above the drawing. UI-025 provides a reserved-toolbar Minimap & zoom toggle to remove floating widgets on demand; default footprints remain. Assess dense family group spacing next, with shown/hidden aids states. UI-024 now preserves family headings at reading entry/reset with unchanged node positions and overview geometry; final candidate passed 104 Chromium journeys. Review the full loaded-graph composition against the references, then make a bounded UI packet for the strongest remaining readability issue. Keep document connections separate from routes the simulation actually reports. Compare at 1440×900 and 1280×720 in both themes with the recorded `ozers/system-design-canvas`, `mingrammer/diagrams` and `mallahyari/system-design-visualizer` references. Do not claim visual parity yet.
2. **API exposure safeguards:** authentication and rate limiting remain prerequisites for any public API; no deployment or public exposure is authorized. The local CPU admission boundary and validation guard are integrated.
3. **Review debt:** many historical branch packets say “not DONE” despite code already integrated. Reconcile statuses against the current integrated tree and exact review evidence; do not replay superseded branches or declare whole-product approval.
4. **GitHub Pull Shark:** direct pushes do not qualify. Genuine merged pull requests under the user's GitHub account are needed; this remains pending until authenticated PR access and suitable reviewable changes exist.
5. **Bundle size:** the Vite build still reports a 973.35 kB JavaScript chunk (262.29 kB gzip). Inspect actual load cost before choosing a split; do not hide the warning by raising its threshold.

## Deferred until separately authorized

Repository ingestion, telemetry, digital twins, 3D, billing, deployment and further KNOW-001 work remain gated by `AGENTS.md`. The broad product vision does not turn these into current tasks.
