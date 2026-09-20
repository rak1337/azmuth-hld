# Azmuth HLD

A software-system intelligence platform connecting engineering knowledge, architecture design, behavioral
simulation and evidence-based review through one System Graph.

**Status: the implemented stack is integrated into `main`, unreviewed.** The M0.2-M0.5 stack, GRAPH-002 and the rename are now integrated into `main` (merge `2792681`) **without a Codex verdict**, under the user's recorded review deferral. No task is DONE and nothing is deployed. The user rejected the UI-001 surface and authorized a full workbench rebuild — UI-002, SIM-002 and UI-003 — which is authorized and not started. `PROJECT_STATE.yaml` is the live authorization index. `PROJECT_STATE.yaml` is the live authorization index.

## Start here

1. [Agent contract](AGENTS.md)
2. [Project state](PROJECT_STATE.yaml)
3. [Documentation map](docs/README.md)
4. [Current handoff](docs/10-project/handoffs/UI-002-handoff.md)
5. [Skills](skills/INDEX.md)

## Run it locally

- Repository integrity and documentation structure: `python3 scripts/check_repo.py`
- Rust: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`,
  `cargo test --workspace`
- Web: the pinned pnpm scripts for typecheck, lint, unit tests and Playwright journeys
- See [local development](docs/09-engineering/LOCAL_DEVELOPMENT.md). The DSH GUI owns port 3080; never reuse it.

`scripts/check_repo.py` is not application testing and not review approval.

[Blueprint](docs/00-product/BLUEPRINT.md) · [Roadmap](docs/10-project/ROADMAP.md) ·
[Backlog](docs/10-project/BACKLOG.md) · [Design standard](docs/02-ui/DESIGN_STANDARD.md)
