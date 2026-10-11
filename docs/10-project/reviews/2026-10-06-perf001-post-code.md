# PERF-001 exact-code review

**Status:** APPROVED scoped measurement helper `121d63227eb390f1a27c859fe420bda16c2d62d1`. Codex desktop,2026-10-06 distinct same-session pass, not independent. Base8d4118e; clean candidate inspected. Product/build/contracts untouched; helper and approved records only. PERF001-P01 resolved. No blocking finding.

Three isolated contexts, cold navigation/warm reload, storage cleared before warm reload, production template validation/first card visible. Page-error andHTTP>=400 assertions passed. Resource Timing includes HTML navigation plus JS/CSS; it is browser-reported transferSize, not packet-level network capture. Pending response-header promises awaited after networkidle. Browser closes in finally. Loopback-only URL validated before launch. Source map source-content lengths labelled original/unminified; no inferred minified weight. Final12 observations and raw evidence persisted in [results](../tasks/PERF-001-results.json).

| Entry | Cache | Median ready ms | Range ms (n=3) | Browser-reported transferred bytes |
|---|---|---|---|---|
| empty | cold | 124.9 | 122.2–129.5 | 280,558 |
| empty | warm | 70.5 | 68.9–79.0 | 900 |
| template | cold | 105.1 | 102.3–112.4 | 388 |
| template | warm | 75.2 | 74.7–79.1 | 388 |

Local arm64 Mac16,10,1440×900 Chromium; no CPU/network throttle, three samples only, not LCP or remote-user benchmark. Empty readiness=template button visible; template readiness=first card visible. Cold contexts isolate cache/storage, browser process/JIT remains warm between trials. HTML901bytes identity; JS974,337bytes decoded/260,209gzip; CSS117,998decoded/18,548gzip. Cold total280,558 includes Resource Timing header accounting; warm900 is revalidation accounting, not zero requests. Template adds388bytes for /api/graphs/validate and no additional JS. Vite sourcemap build estimates262.63kB gzip, different from observed gzip level; source-map URL comment adds~44bytes versus regular974.29kB bundle. Browser did not fetch3.61MB source map.

Original source-content groups: workspace1,093,268bytes, ReactDOM635,226, ReactFlow233,341 +system154,627, AJV228,349. These are attribution clues only. Inspecting persistence.ts and validation.ts confirms two eager AJV compile calls. Installed pinned AJV standalone generator exists. Recommend PERF-002 local prototype of precompiled validators, compare fixture/error behavior and bundle/timing before adoption. Preserve synchronous persistence and Rust-authoritative verdict, retain necessary runtime helpers. Vendor chunking alone does not remove initial imports. No expected savings or product split claimed.

Passed: pinned vite build --sourcemap, script syntax check, scoped ESLint, full measurement execution, non-local URL refusal, repository integrity. Initial ESLint undeclared globals corrected with explicit Node imports/browser-only annotation; final passed. No broad journeys/frontend/Rust rerun for unchanged product; last108/108 UI-031aa9ac4b. No deployment. Approval covers helper/measurement only, not performance optimization or whole-product DONE.
