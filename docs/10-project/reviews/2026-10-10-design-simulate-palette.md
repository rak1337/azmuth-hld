# Design layout with Simulate palette

**Status:** APPROVE scoped CSS candidate73b52b2; distinct same-session post-code pass, not independent review or user acceptance.

User2026-10-10 explicitly prioritizes Simulate colors with Design layout. Implementation scope:
reuse inherited shared canvas/surface/text/accent tokens; retain Design grid/header/drawer/cards/tool
geometry and direct editing. Family tokens already shared with Simulate now color card borders,
identity rail, kind caption and ports instead of generic violet/blue-gray. No model metrics, event,
layout coordinates, routing, runtime dependency or motion change. Pre-code direction recorded in chat
and PROJECT_STATE authorization; earlier UI skills/repository ceremony overrides remain.

Static review: removed Design-local palette override, replaced literal chrome colors with existing
shared tokens, family selection and handles use node-accent. Card dimensions/positions untouched.
Browser compared canvas/surface/accent in both views: exactly oklch(.145 .014277), oklch(.185 .015277),
oklch(.72 .145265). Eight components retained; Design drawing toolbar, mode switch, collapsible
parts drawer and Fit directly exercised. Screenshot inspected in local browser. No browser errors.

Passed: web typecheck/lint after initial patch, production build (validator drift/typecheck/CSS compile)
on final CSS candidate; largest JS442.45kB, no500kB warning. Repository integrity checked with records.
Not run: full historical browser suite, Rust (CSS-only), actual touch/speech/reduced-motion device.
No new test required for this low-impact palette change; no main integration or whole-product approval.
