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

## Quickstart (BOOT-001 candidate)

Pinned to Rust 1.94.0, Node 26.8.2 and pnpm 12.5.1.

    pnpm install
    cargo run -p azmuth-hld-api           # 127.0.0.1:8080
    pnpm --filter @azmuth-hld/web dev     # 127.0.0.1:5173, proxies /api to the API

Checks: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e`. The browser journey starts both servers itself. Nothing here is integrated into `main` yet; see [local development](docs/09-engineering/LOCAL_DEVELOPMENT.md) and [verification policy](docs/09-engineering/TESTING.md).

[Documentation map](docs/README.md) · [Roadmap](docs/10-project/ROADMAP.md) · [Skills](skills/INDEX.md) · [Local setup](docs/09-engineering/LOCAL_DEVELOPMENT.md)
