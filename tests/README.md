# Tests

**Status:** living map of active checks.

Unit tests live beside their owning Rust and TypeScript modules. `tests/e2e/` contains Playwright browser journeys with both current and historical UI expectations, run with `pnpm e2e` and the root `playwright.config.ts`. They start the real local Rust API and Vite web server on 8080 and 5173; check those ports before running. The config uses two workers to match the API's two-job CPU admission limit. This limits test concurrency; it does not change the API's 503 behavior for concurrent real clients. UI-050 updated App unit expectations and `ui036-workspaces.spec.ts` and `ui037-design-inspector.spec.ts` for explicit configuration and the drawing toolbar. UI037 retains requested-panel bounds and unchanged-node-position assertions, adding toolbar clearance at390px. Older layout/theme suites still contain superseded light-mode, automatic-inspector and canvas-toolbar expectations; do not describe the whole browser suite as passing on the new Design. These require scoped reconciliation, while validation/simulation assertions remain applicable. Updated UI036/UI037 source has not been executed by the Playwright runner in this continuation; CUA manual evidence is recorded separately. The suites cover API connectivity, editing, template/reference graphs, validation, simulation playback, capacity, export and the current workbench layout. The superseded UI-001 system-tree journeys were fully skipped and have been removed; Git history preserves them.

`tests/benchmark/benchmark.spec.ts` is a separate, measured 500-node journey with `playwright.benchmark.config.ts`. Run it with `pnpm --filter @azmuth-hld/web benchmark`. The result is local performance evidence, not a release budget.

## Accessibility scope

The browser journeys exercise keyboard flows and visible text status in selected routes. Components can be found by name from Commands; the current canvas and command path have not received a full accessibility audit. No WCAG conformance is claimed.

## Pending-work reconciliation2026-10-09

UI009 now covers dark overlap recovery with normal and reduced motion at both1280/1440 widths, preserving drag/recovery assertions. UI010 now uses current sparse starter and Components drawer controls, dark-only layout checks, and a legacy stored-light preference regression. Playwright `--list` discovers8 cases across these2 files; this is source/discovery evidence, not browser execution. Remaining historical suites still need scoped reconciliation. No full suite green claim.

UI013/UI034 source now follows current floating tools, zoom/minimap separation, drawer templates and overview Focus.8 cases discovered; runtime execution unclaimed. Remaining stale suites stay explicitly pending.

UI004/UI005/UI005-layout/UI006/UI006-reduced-motion/UI007/UI008 now target supported dark mode;65 cases discovered, execution unclaimed. Some old toolbar/template/inspector paths still await reconciliation.

UI005/UI007/UI008/UI012/UI020/UI031/UI037 now open reference templates through the shared current drawer helper, with caller validation unchanged.46 cases discovered; runtime execution unclaimed.


Current Design entry reconciliation (2026-10-09): UI012, UI020 and UI031 use the drawing menu,
Fit/focus and explicit Configure → Present paths. Dark-only checks replace obsolete theme toggles.
The connection reader retains reachable/unreachable chain, branch expansion, keyboard dismissal,
focus restoration, geometry preservation and narrow containment assertions. Presentation retains
scroll-to-end, linked navigation, heading focus and camera restoration assertions through its current
entry point. Runner discovery finds ten tests; this is not a ten-test runtime pass. CUA directly
verified template loading, chain/branch/unreachable selection, Escape and close-button focus return,
390px reader/details containment, focus100%, and presentation linked heading focus/details scrolling.
Other historical suites remain under reconciliation; no full historical browser green claim.

UI006 empty entry and UI007 reference containment now use Components/Design Fit; simulation-only
palette checks explicitly enter Simulate.25 tests discovered across those files; no new runtime pass.

2026-10-10 command/status entry reconciliation: remaining Workspace text locators now use the
native File summary. UI004/UI005/validation command entries use current Design File → Export & more
commands or Simulate Commands through helpers/commands.ts.30 tests discovered across those three
suites; discovery is not runtime verification. Download/export runtime evidence is in the palette
handoff; validation refusal and broader historical runtime checks remain open.

Current runtime supplement2026-10-10: CUA on independent local origin5198 verified Design File
Save→inline unsaved rename→Open restores Application tier and removes changed name. Then Simulate
keyboard Home/fivePageUp reaches500ms; primary waiting4/utilisation969‰ matches historical assertions.
Added design-persistence.spec.ts preserving that current entry flow. One discovered test, direct CUA
journey executed; no full Playwright runner pass claim. User saved origin5196 was not modified.

