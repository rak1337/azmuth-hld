<h1 align="center">Azmuth</h1>

<p align="center">Draw a system. Send it traffic. Watch where it bends.</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#your-first-five-minutes">First five minutes</a> ·
  <a href="#development">Develop</a> ·
  <a href="#build-and-deploy">Deploy</a> ·
  <a href="FEATURES.md">Roadmap</a> ·
  <a href="https://github.com/rak1337/azmuth-hld/issues">Report an issue</a>
</p>

[![CI](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml/badge.svg)](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

Azmuth is a system-design workbench that runs in the browser. You draw how software fits together, give it traffic and capacity assumptions, and replay what the simulation engine reports: which part fills up first, which requests wait, and which get turned away. Use it to learn system design, explain an architecture, or compare two options under the same load.

It ships as **one static website**. The Rust simulation engine is compiled to WebAssembly and runs on your device, so you don't need a server, database or API key.

![The Azmuth home screen in black and white: a system written one wire per line on the left, drawn beside it as a schematic of boxes and square wires with the run's requests moving along them, and the part that can’t keep up shown as an inverted box under the engine's verdict](.github/assets/home.png)

![A video platform under load in Simulate, with the What happened summary](.github/assets/simulate.png)

## What you can explore

- **Architecture and request paths:** clients, services, databases, caches, queues and workers, connected through explicit ports.
- **Capacity and congestion:** worker counts, service times, waiting queues, callers held by synchronous calls, and backpressure.
- **Traffic and networks:** several workloads at once, bursts, hot keys, propagation delay, payload size and bandwidth.
- **Caching and storage:** hits and misses, LRU and TTL, write-through and write-back, shard contention, and logical replica visibility.
- **Failures and recovery:** outages, deadlines, bounded read retries, wired failover, circuit breakers and broker restarts.
- **Trade-offs:** controlled comparisons of capacity, cache size, bandwidth, key distribution and replication.

Seven editable reference systems ship with the app: a web service, video platform, streaming service, cloud control plane, code-hosting service, LLM chat product and LLM API product. The web service is built into the app, and the other six graph documents are in [shared/examples](shared/examples). They illustrate architectural patterns. They aren't copies of any company's real infrastructure.

## Quick start

You need:

| Tool | Version | When |
| --- | --- | --- |
| [Node.js](https://nodejs.org/en/download) | 26.8.2 (see [.nvmrc](.nvmrc)) | Always |
| [pnpm](https://pnpm.io/installation) | 12.5.1 | Always. `npm install -g pnpm@12.5.1` |
| [Rust](https://rustup.rs/) | 1.94.0 (pinned by [rust-toolchain.toml](rust-toolchain.toml)) | Only to change the engine, run the HTTP API or run browser journeys |

```sh
git clone https://github.com/rak1337/azmuth-hld.git
cd azmuth-hld
pnpm install --frozen-lockfile
pnpm dev:web
```

Open <http://127.0.0.1:5173>. The compiled engine is committed in the repository, so this works without Rust.

## Your first five minutes

1. **Write a system, then push some traffic.** The home screen is a live stress test. Pick an example, or write your own in the console, one wire per line:

   ```text
   users -> api x3 -> orders db, cache   # x3 runs three copies; a comma fans out
   api -publishes-> jobs                  # name the relationship between dashes
   worker x2 -consumes-> jobs
   payments (external)                    # pick a kind in brackets
   ```

   The kind of each part is guessed from its name (`db`, `cache`, `queue`, `cdn` and so on), and a line the engine can't accept is underlined with the reason. Drag the **Traffic** throttle from *a trickle* towards *a stampede*. Each time it settles, the engine runs your system in the browser and the schematic beside the console replays its trace slowly: the meter in each box is how much of the run that part spent working, a dot travels a wire each time the engine routes a request down it, and a tick above a box stands for each request waiting there. The part that can’t keep up, the overloaded part where the most requests piled up or were turned away, is drawn as an inverted box, and the readout explains why from that part’s own counts. Choose **Replay this run** to open it in Simulate, **Open in the workbench** to keep drawing in Design, or pick one of the guided questions further down, such as *Where does a video platform slow down first?*
2. **Read the result.** The **What happened** card names the part that limited the run and lists how many requests finished, were still in the system when the run ended or were turned away, plus the typical time and the time 95% of finished requests stayed within. The home screen and this card always name the same part. Its **Try next** list suggests the next experiment, such as *Send twice the traffic* or *Give … more capacity*.
3. **Change how you look at the run.** In **Simulate**, choose a view:
   - **One request** follows a single request through transfers, processing and waiting.
   - **All traffic** replays every request on a shared timeline. Play, pause or drag the timeline to see queues and busy workers at any moment, and select a part to see its details.
   - **What if** changes capacity and compares runs side by side. Watch finished, turned-away and unfinished work as well as time, because more capacity doesn't always help.

   Open **Settings** to choose the traffic level and run assumptions, then press **Run simulation**.
4. **Draw your own.** Choose **Add components** on the home screen, or switch to **Design**. Drag parts from the **Components** drawer, connect their ports, and click the title to name your system. The simulation follows exactly the wiring you draw.
5. **Light or dark.** Everything is black and white. The page follows your system's light or dark setting until you press the sun or moon in the header, and your browser remembers that choice.

Press `?` at any time to see every keyboard shortcut. The ones you'll use most:

| Action | Keys |
| --- | --- |
| Commands | `⌘K` / `Ctrl K` |
| Open the components drawer (Design) | `A` or `/` |
| Add a component at the drawing point | `N`, or double-click the canvas |
| Select / pan | `V` / `H`, or hold Space to pan |
| Rename a component | Double-click its name, or select it and press `F2` |
| Undo / redo | `⌘Z` / `⇧⌘Z` (`Ctrl` on Windows and Linux) |
| Play or pause a replay (Simulate) | `Enter` |
| Step through a replay | `←` / `→` |
| Jump to the next rejection or saturation | `R` / `S` |
| Walk through the system as a presentation | `W` |

### Saving and sharing

**File → Save to this browser** keeps your drawing in this browser's storage, and **File → Open saved system** brings it back. A reload starts at the home screen, so save first. **File → Export & more commands** exports PNG, SVG, Mermaid or the graph document as JSON, or copies a share link.

## Development

```sh
pnpm typecheck && pnpm lint && pnpm test   # TypeScript, ESLint and unit tests
cargo test --workspace                     # Rust engine and API
pnpm check:repo                            # Repository layout and local links
```

| Task | Command |
| --- | --- |
| Run the web app | `pnpm dev:web` |
| Rebuild the engine after Rust changes | `pnpm engine:build` |
| Check the native and WebAssembly engines agree | `pnpm engine:check` |
| Regenerate types after a contract change | `pnpm contracts:gen && pnpm validators:gen` |
| Browser journeys against the HTTP API | `pnpm e2e` |
| Browser journeys against the static site | `pnpm e2e:browser` |
| Production build (engine and UI) | `pnpm build:production` |

**Engine changes** need the WebAssembly target once:

```sh
rustup target add wasm32-unknown-unknown
```

`wasm-pack` is a dev dependency, so you don't install it yourself.

**Browser journeys** need Playwright's Chromium once:

```sh
pnpm exec playwright install chromium
```

`pnpm e2e` builds the app, serves it on port 5173 and starts the local API on port 8080, so it needs Rust and both ports free.

**The optional HTTP API.** Run `pnpm dev:api`, then in another terminal run `VITE_ENGINE_TRANSPORT=http pnpm dev:web`. The UI then calls the same Rust engine over `/api` instead of in a Web Worker. API settings are in [backend/.env.example](backend/.env.example). Keep the API on loopback.

**Generated files** in `frontend/src/engine/generated/`, `frontend/src/graph/generated/` and `shared/contracts/` come from the Rust contract. Regenerate them with the commands above; don't edit them by hand.

**CI** runs four jobs on every pull request: `rust` (format, Clippy, tests), `web` (production build, engine parity, typecheck, lint, unit tests, generated-file checks), `e2e` (browser journeys) and `integrity` (repository checks). Run the matching commands above before you push.

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Port 5173 is in use` | Another dev server or `pnpm e2e` is running. Stop it; the port is fixed so tests and the API proxy agree on it. |
| `pnpm install` refuses the lockfile or the pnpm version | Install the pinned pnpm with `npm install -g pnpm@12.5.1`, and check that `node --version` matches `.nvmrc`. |
| Engine changes don't show up in the browser | Run `pnpm engine:build`, then reload. The UI uses the committed WebAssembly until you rebuild it. |
| `pnpm e2e` can't find a browser | Run `pnpm exec playwright install chromium`. |

## How it works

```text
React UI → Web Worker → Rust engine compiled to .wasm
         ← structured results and reported trace events
```

The Rust domain and simulation crates define the rules. `backend/engine/` runs validation and simulation requests, and `backend/browser/` wraps it for WebAssembly. `pnpm engine:build` writes the bindings and binary into `frontend/src/engine/generated/`, and Vite bundles them with the UI. Each computation runs in a disposable Web Worker, off the UI thread. Cancelling a run terminates the worker, and each run has a 60-second budget.

The same Rust code powers the optional HTTP API. The browser build never falls back to a server. Canvas positions and layout are browser state and stay out of graph documents.

```text
frontend/                 React application and browser tooling
  src/atlas/              Home screen: the notation pad, the live stress test and guided questions
  src/components/         Workbench bar, canvas, component cards and editing controls
  src/graph/              Browser graph state, layout, routing and the one-wire-per-line notation
  src/sim/                Replay and run state, settings, evidence, comparisons, capacity
  src/presentation/       Walk-through mode
  src/export/             PNG, SVG, Mermaid, graph document and share links
  src/tools/              Workbench keyboard shortcuts and canvas tools
  src/workbench/          The surface state machine: which panel, sheet and library are on screen
  src/engine/             Worker transport and the compiled WebAssembly engine
  src/theme.ts            Light and dark mode
  ui/                     Shared UI controls, icons and design tokens
  tests/                  Browser journeys (e2e/, browser-only/) and benchmarks
  tools/                  Engine builds and validator generation
backend/                  Canonical Rust implementation
  domain/                 Graph model, validation and contract generation
  simulation/             Deterministic simulation and capacity models
  engine/                 Shared request execution
  browser/                WebAssembly entry points
  api/                    Optional HTTP transport
shared/
  contracts/              Generated types, schemas and contract fixtures
  examples/               Reference architecture documents
tools/                    Repository checks
```

### Model boundaries

Azmuth is a teaching model, not a production load test or a sizing guarantee. Results depend on the service times, traffic, capacity and failure assumptions you declare. Replay shows only events the engine reports, and trace limits can leave gaps.

Cache contents and replica visibility are logical models. The engine doesn't model stored values, consensus, elections, replica repair, physical replication throughput or real durability. Wired read replies and visibility thresholds don't establish linearizability. Large runs are limited by your device and the engine's bounded inputs.

## Build and deploy

```sh
pnpm build
pnpm --filter @azmuth-hld/web preview
```

The preview runs at <http://127.0.0.1:4173>. After Rust changes, run `pnpm build:production` instead of `pnpm build` to rebuild the engine and the UI together.

The public site is <https://azmuth.rakshak.dev>, and it is served over HTTPS only. Deploy the contents of **`frontend/dist/`** to a static host that terminates TLS and redirects HTTP to HTTPS:

- Include the worker and `.wasm` files, serve WebAssembly as `application/wasm`, and leave `VITE_ENGINE_TRANSPORT` unset.
- `frontend/public/_headers` sends `Strict-Transport-Security` and `upgrade-insecure-requests`, and `_redirects` sends every path to the app. Cloudflare Pages and Netlify read both files. On another host, set the same headers and fallback there.
- `.dev` domains are on the browsers' HSTS preload list, so browsers never load the site over plain HTTP, even on a first visit.
- Analytics runs only on `https://azmuth.rakshak.dev`, and only after the visitor allows it. The measurement ID is in [frontend/.env.production](frontend/.env.production); other optional settings are in [frontend/.env.example](frontend/.env.example).

## Contributing

Start with [FEATURES.md](FEATURES.md) for planned work and good starting points. [AGENTS.md](AGENTS.md) describes where code belongs and the checks a change needs. Open an [issue](https://github.com/rak1337/azmuth-hld/issues) before a large change.

## License

[Apache 2.0](LICENSE).
