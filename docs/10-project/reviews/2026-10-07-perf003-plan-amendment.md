# PERF-003 ESM plan amendment

**Status:** APPROVED.

Codex desktop,2026-10-07, distinct review pass in implementing session, not independent. Basea23346d and [original plan](../tasks/PERF-003.md) unchanged except generated format: initial CommonJS prototype passes production/unit/type checks but Vite development browser import fails. Aborted broad run is failed evidence, not coverage.

Reviewed amendment: emit AJV standalone ESM, adapt only the exact pinned ucs2length CommonJS helper expression to a static ESM import with explicit exported default member, and refuse any other generated require expression. Generated .d.ts supplies default ValidateFunction type. Both Vite dev browser and production plus parity/tests must pass before exact review. Keep deterministic drift, options, canonical schemas, errors and acceptance gates unchanged. No new dependencies/config semantics. APPROVED; implementer read and accepts constraints.