2026-10-10 direct CUA failure journey: isolated Vite5198 against absent API8099 returned502.
Example remained unapplied at zero components; explicit Apply unverified showed eight with
unverified status; File Save refused and reported nothing written. Temporary runtime removed.
Unavailable transport is exercised; malformed-200 report browser interception remains unrun.

2026-10-10 UI005-layout status assertion now checks visible File groups rather than hidden
textContent and opens Diagnostics to read the graph identifier. Direct CUA observed body
1280x720/1440x900 without document overflow, visible groups334px with scrollWidth334px,
and Diagnostics graph-web-service-example. Four tests discovered, not a full runner pass.

2026-10-10 playback source reconciliation: nine browser specs now seek the range control
with Home/PageUp/ArrowLeft through helpers/playback.ts and assert both value and displayed
time. Removed all transport-scrubber fill calls; preserved metric, geometry, reduced-motion
and performance assertions. Prior direct CUA Home/fivePageUp500ms evidence supports the
keyboard path. Full discovery113 tests/24files; discovery is not execution or device evidence.

2026-10-10 direct CUA vocabulary journey:34kinds/16relationship buttons, vector filter1,
Training job1 and Service1 inserted with default names; no inline rename input/popup on insert.
Selected Service permits calls/reads, disables shards; choosing calls sets pressed true.
UI004 now explicitly asserts default-name insertion without rename input. Historical port
comments and nonexistent reduced-motion project description corrected to current config.


2026-10-10 direct CUA input rerun journey at33b1b21 product: loaded validated example,
Simulate Run panel initially completed1 with150ingress/969‰primary/1851events. Arrival interval
20→40ms first marked old figures stale, then completed2 with75ingress/619‰primary, delta
-350‰ and941events. Commands→Causal timeline rendered canvas and8stations/100msbuckets/
covered1000ms, complete all941eventsretained. Screenshot .agent-runtime/input-rerun-2026-10-10.png.
Temporary tab closed, no graph save or persistent user document mutation. This proves input
rerun and timeline report replacement; does not prove exact network request count or full
historical frame-rate suite. Remaining browser coverage/device/GitHub access remains open.


2026-10-10 direct CUA Design history journey: first-run Service insert shows Service1 with
no rename popup; double-click inline rename→Checkout service; Undo restores Service1 and
removes changed name; Redo restores Checkout service. Select/Delete gives zero cards and
first-run state; Undo restores one Checkout service. Added design-history.spec.ts for this
current entry path. Screenshot .agent-runtime/design-history-2026-10-10.png. Temporary tab
closed; no document saved. Runtime evidence is direct CUA, not runner-wide green.


2026-10-10 direct CUA port wiring: first-run Service1 plus drawer Database2 (global insertion
number), close drawer, click outgoing Service1 then incoming Database2 yields one rendered
edge and File2components/1relationship. No relationship or naming form opened. Undo removes
edge; Redo restores it. Screenshot .agent-runtime/direct-port-wire-2026-10-10.png. Added current
Design port/history browser assertion. Temporary tab closed; not actual touch/drag evidence,
no save/user document modification. Domain validity not inferred from rendered edge alone.


2026-10-10 native CUA pointer Design journey: Service1 drag changed layout translate
544,290→656,336; toolbarUndo restored complete original node style. Pan mode native blank
canvas drag changed viewport0,0→110,60 atscale1; node layout544,290 stayed unchanged.
Screenshot .agent-runtime/design-pointer-movement-2026-10-10.png. Added Design pointer/history
assertion. Temporary tab closed; no savedgraph mutation. This is mouse evidence, not touch.


2026-10-10 CUA capacity success/refusal:10points10complete, saturationprimary959‰ at
144000requests/hour, ceiling189completed, offered990‰, projection492‰ matched. Duration
86400000ms led runrefused, then sweeprefused bucket_count10000limit/864000observed; no
capacity result shown. Exact network request count not checked. Discovered misleading
Step hint hardcoded perhour despite selected persecond; changed to selectedunit/peringress
without semantic changes. Typecheck/lint passed; hot update reset mode/panel while preserving
graph; reopened Simulate Run sweep and verified corrected hint. Screenshot
.agent-runtime/capacity-unit-hint-2026-10-10.png. Temporary tab closed; no graph save.


2026-10-10 playback capability boundary: CUA read-only evaluate does not expose performance
or window.__dshUi003FrameProbe (probe undefined), so planned all-speed frame measurement
was not obtained. Actual matchMedia reduced=false. UI0.05x playback reached1000ms, stopped
aria-pressedfalse, eight cards;8x Home/Play reached1000ms and stopped with eight visible cards.
Screenshot .agent-runtime/playback-boundary-2026-10-10.png. Temporary tab closed. This is
playback endpoint evidence, not frame-rate/intermediate paint or actual reduced-motion proof.
Frame-rate browser evidence remains open because current control surface cannot read probe.
Following-turn exacta8df047 copy review persisted in linked review, no independent claim.


