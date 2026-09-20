# Backlog

**Status:** living index. Authoritative for task status together with `PROJECT_STATE.yaml`.

| Task | Priority | Status | Dependencies and next action |
|---|---|---|---|
| PREP-001 Documentation and coordination | P0 | DONE | Preparation evidence in `reviews/PREP-001-self-check.md` |
| BOOT-001 Executable workspaces | P0 | APPROVED (bootstrap only) | Codex approved `d20fb27` for the bootstrap; not integrated |
| GRAPH-001 System Graph contract v0 | P0 | REMEDIATED, awaiting re-review | `35e3a53` on `deepseek/graph-001`; R07a and R09 fixed |
| GRAPH-002 Semantic validation boundary | P0 | IMPLEMENTED, unreviewed | `321cf04` on `deepseek/graph-002`; closes R07b; ADR-0008 |
| UI-001 Canvas and design spike | P0 | REMEDIATED, awaiting re-review, surface rejected | `9a8fc23` on `deepseek/ui-001`; superseded by UI-002, see `reviews/2026-09-20-UI-001-failure-record.md` |
| SIM-001 Deterministic engine spike | P0 | REMEDIATED, awaiting re-review | `2e272b4d` on `deepseek/sim-001`; R01, R03, R08 fixed |
| RENAME-001 Project rename | P0 | SUPERSEDED | The name was corrected by RENAME-002 and ADR-0010 |
| RENAME-002 Corrected name Azmuth HLD | P0 | IMPLEMENTED, unreviewed | `3159597` on `deepseek/rename-azmuth` and `main` |
| UI-002 Workbench rebuild | P0 | AUTHORIZED, not started | Base `3159597`; dark-first; design standard; `tasks/UI-002.md` |
| SIM-002 Multi-station model, trace and route | P0 | AUTHORIZED, not started | Base `3159597`; ADR-0011 and ADR-0012; `tasks/SIM-002.md` |
| UI-003 Live playback, traffic animation, drill-down | P0 | AUTHORIZED, blocked | Needs UI-002 and SIM-002; `tasks/UI-003.md` |
| KNOW-001 Three-entry knowledge spike | P1 | IN PROGRESS | `deepseek/know-001` in `.worktrees/know-001`; authorized by the whole-blueprint direction; packet, entry schema and validator being written |

Create a full packet before assigning implementation work. Later releases stay in `ROADMAP.md` and are
not automatically ready work.
