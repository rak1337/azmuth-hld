# PERF-003 post-code review

**Status:** APPROVED for exact candidate.

Codex desktop,2026-10-07; distinct post-code pass in implementing session, not independent review. Basea23346d; candidate8d7399b7dbdea31d59a9dde6f327ab84a09438b3; clean candidate. Inspected generator, generated declarations/title, full handwritten diff, deterministic regeneration, pinned helper interop, tests, production evidence and completed browser output. Generated runtime matches canonical schemas/options; no manual domain/schema/limits change.

Finding T01(P3), validators.test.ts no-error oracle relied on prior AJV errors state: fixed in8d7399b with explicit null oracle;101 focused and full463 web units rerun passed. No open P0/P1/P2 or P3 findings within scope.

Passed: exact candidate typecheck/lint/scoped generator lint/node syntax/drift/repo; full unit web463/contracts19/ui9; unchanged runtime candidate22e1e7a production build/contracts/Rust format/Clippy/workspace tests; deterministic regeneration and deliberate drift/build refusal. Candidate8d differs from22e only test oracle, production/browser/Rust inputs identical. Full final Chromium108/108(3.5m) passed on these identical inputs; final log `.agent-runtime/perf003-e2e-final.log` retained in task worktree. Initial failed/aborted CommonJS/dev and ESM/Vitest attempts explicitly resolved and not represented as verified. Production empty→template load had no page/HTTP failures.

Browser validation remains structural; Rust authority, unknown/refusal/HTTP consistency and persistence boundaries unchanged. Generator refuses unknown helper require expressions, title/types generated, build/CI drift gate enforced locally (hosted CI not run). Generated-only lint ignore verified. Raw JS grows21.91% while observed gzip saves22,808bytes8.77%; eager compiler removed. Timing sample n3 with concurrent browser load is not a controlled benchmark. This is an acceptable scoped performance tradeoff, not a security/semantic compromise. Warning remains.

Explicit APPROVED at8d7399b7dbdea31d59a9dde6f327ab84a09438b3. No visual/layout/motion changes; design table not applicable and older accessibility/10% animation coverage gaps remain. No deployment/remote CI/whole-product approval. Integrator may fast-forward unchanged candidate plus metadata after checking metadata-only diff.
