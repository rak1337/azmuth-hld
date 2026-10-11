# PERF-001 integrated verification

**Status:** current handoff supplement,2026-10-06. Codex desktop integrator.

[Complete measurement handoff](2026-10-06-perf001-integration.md) records authorization, exact helper review, results, limits and next task. Root clean main fast-forwarded to5596194 after approval of121d632. Metadata-only diff verified; helper/product inputs identical. Integrated node --check scripts/measure_web_load.mjs, pnpm exec eslint scripts/measure_web_load.mjs and python3 scripts/check_repo.py passed. Measurement data retained without redundant same-input browser rerun. No application/source/config/dependency changes; last full108/108 remains UI-031 evidence.

Correct preview reproduction command: AZMUTH_HLD_API_PROXY_TARGET=http://127.0.0.1:8096 pnpm --filter @azmuth-hld/web exec vite preview --port 5198. Build first with pnpm --filter @azmuth-hld/web exec vite build --sourcemap; run node scripts/measure_web_load.mjs http://127.0.0.1:5198 from repository root. This supersedes the joined port token in the prior handoff. Task production preview5198/session9404 stopped. Root user preview5196/API8096 preserved; no user tab/storage touched. No dirty changes/reservations/blocker. Next owner follows planned PERF-002 and prepares pre-code review before prototype/adoption; no deployment, contract or dependency changes implied.
