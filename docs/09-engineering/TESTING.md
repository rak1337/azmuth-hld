# Verification policy

**Status:** living policy.

Repository integrity check: python3 scripts/check_repo.py. It checks project-state references, local documentation links, skill adapters and assignment shape; it cannot prove harness obedience. It replaced the preparation-only guard at BOOT-001 and is not an application test.

BOOT-001 candidate checks (verified only on that branch until reviewed and integrated): Rust — cargo fmt --all -- --check, cargo clippy --workspace --all-targets -- -D warnings, cargo test --workspace. UI — pinned pnpm scripts for typecheck, lint, unit and Playwright browser tests. Contract tests cover serialization/errors; simulation tests cover analytic cases/replay/conservation; browser tests cover real user journeys including keyboard and error states. Test impacted behavior rather than duplicating implementation. Every task records passed/failed/not-run/not-applicable, exact command, revision and limitations. Combined integration tests are mandatory for concurrently developed changes. No application test has been verified on `main`, and no deployment check exists.
