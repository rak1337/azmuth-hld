## Evidence

**Candidate:** `b988e5e46683fcbd0545777b548bb33b68f69a2f` on `deepseek/ui-002`, base `3159597631ca1948b4fd4ad989dba38eaa9a4cfd`.
**Environment:** macOS on Apple silicon, 10 cores, 16 GiB. Node 26.8.2, pnpm 12.5.1, rustc 1.94.0,
Chromium 153.0.8010.12 via Playwright 1.63.0. Captures at 1440x900.

### Gates (executed)

```
########## pnpm typecheck
packages/contracts typecheck: Done
packages/ui typecheck: Done
apps/web typecheck: Done
########## pnpm lint
packages/contracts lint: Done
packages/ui lint: Done
apps/web lint: Done
########## pnpm test
packages/contracts test:  Test Files  2 passed (2)
packages/contracts test:       Tests  9 passed (9)
packages/ui test:  Test Files  1 passed (1)
packages/ui test:       Tests  4 passed (4)
apps/web test:  Test Files  10 passed (10)
apps/web test:       Tests  102 passed (102)
########## pnpm contracts:check
$ node scripts/check.mjs
Generated contract types match the committed JSON Schemas.
########## pnpm build
dist/assets/index-kHuaUecG.css   51.61 kB │ gzip:   9.34 kB
dist/assets/index-B3EW_N0f.js   596.32 kB │ gzip: 183.17 kB
✓ built in 136ms
########## pnpm e2e
Error: http://127.0.0.1:8080/health is already used, make sure that nothing is running on the port/url or set reuseExistingServer:true in config.webServer.

[ELIFECYCLE] Command failed with exit code 1.
########## task config e2e + captures
  ✓  15 [chromium] › tests/e2e/workbench.spec.ts:112:1 › keeps the canvas dominant, the theme dark by default and developer prose off the surface (670ms)

  15 passed (9.0s)
```

Rust, in the same clone (77 tests, no failures):

