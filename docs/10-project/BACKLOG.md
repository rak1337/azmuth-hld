# Backlog

| Task | Priority | Status | Dependencies / next action |
|---|---|---|---|
| PREP-001 Documentation and coordination | P0 | DONE | Preparation evidence in reviews/PREP-001-self-check.md |
| BOOT-001 Executable workspaces | P0 | APPROVED (bootstrap only) | Codex approved candidate `d20fb27` for the bootstrap; not modified by remediation; integration still needs the stack review |
| GRAPH-001 System Graph contract | P0 | REMEDIATED (awaiting re-review) | Candidate `35e3a53` on `deepseek/graph-001`; R07a, R09 fixed; R07b needs pre-code review |
| GRAPH-002 Semantic validation boundary | P0 | IMPLEMENTED (unreviewed) | Candidate `321cf04` on `deepseek/graph-002`, stacked on the remediated stack; closes R07b; needs user review |
| UI-001 Canvas/design spike | P0 | REMEDIATED (awaiting re-review) | Candidate `9a8fc230` on `deepseek/ui-001`; R02, R04-R06 fixed, R07b partly fixed |
| KNOW-001 Three-entry knowledge spike | P1 | NOT_STARTED | Not authorized by the M0.2-M0.5 override; needs explicit user instruction |
| SIM-001 Deterministic engine spike | P0 | REMEDIATED (awaiting re-review) | Candidate `2e272b4d` on `deepseek/sim-001`, tip of the reviewed stack; R01, R03, R08 fixed |
| RENAME-001 Project rename to Azmuth | P0 | SUPERSEDED | Candidate `8fd487c0`; the name was corrected by RENAME-002/ADR-0010 |
| RENAME-002 Corrected name: Azmuth HLD | P0 | IMPLEMENTED (unreviewed) | Candidate `3159597` on `deepseek/rename-azmuth` plus `main`; ADR-0010 supersedes ADR-0009; the on-disk directory rename is still a user action |

Create a full task record before assigning an implementation item. Later releases remain in the roadmap, not automatically READY work.
