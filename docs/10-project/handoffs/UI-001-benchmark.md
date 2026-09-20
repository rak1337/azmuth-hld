# UI-001 benchmark: deterministic 500-node graph

**Status:** record, immutable history. Never edit; add a new one.

This file is written by `tests/benchmark/benchmark.spec.ts`.

> **This is a single local measurement on one machine. It is NOT a release budget, a
> performance target or a promise.** No comparison across machines, browsers or code
> revisions is implied, and no acceptance threshold is derived from it.

## How to reproduce

```sh
pnpm --filter @azmuth-hld/web benchmark
```

The journey opens `/?benchmark=500`, which seeds a deterministic graph built by
`createSeededGraph` in `apps/web/src/graph/model.ts`: no randomness and no clock input.

- Nodes: 500 (every node kind `service`, configuration `replicas=1`)
- Edges: 499 (every edge relationship `calls`, a linear chain)
- Edge count rendered in the DOM at measurement time: 499

## Environment

| Item | Value |
| --- | --- |
| Date (UTC) | 2026-09-20T13:30:05.707Z |
| Command | pnpm --filter @azmuth-hld/web benchmark |
| Node.js | v26.8.2 |
| Browser | chromium 153.0.8010.12 |
| Playwright | 1.63.0 |
| CPU | Apple M4 |
| CPU cores | 10 |
| Total RAM | 16.0 GiB |
| Viewport | 1280x720 (devicePixelRatio 1) |

## Measurements

`time to 500 node elements` polls with `requestAnimationFrame` from document start until the
canvas contains 500 `.react-flow__node` elements, so it includes script evaluation, graph seeding,
React render and React Flow's first layout. It is not a first-paint or first-contentful-paint
number.

| Measurement | Value |
| --- | --- |
| Time from document start to 500 rendered node elements | 321.00 ms |
| Interaction frame samples (one zoom step each) | 12 |
| Frame delta min | 16.60 ms |
| Frame delta median | 16.70 ms |
| Frame delta mean | 16.67 ms |
| Frame delta max | 16.80 ms |

Frame deltas are `requestAnimationFrame`-to-`requestAnimationFrame` intervals measured while
dispatching alternating zoom wheel events on the canvas pane. Chromium in headless mode does not
wait for a display refresh, so these intervals are not equal to a display frame budget and must not
be read as frames-per-second on real hardware.

## What this does not establish

- It does not validate contract semantics or simulation behaviour: the seed is a rendering fixture.
- It does not cover a second browser, a second machine or a cold cache on a different host.
- It does not measure drag latency, tree interaction with 500 nodes, or memory.
- It is not evidence for any release budget; those require repeated, controlled measurement.
