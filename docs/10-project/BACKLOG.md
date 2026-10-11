# Backlog

**Status:** historical task ledger. Root [`PENDING_WORK.md`](../../PENDING_WORK.md) is the current queue; `PROJECT_STATE.yaml` names the active task and handoff. Integrated rows below describe code/history, not unfinished implementation to replay.

| Task | Priority | Status | Dependencies and next action |
|---|---|---|---|
| UI-023 Reserve canvas control space | P1 | INTEGRATED, scoped approval; not DONE | `b569fc8` reviewed, integrated at `0446c66`; 104 full and 18 fresh focused Chromium passed |
| UI-022 Dock declared connections beside the map | P1 | INTEGRATED, scoped review; not DONE | `7b76bb1` reviewed, fast-forwarded at `dcf622c`; 104 Chromium passed, broader verification open |
| UI-021 Reachable connection hierarchy | P1 | INTEGRATED, scoped review | `7346260` adds hop levels and static path focus; broader visual parity remains open |
| UI-020 Declared connection explorer | P1 | INTEGRATED, scoped review | `d6f13b4` supplies a directed document chain and direct-branch reader; wider visual hierarchy remains open |
| UI-019 Calm loaded-graph reading | P1 | INTEGRATED, scoped review | `158e9a4` quiets large-graph links and exposes connected component navigation |
| UI-018 Visible map navigation | P1 | INTEGRATED, scoped review | `faa438a` exposes readable-entry and whole-map cameras; route hierarchy remains open |
| REPO-005 Active repository simplification | P0 | INTEGRATED, scoped review; not whole-product DONE | Candidate `8ac43b8`; root `PENDING_WORK.md` is now the short queue |
| UI-017 First-run workbench composition | P1 | INTEGRATED, scoped review; not DONE | Candidate `9496bff` integrated at `761eb4d`; first-run improved, loaded-graph critique remains |
| API-001 Bounded local CPU boundary | P0 | INTEGRATED, scoped review; not DONE | Candidate `3e80038` integrated at `1e29abb`; public exposure remains unapproved |
| API-002 Validation response guard | P1 | INTEGRATED, scoped review; not DONE | Candidate `67a6e79` integrated at `4f3c148`; malformed or inconsistent HTTP-200 reports become unknown |
| REPO-003 Dead test scaffolding and safe verifier | P1 | INTEGRATED, scoped review; not DONE | Candidate `901180f` integrated at `84fa117`; 96 Chromium passes, zero skips; current local R01–R09 review recorded later |
| REPO-004 Inspector CSS duplication | P3 | INTEGRATED, scoped review; not DONE | Candidate `c212a54` integrated at `ed0fa65`; one drilldown style block; mistaken API limiter finding withdrawn |
| REPO-002 Live repository guidance reconciliation | P1 | INTEGRATED, scoped review; not DONE | Candidate `2c0580a` integrated at `e83680b`; current map, scope wording and stale labels corrected |
| PREP-001 Documentation and coordination | P0 | DONE | Preparation evidence in `reviews/PREP-001-self-check.md` |
| BOOT-001 Executable workspaces | P0 | APPROVED (bootstrap only) | Codex approved `d20fb27` for the bootstrap; not integrated |
| GRAPH-001 System Graph contract v0 | P0 | REMEDIATED, awaiting re-review | `35e3a53` on `deepseek/graph-001`; R07a and R09 fixed |
| GRAPH-002 Semantic validation boundary | P0 | IMPLEMENTED, unreviewed | `321cf04` on `deepseek/graph-002`; closes R07b; ADR-0008 |
| UI-001 Canvas and design spike | P0 | REMEDIATED, awaiting re-review, surface rejected | `9a8fc23` on `deepseek/ui-001`; superseded by UI-002, see `reviews/2026-09-20-UI-001-failure-record.md` |
| SIM-001 Deterministic engine spike | P0 | REMEDIATED, awaiting re-review | `2e272b4d` on `deepseek/sim-001`; R01, R03, R08 fixed |
| RENAME-001 Project rename | P0 | SUPERSEDED | The name was corrected by RENAME-002 and ADR-0010 |
| RENAME-002 Corrected name Azmuth HLD | P0 | IMPLEMENTED, unreviewed | `3159597` on `deepseek/rename-azmuth` and `main` |
| UI-002 Workbench rebuild | P0 | INTEGRATED, unreviewed | `b988e5e` merged as `8743c25`; see the packet's Evidence |
| SIM-002 Multi-station model, trace and route | P0 | INTEGRATED, unreviewed | `aee06b8` merged as `8f32d84`; model `sim-0.3.0`; `tasks/SIM-002.md` |
| UI-003 Live playback, traffic animation, drill-down | P0 | INTEGRATED, unreviewed | `58f64f6` merged as `f1bd818` |
| GRAPH-003 Component and relationship vocabulary | P0 | INTEGRATED, no scoped verdict | Historical branch `39c3e75` contributed the 34-kind vocabulary; current main carries contract 0.3.0 |
| SIM-003 Load scales, capacity and scaling guidance | P0 | INTEGRATED, unreviewed | `2370134` merged as `52220e7`; `POST /graphs/capacity` |
| UI-006 Craft parity: iconography, export, share, presentation | P0 | INTEGRATED, unreviewed | `529067a` on `deepseek/ui-006`, merged as `e9a6975`; 34 distinct kind glyphs and 8 family hues behind an injectivity gate, four exports each read back off disk and opened with the JSON round-tripped through the validator, share links in the fragment verified on a fresh profile, component presentation on `w` (UI-005 already uses `p` for the Pressure lens), and twelve measured craft fixes; the export, share and presentation operations moved into the command palette and the selection overlay when the two-region shell replaced the header cluster |
| UI-005 Trace, Pressure and Levers: request-first workbench | P0 | INTEGRATED, unreviewed | `5bc757e` on `deepseek/ui-005`, combined into main with UI-006 as `b871197` (follow-up `e717ec5`); five permanent regions become two, the Trace ribbon follows one request, Pressure names the binding constraint and says what would not help, Levers drag capacity against the previous run, and the rails are replaced by the command palette, the template picker, the shortcut sheet and the selection overlay; the user-reported cut-off is closed and gated at 1440x900 and 1280x720 |
| UI-008 Declutter: detail off the canvas | P0 | INTEGRATED, scoped review; not DONE | Reviewed code `8cc9ad1` fast-forwarded to main at `9fa5472`; cards 264px -> <=120px, interiors into the overlay, labels only on selection; main checks recorded in the 2026-09-23 integration handoff |
| UI-010 Diagram-first workbench rebuild | P0 | INTEGRATED, scoped review; not DONE | Candidate `2052fc7` approved and integrated at `0aa1941`; UI-011 later rebaselined the browser suite, and UI-012 improved large-graph entry; wider visual review remains open |
| UI-011 Current workbench browser rebaseline | P0 | INTEGRATED, scoped review; not DONE | Candidate `cbf7921` integrated at `aa0e59b`; Chromium 93 passed, 11 skipped |
| UI-013 Canvas controls disclosure | P1 | INTEGRATED, scoped review; not DONE | Candidate `f30b017` integrated at `1efa28a`; 101 Chromium passes, zero skips; wider visual follow-up remains |
| UI-014 Readable component names | P1 | INTEGRATED, scoped review; not DONE | Candidate `5018f16` integrated at `73610b5`; 25 reference names readable, 101 Chromium passes, zero skips; dense paths remain |
| UI-015 Dense relationship focus | P1 | INTEGRATED, scoped review; not DONE | Candidate `16e20e4` integrated at `0a466cf`; focus six incident routes, hover and clear reversible; inspector footprint remains |
| UI-016 Selection inspector footprint | P1 | INTEGRATED, scoped review; not DONE | Candidate `4cabb3a` integrated at `f30d711`; compact default, explicit expansion, Design content precedence |
| UI-012 Large-graph readable entry view | P1 | INTEGRATED, scoped review; not DONE | Candidate `dfbcb1d` integrated at `7ac4bb7`; 1:1 entry camera, populated minimap, 96 Chromium passes |
| UI-009 Overlapping-card recovery | P1 | INTEGRATED, scoped review; not DONE | Pure geometry hint and keyboard Arrange recovery reviewed at `2e250cd`, integrated as `7cf2163`; 12 targeted Chromium journeys passed on main |
| REPO-001 Repository map and cleanup | P0 | INTEGRATED, scoped review; not DONE | Candidate `71f58a5` approved and integrated at `2fe0547`; CPU work in async handlers remains a separate transport follow-up |
| GRAPH-004 Vocabulary gaps from real systems | P0 | INTEGRATED, scoped review; not DONE | Candidate `1569aa2` integrated at `0d4173f`; 0.3.0 adds WAF/CDN path and ClickHouse warehouse engine |
| KNOW-002 Reference architecture library | P0 | INTEGRATED, unreviewed | `4446cf2` merged as `ad48f04`; six architectures, all valid |
| UI-004 Per-component interiors, tiered layout and palette | P0 | INTEGRATED, no scoped verdict | Historical branch `b134cd0` contributed the expanded palette and interiors; later UI work moved interiors off cards |
| UI-007 The canvas no longer clips its own contents | P0 | INTEGRATED, no scoped verdict | Main carries the `0ee8357` clipping fix; measured and tested evidence is in `docs/10-project/evidence/ui-007/`; current full Chromium passed 101/101 |
| KNOW-001 Three-entry knowledge spike | P1 | INTEGRATED, unreviewed | `41b9778` merged as `22a61e0`; validator green |

