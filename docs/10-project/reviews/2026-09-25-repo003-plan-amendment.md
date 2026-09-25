# REPO-003 plan amendment: browser worker budget

**Status:** APPROVED, 2026-09-25. **Reviewer:** Codex desktop, distinct plan pass in the same session, not independent. **Base:** `34608de`; original plan `279d1db`; current code candidate before this amendment `394b212`.

Two full default Chromium runs each produced 95 passes and one timeout in a different simulation journey. The second captured page explicitly reports HTTP 503 from the simulation service. The API intentionally admits two concurrent CPU jobs; the current Playwright config launches five fully parallel workers. This is a test harness configuration problem, not evidence that a model result was produced incorrectly. Approve changing only the active Playwright worker count to two, documenting the reason, and rerunning the full suite. If 503 persists, do not call the gate passed; open a separate product task for bounded client retry or adjust the harness with new evidence. No change to the API admission limit or browser transport semantics is approved here.

**Verdict:** APPROVED for the amended test configuration. The implementing owner acknowledges the scope and will include the new config in exact candidate review.
