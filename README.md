<h1 align="center">Azmuth</h1>

<p align="center">Draw a system. Connect its parts. Explore how it behaves.</p>

<p align="center">
  <a href="#getting-started">Quick start</a> ·
  <a href="#using-the-workbench">Usage</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#feature-tracker">Roadmap</a> ·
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

Open the local address printed by Vite (default: `127.0.0.1:5173`). The canvas starts empty. Choose **Add components** or **Load example**.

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

Save a drawing before reloading: a fresh page starts with an empty canvas.

| Action | Control |
| --- | --- |
| Open component library | **Components**, `A` or `/` in Design |
| Select / pan | `V` / `H`; hold Space to pan |
| Rename component | Double-click its name, or select it and press `F2` |
| Rename system | Click the title; Enter saves, Escape cancels |
| Undo / redo | `⌘Z` / `⇧⌘Z` on macOS |
| Fit graph | **Fit** |

### Simulate and compare

Switch to **Simulate**, open **Settings** to configure traffic and run assumptions, then run the simulation.

- **Data flow** follows a reported request through transfers, processing and waiting. Its animation is paced for readability; displayed engine timings remain the measured model timings.
- **Full run** replays all reported traffic on a shared timeline. Play, pause or seek to inspect queues and busy workers at a timestamp; select a component for details.
- **Levers** explores capacity assumptions and controlled comparisons. Compare completed, rejected and unfinished work as well as latency; a change may provide no benefit.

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
tools/                    Repository checks and focused agent skills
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

The next direction is **cloud-aware system-design simulation**: choose infrastructure, describe application behavior, apply traffic and understand what to improve across AWS, Google Cloud, Azure, Vercel, Cloudflare and conventional VPS deployments. These are proposed contributions, not claims about current capabilities. All items below are **open and unassigned**; existing generic simulation controls are a foundation rather than completed provider models.

| ID | Feature | First useful contribution | Depends on |
| --- | --- | --- | --- |
| CLOUD-01 | Shared resource profile framework | Define versioned compute, storage, network and scaling capabilities with provider-specific extensions, source/date and editable assumptions. Keep unlike services distinguishable. | — |
| AWS-01 | AWS resource and capacity profiles | A versioned catalog for EC2 instance families/sizes, ECS task CPU/memory, RDS classes and DynamoDB capacity modes. Show profile source/date and editable modeling assumptions. | CLOUD-01 |
| AWS-02 | Compute pressure and scaling | Model CPU, memory and network limits; EC2 instance counts; ECS tasks, placement limits and scaling delays. Explain which resource limits throughput. | AWS-01 |
| VPS-01 | Conventional VPS and self-hosted stacks | Configurable vCPU, RAM, disk IOPS and bandwidth profiles for generic or named VPS providers. Model reverse proxies, app processes, containers and colocated MySQL/PostgreSQL/Redis competing for one machine. | CLOUD-01 |
| VERCEL-01 | Vercel application hosting | Model static delivery, CDN caching, functions, cold starts, concurrency, execution limits and region-to-database latency. Start with a frontend → function → database example and dated plan assumptions. | CLOUD-01 |
| CF-01 | Cloudflare edge services | Model CDN cache hits/misses, Workers execution, origin load and regional paths; extend with explicit KV, D1, R2 and Durable Objects behavior. Start with cached versus uncached requests reaching an origin. | CLOUD-01 |
| GCP-01 | Google Cloud resource profiles | Add Compute Engine sizes, Cloud Run CPU/memory/concurrency and scaling, Cloud SQL capacity and Firestore access patterns. Start with one Cloud Run → Cloud SQL architecture. | CLOUD-01 |
| AZURE-01 | Azure resource profiles | Add Virtual Machines, App Service or Container Apps capacity/scaling, Azure SQL and Cosmos DB request/partition behavior. Start with one application → database architecture. | CLOUD-01 |
| DB-01 | MySQL / RDS query behavior | Model query mixes, connection pools, indexes versus scans, dataset size, buffer-cache hits, I/O and lock contention. Start with one documented MySQL workload. | AWS-01 |
| DB-02 | DynamoDB / NoSQL access patterns | Model item size, reads/writes, consistency choices, partition-key skew, hot partitions, capacity consumption and throttling. Keep service-specific behavior explicit. | AWS-01 |
| DATA-01 | Query and data workload editor | Define request paths with SQL-like query templates or NoSQL operations, data distributions, read/write ratios and payload sizes. Make clear which operations are modeled rather than executed. | DB-01 or DB-02 |
| TRAFFIC-01 | Realistic traffic scenarios | Reproducible arrival patterns, user sessions, bursts, daily curves and endpoint mixes; preview the offered load before running. | — |
| TRAFFIC-02 | Recorded traffic replay | Import sanitized traces or request logs, map routes to graph paths and replay their timing. Validate imports and surface missing fields and dropped records. | TRAFFIC-01 |
| OPT-01 | Optimization experiments | Compare instance/task sizes, indexes, pools, caching, partition keys and scaling policies under the same seeded workload. Report throughput, latency, errors and resource trade-offs. | AWS-02, DB-01 or DB-02 |
| CLOUD-02 | Cross-platform architecture comparisons | Replay the same workload against selected VPS, serverless, container and edge designs. Compare latency, saturation, scaling delays and optional dated cost estimates; expose differences in supported model behavior. | Two provider models, TRAFFIC-01, MODEL-01 |
| VIS-01 | Explain the bottleneck | Show engine-reported resource pressure, query waits and throttling on the relevant component or connection; connect each recommendation to observed evidence. | Relevant resource model |
| MODEL-01 | Calibration and model confidence | Add small reproducible benchmark fixtures, sensitivity checks and published assumptions. Distinguish measured inputs from estimates and show unsupported behavior. | Alongside each model |
| CONNECT-01 | Optional provider account imports | Start with AWS configuration and CloudWatch observations, then add Google Cloud, Azure, Vercel, Cloudflare or VPS telemetry adapters. Use explicitly authorized connectors, preview imported data and never embed account credentials in the static frontend. | Relevant provider model, MODEL-01 |
| CONNECT-02 | Optional real-environment experiments | A separate, opt-in runner for traffic against user-owned test environments, with explicit targets, bounded load, cancellation and cost visibility. | CONNECT-01, TRAFFIC-01 |

