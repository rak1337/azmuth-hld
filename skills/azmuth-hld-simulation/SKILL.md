---
name: azmuth-hld-simulation
description: Specify, implement or validate Azmuth HLD simulation behavior and metrics.
---

# azmuth-hld-simulation

Read docs/04-simulation/CONTRACT.md and ADR-0004. Bind results to graph/model versions, seed and workload. Use explicit deterministic event ordering, resource bounds and cancellation. Validate analytically tractable workloads, conservation, tie ordering and replay. Define latency samples, denominators and time units; no samples means unavailable. Report assumptions and uncertainty. Rendering may consume events but never drive causal metrics. Do not represent modeled results as measured production performance.

Paths above are relative to the Azmuth HLD repository root. Read the referenced canonical files rather than copying policies into this skill.
