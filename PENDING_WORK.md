# Pending work

**Status:** active. Updated 2026-10-08. Start with the handoff in `PROJECT_STATE.yaml`. Implementation history belongs in the task and handoff records.

**Priority:** finish the Design experience before simulation or niche features. The glass/dusk directions are superseded. UI-050 replaces the reserved component column and inherited mixed dock with a full-width canvas, collapsible searchable tile drawer, drawing toolbar, explicit Select/Pan modes, separate zoom controls and inline naming. Default names, direct wiring and placement are implemented.

## Remaining work

1. **Design usability and visual acceptance:** evaluate the new composition with the user; refine component identity and dense-wire readability against the recorded `ozers/system-design-canvas`, `mingrammer/diagrams` and `mallahyari/system-design-visualizer` references. Inspect the remaining reference templates and extreme custom names. Drawer opening preserves zoom and keeps the selected component clear on desktop; Fit reserves the drawer and drawing toolbar. All six reference templates have been inspected with validator acceptance. Long inline names retain their full accessible title but show two visual lines; broader extreme-name coverage remains. Narrow overview needs zoom to read a large graph. Zoomed drag placement is verified; touch wiring remains unverified.
2. **Regression and review:** reconcile historical browser expectations with the new toolbar, collapsed drawer and dark-only flow. UI-050 has essential browser evidence, typecheck and lint; broad suites, assistive technology coverage, reduced-motion browser coverage and simulation regression remain pending. Obtain an exact-candidate post-code review before claiming approval or DONE. Reconcile historical task statuses and clarify independent document-byte and collection maxima.
3. **API exposure safeguards:** authentication and rate limiting remain prerequisites for any public exposure. Deployment requires separate authorization.
4. **GitHub Pull Shark:** suitable genuinely merged pull requests under the user's account remain pending, subject to authenticated access.

## Deferred

Simulation expansion, repository ingestion, telemetry, digital twins, 3D, billing, deployment and further KNOW-001 work stay outside the current UI priority. No cloud resources.

## Next checkpoint

Continue with clearer dense-wire routing and visual acceptance. Keyboard drawing, live zoom, template gallery, selected-component focus, drawer visibility and valid connection drops, compatible-target feedback and click-wire cancellation are implemented. Keep default names, later inline rename, direct port wiring and user-controlled viewport. Verify journeys after a major interaction change, not after every style edit. Do not replay superseded visual branches or infer user approval from implementation.
