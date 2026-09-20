---
name: azmuth-hld-ui
description: Design or implement the Azmuth HLD workbench and any browser surface.
---

# azmuth-hld-ui

Dark-first. The design standard is binding, and the vendored polish skills are the authority behind it.

## Read first

- `docs/02-ui/DESIGN_STANDARD.md` — binding: dark-first tokens, exact motion values, radius, surfaces,
  icons, and the verification procedure that must be produced.
- `docs/02-ui/STACK_ASSESSMENT.md`
- The vendored interface skills, which are in this repository and need no installation:
  `skills/better-ui`, `better-colors`, `better-typography`, `better-layout`, `better-accessibility`.
- For anything animated: ADR-0012 (simulation traces and client-side replay).

## Do

- Build from tokens in `packages/ui`. No component under `apps/web/src` or `packages/ui/src` declares a
  raw colour or its own scale.
- Meet the exact values, not approximations: `cubic-bezier(0.2, 0, 0, 1)`, press `scale(0.96)`, icon
  transitions scale `0.25`→`1` / opacity `0`→`1` / blur `4px`→`0px`, concentric radius
  (`outer = inner + padding`), shadows for depth and borders for structure.
- Name the exact transition properties. `transition: all` is never acceptable.
- Make the theme switch snap by suppressing transitions, forcing a reflow and restoring the next frame.
- Give every animated state change a static cue as well. Motion is never the only feedback channel.
- Create product-specific graph, evidence and inspector experiences rather than restyling a generic control.
- Keep view state, including all layout, out of the contract document.
- Provide keyboard flows, focus restoration, non-colour status cues, reduced motion and an accessible
  system tree. With motion reduced the surface stays complete, not empty.
- Drive every moving element from a typed event in the simulation trace, at the timestamp it carries.
- Validate long labels, and the empty, error and result states, in a real browser journey.

## Do not

- Never animate a number the engine did not report, or interpolate a metric the response does not contain.
- Never let a frame value override an aggregate the engine reported.
- Never leave developer-facing prose on a product surface; it belongs in the diagnostics drawer.
- Never approve a surface you have not run and looked at.

## Done means

The design-standard verification table is produced with no open `HIGH` finding, motion was replayed at
10% speed in the browser, a reduced-motion pass is recorded, and screenshots exist in dark and light.
