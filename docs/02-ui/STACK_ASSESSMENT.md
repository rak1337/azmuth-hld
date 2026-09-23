# UI stack assessment

**Status:** canonical stack. Polish is governed by `DESIGN_STANDARD.md`, which is binding.

Recommendation, pending implementation-plan review: React + TypeScript + Vite, Tailwind, selected shadcn/ui primitives and React Flow. Rust remains the backend and simulation authority. This is an architectural judgment, not a completed benchmark.

| Option | Fit | Cost / revisit condition |
|---|---|---|
| React + Vite | Interactive canvas with a separate Rust API; straightforward browser boundary | Public knowledge SEO/SSR needs a deliberate later solution |
| Next.js | Strong candidate if server-rendered knowledge pages are first-release requirements | Adds a server framework beside Rust; avoid duplicate backend ownership |
| Rust browser UI | Shared language | React graph/component integrations become interop work; no demonstrated benefit here |
| shadcn/ui | Editable component source for forms, menus, dialogs, tabs and resizable panels | We own accessibility/regression upkeep; a template is not a finished design |
| React Flow | Graph editing, selection, panning, zoom and keyboard foundations | Benchmark complex nodes and custom controls; do not assume accessibility is automatic |
| Custom canvas / Pixi | Potential future dense traffic rendering | Premature editor and accessibility work; defer until measured need |

## Historical product design direction

The system-tree and permanent-inspector composition below predates UI-005 and UI-010. The current browser surface follows [DESIGN_STANDARD.md](DESIGN_STANDARD.md) and the active UI task packet. The stack comparison above remains useful background.

Build a composed engineering workbench: system tree, central canvas, inspector and causal timeline. Use restrained neutral surfaces, a single action accent, clear typography, consistent spacing and compact but readable controls. Color must carry defined meaning and never be the only signal. Maintain design tokens for surfaces, borders, text, status, spacing, radii and motion. Light and dark themes both need contrast checks.

Use shadcn selectively for controls, not a grid of generic dashboard cards. Define graph nodes, edge semantics, evidence panels, scenario controls and comparison views around the product. Show assumptions, units and evidence beside simulation metrics. Use empty/loading/error/partial states and progressive disclosure instead of presenting the entire long-term platform at once.

## Spike acceptance after authorization

Keyboard-only creation/selection/inspection/deletion and focus restoration; accessible alternative system tree; undo/redo; reduced motion; narrow-screen inspector behavior; long-label and high-density graph checks; persistence round-trip through the domain contract. Benchmark a reproducible 500-node graph with declared hardware, edge count and node complexity. Record latency and frame timings before setting release budgets. No numeric performance promise is currently validated.

Official sources consulted 2026-09-20:
- [shadcn with Vite](https://ui.shadcn.com/docs/installation/vite)
- [Vite backend integration](https://vite.dev/guide/backend-integration)
- [React Flow accessibility](https://reactflow.dev/learn/advanced-use/accessibility)
- [Axum](https://docs.rs/axum/latest/axum/)
