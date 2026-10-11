# Local workbench integration review

**Status:** integration HOLD after assembly3e57fc1 rerun reproduced timing failures. The earlier55718cb approval below records its passing sample, not a stable performance guarantee.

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
