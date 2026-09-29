# UI-017 plan amendment review

**Status:** APPROVED amendment, 2026-09-29. **Reviewer:** Codex desktop, separate browser-informed plan pass in the same session; not independent. **Base:** `29f7618`. **Initial plan:** `9e0c6b9`. **Packet:** [UI-017](../tasks/UI-017.md).

The 1440×900 light browser pass showed the new first-run headline using the shared 21px `--text-2xl` token and still reading like a panel title. A single shared display-type token for this first-run headline is within the user's visual scope and keeps the scale in `packages/ui`. The implementation must keep the short-viewport scroll condition from UI017-P01. No other typography or component scale may change.

**Verdict:** APPROVED for the amended task packet adding one shared display token; the initial pre-code review remains in force for the unchanged scope. Exact-candidate post-code review is still required.
