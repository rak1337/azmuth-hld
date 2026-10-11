# PERF-002 — evaluate precompiled validators

**Status:** EVALUATION COMPLETE, scoped exact-candidate approval; no product adoption. R0/M0.5/P3. Next Codex desktop owner/integrator under local performance queue. Base: inspect current main on resumption; branch/worktree/plan digest assigned before implementation. [PERF-001 evidence](PERF-001.md).

Goal local prototype replacing eager AJV compilation with generated standalone validators from pinned schemas/options; quantify bundle and startup delta. Keep prototype isolated until exact review. Preserve synchronous persistence, error/refusal behavior, report validation, version/limits and Rust-authoritative semantics. No dependency upgrades, schema edits, validation bypass, warning-threshold change or deployment. Relevant domain/render separation and contract invariants apply.

Acceptance proposal: generated-vs-current validator fixture/error parity, malformed/oversized/unknown fields and report guard failures, reproducible generation/drift check, production byte/timing comparison with PERF-001 harness; existing frontend/contracts checks and broad journeys if prototype adopted. Determine whether savings justify adoption; do not promise a reduction. Paths/risks reserved at approved plan. No pre/post approval or candidate yet; not authorized to integrate without normal review gates. Next action inspect standalone runtime helper/error formatter requirements, prepare bounded implementation plan and pre-review.

## Bounded evaluation plan v1

Base 2e86fd0; Codex desktop implementing and reviewing in distinct same-session passes, not independent review. Worktree `/Users/5thdimension/.codex/worktrees/perf-002-validators/azmuth-hld`, branch `codex/perf-002-validators`. Local user continuation authorizes performance investigation. ADR-0007/0008 preserve generated contract and Rust validation authority.

Reserve scripts/evaluate_standalone_validators.mjs and PERF-002 task/results/review/handoff indexes. The helper creates standalone validators with exactly current pinned AJV options, checks boolean and error-object parity over committed graph fixtures plus malformed inputs and report samples, and reports generated size. An isolated disposable prototype may swap the two browser compilation sites to generated validators for a production bundle comparison; restore all application edits afterward. This pass does not adopt product changes. Keep original formatting, schema title, limits and synchronous API in the prototype. No live user storage/tab access.

Acceptance: reproducible generation and parity evaluation, production bundle raw/gzip comparison, explicit decision and limitations. Timing/journeys are not required if byte evidence rejects the prototype before adoption. Any adoption needs a subsequent bounded plan including maintained generated artifacts/drift checks and frontend/contracts/full browser gates. Risks: generated code may exceed compiler size; runtime helpers may emit CommonJS; limited fixture coverage cannot prove equivalence for every input.

## Evaluation outcome — 2026-10-07

49 sample verdict/error-object comparisons passed (29 graph,20 report), pinned AJV8.20.0. Graph standalone source643,665bytes/gzip55,858; report28,659/gzip4,149. Graph requires only AJV ucs2length helper; CommonJS output consumed successfully by Vite. Structural acceptance of some invalid fixtures is expected: semantic rules remain Rust-owned. This is sample parity, not exhaustive equivalence or report guard acceptance.

Same sourcemap production flags: baseline raw974,337bytes / Node gzip260,209; prototype raw1,187,786 / gzip237,999: +213,449raw (21.91%), −22,210gzip (8.54%). Warning remains. Original formatter copied from pinned AJV errorsText for separator semicolon; schema title fixed in disposable patch only. Neither is adopted.

Three isolated contexts each, local Chromium1440×900, no throttling, prototype measured before restored baseline. Empty ready medians cold68.19 vs123.02ms, warm25.34 vs67.37ms; cold prototype range67.15–122.78 overlaps baseline119.92–126.01. Template medians cold108.47 vs112.83ms,warm74.33 vs82.05ms. Tiny sequential sample, browser/JIT/order effects and local machine only; do not claim remote/mobile or robust statistical speedup. No page errors or HTTP failures. User tab/storage untouched.

[Parity](PERF-002-parity.json), [prototype](PERF-002-prototype-load.json), [baseline](PERF-002-baseline-load.json), [disposable patch](PERF-002-prototype.patch). Reproduce from repository root: pnpm install --offline --frozen-lockfile; node scripts/evaluate_standalone_validators.mjs; baseline pnpm --filter @azmuth-hld/web exec vite build --sourcemap; own local preview5198/API8096 as PERF-001; node scripts/measure_web_load.mjs http://127.0.0.1:5198. Then git apply docs/10-project/tasks/PERF-002-prototype.patch, rebuild/re-measure and git restore both graph modules. Prototype intentionally lacks TypeScript declarations; no typecheck/build-script adoption claim. Never apply this patch to main.

Decision: evidence supports preparing a maintained adoption candidate, but no product change integrated. Next packet must generate schema title/types and deterministic artifacts with drift checks, preserve formatter/limits/report refusal guards, expand parity to mutation/oversized/version cases, run frontend/contracts/Rust and broad108 journeys, and get exact post-code review. Evaluation helper checks only schema verdict/error parity; browser sample is empty→template, not full persistence/refusal QA.

[Pre-code](../reviews/2026-10-06-perf002-pre-code.md), [post-code](../reviews/2026-10-07-perf002-post-code.md). Next [PERF-003](PERF-003.md); no whole-product DONE claim.
