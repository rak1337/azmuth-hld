# GRAPH-002 measurement: worst-case validation

**Status:** record, immutable history. Never edit; add a new one.

> **This is a single local measurement on one machine. It is NOT a release budget, a performance target
> or a promise.** Nothing enforces a threshold from it, and no comparison across machines or revisions is
> implied.

## How to reproduce

```sh
cargo run --release -p azmuth-hld-domain --example measure_worst_case [edge-count]
```

The fixture has the maximum node count (5 000) with every node a `service` and every edge a `calls`
between `service` nodes, which the relationship matrix permits. It is therefore valid and exercises the
whole validation pass instead of failing early. `edge-count` defaults to the declared maximum (20 000).

## Environment

| Item | Value |
| --- | --- |
| Date (UTC) | 2026-09-20 |
| Toolchain | rustc 1.94.0 (4a4ef493e 2026-03-02), release profile |
| CPU | Apple M4, 10 cores |
| RAM | 16.0 GiB |
| Declared document limit | 2 097 152 bytes (2 MiB) |
| Declared collection maxima | 5 000 nodes, 20 000 edges |

## Measurements

| Nodes | Edges | JSON bytes | Within declared limit | Parse | Validate |
| --- | --- | --- | --- | --- | --- |
| 5 000 | 20 000 | 2 127 965 | **no** | 5.68 ms | 3.65 ms |
| 5 000 | 19 000 | 2 043 123 | yes | 3.43 ms | 2.19 ms |
| 5 000 | 18 000 | 1 958 281 | yes | 3.28 ms | 2.20 ms |

All three documents validate as `valid`. Validation is bounded by the declared collection and nesting
limits, so its cost grows with document size rather than with anything unbounded.

## Finding: the two declared limits cannot both be reached

**A document at the declared collection maxima does not fit inside the declared document limit.** At
5 000 nodes and 20 000 edges the serialized document is 2 127 965 bytes, which is 30 813 bytes above the
2 097 152-byte limit. Through `POST /graphs/validate` such a document is refused with **413 before it is
ever parsed**, so the collection maxima are not simultaneously reachable over the boundary.

This is not a defect in the route: refusing an oversized body early is exactly the intended behaviour.
It is an inconsistency between two constants that were declared independently, and it is recorded rather
than patched, because changing either constant is a contract change that needs review. Options for the
reviewer:

1. **Raise `MAX_DOCUMENT_BYTES`** to comfortably exceed a maximal document (roughly 2.3–2.5 MiB), keeping
   the collection maxima meaningful.
2. **Lower a collection maximum** so the maxima fit inside 2 MiB — around 19 000 edges on this encoding.
3. **Declare the maxima as independent upper bounds** that may not co-occur, and document that a document
   near both limits will be refused at the boundary.

The recommendation is option 1, because the byte limit exists to bound parsing work and the measured
parse cost at the maxima (5.68 ms) is small; but this belongs to the contract owner and the reviewer, not
to this task.

## What this does not establish

- It does not measure a real system, a real workload or a browser round-trip.
- It does not cover adversarial documents, which the domain limits are what bound.
- It says nothing about validation under concurrent requests, memory ceilings or a second machine.
- It is one run per row, not a distribution.
