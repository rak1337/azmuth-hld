# REPO-004 plan and current-stack review correction

**Status:** correction and APPROVED amended pre-code plan, 2026-09-28. **Reviewer:** Codex desktop, distinct source recheck in the same ownership session; not independent. **Base:** `3f342569f8342a3a9a34cf2b18f224e61dd2788e`. **Amended plan revision:** `ae6f115431f7bef2edd71da38de3450cd87ea3b8`. **Packet:** [REPO-004](../tasks/REPO-004.md).

The [current-stack review](2026-09-28-current-stack-rereview.md) and [initial REPO-004 pre-code review](2026-09-28-repo004-pre-code.md) incorrectly claimed the API router contained two identical `DefaultBodyLimit` layers. Two adjacent `sed` reads both printed line 200, causing one declaration to appear twice in the combined tool output. A direct `rg -n 'DefaultBodyLimit::max' apps/api/src/lib.rs` and one non-overlapping source read show exactly **one** layer. No API code was changed. The API-duplicate P3 follow-up is withdrawn; the R01–R09 local verdict and its other boundaries are unchanged. These immutable records remain for audit rather than being edited.

The amended plan confines REPO-004 to the actual duplicate `.app__inspector-drill` blocks in `styles.css` at the base. The later block repeats 8px padding/margin and a 1px bottom border. Baseline Chromium computed 8px bottom padding, 8px bottom margin and a 1px solid token border in horizontal writing mode. Remove the later block, keep the earlier logical-border declaration, and compare computed values in dark/light. No Rust/API work or tests are needed.

**Verdict:** APPROVED for exact amended plan `ae6f115431f7bef2edd71da38de3450cd87ea3b8`. The original REPO-004 pre-code approval is superseded. A scoped post-code review remains required.
