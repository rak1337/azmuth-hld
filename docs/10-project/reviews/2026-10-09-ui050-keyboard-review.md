# UI-050 keyboard review and remediation

**Status:** CHANGES_REQUESTED on ec16152; scoped remediation verified at40ee215. Full-candidate approval remains open.

Distinct Codex desktop review pass,2026-10-09 Asia/Kolkata, same implementing session; not independent review. Base d3a65b7, reviewed product ec16152. Inspected full product diff scope, reducer additions, draft recovery, QuickAdd and Canvas keyboard/selection/extension code and accumulated evidence. This record covers the concrete finding, not a whole-product approval.

- **K01 / P2 / Canvas.tsx group Delete capture:** selected groups could be deleted while focus was in a popup Close button, menu or toolbar. The capture handler excluded text inputs only. Required: restrict deletion to canvas targets, retain normal canvas deletion and Undo. Fixed at40ee215 by excluding buttons, summaries, dialog/menu/toolbar controls. Browser: marquee2 selected; N, Tab to Close, Delete retained25 nodes; Escape then Delete removed2 to23; Undo restored25. Focused typecheck/lint/whitespace passed. Finding resolved for inspected remediation.
- Remaining acceptance: actual touch/screen-reader/reduced-motion exercise, final visual acceptance and exact combined candidate review. Earlier checks apply only to their recorded revisions. No approval or integration claim.