Create a full packet before assigning implementation work. Later releases stay in `ROADMAP.md` and are
not automatically ready work.

| UI-024 Family headings at reading entry | P1 | INTEGRATED | Reading camera accounts for existing group inset |

- UI-025 — INTEGRATED; [packet](tasks/UI-025.md), map aids visibility.

- UI-026 — INTEGRATED; [packet](tasks/UI-026.md), family heading hierarchy.

- UI-027 — INTEGRATED; [packet](tasks/UI-027.md), overview orientation.

- [UI-028](tasks/UI-028.md) — manual family-frame correction.

- [UI-029](tasks/UI-029.md) — readable exploration camera.

- [UI-030](tasks/UI-030.md) — component panel alignment.

- [UI-031](tasks/UI-031.md) — narrow walkthrough clearance.

- [UI-032](tasks/UI-032.md) — REVIEWED read-only composition checkpoint.

- [PERF-001](tasks/PERF-001.md) — production load measurement.

- [PERF-002](tasks/PERF-002.md) — PLANNED precompiled-validator evaluation.

- [PERF-003](tasks/PERF-003.md): INTEGRATED, scoped acceptance; maintained validators at8d7399b,108 Chromium journeys passed.

- [UI-033](tasks/UI-033.md): scoped minimap surface hierarchy correction.