```
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 9 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 13 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 21 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 22 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

`pnpm e2e` (the project's own Playwright config) could not start: it uses `reuseExistingServer: false`
on 5173/8080, and both ports are held by another process (`azmuth-hl` PID 40426, node PID 40437) that
this task must not disturb. The same 15 journeys pass under `playwright.ui002.config.ts`, which starts
the workbench on 5193 and an API instance on 5194 — that is the run the screenshots come from.

### The example, checked by the authoritative validator

The browser posts the built-in example to `POST /graphs/validate`; the response was recorded verbatim:

```json
{"report_version":"0.1.0","contract_version_seen":"0.1.0","outcome":"valid","errors":[]}
```

The surface applies the document only when the outcome is `valid`. When the validator is unreachable it
applies nothing, states that semantic rules were not checked, and requires an explicit "Apply
unverified" — asserted both in unit tests and in the browser.

### Screenshots (outside version control)

All at 1440x900, in `/Users/5thdimension/Documents/ChatGPT/VisuLog/ui-002-shots/`.

| File | What it shows |
|---|---|
| `dark-empty.png` | Fresh load, zero components. The canvas is mounted with a "Start a system" card inside it, the palette offers all seven kinds, the tree and inspector state that they are empty, and the transport bar says why it is inert. |
| `light-empty.png` | The same surface in the light theme. |
| `light-empty-reduced-motion.png` | The same surface with `prefers-reduced-motion: reduce`. Complete: canvas, empty state, palette and transport all present, nothing available only while motion runs. |
| `dark-example.png` | The eight-component example laid out in layers at roughly 1x, relationship names on every edge, "Checked by the validator" in the status bar. |
| `light-example.png` | The same in light. |
| `dark-authored.png` | A five-component graph built from the palette and connected by dragging from a source handle. |
| `dark-reloaded.png` | The same document after save, a page reload, and a validated load back from browser storage. |
| `light-reloaded.png` | The same in light. |

Visually inspected during this task: `dark-empty.png`, `dark-example.png`, `light-example.png`,
`dark-authored.png` and `light-empty-reduced-motion.png`. The other three are produced by journeys whose
assertions passed; they were not separately inspected, and nothing in this evidence depends on them.

Two further findings from that inspection, neither blocking:

| Severity | Location | Before | After | Why |
|---|---|---|---|---|
| LOW | `packages/ui/src/primitives.css` (`.ui-input`) | In the inspector the behaviour inputs read as plain text because the field border is `--color-border` | not changed; recorded as work to do | A form control should look like one at a glance |
| LOW | `apps/web/src/components/SystemTree.tsx` | A long relationship row truncates ("Service 1 reads from Databa…") | not changed; the canvas label and the inspector show it in full | The list is a navigation aid, not the only rendering |

### Design-standard verification

Verdict: **Approve**. No `HIGH` finding is open; the `MEDIUM` and `LOW` rows above record what was fixed and what remains.

| Severity | Location | Before | After | Why |
|---|---|---|---|---|
| HIGH | `apps/web/src/graph/reducer.ts` (`document/load`) | A loaded document was laid out on the six-column index grid, so the example rendered at about 0.5x with every label unreadable | A loaded document is laid out in layers; the example renders at roughly 1x | A visualizing tool whose labels cannot be read is not doing its job |
| MEDIUM | `apps/web/src/components/SystemTree.tsx`, `styles.css` | Names truncated to "Applic…", "Sessi…" because the kind and its badge shared the row | Two-line rows; kind and badge sit under the name | A truncated name makes the user hover to identify their own system |
| MEDIUM | `packages/ui/src/primitives.css` (`.ui-toast-viewport`) | Toasts covered the transport bar and the status row | Viewport sits above both rows | A notice must not hide the controls it reports on |
| MEDIUM | `apps/web/src/styles.css` (`.canvas-host`) | The dot grid used `--color-border` and read as a flat void | `--color-border-strong` at 24px | The canvas must read as a workspace, not as empty space |
| MEDIUM | `apps/web/src/styles.css` (`.graph-node`) | "Primary database" and "Edge load balancer" clipped at 156px | Card widened to 176px | A clipped label on the primary object |
| LOW | `apps/web/src/styles.css` (`.palette__item`) | "Load balancer" wrapped and made one cell taller, so the grid looked ragged | Icon above label in fixed 46px cells | A ragged grid reads as unfinished |
| LOW | `apps/web/src/graph/model.ts` (`NODE_KIND_CAPTIONS`) | "LOAD BALANCER" wrapped and made one card taller than its neighbours | Shorter canvas caption, so the caption and its badge share a line | Inconsistent card heights |
| LOW | `packages/ui/src/icons.tsx` | The play glyph was geometrically centred | Translated 2px right | Optical over geometric alignment |

**Not verified:** motion was not replayed at 10% speed in a browser Animations panel. This harness has no
DevTools panel to replay in, and claiming it would be a claim I did not make. What was verified instead:
every duration, easing and scale was read from the code, `design-tokens.test.ts` asserts
`--ease-standard: cubic-bezier(0.2, 0, 0, 1)` and `--press-scale: 0.96` in `tokens.css`, and the same
test fails the build if any file uses the blanket transition shorthand. All transitions name their
properties.

**Not applicable:** a frame-rate reading for playback speeds. UI-002 has no playback; the run trace
arrives with SIM-002 and the animation with UI-003.

### Acceptance criteria

| # | Criterion | Result |
|---|---|---|
| 1 | Canvas mounted at zero nodes, palette and one-click example on a fresh load | **met** — unit test and browser regression both assert `.react-flow` present with empty storage |
| 2 | Two nodes connected by pointer, document accepted by the validator | **met** — the pointer journey connects and saves; the validator's `valid` report is above |
| 3 | The same connection without a pointer | **met** — tree selection plus the inspector's "Relationship to"/"As" controls, keyboard only |
| 4 | Every mutation undoable, every refusal explained | **met** — delete-then-undo journey restores 8 components and 10 relationships; refusals render as toasts and inline |
| 5 | A forbidden relationship refused, naming source kind, relationship, target kind | **met** — asserted on the reducer's message in unit tests, and rendered in the browser for the duplicate case |
| 6 | No raw colour outside the token file, enforced by a failing check | **met** — `apps/web/src/design-tokens.test.ts` scans `apps/web/src` and `packages/ui/src` |
| 7 | No developer prose on a product surface | **met** — asserted against rendered text for `JSON Schema`, `spike`, `no HTTP route` and coordinate narration; the drawer is unmounted while closed |
| 8 | Canvas at least 60% of viewport width and height at 1440x900 | **met** — measured in the journey, which pins 1440x900 so the result is config-independent |
| 9 | Dark default, no flash, theme switch snaps | **met** — dark asserted on load; an inline pre-paint script applies a stored theme; the switch suppresses transitions, forces a reflow and restores on the next frame |
| 10 | Design-standard verification table, no open `HIGH` | **met** — table above |
| 11 | Motion replayed at 10% speed | **not verified** — no Animations panel available; see above |
| 12 | Reduced-motion pass recorded | **met** — emulateMedia({{reducedMotion: "reduce"}}) journey plus a capture |
| 13 | Journeys: author five, connect, tidy, save, reload, example, keyboard connect, theme, captures | **met** — `tests/e2e/workbench.spec.ts`, captures in dark and light |
| 14 | `pnpm test`, `pnpm build`, `pnpm contracts:check`, the Rust suite and `scripts/check_repo.py` | **partly** — typecheck, lint, 115 tests, contract drift and build pass; `cargo test --workspace` passes 77; 15 browser journeys pass under the task config. `pnpm e2e` under the project config cannot start its servers (ports held). `scripts/check_repo.py` does not exist on this branch and was not run here |
