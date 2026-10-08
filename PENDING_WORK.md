# Pending work

**Status:** blocked on external acceptance evidence. Updated 2026-10-09. The persistent Design rework goal is blocked pending visual feedback and device evidence; implementation is preserved. Start with the handoff named in `PROJECT_STATE.yaml`; implementation history and evidence belong in task/handoff records.

## Design rework acceptance

1. **Visual acceptance:** empty/sparse/dense comparisons with the three recorded references are documented; user acceptance of the current composition remains open. A concrete feedback request is pending. Do not infer approval from silence or continue arbitrary minor edits without a discovered defect or direction.
2. **Device evidence:** actual touch wiring, screen-reader output and reduced-motion browser behavior remain unexercised. Keyboard wiring, menus, picker, names, group operations and responsive detail bounds have evidence. The current browser controls do not expose touch/media emulation; compatible execution or real-device evidence is needed.
3. **Final acceptance verdict:** desktop diff/evidence reviewed and known findings fixed; withhold full approval/DONE until remaining acceptance evidence is resolved. Build33 focused checks at6114683 passed; latest productdd26480 toolbar CSS bounds checked. UI036/UI037 updated and8 cases discovered, automated execution unclaimed.

## Separate project follow-ups

- Reconcile remaining historical theme/layout browser expectations; full suite green is not claimed.
- Reconcile historical task statuses and clarify independent document-byte and collection maxima.
- Authentication and rate limiting before any public API exposure; deployment needs separate authorization.
- GitHub Pull Shark: suitable genuinely merged pull requests under the user's account, subject to authenticated access.

## Boundaries

Prioritize Design before simulation expansion or niche features. Keep default names, later inline rename, direct wiring, collapsible parts and user-controlled viewport. Preserve domain/view separation and existing work. Repository ingestion, telemetry, digital twins, 3D, billing, deployment, cloud resources and further KNOW-001 work remain deferred.

Development reload currently retains graph/layout, not camera or undo; production persistence remains explicit Save/Open. Any expansion of that behavior must be deliberate and verified.
