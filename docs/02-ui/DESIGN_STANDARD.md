# Azmuth HLD design standard

**Status:** binding for every browser surface from UI-002 onward. Adopted under recorded user
direction (2026-09-20) alongside the vendored `better-ui` skill family.

## Authority

1. `skills/better-ui/` and its siblings are the polish authority. Their values are **specific values,
   not ranges to approximate**: `cubic-bezier(0.2, 0, 0, 1)` is not another ease, and `0.96` is not
   `0.95`.
2. This document restates the parts that bind Azmuth HLD and adds the rules this product needs because
   it is a visualizing tool. Where they differ, `better-ui` wins and this document is corrected.
3. `docs/02-ui/STACK_ASSESSMENT.md` governs the stack. Tokens and the component library live in
   `packages/ui`; no application component invents its own scale.

## Theme

Dark is the **default** theme; light is available and both are token-defined. No component branches on
theme except through tokens, so a theme is a token swap and nothing else.

Switching theme must snap, not smear: a theme flip changes colour, background, border and shadow on
nearly every element at once, so inject `*,*::before,*::after{transition:none !important}`, force a
reflow, then remove it on the next frame.

Surface depth in dark mode uses a single white ring, because layered depth shadows are invisible on
dark backgrounds:

```css
--shadow-border: 0 0 0 1px oklch(1 0 0 / 0.08);
--shadow-border-hover: 0 0 0 1px oklch(1 0 0 / 0.13);
```

Light mode uses the three-layer recipe in `skills/better-ui/surfaces.md`. Borders are for structure and
state, meaning dividers, separators and selected or focus states, and those keep their borders. Image
outlines use pure `oklch(1 0 0 / 0.1)` in dark and pure black in light, never a tinted neutral.

## Geometry

- **Concentric radius**: `outerRadius = innerRadius + padding`. Past 24px of padding the layers are
  separate surfaces and each radius is chosen independently.
- **Optical alignment** beats geometric centering: icon-side padding is text-side padding minus 2px, a
  play triangle shifts `+2px`, and asymmetric glyphs are fixed in the SVG rather than with margins.
- **Hit areas and focus** follow `skills/better-accessibility/hit-areas.md` and
  `skills/better-accessibility/focus-and-keyboard.md`.

## Motion

| Element | Value |
| --- | --- |
| Interactive state changes | CSS transitions, so they stay interruptible |
| Standard easing | `cubic-bezier(0.2, 0, 0, 1)` |
| Press feedback | `scale(0.96)`, never below `0.95` |
| High-frequency interactions | instant, or at most `150ms` on opacity and colour only |
| Icon swap | scale `0.25` to `1`, opacity `0` to `1`, blur `4px` to `0px` |
| Motion library transition | `{ type: "spring", duration: 0.3, bounce: 0 }`; bounce is always `0` |
| Staged entrance | split into semantic chunks, staggered ~100ms; high-frequency interactions never stagger |
| Exit | a small fixed `translateY`, softer than the enter, `ease-out` in both directions |
| Keyframes | reserved for staged sequences that run once |

Name the exact transition properties; `transition: all` is never acceptable. `will-change` is only for
`transform`, `opacity` and `filter`, and only once first-frame stutter is observed. Skip enter
animation on first render. Motion is never the only feedback channel: every animated state change also
carries a static cue, meaning colour, an icon or a label.

## Icons

One icon library per surface, one stroke weight per icon set. Stroke matches the adjacent text weight:
`1.5px` beside regular (400) text, `2px` beside semibold (600). One SVG per concept, recoloured with
`currentColor`: hover, selected and disabled states come from CSS colour and opacity, never from
separate assets. Outline is the default variant and fill marks the active state.

## Rules specific to a visualizing tool

These are additions, not exceptions to the above.

1. **Nothing animates that the engine did not report.** Every particle, queue chip, gauge and moving
   figure is derived from a typed event in the run trace, carrying the timestamp the trace gives it.
2. **Replay is deterministic.** The same trace at the same playback position renders the same frame. A
   frame is a pure function of `(trace, position)`, so a screenshot of a frame is reproducible.
3. **Aggregates are authoritative.** Frame state is derived from events; when a derived frame value and
   an aggregate metric disagree, the aggregate is what gets reported and the disagreement is a bug.
4. **Playback is UI state.** The playback clock never drives, and is never driven by, simulation
   semantics.
5. **Reduced motion replaces motion with state**, not with absence: the surface stays complete and
   readable, the scrubber still works, and no information is available only while something moves.
6. **No fake precision.** Numbers are tabular, carry their unit, and are shown at the precision the
   response provides.
7. **A truncated trace is labelled as truncated** wherever it is rendered.
8. **No dead panels.** A region either shows something real or states precisely why it cannot, and
   developer-facing prose belongs in the diagnostics drawer, never on a product surface.

## Verification

Follow the `better-ui` reporting procedure. Group findings under the principle each violates, ordered
by severity, one row per root cause listing every location it appears in:

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |

`Location` is `path/to/file:line` and `Why` names the principle and the user impact. Without a browser,
check every state the component defines (hover, focus, active, loading, empty) plus durations and
easings read from the code, and report every check that could not be run as `Not verified`. With a
browser, walk each state and **replay the motion at 10% speed in the Animations panel**: what feels off
at 10% speed is what is subtly wrong at full speed. End with `Block` while any `HIGH` remains and
`Approve` otherwise, leaving the rest of the table as work to do. Never approve coverage that was not
inspected.

## Evidence required from any UI task

- The verification table above, with `Not verified` where applicable.
- Screenshots of each state at 1440x900, dark and light.
- A recorded reduced-motion pass.
- A measured frame-rate reading for animated runs at each playback speed, with the hardware recorded.
