# Azmuth HLD skills

**Status:** current, 2026-09-29. Skills are focused instructions. `AGENTS.md` and the engineering policies own project rules; a skill does not grant scope or approval.

## Project workflow skills

Three skills cover implementation and verification. Planning, review and handoff rules live in `AGENTS.md`, `docs/09-engineering/REVIEW_POLICY.md` and `PENDING_WORK.md` rather than duplicating those rules in skills.

| Skill | Use | Absorbed |
|---|---|---|
| [azmuth-hld-rust](azmuth-hld-rust/SKILL.md) | Implement Rust domain, contract, simulation and transport changes. | rust, contracts, simulation |
| [azmuth-hld-ui](azmuth-hld-ui/SKILL.md) | Design or implement the workbench and any browser surface. | ui |
| [azmuth-hld-verify](azmuth-hld-verify/SKILL.md) | Choose, run and report verification, including security and failure paths. | validation, security |

### Redirect table

| Former name | Use instead |
|---|---|
| `azmuth-hld-contracts` | [azmuth-hld-rust](azmuth-hld-rust/SKILL.md) |
| `azmuth-hld-simulation` | [azmuth-hld-rust](azmuth-hld-rust/SKILL.md) |
| `azmuth-hld-validation` | [azmuth-hld-verify](azmuth-hld-verify/SKILL.md) |
| `azmuth-hld-security` | [azmuth-hld-verify](azmuth-hld-verify/SKILL.md) |

## Interface skills

[frontend-design](frontend-design/SKILL.md) supplies the design-direction step: choose a visual concept tied to the engineering workbench and critique generic patterns before coding. It is vendored unmodified from [Anthropic's skills repository](https://github.com/anthropics/skills/tree/main/skills/frontend-design) at `8a1541c4a3ffa5a20a5a91de0dcf3f0bab1d1ef4` (2026-09-28); its Apache-2.0 license is retained. The `better-*` family supplies detailed checks and values after that direction is chosen.

Vendored unmodified from [jakubkrehel/skills](https://github.com/jakubkrehel/skills) at commit
`267330e1adfc66a718fb65fa6918c1f06d0a689e` (MIT; a `LICENSE` sits in each folder). Adopted for Azmuth HLD
browser surfaces under recorded user direction. The exact values in `better-ui` are binding and are
restated in `docs/02-ui/DESIGN_STANDARD.md`. Re-vendor deliberately, never edit in place, and record the
new commit in this table when you do.

Upstream was checked on 2026-09-29 and was still at the pinned commit. The shared `SKILL.md` format is documented for [Codex](https://developers.openai.com/api/docs/guides/tools-skills) and [Claude Code](https://code.claude.com/docs/en/skills); no source establishes special certification for GPT-6 or Opus 5.5. Assess future packs for overlap, source and license before adoption.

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
