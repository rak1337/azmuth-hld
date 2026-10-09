# Visible click-add checkpoint

**Status:** implementation continued; no final approval or DONE claim.

- Task / owner / date: UI-050 / Codex desktop /2026-10-09.
- Worktree: `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`; branch `codex/dusk-workspace`; base3c439f2; productda420ea. Product committed; documentation checkpoint follows.
- Requirements and authority: user says “dont defer for anything, assume something and proceed”; continue Design autonomously using judgment, without inventing user acceptance. Existing ADR/domain/view boundaries retained. Pre-code UI-050 workflow and acceptance audit remain recorded; this is same-session checking, not independent review.
- Completed: ordinary click-add now receives visible flow bounds; both N and click placement exclude open desktop drawer and bottom controls. Bound metadata stays view-only; starter placement passes only x/y into layout. Existing graph positions remain unchanged.
- Passed: web typecheck, lint,8 focused tests (placement and App), diff whitespace checks. Prior1007ed6 desktop/narrow keyboard journey retained as prior evidence only.
- Not run: a new browser journey for this scoped extension, broad suites and production build atda420ea. Real touch/screen reader/media behavior remains unverified. No Rust/contracts changed.
- Known issues: no full visual acceptance or exact-candidate approval; vacancy fallback can extend outside a completely occupied viewport. Original browser error-tab restoration remained policy-blocked; no bypass attempted.
- Preview: existing owned Vite42363/API55815 from prior checkpoint, not re-polled this turn; do not assume liveness from these handles alone. No process restarted or killed. Reserved paths: none.
- Next / owner: Codex continue substantive flow-first usability and final combined evidence; do not ask user to review before proceeding. Remaining work in PENDING_WORK.md.

## Edge placement continuation

Productc863e0e, based on8f2e879, clamps the search anchor to the visible card-sized area before vacancy search. This corrects partially hidden corner adds while preserving explicit placement and existing cards. Four focused placement tests and web typecheck passed; diff whitespace passed. No additional browser journey or full acceptance claim. Worktree/owner/requirements/preview ownership and remaining verification limits above still apply. Next: combined drawing journey at current product rather than repeated minor-style checks.

## Combined drawing journey at productc863e0e

2026-10-09: isolated localhost tab successfully loaded from running preview. Starter Service1 added with default name and no form. Drawer Database2 click-add: Service screen684,354–876,446, Database954,354–1146,446; both visible and separated on1280px canvas with drawer open. Click outgoing Service then incoming Database created “reads from” relationship. Drawer collapse passed. Double-click name, enter Orders API, Enter commit passed. Undo restored Service1 with wire retained; Redo restored Orders API; Fit retained100% readable cards. Screenshot `.agent-runtime/combined-drawing-2026-10-09.jpg`; temporary tab closed, user graph untouched. This adds direct current-candidate evidence for these flows, not real-touch, all group/pan/extension paths, independent approval or full acceptance. Next: remaining combined coverage and composition review against recorded references; use judgment without waiting for user review.

## Group journey and alignment names

2026-10-09: isolated example8 nodes/10 edges; Shift-click Application tier and Background worker selected2 without inspector. Right moved both x310→326, same y40/212; one Undo restored both x310. Alignment buttons had visible text but unnamed native AX output; explicit aria-labels now name all six commands and role/name locator resolves Align top. Align top moved both to y40 and legitimately surfaced overlap warning; Undo restored original geometry and removed warning. Screenshot `.agent-runtime/group-drawing-2026-10-09.jpg`; test tab closed. Typecheck/diff passed at the alignment-name candidate; no broad suite or real screen-reader claim. The recorded WORKBENCH_REDESIGN reference comparison confirms small identity cards, restrained edges, collapsed library and detail outside canvas as shared principles; current8-node screenshot follows these, though this is not a fresh visual inspection of all reference images or25-node acceptance. Remaining combined pan/extension and dense composition evidence remains next. Original user work preserved.

## Extension, pan and fresh reference inspection

At unchanged product306d288, isolated browser tab: starter Service1 output drag to blank opened compatible picker; database search/Enter created Database2 plus reads-from. One Undo removed both database and wire; Redo restored both. Pan disabled connection ports and changed camera translate0,0→80,40 with scale1 retained. Switching Select restored ports. Service input drag onto blank opened reverse-compatible picker; web-client search/Enter created Web client4 plus calls into Service1, resulting3 cards/2 edges. Screenshot `.agent-runtime/extended-flow-2026-10-09.jpg`; test tab closed. No user graph changed. Actual touch and reduced-motion remain unexercised.

