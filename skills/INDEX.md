# Azmuth HLD skills

Canonical project skills plus a vendored interface-craft family, shared across harnesses. Read only what
the task needs. All coding work remains subject to the scope gate in `AGENTS.md`, the review lifecycle in
`docs/09-engineering/REVIEW_POLICY.md`, and the user pause recorded in `PROJECT_STATE.yaml`.

## Project workflow skills

Seven skills, one per stage of the task lifecycle. Each absorbed the narrower skills it replaces; the
redirect table below says where an old name went.

| Skill | Use | Absorbed |
|---|---|---|
| [azmuth-hld-plan](azmuth-hld-plan/SKILL.md) | Prepare a bounded task packet or architecture decision before code. | plan |
| [azmuth-hld-rust](azmuth-hld-rust/SKILL.md) | Implement Rust domain, contract, simulation and transport changes. | rust, contracts, simulation |
| [azmuth-hld-ui](azmuth-hld-ui/SKILL.md) | Design or implement the workbench and any browser surface. | ui |
| [azmuth-hld-verify](azmuth-hld-verify/SKILL.md) | Choose, run and report verification, including security and failure paths. | validation, security |
| [azmuth-hld-review](azmuth-hld-review/SKILL.md) | Perform pre-code or post-code review, and respond to findings. | review, review-response |
| [azmuth-hld-coordinate](azmuth-hld-coordinate/SKILL.md) | Hand work off between sessions and integrate reviewed candidates. | handoff, integration |
| [azmuth-hld-knowledge](azmuth-hld-knowledge/SKILL.md) | Curate technology knowledge and case studies. Deferred area. | knowledge |

### Redirect table

| Former name | Use instead |
|---|---|
| `azmuth-hld-contracts` | [azmuth-hld-rust](azmuth-hld-rust/SKILL.md) |
| `azmuth-hld-simulation` | [azmuth-hld-rust](azmuth-hld-rust/SKILL.md) |
| `azmuth-hld-validation` | [azmuth-hld-verify](azmuth-hld-verify/SKILL.md) |
| `azmuth-hld-security` | [azmuth-hld-verify](azmuth-hld-verify/SKILL.md) |
| `azmuth-hld-review-response` | [azmuth-hld-review](azmuth-hld-review/SKILL.md) |
| `azmuth-hld-handoff` | [azmuth-hld-coordinate](azmuth-hld-coordinate/SKILL.md) |
| `azmuth-hld-integration` | [azmuth-hld-coordinate](azmuth-hld-coordinate/SKILL.md) |

## Third-party interface skills

Vendored unmodified from [jakubkrehel/skills](https://github.com/jakubkrehel/skills) at commit
`267330e1adfc66a718fb65fa6918c1f06d0a689e` (MIT; a `LICENSE` sits in each folder). Adopted for Azmuth HLD
browser surfaces under recorded user direction. The exact values in `better-ui` are binding and are
restated in `docs/02-ui/DESIGN_STANDARD.md`. Re-vendor deliberately, never edit in place, and record the
new commit in this table when you do.

| Skill | Use |
|---|---|
| [better-ui](better-ui/SKILL.md) | Polish reference: radius, surfaces, icon transitions, motion values, press and enter/exit behaviour. |
| [better-colors](better-colors/SKILL.md) | Palette structure, oklch usage, contrast requirements and token naming. |
| [better-typography](better-typography/SKILL.md) | Font choice, wrapping, tabular numbers, text rendering and spacing. |
| [better-layout](better-layout/SKILL.md) | Grouping, section spacing, breakpoints and spatial adaptivity. |
| [better-accessibility](better-accessibility/SKILL.md) | Hit areas, focus, keyboard, ARIA, screen readers and reduced motion. |

## Discovery

Codex and Claude discovery links live in `.agents/skills/` and `.claude/skills/` and point at the folders
here. Cursor and other harnesses can read these files directly. Native harness discovery has not been
exercised and is not claimed.
