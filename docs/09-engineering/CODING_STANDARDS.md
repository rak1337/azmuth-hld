# Coding boundaries

**Status:** living policy.

Rust domain functions return typed errors for expected invalid input; avoid panics at user boundaries. Keep unsafe code out unless a reviewed need and invariant proof exist. Bound simulation/import resources and document numeric units. Format Rust before validation. Separate pure deterministic semantics from I/O adapters. TypeScript uses strict checking; generated contracts are regenerated, not manually patched. Add dependencies only with task justification, license review and lockfile changes. Public contracts need compatibility notes and relevant tests. Do not add speculative abstractions for deferred releases.
