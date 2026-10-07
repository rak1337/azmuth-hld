# Pending work

**Status:** active. Updated 2026-10-07. Start with the handoff named in `PROJECT_STATE.yaml`. Completed implementation and verification history lives in `docs/10-project/`, not this queue.

## Remaining work

1. **Direct canvas editing (UI-040), before all other work:** add from a compact library, name directly on the card, connect by dragging wires, request configuration only when needed; dark mode only. Verify real add/name/wire interaction without repeated broad suites.
2. **Loaded-graph composition and visual parity:** replace the long fixed-family footprint with a more balanced diagram arrangement and reduce remaining visual density and review the 25-component reference at 1440×900 and 1280×720 in both themes. Compare with the recorded `ozers/system-design-canvas`, `mingrammer/diagrams` and `mallahyari/system-design-visualizer` references. Keep declared document connections distinct from simulation-reported routes. Visual parity remains unverified.
3. **Review and documentation debt:** reconcile historical task statuses against the integrated tree and exact review evidence. Clarify the independent document-byte and collection maxima. Do not replay superseded branches or infer whole-product approval.
4. **API exposure safeguards:** authentication and rate limiting remain prerequisites for public exposure. Deployment and public exposure require separate authorization.
5. **GitHub Pull Shark:** genuine merged pull requests under the user's GitHub account remain pending, subject to authenticated PR access and suitable reviewable changes.

## Deferred until separately authorized

Repository ingestion, telemetry, digital twins, 3D, billing, deployment and further KNOW-001 work remain gated by `AGENTS.md`.

## Next bounded checkpoint

Prioritize direct adding/naming/wiring and dark-only UX against the three recorded references; pause arrangement and start-screen cosmetics until this flow is usable; requested Design detail docking (UI-037) and whole-system entry (UI-038) are implemented. UI-035 microtypography stays paused behind overall composition. Current user direction prioritizes visible implementation and essential visual checks; do not repeatedly run full suites. Reconcile changed start-screen/default-minimap test expectations at the next requested regression milestone.
