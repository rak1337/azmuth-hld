# UI-035 hyphenation evaluation

**Status:** evaluated, no product adoption; W01 unresolved.

- Task/owner/date: UI-035, Codex desktop implementer/integrator,2026-10-07.
- Worktree: `/Users/5thdimension/.codex/worktrees/ui-035-wrapping/azmuth-hld`, codex/ui-035-wrapping; base4304726. This documentation commit is the evaluation snapshot; no product candidate retained.
- Authorization: existing local loaded-graph scope; architecture/contract invariants unchanged. [Pre-code review](../reviews/2026-10-07-ui035-pre-code.md) approved only a bounded prototype, distinct same-session pass, not independent. No adoption/post-code approval claimed or needed for reverted prototype.
- Completed: English automatic-hyphenation prototype and four Chromium captures; rejected because Recommendation still splits Recommend/ation at1280 light and other names gain awkward hyphens. CSS restored exactly to base. No user storage or root preview modified.
- Evidence: `.agent-runtime/ui035-review/` in this preserved worktree, capture script `.agent-runtime/ui035-inspect.mjs`. Browser captures passed; no assertion-based journey suite run. Product typecheck/lint/unit/build/Rust/contracts/drift checks not rerun, because product diff is empty. Repository integrity run on documentation snapshot; command recorded with commit integration. Screen-reader/RTL/200%/forced-colors and full visual parity not run. Frame-rate not applicable: no retained animation change.
- Known issue: W01 P3 overview long-name wrapping/truncation remains. No blocker requiring user input.
- Reservations: prototype released; next compact styles.css and UI034 regression test edits need amended plan review. Own task preview5198 stopped at handoff; root5196/8096 untouched.
- Next action/owner: Codex prepares plan v2 for compact icon/head spacing to gain text width within fixed card geometry; compare both sizes/themes, preserve full title/kind/lint/live/Reading detail, then run focused journeys and applicable candidate gates. Broad journeys after major/accumulated milestones per user cadence.