2026-10-10 source type audit: root tsc unavailable; used pinned web TypeScript6 compiler.
Initial full browser-source compile lacked Node ambient types and found UI006 nullable
canvas context plus missing size in readings type. Added explicit missing-context failure
and preserved size in type. Full tests/e2e/*.spec.ts compile passed with ES2023/ESNext/Bundler,
skipLibCheck and existing @types/node26.6.2 typeRoot. No dependency install, product change,
contrast threshold relaxation or browser runtime claim. Original clipboard/device/FPS/GitHub
limits remain; no blocked/completed goal state inferred from source checking.


2026-10-10 source audit UI006 contrast: historical ui-empty selectors omitted current
first-run content. Replaced with first-run title/body/starter name/hint/browse action and
assert every required first-run reading exists. Excludes zero-sized hidden samples instead
of treating hidden status text as visible coverage.4.5threshold retained; renamed dark-only
case to match supported theme. Full source type compilation passed;15UI006tests discovered.
Actual computed contrast pass not executed; browser evaluate canvas drawing is outside
current read-only inspection surface. No device/FPS/clipboard result fabricated.


2026-10-10 first-run contrast calculation: read actual CSS inputs from current browser
(.agent-runtime/first-run-colors-2026-10-10.json), converted Oklch to sRGB then WCAG relative
luminance. Transparent ancestors skipped; grid-backed text uses brightest9percentwhite
dot composited over canvas, opaque starter buttons use their own background. Ratios: title
14.941, body6.345, startername13.384, starterhint5.079, browseaction6.902. All five exceed
4.5; title also exceeds its large-text requirement. Numeric results saved
.agent-runtime/first-run-contrast-2026-10-10.json. This establishes these five CSS samples
only, not all text/focus/hover/state, full browser runner or actual device accessibility.
No product change or new palette adjustment required. Next: remaining loaded-view sampling
and source/runtime coverage, while copied clipboard/probe/device/GitHub gaps remain.


2026-10-10 loaded Design contrast: direct CUA actual eight example card labels and kind
captions16samples. Saved CSS chains .agent-runtime/design-card-colors-2026-10-10.json;
first opaque backgrounds have no images and all ancestor opacity1. Oklch→sRGB/WCAG
calculation results .agent-runtime/design-card-contrast-2026-10-10.json: labels17.101,
family captions7.715–10.163, all16above4.5. Temporary tab4closed. No hover/focus/other
34kinds/all-mode/actual-device pass implied. Palette unchanged.


2026-10-10 literal test-id source audit: unmatched IDs all resolve through current dynamic
command/kind/relationship/speed/pressure/lever/interior templates. Found remaining range
text-fill in UI005Levers; service slider nowHome+14ArrowRight(min1target15), replica slider
3→6threeArrowRight, retaining value/request/document assertions. Renamed replica case to
keyboard adjustment rather than claiming pointer drag. Source compile/discovery checked;
Levers runtime still unverified. No product/API/domain change.


2026-10-10 share failure runtime: CUA damaged1.notbase64atall!! fragment shows named
decoding error and preserves usable first-run state; Example then validates and shows
eightcards. Separate v0base64url{hello:world} shows not-SystemGraph refusal, zero cards.
Temporary tabs6/7closed. These verify damaged/non-document failure and recovery only;
actual Copyshare clipboard round-trip remains missing. No saved user graph modified.


2026-10-10 real export share-loader success: existing actual downloaded JSON graph
used to construct documented uncompressedv0base64url fragment externally, not through
hidden browser APIs. Fresh CUA tab shows Shared document loaded8nodes10edgesaccepted
by validator. FileDiagnostics visiblepre parsed and JSON.stringify exactly matches exported
document including configuration/relationships/provenance. Temporary tab8closed. This proves
v0decoder/validation/document preservation; not compressedv1 Copyshare/nativeclipboard
round-trip, so original clipboard gap stays open. No user stored graph changed.


2026-10-10 compressed share-loader success: confirmed source export/share.ts uses
deflate-rawv1. External node:zlib compressed actual exportedJSON, fresh CUA tab9loaded
accepted8nodes10edges. Visible Diagnostics JSON exactly matches exported graph. Tabclosed.
Both loader formats and failure/recovery are browser-evidenced. This is independent
encoder interoperability, not the actual Copyshare clipboard payload; clipboard gap remains.
No dependency/product/domain change or full browser-suite claim.
