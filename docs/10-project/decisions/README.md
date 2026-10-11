# Decision records

**Status:** living index. Records below are immutable once accepted.

One file per decision. The project's numbering is its own and does not match the illustrative list in
the product blueprint. Superseded decisions stay in place and say what replaced them.

| ADR | Decision | Status |
|---|---|---|
| [ADR-0001](ADR-0001-monorepo.md) | Rust-first modular monorepo | Accepted |
| [ADR-0002](ADR-0002-stack.md) | Rust core and React browser workbench | Rust accepted; rest proposed |
| [ADR-0003](ADR-0003-domain-contract.md) | Domain and rendering separation | Accepted |
| [ADR-0004](ADR-0004-simulation.md) | Deterministic behavioural simulation | Accepted |
| [ADR-0005](ADR-0005-review-gates.md) | Review gates | Accepted |
| [ADR-0006](ADR-0006-scope.md) | Scope boundary | Accepted |
| [ADR-0007](ADR-0007-contract-generator.md) | Canonical contract source and generated transport types | Proposed, implemented; current generation reviewed in4f3c148 |
| [ADR-0008](ADR-0008-validation-boundary.md) | Semantic validation boundary | Proposed, implemented; current boundary reviewed in4f3c148 |
| [ADR-0009](ADR-0009-project-rename.md) | Project rename to Azmuth | Superseded by ADR-0010 |
| [ADR-0010](ADR-0010-corrected-name.md) | Corrected name: Azmuth HLD | Accepted, implemented |
| [ADR-0011](ADR-0011-graph-to-simulation-model.md) | Deriving a simulation model from a System Graph | Accepted, implemented in integrated simulation stack |
| [ADR-0012](ADR-0012-simulation-traces-and-replay.md) | Simulation traces and client-side replay | Accepted, implemented in integrated simulation stack |
| [ADR-0013](ADR-0013-component-vocabulary.md) | Component and relationship vocabulary 0.2.0 | Proposed, implemented at GRAPH-003 |

ADR-0007 and ADR-0008 were written at GRAPH-001 and GRAPH-002 and have always existed on the candidate
branches; they were missing from `main` only because `main` never received that stack. They were copied
verbatim from `3159597` on 2026-09-20, replacing a reconstruction that had been written in error.

New decisions start from [../templates/ADR.md](../templates/ADR.md).
