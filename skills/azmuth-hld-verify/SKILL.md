---
name: azmuth-hld-verify
description: Choose, run and report meaningful verification for Azmuth HLD changes, including security and failure paths.
---

# azmuth-hld-verify

Verification answers "what would prove this wrong", not "what can I run quickly". This skill absorbed
the former `azmuth-hld-validation` and `azmuth-hld-security` skills.

## Read first

- `docs/09-engineering/TESTING.md`, `docs/09-engineering/SECURITY.md`
- The task packet's acceptance criteria and `docs/09-engineering/REVIEW_POLICY.md`

## Do

- Select checks for behavioural risk, contract boundaries, refusal paths and real user journeys rather
  than for coverage of the implementation.
- Capture revision, exact command, environment, result and limitation for every check.
- Assert the outcome, not the wording. A test that asserts audit text can pass while the product is unusable.
- For browsers: run the real journey, capture each state, and record the design-standard verification table.
- For untrusted input: test the denial and isolation paths, not only the happy path — oversized bodies,
  malformed documents, unmappable graphs, out-of-bounds runs, and every typed refusal.
- Distinguish passed, failed, not run and not applicable, and report a check you could not run as
  `Not verified`.
- Combine checks when changes were developed concurrently.

## Do not

- Never claim harness discovery, native browser behaviour, deployment or remote enforcement from a
  documentation check.
- Never let `scripts/check_repo.py` stand in for an application test.
- Never mark a criterion satisfied by an unexecuted check.

## Done means

Every acceptance criterion has evidence a reviewer can re-run, and every gap is named rather than implied.
