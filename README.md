<h1 align="center">Azmuth</h1>

<p align="center">Draw a system. Send it traffic. Watch where it bends.</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#reading-the-screen">Reading the screen</a> ·
  <a href="#a-first-session">First session</a> ·
  <a href="#development">Develop</a> ·
  <a href="#build-and-deploy">Deploy</a> ·
  <a href="FEATURES.md">Roadmap</a> ·
  <a href="https://github.com/rak1337/azmuth-hld/issues">Report an issue</a>
</p>

[![CI](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml/badge.svg)](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

Azmuth is a system-design workbench in your browser. You describe how the parts of a system connect, push traffic through it, and watch a replay of what a real simulation engine reported: which part fills up first, where requests wait, and which ones get turned away.

Use it to learn system design, to explain an architecture to someone, or to compare two designs under the same load.

**Nothing to set up.** Azmuth is one static website. The simulation engine is written in Rust and compiled to WebAssembly, so it runs on your own device. There is no server, database or API key.

![The home screen: a system written one wire per line on the left, drawn as a schematic of boxes and wires on the right, with the primary database drawn inverted because it can't keep up at 50 requests a second](.github/assets/home.png)

![A video platform in Simulate: 25 boxes with their queues and busy workers, the busiest part drawn inverted, and the What happened column on the right naming it](.github/assets/simulate.png)

## Quick start

You need [Node.js](https://nodejs.org/en/download) 26.8.2 (see [.nvmrc](.nvmrc)) and [pnpm](https://pnpm.io/installation) 12.5.1 (`npm install -g pnpm@12.5.1`).

```sh
git clone https://github.com/rak1337/azmuth-hld.git
cd azmuth-hld
pnpm install --frozen-lockfile
pnpm dev:web
```

Open <http://127.0.0.1:5173>. The compiled engine is checked in, so you don't need Rust unless you change the engine.

## Reading the screen

Azmuth draws everything in black and white, so each mark has one meaning:

| You see | It means |
| --- | --- |
| **A box** | One part of the system: a service, database, cache, queue and so on. `x3` after a name means three copies. |
| **The bar inside a box** | How much of the run that part spent working. A full bar means it was busy the whole time. |
| **A dot moving along a wire** | A request the engine sent down that wire. The replay is slowed down so you can follow it. |
| **Ticks above a box** | Requests waiting their turn at that part. |
| **An inverted box (white on black)** | The bottleneck: the overloaded part where most work piled up or was turned away. If nothing was overloaded, it is simply the busiest part. |
| **What happened** | The plain-language verdict: which part limited the run, how many requests finished, were still unfinished or were turned away, and how long they took. |
| **Run details** | The raw numbers per workload, for when you want the table rather than the story. |
| **Try next** | Suggested next experiments, like *Send twice the traffic* or *Give the database more capacity*. |

The home screen, the inverted box, **What happened** and **Run details** always name the same bottleneck, because they all use one rule.

A run's **typical time** is the median: half the requests finished faster. **95% within** is the time that 95% of finished requests stayed under, which is usually the more honest number.

## A first session

### 1. Write a system and push traffic

The home screen is a live stress test. Pick an example, or type your own system into the editor, one wire per line:

```text
users -> api x3 -> orders db, cache   # x3 runs three copies; a comma fans out
api -publishes-> jobs                  # name the relationship between dashes
worker x2 -consumes-> jobs
payments (external)                    # pick a kind in brackets
```

Each part's kind is guessed from its name (`db`, `cache`, `queue`, `cdn` and so on). If the engine can't accept a line, it is underlined with the reason.

Drag the **Traffic** slider from *a trickle* to *a stampede*. Each time you let go, the engine runs your system and the diagram replays what happened. The headline tells you which part can't keep up and why, using that part's own numbers.

From there:

- **Replay this run** opens it in Simulate for a closer look.
- **Open in the workbench** opens it in Design so you can keep drawing.
- **Or start with a question** offers guided runs, such as *Where does a video platform slow down first?*

### 2. Look closer in Simulate

Simulate has three views, in the top right:

- **One request** follows a single request through every hop: travel, work and waiting.
- **All traffic** replays every request on one timeline. Play, pause or drag the timeline to see the queues at any moment. Click a box for its details.
- **What if** changes a part's capacity and compares the runs side by side. Watch the finished and turned-away counts as well as the times, because more capacity doesn't always help.

**Settings** sets the traffic level and run assumptions. **Run simulation** runs it again.

### 3. Draw your own in Design

Choose **Add components** on the home screen, or switch to **Design**. Drag parts from the **Components** drawer, connect their ports, and click the title to name your system. The simulation follows exactly the wiring you draw. The Design and Simulate tabs appear once your system has at least one part.

Boxes stay in the same place when you switch between Design and Simulate, so you can compare the drawing and the run directly.

### 4. Save and share

- **File → Save to this browser** keeps your system in this browser. A reload goes back to the home screen, so save first.
- **File → Open saved system** brings it back.
- **File → Export & more commands** exports PNG, SVG, Mermaid or the graph as JSON, or copies a share link.

The page follows your system's light or dark setting. The sun or moon in the header switches it, and your choice is remembered.

### Keyboard shortcuts

Press `?` to see them all. The ones you'll use most:

| Action | Keys |
| --- | --- |
| Commands | `⌘K` / `Ctrl K` |
| Open the components drawer (Design) | `A` or `/` |
| Add a component | `N`, or double-click the canvas |
| Select / pan | `V` / `H`, or hold Space |
| Rename a component | Double-click its name, or `F2` |
| Undo / redo | `⌘Z` / `⇧⌘Z` (`Ctrl` on Windows and Linux) |
| Play or pause the replay (Simulate) | `Enter` |
| Step through the replay | `←` / `→` |
| Jump to the next rejection or saturation | `R` / `S` |
| Walk through the system as a presentation | `W` |

## What you can model

- **Architecture:** clients, services, databases, caches, queues and workers, connected through explicit ports.
- **Capacity:** worker counts, service times, waiting queues, synchronous callers that hold a worker while they wait, and backpressure.
- **Traffic and networks:** several workloads at once, bursts, hot keys, propagation delay, payload size and bandwidth.
- **Caching and storage:** hits and misses, LRU and TTL, write-through and write-back, shard contention, and replica visibility.
- **Failures:** outages, deadlines, bounded retries, failover, circuit breakers and broker restarts.
- **Trade-offs:** side-by-side comparisons of capacity, cache size, bandwidth, key distribution and replication.

Seven editable reference systems ship with the app: a web service, video platform, streaming service, cloud control plane, code-hosting service, LLM chat product and LLM API product. The web service is built in; the other six are in [shared/examples](shared/examples). They illustrate common patterns and aren't copies of any company's real infrastructure.

### What the numbers do and don't tell you

Azmuth is a teaching model, not a load test or a sizing guarantee:

- Results follow from the service times, traffic, capacity and failures you declare. Change the assumptions and the answer changes.
- The replay shows only events the engine reported. Very large runs hit trace limits, which can leave gaps.
- Caches and replicas are logical models. The engine doesn't model stored values, consensus, elections, replica repair, real replication throughput or durability, and a wired read reply doesn't prove linearizability.

## How it works

```text
React UI  →  Web Worker  →  Rust engine compiled to WebAssembly
          ←  results and the trace of reported events
```

1. The Rust crates in `backend/` define the graph rules and the simulation. They are the single source of truth.
2. `pnpm engine:build` compiles them to WebAssembly in `frontend/src/engine/generated/`, and Vite bundles that with the UI.
3. Each run happens in a fresh Web Worker, off the UI thread. Cancelling a run ends the worker, and every run has a 60-second budget.
4. The UI replays the trace the engine returns. Box positions and layout live in the browser only and never go into the graph document.

The same Rust code can also run behind an optional HTTP API for development and tests. The website never falls back to a server.

```text
frontend/                 React application and browser tooling
  src/atlas/              Home screen: the one-wire-per-line editor, the live stress test, guided questions
  src/components/         Header, canvas, component cards and editing controls
  src/graph/              Graph state, layout, wire routing and the one-wire-per-line notation
  src/sim/                Replay, run state, settings, the run story, comparisons and capacity
  src/presentation/       Walk-through mode
  src/export/             PNG, SVG, Mermaid, graph JSON and share links
  src/tools/              Keyboard shortcuts and canvas tools
  src/workbench/          Which panel, sheet and drawer is on screen, as a state machine
  src/engine/             Worker transport and the compiled engine
  ui/                     Shared controls, icons and design tokens (the only place colours are defined)
  tests/                  Browser journeys (e2e/, browser-only/) and benchmarks
  tools/                  Engine build and validator generation
backend/                  The Rust implementation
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

## Development

The everyday checks:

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
| Browser journeys against the local API | `pnpm e2e` |
| Browser journeys against the static site | `pnpm e2e:browser` |
| Production build (engine and UI) | `pnpm build:production` |

**Rust** is needed only to change the engine, run the HTTP API or run `pnpm e2e`. Install [Rust](https://rustup.rs/) 1.94.0 (pinned by [rust-toolchain.toml](rust-toolchain.toml)), then add the WebAssembly target once:

```sh
rustup target add wasm32-unknown-unknown
```

`wasm-pack` is a dev dependency, so you don't install it yourself.

**Browser journeys** need Playwright's Chromium once:

```sh
pnpm exec playwright install chromium
```

`pnpm e2e` builds the app, serves it on port 5173 and starts the local API on port 8080, so both ports must be free. The API runs at most two engine jobs at a time and answers extra ones with HTTP 503. The test helpers retry that answer, so a few 503 lines in the log are expected.

**The optional HTTP API.** Run `pnpm dev:api`, then `VITE_ENGINE_TRANSPORT=http pnpm dev:web` in another terminal. The UI then calls the engine over `/api` instead of a Web Worker. Settings are in [backend/.env.example](backend/.env.example). Keep the API on loopback.

**Generated files** in `frontend/src/engine/generated/`, `frontend/src/graph/generated/` and `shared/contracts/` come from the Rust contract. Regenerate them with the commands above instead of editing them.

**CI** runs four jobs on every pull request: `rust` (format, Clippy, tests), `web` (production build, engine parity, typecheck, lint, unit tests, generated-file checks), `e2e` (browser journeys) and `integrity` (repository checks).

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Port 5173 is in use` | Another dev server or `pnpm e2e` is running. Stop it; the port is fixed so the tests and the API proxy agree on it. |
| `pnpm install` refuses the lockfile or the pnpm version | Install pnpm 12.5.1 and check that `node --version` matches `.nvmrc`. |
| Engine changes don't show up | Run `pnpm engine:build`, then reload. The UI uses the checked-in WebAssembly until you rebuild it. |
| `pnpm e2e` can't find a browser | Run `pnpm exec playwright install chromium`. |

## Build and deploy

```sh
pnpm build
pnpm --filter @azmuth-hld/web preview
```

The preview runs at <http://127.0.0.1:4173>. After Rust changes, use `pnpm build:production` to rebuild the engine and UI together.

The public site is <https://azmuth.rakshak.dev>, served over HTTPS only. To deploy, upload **`frontend/dist/`** to a static host that terminates TLS and redirects HTTP to HTTPS:

- Include the worker and `.wasm` files, serve WebAssembly as `application/wasm`, and leave `VITE_ENGINE_TRANSPORT` unset.
- `frontend/public/_headers` sets `Strict-Transport-Security` and `upgrade-insecure-requests`, and `_redirects` sends every path to the app. Cloudflare Pages and Netlify read both; on another host, set the same headers and fallback yourself.
- `.dev` domains are on the browsers' HSTS preload list, so the site is never loaded over plain HTTP.
- Analytics runs only on `https://azmuth.rakshak.dev`, and only after the visitor allows it. The measurement ID is in [frontend/.env.production](frontend/.env.production); other optional settings are in [frontend/.env.example](frontend/.env.example).

## Contributing

[FEATURES.md](FEATURES.md) lists planned work and good first issues. [AGENTS.md](AGENTS.md) says where code belongs and which checks a change needs. Please open an [issue](https://github.com/rak1337/azmuth-hld/issues) before a large change.

## License

[Apache 2.0](LICENSE).
