# PERF-003 — maintained standalone validation candidate

**Status:** INTEGRATED, scoped acceptance complete; no whole-product DONE claim. R0/M0.5/P3.

Follow [PERF-002](PERF-002.md) evidence under existing local workbench/performance authorization. Prepare generated standalone graph/report validators from pinned canonical schemas/options with deterministic generation/drift checks, generated title and type-safe declarations, exact error formatter parity, synchronous persistence and unchanged Rust authority. Expand malformed/oversized/unknown-field/version/report-guard tests, then frontend/contracts/Rust gates and broad browser journeys for this validation-boundary change. Re-measure production bytes/load without suppressing warning; quantify raw-size tradeoff. No dependency upgrade, schema change or deployment. Plan, reserved paths, exact approval and evidence are recorded below.

## Plan v1

Base a23346d. Codex desktop owner/integrator; worktree `/Users/5thdimension/.codex/worktrees/perf-003-validators/azmuth-hld`, branch codex/perf-003-validators. Distinct same-session Codex plan/post-code review, not independent. User continuation authorizes local workbench performance change. ADR-0007/0008 contract generation and Rust semantic authority remain intact.

Reserved paths: scripts/generate_web_validators.mjs; apps/web/src/graph/generated/*; graph persistence.ts/validation.ts, schema-errors.ts and validator parity tests; root/web scripts, CI drift step and ESLint generated ignore; engineering developer instructions and task/evidence/review/handoff indexes. Generator creates CommonJS standalone validators with pinned current options/no-op graph formats, type-only declarations and schema-title metadata, reproducible --check mode. Only generated validator code bypasses ESLint. Build verifies drift before compiling; CI verifies drift. No contract/dependency/configuration-limit changes.

Acceptance: runtime-vs-generated verdict and complete errors + formatter parity across fixtures and malformed/extra/oversized/version/numeric/Unicode mutations; existing persistence and remote guard tests unchanged; deterministic artifacts drift passes and deliberately modified artifact fails; typecheck/lint/unit/build/contracts/Rust/repository checks and broad Playwright journeys. Production source-map build and PERF-001 loopback harness confirm gzip gain and report raw-size tradeoff. Maintain synchronous exports and untouched semantic rules. No visual/motion/design changes: design table not applicable; full journey coverage does not assert screen-reader/RTL/10% motion parity.

Risk: generated CommonJS must work in Vite/Vitest, errors retain shared mutable function state just as existing AJV, title/types must stay generated, checked artifacts may be large; measured raw growth accepted only with measured gzip/startup benefits and exact review. No warning suppression.

Approved [ESM amendment](../reviews/2026-10-07-perf003-plan-amendment.md): use generated .js/.d.ts and statically imported pinned ucs2length helper, refusing unmapped require expressions. CommonJS first browser attempt aborted due Vite dev import failure; not verified.

## Candidate evidence

Generated ESM standalone validators replace only eager graph/report compilation. Exact pinned ucs2length helper import handles Vite CommonJS default-object and Vitest default-function interop; no schema or validation semantics changed. Generator refuses unmapped require expressions. Five generated artifacts include runtime validators, typed declarations and graph title. pnpm validators:gen regenerates deterministically; --check, web build and CI protect stale output.

Passed on current candidate: pnpm typecheck; pnpm lint; pnpm exec eslint scripts/generate_web_validators.mjs; node --check generator; pnpm test (web463/contracts19/ui9); pnpm build; pnpm contracts:check; pnpm validators:check; identical SHA-256 artifacts after repeat generation; deliberate stale metadata rejected by generator and actual web build before compile; cargo fmt --all -- --check, cargo clippy --workspace --all-targets -- -D warnings, cargo test --workspace. Compatibility suite101 cases includes all fixtures, malformed/extra/missing/version/numeric/Unicode and collection-limit inputs plus report variants and full errors/formatter parity. Existing persistence limit/non-overwrite and report guard tests retained.

Initial CommonJS browser attempt failed Vite default-export import and was aborted. First ESM parity run failed Vitest helper interop; both resolved in final ESM adapter. Earlier lint attempts aborted because workspace-relative ignore did not match generated code; final **/src/graph/generated/*.js ignore verified through ESLint API and complete lint passed. These failures are not passing coverage.

Production measurement: pnpm --filter @azmuth-hld/web exec vite build --sourcemap, owned preview5198/API8096, node scripts/measure_web_load.mjs http://127.0.0.1:5198. [Raw evidence](PERF-003-load.json). JS1,187,802bytes, actual Node/browser gzip237,401bytes, versus PERF-002 unchanged baseline974,337/260,209: raw +213,465bytes21.91%, gzip −22,808bytes8.77%. Source-map original AJV source now808bytes of helper, not compiler (not minified attribution). Standard pnpm build1,187.75kB/Vitegzip239.19kB; warning remains. Exact comparison uses identical sourcemap flags and actual encoded sizes, not Vite estimates.

Local Chromium1440×900,three contexts,no throttling: empty cold median91.76ms(range70.94–161.86),warm25.00ms(23.85–34.14); template cold104.11ms,warm75.78ms. Measured while final browser suite active; prior baseline123.02/67.37ms had different contention/order. These are local observations, not controlled speedup, LCP, remote/mobile or statistical significance claims. Deterministic transfer savings and removal of eager compiler support adoption; larger raw parse payload is explicit tradeoff. No user tab/storage touched.

Design verification: no rendered layout/theme/motion changed, table not applicable. Full journeys cover shared interactions; screen-reader/RTL/forced-colors/200%/10% Animations-panel coverage remains not verified. No deployment/new dependencies/domain/schema changes. Broad browser result and exact post-review recorded separately before integration.

Final108/108 Chromium(3.5m) passed. [Exact post-code approval](../reviews/2026-10-07-perf003-post-code.md) at8d7399b7dbdea31d59a9dde6f327ab84a09438b3. No whole-product DONE claim.

[Integrated verification](../handoffs/2026-10-07-perf003-main-verification.md) confirms unchanged approved inputs and main checks.
