# Current-main audit of R01–R09

**Status:** scoped audit; no whole-stack post-code verdict.

Reviewer: Codex desktop, 2026-09-23. Audited main at `9fa547245e6177bd5031d4ae3448f74f3a5936e6` after UI-008 integration. This checks whether the historical triggers still appear in current code. It does not retroactively approve the superseded 2026-09-20 candidates or certify every intervening feature.

| Finding | Current evidence | Disposition |
|---|---|---|
| R01 unfinished busy time | `crates/simulation/tests/analytics.rs` covers unfinished, repeated-read, cancellation and multi-server boundaries; current Rust suite passes. | Trigger remediated; broader model review remains open. |
| R02 unsafe ID loop | `apps/web/src/graph/reducer.review.test.ts` covers safe-integer boundary, long suffixes and collisions; current UI suite passes. | Trigger remediated. |
| R03 cutoff precedence | `crates/simulation/tests/analytics.rs` covers earlier time budget, ties and between-event cutoff; current Rust suite passes. | Trigger remediated. |
| R04 deletion leaves children dangling | Reducer refuses deletion of a parent and regression covers `MissingParent`; current UI suite passes. | Trigger remediated. |
| R05 kind change invalidates edges | Reducer checks the generated relationship matrix; incoming/outgoing regressions pass. | Trigger remediated. |
| R06 draft leaks between nodes | Inspector scopes draft to selected node; prior browser regression is recorded, but not rerun on this main SHA. | Code path remediated; main browser check outstanding. |
| R07 schema success presented as semantic validity | `POST /graphs/validate` and the App's import/save path call Rust. A validator failure refuses save. The unreachable import path offers an explicit **Apply unverified** action and labels the document as unverified. | Original silent-success trigger remediated. Explicit override remains a product choice requiring separate UX review; transport security and declared byte/count mismatch remain open. |
| R08 full-range jitter panic | Scenario validation rejects unsupported full-range jitter and RNG has boundary tests; current Rust suite passes. | Trigger remediated. |
| R09 missing drift gate | `.github/workflows/ci.yml` runs `pnpm contracts:check`; local drift gate passes. Remote CI not run. | Local/CI configuration remediated; remote execution unverified. |

Current-main checks: `python3 scripts/check_repo.py`, `pnpm -r typecheck`, `pnpm -r lint`, `pnpm -r test` (379 tests), `pnpm contracts:check`, `pnpm build`, `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace` all passed. Build retains a large-chunk warning. Main browser journeys were not rerun; the reviewed UI-008 candidate had 11 targeted Chromium journeys pass at its recorded SHA. No deployment or external access was exercised.

Next review should focus on the current combined application, particularly the unverified-import choice, API exposure limits, declared collection maxima versus byte cap, and browser accessibility. This record does not mark any task DONE.