**Suggested order:** shared resource profiles and traffic scenarios → independently contributed provider, compute and database models → workload editing and comparisons → optional live integrations. Calibration and clear visualization belong with each model. The core workbench should continue to run as a static website without a cloud account; simulating a resource must not provision or contact one.

<details>
<summary><strong>How to pick up a feature</strong></summary>

Open an [issue](https://github.com/rak1337/azmuth-hld/issues/new) referencing its ID before starting, or check [existing issues](https://github.com/rak1337/azmuth-hld/issues) for work in progress. Propose a small first milestone, its assumptions, supported behavior and acceptance criteria. Link the issue from your pull request; update this table when a milestone is merged, leaving unfinished scope visible.

- Put resource semantics and deterministic simulation in `backend/domain/` and `backend/simulation/`; generate shared contracts from Rust.
- Put controls and explanations in `frontend/`, and small reproducible examples in `shared/examples/`.
- Include a normal case, an overload case and a comparison that demonstrates the modeled trade-off. Keep native and browser engine behavior aligned.
- Separate modeled service behavior from real-account integrations. Document limitations and data provenance; avoid claiming production accuracy from an uncalibrated profile.

</details>

## Development

See [available scripts](package.json) and [contribution guidance](AGENTS.md).

```sh
pnpm typecheck && pnpm lint && pnpm test
cargo test --workspace
pnpm engine:check      # Native / WebAssembly parity
pnpm e2e:browser       # Static-site browser journeys; requires Playwright Chromium
pnpm check:repo
```

After contract changes, run `pnpm contracts:gen` and `pnpm validators:gen`. Regenerate derived files rather than editing them directly.

For optional local HTTP development, run `pnpm dev:api` and, in another terminal, `VITE_ENGINE_TRANSPORT=http pnpm dev:web`. Server settings are in [backend/.env.example](backend/.env.example); keep the API on loopback.

## License

[Apache 2.0](LICENSE). Vendored skills retain their upstream licensing and attribution.
