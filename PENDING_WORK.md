# Pending work

**Status:** acceptance pending. Updated 2026-10-09. The user explicitly deferred visual review and authorized continued Design work; implementation proceeds without claiming approval. Start with the handoff named in `PROJECT_STATE.yaml`; implementation history and evidence belong in task/handoff records.

## Design rework acceptance

1. **Visual acceptance:** empty/sparse/dense comparisons with the three recorded references are documented; user acceptance of the current composition remains open. User review is explicitly deferred by the 2026-10-09 instruction “just go ahead, wont review it now”. Latest instruction “dont defer for anything, assume something and proceed” directs autonomous implementation decisions without waiting for review; no user acceptance is fabricated.
2. **Device evidence:** actual touch wiring, screen-reader output and reduced-motion browser behavior remain unexercised. Keyboard wiring, menus, picker, names, group operations and responsive detail bounds have evidence. The current browser controls do not expose touch/media emulation; compatible execution or real-device evidence is needed for final acceptance, without blocking current drawing improvements.
3. **Final acceptance verdict:** desktop diff/evidence reviewed and known findings fixed; withhold full approval/DONE until remaining acceptance evidence is resolved. Build and 33 focused checks at6114683 passed; dd26480 toolbar CSS bounds checked. Candidate1007ed6 vacant quick-add: desktop and390px placement observed. Candidate da420ea extends visible vacancy bounds to click-add and excludes the open drawer; typecheck/lint and eight focused tests passed, new browser journey unclaimed. Candidatec863e0e also corrects corner placement; four placement tests and typecheck passed. Current-candidate combined add/drawer/direct-wire/inline-rename/Undo/Redo/Fit journey passed. Current group movement/atomic Undo and alignment/Undo also observed; explicit alignment accessible names fixed. Current downstream/reverse extension, atomic extension Undo/Redo and pan isolation also passed. All three recorded reference images freshly inspected. Dense25-card composition inspected; quiet-wire policy corrected for44 relationships, selected focus observed at100%. Final current-candidate build/static/review audit and all-links override regression remain open. UI036/UI037 updated and8 cases discovered, automated execution unclaimed.

## Separate project follow-ups

- Reconcile remaining historical theme/layout browser expectations; full suite green is not claimed.
- Reconcile historical task statuses and clarify independent document-byte and collection maxima.
- Authentication and rate limiting before any public API exposure; deployment needs separate authorization.
- GitHub Pull Shark: suitable genuinely merged pull requests under the user's account, subject to authenticated access.

## Boundaries

Prioritize Design before simulation expansion or niche features. Keep default names, later inline rename, direct wiring, collapsible parts and user-controlled viewport. Preserve domain/view separation and existing work. Repository ingestion, telemetry, digital twins, 3D, billing, deployment, cloud resources and further KNOW-001 work remain deferred.

Development reload currently retains graph/layout, not camera or undo; production persistence remains explicit Save/Open. Any expansion of that behavior must be deliberate and verified.