- [UI-034](tasks/UI-034.md): overview name hierarchy candidate.

- [UI-035](tasks/UI-035.md): EVALUATED, hyphenation rejected; compact width alternative next for W01.

- [UI-036](tasks/UI-036.md): priority reference-led workbench simplification and workspace separation.

- [UI-037](tasks/UI-037.md): Design inspector integrated; broader graph composition remains next.

- [UI-038](tasks/UI-038.md): whole-system entry integrated; balanced arrangement remains next.

- [UI-039](tasks/UI-039.md): visible start/shell/component redesign.

- [UI-040](tasks/UI-040.md): direct canvas adding, naming, wiring and dark only integrated with scoped approval; composition remains next.

- [UI-041](tasks/UI-041.md): balanced loaded-graph composition integrated; route/name refinements remain.

- [UI-042](tasks/UI-042.md): contextual wire labels and readable overview names integrated; dense route ambiguity remains.

- [UI-043](tasks/UI-043.md): precise wire picking candidate a980094 integrated via3b10973; root preview confirmed.

- [UI-044](tasks/UI-044.md): direct component placement integrated dc1f30c via31fcfac.

- [UI-045](tasks/UI-045.md): design studio first integrated950cc11 via5b61c05.

- [UI-046](tasks/UI-046.md): default names on add.

- [UI-047](tasks/UI-047.md): collapsible parts rail.

- [UI-048](tasks/UI-048.md): integrated scoped visual rework, superseded by UI-050.

- [UI-049](tasks/UI-049.md): studio overhaul.

- [UI-050](tasks/UI-050.md): local implementation technically approved atcdf7311; main integration and device/user evidence unclaimed.
