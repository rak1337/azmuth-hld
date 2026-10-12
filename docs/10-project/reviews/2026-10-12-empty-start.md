# Empty-canvas entry review

**Status:** APPROVED scoped candidate 3ab56e5 by Codex desktop, distinct same-session post-code inspection; not independent review.

User requests an empty starting canvas with Add components / Load example choices and removal of the awkward header Examples placement. Pre-code scope: remove automatic development session recovery, retain active HMR drawing, route Load example to gallery, keep access via Components / Examples after drawing. No domain, dependencies or deployment changes.

Post-code inspection: startup ignores saved development drafts; explicit File load/save remains. Empty state has two visible keyboard-focusable choices. Gallery loads only after selection and closes afterward; native basic example validates 8 nodes / 10 edges. Reload then shows zero nodes. Add components opens searchable Parts, close returns to empty canvas. Header Examples removed; reference helper uses drawer tabs. Typecheck and lint pass. Full suite, device accessibility, motion and remote CI not run.

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| Resolved | App.tsx startup | Development reload resurrected test graph | Fresh pages start empty | Predictable entry |
| Resolved | Bar.tsx / Canvas.tsx | Separate header Examples and direct basic example action | Two clear entry choices; gallery on demand | Progressive disclosure |

No blocking finding in this scoped review. User PENDING_WORK edits preserved.
