# Verification policy

Repository integrity check: python3 scripts/check_repo.py. It checks project-state references, local documentation links, skill adapters and assignment shape; it cannot prove harness obedience. It replaced the preparation-only guard at BOOT-001 and is not an application test.

## BOOT-001 candidate checks

| Layer | Command | Covers | Result at candidate |
|---|---|---|---|
| Rust format | cargo fmt --all -- --check | whole workspace | PASSED |
| Rust lint | cargo clippy --workspace --all-targets -- -D warnings | all targets | PASSED, no warnings |
| Rust tests | cargo test --workspace | domain and simulation units, API router integration | PASSED, 4 tests |
| API boundary | cargo run -p visulog-api with curl | real process, typed JSON, unknown route | PASSED |
| Types | pnpm typecheck | web and ui | PASSED |
| Lint | pnpm lint | web and ui | PASSED |
| Unit tests | pnpm test | Vitest 5 + Testing Library | PASSED, 10 tests |
| Web build | pnpm build | typecheck plus production bundle | PASSED |
| Browser | pnpm e2e | Playwright against real API and dev server, keyboard traversal, console errors | PASSED, 2 journeys |
| Repo integrity | python3 scripts/check_repo.py | state, links, adapters, assignments | PASSED |
| CI | .github/workflows/ci.yml | Rust, web and integrity jobs | NOT RUN — no Git remote is configured |

Exact commands, revisions and limitations for these results are recorded in the BOOT-001 handoff and post-code review request.

## Policy

Contract tests cover serialization/errors; simulation tests cover analytic cases, replay and conservation; browser tests cover real user journeys including keyboard and error states. Test impacted behavior rather than duplicating implementation. Every task records passed/failed/not-run/not-applicable, exact command, revision and limitations. Combined integration tests are mandatory for concurrently developed changes. Only checks that actually ran may be called verified, and no deployment check exists.
