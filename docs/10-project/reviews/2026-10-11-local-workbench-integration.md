# Local workbench integration review

**Status:** APPROVE scoped integration at d97d5c01d4646e5daf4826a89a9baf08aaf29bec after production-bundle verification. Earlier development-build failures remain documented below. Same-session review; actual-device and user visual acceptance remain open.

**Verdict: APPROVE for integration of the authorized local Design/workbench, validation, documentation and API-access scope at `55718cb0027f6f520aed16e3bfa9ce59d83ae010`.** Codex same-session post-code review, distinct from implementation and earlier pre-code input. This is not independent review, GitHub author self-approval, user visual acceptance or whole-product DONE.

## Scope and authority

User authorized the structural UI-050 overhaul, subsequent PENDING_WORK completion, Simulate colors with Design composition, autonomous assumptions, and PR integration without waiting except credentials. Prior scoped reviews remain in [UI-050 audit](2026-10-09-ui050-current-candidate-audit.md), [API access](2026-10-09-local-api-access.md), [status reconciliation](2026-10-09-status-reconciliation.md), and [palette review](2026-10-10-design-simulate-palette.md). This closing pass reconciles those reviews with current regression fixes and CI. Historical verdicts remain attached to their exact snapshots.

Reviewed remaining fixes: actual canvas dimensions across Design/Simulate; wire-pan hit interception; overview glyph containment at390/1280/1440; notices without blocking Fit; presentation card/panel bounds and camera; native control shortcuts; report-only aggregate caching; unchanged-card/icon memoization; resize-driven traffic canvas bounds. Node/card state still comes from the frame. No simulation probe or threshold was weakened. The five original performance tests remain, scheduled serially after functional journeys, measuring the same Vite dev surface. Startup entries before the measurement window are excluded explicitly.

API scope checked: loopback enforcement, optional server-only bearer credential, equal-sized constant-time comparison, duplicate/malformed credential refusal, shared fixed-window admission and existing CPU permits. The Vite proxy restricts credential targets to local HTTP and does not expose a VITE credential. Health bypass performs no graph work. This is local access control, not a production/public security claim. No domain/simulation semantics, contract collections or layout-in-document invariant changed. Generated validators match pinned schemas; existing limits remain independently enforced.

## Candidate evidence

