# Verification policy

**Status:** living policy.

Repository integrity check: python3 scripts/check_repo.py. It checks project-state references, local documentation links, skill adapters and assignment shape; it cannot prove harness obedience. It replaced the preparation-only guard at BOOT-001 and is not an application test.

## BOOT-001 candidate checks

| Layer | Command | Covers | Result at candidate |
|---|---|---|---|
| Rust format | cargo fmt --all -- --check | whole workspace | PASSED |
| Rust lint | cargo clippy --workspace --all-targets -- -D warnings | all targets | PASSED, no warnings |
| Rust tests | cargo test --workspace | domain and simulation units, API router integration | PASSED, 4 tests |
| API boundary | cargo run -p azmuth-hld-api with curl | real process, typed JSON, unknown route | PASSED |
| Types | pnpm typecheck | web and ui | PASSED |
| Lint | pnpm lint | web and ui | PASSED |
| Unit tests | pnpm test | Vitest 5 + Testing Library | PASSED, 10 tests |
| Web build | pnpm build | typecheck plus production bundle | PASSED |
| Browser | pnpm e2e | Playwright against real API and dev server, keyboard traversal, console errors | PASSED, 2 journeys |
| Repo integrity | python3 scripts/check_repo.py | state, links, adapters, assignments | PASSED |
| CI | .github/workflows/ci.yml | Rust, web and integrity jobs | NOT RUN — no Git remote is configured |

Exact commands, revisions and limitations for these results are recorded in the BOOT-001 handoff and post-code review request.

## GRAPH-002 validation boundary

`cargo test -p azmuth-hld-api` sends every committed fixture through the real `POST /graphs/validate` route
and asserts the verdict, including the six fixtures the JSON Schema accepts and only Rust can reject. It
also covers an oversized body (413, refused before parsing), a non-JSON content type (415), an unreadable
body, a canary that proves field values are never echoed, and determinism across identical requests.
`pnpm e2e` includes three Chromium journeys that send the committed fixture bytes to the real route: a
schema-accepted document only Rust can reject, a valid document, and an unreachable validator, which must
never be treated as acceptance.

`docs/10-project/handoffs/GRAPH-002-measurement.md` records a worst-case measurement and the finding that
the declared collection maxima exceed the declared document limit.

## Policy

Contract tests cover serialization/errors; simulation tests cover analytic cases, replay and conservation; browser tests cover real user journeys including keyboard and error states. Test impacted behavior rather than duplicating implementation. Every task records passed/failed/not-run/not-applicable, exact command, revision and limitations. Combined integration tests are mandatory for concurrently developed changes. Only checks that actually ran may be called verified, and no deployment check exists.

## Browser cadence — 2026-10-06 user direction

Run broad browser journeys after a major change or accumulated UI milestone, not after every minor edit. For bounded minor fixes, use focused inspection of affected behavior and relevant lightweight checks. Record the last full-suite revision and current unexecuted boundary; escalate to the broad suite when navigation, shared interaction, simulation, persistence or combined changes create material regression risk. This cadence follows explicit user direction and overrides older per-minor full-suite task plans.

## Workbench performance measurement

`pnpm e2e` runs112 functional Chromium journeys against Vite development, then builds the web app afresh and runs the five existing timing cases serially against loopback Vite preview and the real Rust API. Timing assertions and the application frame probe are unchanged. `pnpm e2e:functional` and `pnpm e2e:performance` select those phases; `pnpm e2e:dev` retains the previous full development-server suite for diagnostics. Production timings must identify the candidate and runner; neither a passing sample nor emulation establishes actual-device behavior.
