# Azmuth HLD

A software-system intelligence platform connecting engineering knowledge, architecture design, behavioral simulation and evidence-based review through one System Graph.

**Stage: implementation resumed (BOOT-001).** The user resumed implementation on 2026-09-20 with scope limited to the BOOT-001 executable foundation under a recorded pre-code review override. Nothing from that candidate is integrated into `main` yet, and no deployment exists.

## Start here

1. [Agent contract](AGENTS.md)
2. [Project state](PROJECT_STATE.yaml)
3. [Current milestone](docs/10-project/milestones/M0.1.md)
4. [Canonical blueprint](docs/00-product/BLUEPRINT.md)
5. [Review policy](docs/09-engineering/REVIEW_POLICY.md)
6. [Harness setup and prompts](docs/09-engineering/HARNESSES.md)

Rust is fixed for the core/backend. React, Vite, shadcn/ui and React Flow are recommended for the browser workbench; see [stack decision](docs/10-project/decisions/ADR-0002-stack.md).

Run `python3 scripts/check_repo.py` for repository integrity (state references, local links, skill adapters). This is not application testing or review approval.

[Documentation map](docs/README.md) · [Roadmap](docs/10-project/ROADMAP.md) · [Skills](skills/INDEX.md) · [Local setup](docs/09-engineering/LOCAL_DEVELOPMENT.md)
