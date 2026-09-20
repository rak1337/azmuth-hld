# Review remediation handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Work: remediation of the Codex stacked review, findings R01–R09 across GRAPH-001, UI-001 and SIM-001.
- Owner: DeepSeek implementer/integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
- Review under response: `docs/10-project/reviews/2026-09-20-codex-stacked-review.md`
  (verdict CHANGES_REQUESTED). Acknowledgement and plan:
  `docs/10-project/reviews/2026-09-20-deepseek-review-response.md`. Disposition and re-review request:
  `docs/10-project/reviews/2026-09-20-codex-rereview-request.md`.
- Branches and worktrees: `deepseek/graph-001`, `deepseek/ui-001`, `deepseek/sim-001` under
  `.worktrees/`. All four worktrees and `main` are clean.

## Candidates

| Task | Base SHA | Candidate SHA | Superseded reviewed SHA | Status |
|---|---|---|---|---|
| BOOT-001 | `ec2993e739ececaf4a4de0e8827442c7f7e7d5bd` | `d20fb270a683e5b8838b0b9dc57f691824cb7d18` | unchanged | Approved by Codex for the bootstrap only; not modified by this work |
| GRAPH-001 | `d20fb270a683e5b8838b0b9dc57f691824cb7d18` | `35e3a537e279b754ea4712c105491fa48021ac56` | `f1bc74605b4c2d3f75cfa67f7f82472c5777e357` | Remediated R07a, R09; awaiting re-review |
| UI-001 | `35e3a537e279b754ea4712c105491fa48021ac56` | `9a8fc23036ad5dac06299bd4b03b8cf9dd828b9a` | `7ac12a0e37271dc0fc2ab979bb7926e3ada0b7b9` | Remediated R02, R04–R06, R07b; awaiting re-review |
| SIM-001 | `9a8fc23036ad5dac06299bd4b03b8cf9dd828b9a` | `2e272b4da3f1bc364d9d6e4c16ada4f622eb03ef` | `522caef0823ff07563ad200fc40c4cba1c38c443` | Remediated R01, R03, R08; awaiting re-review. **Tip of the stack, so the combined candidate is this SHA.** |

The stack was reconciled in dependency order (GRAPH → UI → SIM) with `git rebase --onto` so each rewrite
layered on the previous one. Rewritten candidates do not inherit any prior approval.

## Completed work

- **R01** busy time now includes services still in progress at the observation boundary, clipped to it,
  derived rather than accumulated; model version `sim-0.2.0`; backlog fixture corrected from 780/950 to
  950/950 and the two-server fixture to 1900/2000.
- **R03** one cutoff `min(planned window, simulated-time budget)` bounds processing and utilisation;
  ties go to the time budget; observation time is independent of the last event; `Metrics.stop` is now
  optional with `is_final()`.
- **R08** `range_inclusive` cannot overflow for any accepted range, and scenario validation rejects
  unsupported server, service-time and overflow bounds before state or allocation grows.
- **R02** bounded, collision-safe id generation; the reported `node-9007199254740992` trigger completes.
- **R04** nodes containing other nodes cannot be deleted; the refusal is explained and recorded in no
  history.
- **R05** kind changes that would break the relationship matrix are refused, using the matrix generated
  from Rust `is_allowed`.
- **R06** the inspector's kind draft is scoped to its node.
- **R07a** schema constraints derived from the same Rust constants and rule functions, with Rust tests
  asserting each; byte limit enforced at the parse boundary; no success claim for structural checks only.
- **R07b** returned to pre-review as a focused plan (Option A: a stateless `POST /graphs/validate` added
  to the existing `azmuth-hld-api` app, returning the typed `GraphError` list `azmuth-hld-domain` already
  produces; Option B: a generated WebAssembly validator). Not implemented.
- **R09** `pnpm contracts:check` runs in CI and a test proves the gate exits non-zero on a tampered
  declaration.
- Review follow-ups: scope-gate and `milestone_file` reconciliation, construction bounds, the benchmark
  parameter cap, and accurate wording for the contract round-trip evidence.

## Checks (executed at the combined candidate `2e272b4d`)

Passed: `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets -- -D warnings` (no
warnings); `cargo test --workspace` — **63 tests** (2 API, 18 domain, 43 simulation); purity audit over
`crates/simulation` (no clock, float, fs, net, env or rng-crate use); `pnpm typecheck`; `pnpm lint`
(0 problems); `pnpm test` — **85 tests** (9 contracts, 2 UI primitives, 74 web); `pnpm contracts:check`;
`pnpm build`; `pnpm e2e` — **7 Chromium journeys**; `python3 scripts/check_repo.py`. No servers left
running.

Not run: remote CI (no configured remote), branch protection, release-mode Rust tests, a combined
integration merge, cross-browser testing, accessibility audit, benchmark re-run, clean-machine installs.

## Known issues and blockers

- **No re-review verdict exists.** Integration into `main` and any DONE claim remain blocked. BOOT-001's
  bootstrap approval is the only approval in force and covers unmodified code.
- R07b is a scope and architecture change; it needs its own packet and pre-code review before any
  transport surface is built.
- Deriving a simulation model from a System Graph is still a declared non-goal and was not invented.
- A memory budget remains a declared non-claim; the new bounds are construction guards for accepted
  inputs, not measured safeguards.
- Resuming reviews must use the current `main` review and state; the candidate worktrees carry older
  coordination snapshots.

## Exact next action

Codex reviews the combined candidate `2e272b4d` (and the per-task candidates) using
`docs/10-project/reviews/2026-09-20-codex-rereview-request.md`. If APPROVED, the designated integrator
merges the stack in dependency order, runs combined checks on the merged result, and reconciles state to
DONE. If CHANGES_REQUESTED, address findings in the owning branch and request re-review again. The R07b
plan needs separate pre-code review before implementation.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml` and this handoff first.
