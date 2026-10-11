# Local API access post-code review

**Status:** recorded scoped post-code review.

**Candidate:**217c1aa. **Verdict:** APPROVE for local executable admission and development proxy.
Same-session Codex post-code pass, separate from implementation; not independent security review
or authorization for public exposure. Earlier pre-code input remains in the pending-goal handoff.

Inspected middleware, executable composition, proxy configuration, dependency and regression tests.
All graph endpoints are covered by the outer admission layer. Health stays available. Duplicate,
missing and incorrect credentials fail before handlers; fixed-sized subtle comparison includes length.
Oversized candidate rejection is independent of secret content. Proxy never uses frontend environment
variables and rejects remote credential destinations. Mutex serializes the shared fixed-window counter;
concurrent test observes exactly seven admissions. CPU semaphore and document bounds are unchanged.
No domain or transport contract divergence. No credential is included in diagnostics or config errors.
Installed subtle2.6.1 metadata confirms BSD-3-Clause license.

Evidence: workspace fmt/clippy/tests passed before final isolated comparison test addition; final API
suite including that regression and API clippy passed afterward. Web typecheck/lint passed. Live
owned8098/5198 HTTP smoke used an ephemeral unlogged token: direct401, proxy415/415, limit429,
health200. Temporary servers terminated. Repo integrity and whitespace checks passed.

Limits: no public exposure or production proxy; absent token deliberately allows local development.
The dev server is a trusted client, not an authentication boundary for its callers. Window resets on
restart and permits boundary bursts; unauthorized requests do not consume budget. No distributed,
per-user or brute-force claim. Custom unguarded router composition remains explicit development/test
API; executable always uses guarded composition. No unresolved defect identified within local scope.
