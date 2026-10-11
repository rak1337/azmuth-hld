# Historical status reconciliation

**Status:** completed evidence reconciliation2026-10-09; no new product approval.

Audited local main `d3a65b791044315339e6dbe92fb9b86b01c0643a` and candidate branch HEAD `b31d60dd043be3234d46813ea0ba5f8c01e6d770`. Git ancestry establishes
integration history, not functional acceptance. Persisted source verdicts remain immutable. Historical
requirements/ownership are retained below explicitly marked historical packet status in the living
task files. No application task is marked DONE, and no previously deferred review is invented.

| Task | Recorded product or integrator commit | Source | Current main ancestry / review boundary |
| --- | --- | --- | --- |
| BOOT-001 | `d20fb270` | [record](../handoffs/BOOT-001-handoff.md) | Confirmed ancestor; original bootstrap record |
| GRAPH-001 | `f1bc746` | [record](../handoffs/GRAPH-001-handoff.md) | Confirmed ancestor; original verdict unchanged |
| GRAPH-002 | `321cf040` | [record](../handoffs/GRAPH-002-handoff.md) | Confirmed ancestor; original verdict unchanged |
| UI-001 | `7ac12a0` | [record](../handoffs/UI-001-handoff.md) | Original candidate is not a main ancestor; remediated implementation supersedes it; surface superseded |
| SIM-001 | `522caef` | [record](../handoffs/SIM-001-handoff.md) | Original candidate is not a main ancestor; remediated implementation supersedes it; original verdict unchanged |
| GRAPH-003 | `39c3e75` | [record](../handoffs/GRAPH-003-handoff.md) | Confirmed ancestor; original verdict unchanged |
| SIM-002 | `aee06b8` | [record](../handoffs/SIM-002-handoff.md) | Confirmed ancestor; original verdict unchanged |
| SIM-003 | `2370134` | [record](../handoffs/SIM-003-handoff.md) | Confirmed ancestor; original verdict unchanged |
| UI-002 | `f0545d4` | [record](../handoffs/UI-003-handoff.md) | Confirmed ancestor; integrator base includes workbench and SIM-002 |
| UI-003 | `58f64f6` | [record](../handoffs/UI-003-handoff.md) | Confirmed ancestor; original verdict unchanged |
| UI-004 | `b134cd0` | [record](../handoffs/UI-004-handoff.md) | Confirmed ancestor; original verdict unchanged |
| UI-005 | `5bc757e` | [record](../handoffs/UI-005-handoff.md) | Confirmed ancestor; original verdict unchanged |
| UI-006 | `529067a` | [record](../handoffs/UI-006-handoff.md) | Confirmed ancestor; original verdict unchanged |
| KNOW-001 | `41b9778` | [record](../handoffs/KNOW-001-handoff.md) | Confirmed ancestor; further area deferred |
| KNOW-002 | `4446cf2` | [record](../handoffs/KNOW-002-handoff.md) | Confirmed ancestor; original verdict unchanged |
| REPO-001 | `71f58a5` | [record](../reviews/2026-09-23-repo001-post-code.md) | Confirmed ancestor; scoped approval; integration 2fe0547 |
| UI-008 | `8cc9ad1` | [record](../reviews/2026-09-23-codex-canvas-review.md) | Confirmed ancestor; scoped approval; integration 9fa5472 |
| UI-010 | `2052fc7` | [record](../reviews/2026-09-23-ui010-post-code.md) | Confirmed ancestor; scoped approval; integration 0aa1941 |
| API-002 | `67a6e79` | [record](../reviews/2026-09-28-api002-post-code.md) | Confirmed ancestor; scoped approval; integration 4f3c148 |
| REPO-004 | `c212a54` | [record](../reviews/2026-09-29-repo004-post-code.md) | Confirmed ancestor; scoped approval; integration ed0fa65 |
| REPO-005 | `8ac43b8` | [record](../reviews/2026-09-29-repo005-post-code.md) | Confirmed ancestor; scoped approval; integration 77f6142 |
| UI-016 | `4cabb3a` | [record](../reviews/2026-09-28-ui016-post-code.md) | Confirmed ancestor; scoped approval; integration f30d711 |
| UI-046 | `d8c0787` | [record](../reviews/2026-10-07-ui046-post-code.md) | Confirmed ancestor; scoped same-session approval |
| UI-047 | `acc174b` | [record](../reviews/2026-10-07-ui047-post-code.md) | Confirmed ancestor; scoped same-session approval |
| UI-048 | `d878f43` | [record](../reviews/2026-10-07-ui048-post-code.md) | Confirmed ancestor; scoped same-session approval |
| UI-049 | `7588e6c` | [record](../reviews/2026-10-07-ui049-post-code.md) | Confirmed ancestor; scoped same-session approval |

Main contains UI001 remediation2414d2a and SIM001 remediation2e272b4 (ancestry verified); original
7ac12a0/522caef candidates are not main ancestors. Integration of remediated code is distinct from
approval of the original candidates.

UI-050 productcdf7311 is an ancestor of this branch, **not main**. Its [technical approval](2026-10-09-ui050-current-candidate-audit.md)
is local/same-session; user visual acceptance, device evidence and integration are unclaimed. Latest
reader repairb31d60d has direct browser/static evidence in the pending-goal handoff; that does not extend
the cdf7311 verdict automatically. UI035's rejected hyphenation prototype is superseded by the overhaul,
not retroactively accepted. Current readability evidence lives in UI050/UI034 current journeys.

The [fresh4f3c148 review](2026-09-28-current-stack-rereview.md) resolves R01–R09 at its exact stack;
it does not approve old branch candidates or all application tasks. The original CHANGES_REQUESTED
record remains historical. ADR0007/0008 index previously claimed Accepted despite Proposed source
status: index now reflects Proposed/implemented and scopes current review correctly. ADR0011/0012
already accepted by user and implemented in the integrated multi-station/trace stack: index no longer
claims not implemented. No architecture decision acceptance was invented.

All task packet first status headers were inventoried. Already consistent integrated/checkpoint statuses
remain unchanged. PERF002 is an evaluation (not adoption); PERF003 is maintained adoption. PREP001
remains preparation DONE. Current queue and BACKLOG pointers now distinguish historical work from
UI050 and browser reconciliation. PROJECT_STATE open findings no longer resurrect the closed independent
limits clarification or superseded UI035 proposal. Whole-product completion count remains0.
