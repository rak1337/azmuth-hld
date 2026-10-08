# UI-050 compact drawing evidence

**Status:** NOT REVIEWED; implementation evidence only.

Codex desktop2026-10-08; candidate10770340c5a1a3ea4ce559770c2495995d1271fb on codex/dusk-workspace, base b93f972. Current continuation is authorized under the existing [workflow override](2026-10-08-ui050-workflow.md). This is not an independent or exact-candidate post-code verdict.

Compact routing applies only to Design. Focused tests verify final card avoidance, stable endpoints, shorter aggregate paths over all six actual reference layouts and moved-obstacle handling; Simulate retains the existing default score. Four development-draft cases cover moved layout recovery, malformed documents, invalid layout values and storage failure.14 focused tests, typecheck, lint, whitespace and repository integrity passed. No broad suite claim.

Observed browser journey: cloud25/44 validator acceptance; moved-card full reload retained document and(304,608) layout; Pan over card translated camera without moving card; Pan click cannot start a wire; Select restores ports. Explicit context delete removed the right-clicked Storage service, preserved selected Cloud API and Undo restored25/44. Local screenshot `.agent-runtime/compact-routing-2026-10-08.jpg`.

Implementation findings resolved: Pan's custom handles ignored global connectability; contextual deletion used stale selection; HMR invalidation could clear unsaved development drawings. Remaining limits are recorded in the [handoff](../handoffs/2026-10-08-compact-drawing.md). Broad regression, touch, assistive technology, motion coverage, simulation replay, mid-drag visual capture and user visual acceptance remain open. No DONE or approval claim.
