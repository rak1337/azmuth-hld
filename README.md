# Azmuth HLD

An experimental workbench for drawing a System Graph and running bounded, deterministic system simulations against it. The browser uses the Rust API for validation and simulation; graph layout stays in browser view state. Nothing is deployed.

## Repository map

| Path | Responsibility |
|---|---|
| `apps/web` | React/Vite frontend: canvas, editor state, playback, export and local share links |
| `apps/api` | Rust/Axum HTTP backend: health, graph validation, simulation and capacity routes |
| `crates/domain` | Rust System Graph types and authoritative semantic validation |
| `crates/simulation` | Rust deterministic model and trace generation |
| `packages/contracts` | Versioned JSON Schemas and generated TypeScript transport types |
| `packages/ui` | Shared frontend tokens and reusable UI controls |
| `content/architectures` | Versioned reference System Graph documents used by the workbench and validator |
| `tests/e2e` | Active Playwright browser journeys against the live frontend and API (`playwright.config.ts`) |
| `coordination` | Historical assignment/ownership records; current owner and handoff are in `PROJECT_STATE.yaml` |
| `skills`, `.agents/skills`, `.claude/skills` | Focused skills with Codex and Claude discovery links |
| `scripts` | Repository integrity and candidate verification commands |
| `infra` | Local-only infrastructure notes and scaffolding; no deployed environment |
| `docs/10-project` | Task packets, decisions, reviews, referenced evidence and handoffs; review history is retained |

The [short pending queue](PENDING_WORK.md) is the entry point for current work. Git retains removed, unreferenced screenshots.

## Run locally

Use Rust 1.94.0, Node 26.8.2 and pnpm 12.5.1 (pins are in `rust-toolchain.toml`, `.nvmrc` and `package.json`). From the repository root:

```sh
pnpm install
cargo run -p azmuth-hld-api
```

In another terminal:

```sh
pnpm dev:web
```

Open `http://127.0.0.1:5173`. The API listens at `127.0.0.1:8080` by default; Vite proxies browser API requests to it. Check port ownership before using the defaults. See [local development](docs/09-engineering/LOCAL_DEVELOPMENT.md) for alternate ports and failure behavior.

## Checks and current status

```sh
python3 scripts/check_repo.py
pnpm contracts:check
pnpm typecheck
pnpm lint
pnpm test
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
pnpm e2e
```

The active browser suite uses `playwright.config.ts`; `playwright.benchmark.config.ts` is a separate performance journey. Legacy milestone configs and fully skipped UI-001 specs have been removed; Git history retains them.

The large-graph reading view is integrated. A [current local-stack re-review](docs/10-project/reviews/2026-09-28-current-stack-rereview.md) resolved historical R01–R09 triggers on the integrated code; broader visual follow-up and public-exposure safeguards remain open. Consult [project state](PROJECT_STATE.yaml) and its named handoff for the exact current revision and review status. `check_repo.py` checks repository links and records, not application behavior or review approval.

[Agent contract](AGENTS.md) · [Documentation map](docs/README.md) · [Blueprint](docs/00-product/BLUEPRINT.md) · [Design standard](docs/02-ui/DESIGN_STANDARD.md)