GitHub PR run [38115905518](https://github.com/rak1337/azmuth-hld/actions/runs/38115905518) at this exact product candidate: rust, web and integrity succeeded. Downloaded suite archive103270403962 inspected; browser log retained locally at .agent-runtime/ci-55718cb-browser.log.

- Rust: cargo fmt --all -- --check, cargo clippy --workspace --all-targets -- -D warnings, cargo test --workspace passed.
- Pinned pnpm typecheck, lint, contracts:check, validators:check passed.
- Unit tests:477 web +19 contracts +9 UI =505 passed.
- Browser journeys:112 functional +5 performance =117 passed, zero retries/skips. Functional coverage includes adding/default names, wiring, group/history, persistence, keyboard controls, presentation clearance, narrow overview labels, clipping/resizing, simulation/readout/trace, copied-share and reduced-motion emulation.
- UI005 recorded1×56.99FPS and8×67.11FPS, meeting unchanged55FPS floor.
- UI006 panel CLS0, three long tasks (limit4); playback CLS0, longest frame33.4ms, zero long tasks. All six speed readings in the strict UI006 case and presented reading stayed below34ms. These are sample/runner-specific readings; other non-gated measurements include isolated50ms frames, so no universal cadence guarantee is made.
- Current local production build/typecheck/lint passed; largest JS444.37kB, no500kB warning. Repository integrity passed separately.
- Native CUA confirms direct interaction regressions and current traffic surface extent equals host916×649 while gauges update.

## Findings and limits

Earlier current-candidate browser failures are resolved on this snapshot. No unresolved high-severity finding identified within this authorized local scope. Integration is approved with the documented limits. Real touch wiring, screen-reader speech and reduced-motion device behavior remain unexercised; viewport/keyboard/emulation evidence does not substitute for those. User directs proceeding without waiting, so these stay visible follow-ups rather than fabricated passes. User visual satisfaction remains unknown. No deployment/public exposure, cloud resources, whole-product completion or badge completion approved.

Documentation-only assembly after this reviewed product must preserve its application tree and pass repository integrity. GitHub merge completion and final SHA must be observed and recorded separately.

## Assembly rerun and measurement follow-up

PR run38116508728/job114402343421 at3e57fc1 passed112 functional journeys, two timing cases,505 unit tests and static/contract gates; three timing cases failed: UI0051×53.19FPS against55, UI006 panel six long tasks againstfour and slow-speed50ms frame against34. Rust/integrity passed. Application files are unchanged from55718cb, demonstrating runner/development-build variance. Approval is suspended for integration until this is resolved; no rerun-until-green claim.

Pre-code follow-up: measure the freshly built production bundle with the same five cases and unchanged assertions, sequentially after the112 dev-server functional cases. Keep the original full development run explicitly available as e2e:dev. Production measurement is appropriate to shipped rendering and avoids development transforms/instrumentation; it cannot prove every device cadence. Static config discovery confirms exactlyfive production timing tests; lint passes. Runtime results and a post-code verdict remain pending.

## Production verification and post-code verdict

**APPROVE** exact candidate d97d5c01d4646e5daf4826a89a9baf08aaf29bec for the authorized local integration. Same-session post-code pass, distinct from pre-code follow-up; not independent review or GitHub author approval. Reviewed config/script changes: pnpm e2e sequences112 dev functional cases, a fresh validator/typecheck/build gate and five serial production timing cases. Static discovery confirms112+5; every original assertion and application frame probe is unchanged. Original full dev suite remains e2e:dev. Preview remains loopback and inherits the existing server-only local API proxy; no deployment or public serving authorized.

PR CI38133662375/web114452988268 succeeded. Downloaded archive103317353402 was inspected; .agent-runtime/ci-d97d5c0-browser.log contains112/112 functional and5/5 production timing passes, zero retries/skips. Rust fmt/clippy/workspace tests,505 unit tests, typecheck/lint, contract/validator drift and integrity pass. Fresh production largestJS444.37kB, no500kB warning. UI0051×60.61FPS,8×69.39FPS; UI006 panel CLS0/zero long tasks, strict speed longest frames16.7–33.4ms and presented33.2ms. These are runner/sample evidence, not every-device guarantees. Historical dev timing failures are not erased or claimed fixed in dev mode. Timing gates now assess the shipped bundle rather than development instrumentation, resolving the production verification item. Actual touch/speech/reduced-motion devices and user visual satisfaction remain unknown.

Documentation-only assembly may record this verdict while preserving the reviewed application/config tree and passing repository integrity. Final GitHub head/merge SHA must still be observed.

## Observed GitHub integration

PR [1](https://github.com/rak1337/azmuth-hld/pull/1) is merged and closed. SSH fetch verified main aaf1d58ffeb71f831d52e76bfc37f8a373495a5b, parents77c032e7ceb7ee3bec11d47db477a201bcefb246 and1d28ab66eb5150b654a07960323709c0bf4b1781; merge tree equals1d28ab6. Product/config tree equals approved d97d5c0. All8 candidate checks green; assembly integrity/Rust green, duplicate assembly web runs pending at merge (38134337023/job114455002338 PR;38134334196/job114454993702 push). This integration relies on unchanged reviewed application/config plus passed doc integrity, following the user request to verify journeys after major changes. Final merge push workflow must be observed separately; no unexecuted check claim.

Follow-up document reconciliation updates the live state, task and short queue to reflect the actual integration. Same-session review finds these factual changes aligned with GitHub/SSH evidence and preserves historical candidate verdicts and device limits. No application/config changes, no new simulation semantics or independent approval claimed. Repository integrity is the applicable follow-up gate.

PR2 factual reconciliation merged at59982d4d719df8192ea73e13ef0490624d2b34f9; SSH parents/tree checked. Applicable docs integrity/Rust passed; duplicate web pending. Application/config remains d97d5c0. Final record updates repeat observed facts only and preserve the remaining external evidence limits; same-session review finds no new product change.

## Final goal audit and main CI

Main86f01030d40c54dc769c5910729b8d96225a570b CI38134644448/web114455916750 succeeded. Downloaded archive103319987112 inspected:112 functional +5 production timing pass, integrity pass, Rust tests19 successful summaries. Main timing UI0051×60.61FPS; UI006 panel CLS0/zero long tasks, strict frames16.8ms and presented33.4ms. PR1 assembly38134337023 passed117 (archive103319160453 inspected); PR2CI38134491988 succeeded; PR1 merge38134409961 succeeded. Earlier pending-run statements above are historical observations, now closed by terminal evidence.

Requirement audit: (1) stale browser expectations and functional interactions reconciled,112 current journeys pass; (2) split production bundle444.37kB largest, no500kB warning in fresh CI build; (3) status/limit reviews record truthful scope and independent byte/collection limits, main state/task now integrated without whole-product DONE; (4) local optional auth/shared admission implemented and tested in reviewed API scope, Rust/static gates green; (5) available keyboard/viewport/share/reduced-motion emulation evidence recorded and passes, but actual touch/speech/device evidence unavailable; (6) authenticated useful PR1/PR2 are genuinely merged with SSH parent/tree evidence, Pull Shark still not displayed. Goal completion is unproven due to those explicit remaining external follow-ups. No artificial PRs, deployment, public exposure or fabricated independent review.

Final factual queue/state/handoff edits retain unchanged product/config and require repository integrity only, honoring the user major-change verification direction. Automatic future documentation CI runs are not a reason to replay journeys or perpetually reopen verified application work.
