<h1 align="center">Azmuth</h1>

<p align="center">Draw a system. Connect its parts. Explore how it behaves.</p>

<p align="center">
  <a href="#getting-started">Quick start</a> ·
  <a href="#using-the-workbench">Usage</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="FEATURES.md">Roadmap</a> ·
  <a href="#build-and-deploy">Deploy</a> ·
  <a href="https://github.com/rak1337/azmuth-hld/issues">Report an issue</a>
</p>

[![CI](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml/badge.svg)](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

Azmuth is a browser-based system-design workbench. Build an architecture on a dark, interactive canvas, define traffic and capacity assumptions, and replay the resulting request flow. Use it to learn system-design concepts, explain architecture decisions, and compare alternatives under the same workload.

The application runs as **one static website**. Its Rust simulation engine is bundled as WebAssembly and runs on the visitor’s device. No VPS, API server, database or AI key is required.

![Azmuth system-design canvas](.github/assets/workbench.png)

## What you can explore

- **Architecture and request paths:** services, clients, databases, caches, queues and workers connected with explicit relationships.
- **Capacity and congestion:** worker counts, service times, waiting queues, synchronous caller occupancy and backpressure.
- **Traffic and networks:** multiple workloads, bursts, hot keys, propagation delay, payload size and bandwidth.
- **Caching and storage:** cache hits and misses, LRU/TTL, write-through and write-back, shard contention and logical replica visibility.
- **Failures and recovery:** outages, deadlines, bounded read retries, wired failover, circuit breakers and broker restarts.
- **Trade-offs:** controlled comparisons of worker capacity, cache size, wire bandwidth, key distribution and replication assumptions.

Start with your own drawing or an editable example: a web service, video platform, streaming service, cloud control plane, code-hosting service or LLM product. Browse the [reference architectures](shared/examples). Reference systems illustrate architectural patterns; they do not claim to reproduce any company’s infrastructure.

## Getting started

Install [Node.js 26.8.2](https://nodejs.org/en/download) and [pnpm 12.5.1](https://pnpm.io/installation) (versions are pinned in the repository).

```sh
git clone https://github.com/rak1337/azmuth-hld.git
cd azmuth-hld
pnpm install --frozen-lockfile
pnpm dev:web
```

Open the local address printed by Vite (default: `127.0.0.1:5173`). The first screen offers guided questions and example systems to open, or choose **Add components** to start your own.

Rust is not needed to run the frontend with the committed browser engine. To change or rebuild the engine, install the pinned [Rust 1.94.0 toolchain](https://rustup.rs/) and the WebAssembly target:

```sh
rustup target add wasm32-unknown-unknown
pnpm engine:build
```

## Using the workbench

### Design a system

1. Add components from the collapsible library by clicking or dragging them onto the canvas.
2. Connect their ports to declare relationships. Simulation follows the actual supported wiring.
3. Move components, arrange the graph and adjust component settings as needed.
4. Click the system title to name it. Rename individual components in place when you are ready.
5. Use **File** to save/load your work or export PNG, SVG or Mermaid.

Save a drawing before reloading: a fresh page starts at the home screen with an empty canvas.

| Action | Control |
| --- | --- |
| Open component library | **Components**, `A` or `/` in Design |
| Select / pan | `V` / `H`; hold Space to pan |
| Rename component | Double-click its name, or select it and press `F2` |
| Rename system | Click the title; Enter saves, Escape cancels |
| Undo / redo | `⌘Z` / `⇧⌘Z` on macOS |
| Fit graph | **Fit** |

### Simulate and compare

Switch to **Simulate**, open **Settings** to choose a traffic level and run assumptions, then run the simulation. The **What happened** card sums up each run from the engine’s reported figures and suggests the next experiment.

- **One request** follows a reported request through transfers, processing and waiting. Its animation is paced for readability; displayed engine timings remain the measured model timings.
- **All traffic** replays all reported traffic on a shared timeline. Play, pause or seek to inspect queues and busy workers at a timestamp; select a component for details.
- **What if** explores capacity assumptions and controlled comparisons. Compare completed, rejected and unfinished work as well as latency; a change may provide no benefit.

Use saved patterns and mixed workloads to compare paths under shared resources. Queue limits bound waiting places separately from busy workers. Database shard settings declare lanes; enable the workload’s shard study or request keys to exercise them. Advanced policies apply only when explicitly configured and supported by the wired graph.

## Architecture

```text
frontend/                 React application and browser tooling
  src/components/         Canvas, component cards and editing controls
  src/graph/              Browser graph state, layout and routing
  src/sim/                Replay and run state; settings/, evidence/, comparisons/, capacity/
  src/engine/             Worker transport and bundled WebAssembly runtime
  ui/                     Shared UI controls, icons and design tokens
  tests/                  Browser journeys and performance checks
  tools/                  Engine builds and validator generation
backend/                  Canonical Rust implementation
  domain/                 Graph model, validation and contract generation
  simulation/             Deterministic simulation and capacity models
  engine/                 Shared validation/simulation request execution
  browser/                WebAssembly entry points
  api/                    Optional HTTP transport
shared/
  contracts/              Generated types, schemas and contract fixtures
  examples/               Reference architecture documents
tools/                    Repository checks
```

### How Rust runs inside the UI

The Rust domain and simulation crates define the rules. `backend/engine/` exposes shared request execution, and `backend/browser/` wraps it for WebAssembly.

```text
React UI → Web Worker → Rust engine compiled to .wasm
         ← structured results and reported trace events
```

`pnpm engine:build` uses `wasm-pack` to compile the Rust browser crate and writes its JavaScript bindings, type declarations and binary into `frontend/src/engine/generated/`. Vite bundles that runtime and the worker with the UI. The deployed host serves those files; computation runs locally in a disposable Web Worker so it stays off the UI thread. Cancellation terminates the worker, and each computation has a 60-second budget.

The same Rust implementation also powers the optional HTTP API. Browser mode does not fall back to a server. Rust generates shared transport types and browser validation artifacts; generated files should be regenerated rather than edited by hand. Canvas positions and layout remain browser state, outside graph documents.

### Model boundaries

Azmuth is an educational model, not a production load test or infrastructure sizing guarantee. Results depend on declared service times, traffic, capacity and failure assumptions. Replay displays reported events; trace limits can leave observation coverage incomplete.

Cache contents and replica visibility are logical models. The engine does not model stored application values, consensus, elections, replica repair, physical replication throughput or real durability guarantees. Explicitly wired read replies and visibility thresholds do not establish linearizability. Large runs are limited by the visitor’s device and the engine’s bounded inputs.

## Build and deploy

```sh
pnpm build
pnpm --filter @azmuth-hld/web preview --port 4173
```

Open the preview address printed in the terminal (port `4173`). After Rust changes, use `pnpm build:production` to rebuild the engine and UI together.

Deploy the contents of **`frontend/dist/`** to any HTTPS static host. Include the worker and `.wasm` assets, serve WebAssembly as `application/wasm`, and leave `VITE_ENGINE_TRANSPORT` unset. No backend server is required. Optional environment settings are documented in [frontend/.env.example](frontend/.env.example).

## Feature tracker

See the [feature tracker](FEATURES.md) for planned cloud simulation features, dependencies and contribution starting points.

## Development

See [available scripts](package.json) and [contribution guidance](AGENTS.md).

```sh
pnpm typecheck && pnpm lint && pnpm test
cargo test --workspace
pnpm engine:check      # Native / WebAssembly parity
pnpm e2e               # Browser journeys: production build, local API; requires Playwright Chromium
pnpm e2e:browser       # Static-site browser journeys; requires Playwright Chromium
pnpm check:repo
```

After contract changes, run `pnpm contracts:gen` and `pnpm validators:gen`. Regenerate derived files rather than editing them directly.

For optional local HTTP development, run `pnpm dev:api` and, in another terminal, `VITE_ENGINE_TRANSPORT=http pnpm dev:web`. Server settings are in [backend/.env.example](backend/.env.example); keep the API on loopback.

## License

[Apache 2.0](LICENSE). Vendored skills retain their upstream licensing and attribution.