Fresh local visual inspection of all three recorded reference images: ozers uses a thin header, searchable library, colored identity chips and bottom toolbar with generous branch spacing; mingrammer uses recognizable icons, loose orthogonal links and explicit cluster boundaries; mallahyari uses compact icon/name/subtitle cards with minimal chrome, though several cards overlap in the recorded image. Current canvas follows restrained chrome and identity-focused cards, keeps settings external, uses validated direct flow links and selective connection emphasis; avoids copying layouts/provider logos. Sparse3-card and8-card examples have direct current evidence. Dense25-card graph remains to inspect for route clarity and readable zoom; this comparison does not prove that remaining acceptance.

## Dense composition correction

Cloud control plane25 cards/44 relationships loaded in isolated browser at61% fit. Existing quiet policy considered zoom only, leaving the dense graph with prominent wire bundles. Design now also uses quiet links above24 relationships and reduces unselected quiet-wire opacity to.22; selected/focused paths keep prominence and all-links override retained. Browser data-links observed quiet after HMR; selecting Compute service control plane and F raised zoom to100% for full identity reading. Screenshot `.agent-runtime/dense-focus-2026-10-09.jpg`; temporary tab closed. Typecheck/diff passed before product commit. No graph/domain changes or full acceptance claim. Next: final current-candidate static/build and review audit, including remaining device limitations. All-links override not re-exercised after this correction.

## Current-candidate build and focused audit

At product0d9f2bd: production build including validators/typecheck passed; lint passed;23 focused tests across App,placement,groupEditing,extendDrawing,card-geometry passed. Existing bundle warning retained. [Current candidate audit](../reviews/2026-10-09-ui050-current-candidate-audit.md) maps evidence and limits requirement by requirement. Pending queue now contains only remaining checks/follow-ups. No final approval or DONE. Next: all-links override, library drag and duplicate refusal final regression, then available acceptance evidence.

## Final desktop regressions at unchanged product0d9f2bd

Isolated browser: drawer Service and Database native drags to620,300 and920,300 created default-named cards without naming form. Port-click Service→Database created one edge; repeated identical port-click sequence left edge count1. Dense cloud template loaded25/44; More→Show all connections observed data-links all, More→Focus connections around selection restored quiet. Auto-close and changed action label are expected; refreshed DOM used after stale selector attempt. Screenshot `.agent-runtime/final-dense-regression-2026-10-09.jpg`; temporary tab closed. Latest desktop regressions now passed; no real device/assistive-technology evidence inferred. Next: available final acceptance/device evidence; user review is not awaited.

## Motion handling checkpoint

Productcdf7311 from9e4fb41: zoom buttons now specify150ms normal transition and0ms under prefers-reduced-motion, matching selection-center behavior. Typecheck/lint and whitespace passed. This is a small view-only change; no additional journey run and prior build23 tests remain at0d9f2bd, not this revision. Actual reduced-motion media/device behavior unverified; current browser does not expose media emulation. No user review wait, no acceptance invention. Next: final build atcdf7311 and available motion evidence; actual touch/speech/media evidence cannot be replaced with assumptions.

## Exact latest build and live zoom

At productcdf7311 (documentation ce19576), production build including validator/typecheck passed. JS1,222.31kB/gzip249.78kB warning retained. Isolated browser Service1 default added; zoom100→120→100 observed after normal zoom controls; screenshot `.agent-runtime/zoom-current-2026-10-09.jpg`; tab closed. Live capabilities re-inspected: visibility and viewport only, no touch/media emulation or screen-reader speech capability. Do not restart/repeat tests to manufacture missing device evidence. This is first current blocker audit after useful available checks were exhausted; actual device/assistive output requires external capability/evidence. User review remains unknown and is not awaited. Goal cannot be honestly marked complete with required evidence missing. No approval/DONE or integration claim.

## Technical handover

Final productcdf7311, local branchcodex/dusk-workspace,23 focused tests rerun and passed alongside latest build/typecheck/lint. Separate same-session technical review approves requested local Design scope; not independent/user approval. Authority reconciliation in review removes invented device/user-feedback waiting gate while retaining unverified evidence as follow-ups. All direct UI-050 acceptance interactions have browser evidence. Pending queue contains genuine follow-ups only. No dirty product changes, no main integration or deployment. Receiving owner: user/Codex for future authorized follow-ups; no new feature action assumed. Existing preview sessions not killed/restarted; last browser health verified by successfully loaded isolated tab.
