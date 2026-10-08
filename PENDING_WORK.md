# Pending work

**Status:** active. Updated 2026-10-09. The persistent Design rework goal is active. Start with the handoff named in `PROJECT_STATE.yaml`; implementation history and evidence belong in task/handoff records.

## Design rework acceptance

1. **Visual acceptance:** compare the live empty, sparse and dense canvases against the recorded three reference screenshots. Continue refining composition, component identity, crossings and spacing. User acceptance remains open; implementation alone is not acceptance.
2. **Remaining interaction evidence:** exercise touch wiring, remaining keyboard/screen-reader access and reduced-motion behavior. Extreme Unicode/unbroken names and Space activation of inline rename have been checked. Distinguish implemented behavior from exercised behavior.
3. **Combined regression:** reconcile historical expectations with the new drawer, drawing toolbar and dark-only Design. Final product6114683 build and33 focused checks passed; App expectations now match dark-only flow-first Design; UI036 source and manual workspace journey reconciled. Complete remaining major browser journeys; cover remaining Simulate interactions beyond the verified supported-example run/playback and return to Design. Avoid repeated broad suites after minor styling changes.
4. **Exact-candidate review:** final diff inspected and findings fixed at6114683; resolve remaining acceptance limits recorded in the combined audit before a full verdict. No approval or DONE until applicable acceptance evidence and review are complete.

## Separate project follow-ups

- Reconcile historical task statuses and clarify independent document-byte and collection maxima.
- Authentication and rate limiting before any public API exposure; deployment needs separate authorization.
- GitHub Pull Shark: suitable genuinely merged pull requests under the user's account, subject to authenticated access.

## Boundaries

Prioritize Design before simulation expansion or niche features. Keep default names, later inline rename, direct wiring, collapsible parts and user-controlled viewport. Preserve domain/view separation and existing work. Repository ingestion, telemetry, digital twins, 3D, billing, deployment, cloud resources and further KNOW-001 work remain deferred.

Development reload currently retains graph/layout, not camera or undo; production persistence remains explicit Save/Open. Any expansion of that behavior must be deliberate and verified.
