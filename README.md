<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
  <img src=".github/assets/logo-light.svg" width="72" height="72" alt="Azmuth logo: two boxes wired up into an A, the right one drawn inverted as the bottleneck">
</picture>

<h1>Azmuth</h1>

<p><strong>Draw a system. Send it traffic. Watch where it bends.</strong></p>

<p>
  <a href="https://azmuth.rakshak.dev"><strong>Try it in your browser</strong></a> ·
  <a href="#quick-start">Run it locally</a> ·
  <a href="#a-first-session">First session</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#development">Develop</a> ·
  <a href="FEATURES.md">Roadmap</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

[![CI](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml/badge.svg)](https://github.com/rak1337/azmuth-hld/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

</div>

Azmuth is a system-design workbench in your browser. You describe how the parts of a system connect, push traffic through it, and watch a replay of what a real simulation engine reported: which part fills up first, where requests wait, and which ones get turned away.

Use it to learn system design, to explain an architecture to someone, or to compare two designs under the same load.

- **Nothing to set up.** One static website. The engine is Rust compiled to WebAssembly and runs on your own device: no server, database or API key.
- **A real engine, not an animation.** A deterministic discrete-event simulation decides every queue, wait and rejection. The replay shows only the events it reported.
- **One named bottleneck.** The diagram, the verdict and the raw numbers all apply the same rule, so they always name the same part.
- **A field guide on the same engine.** **Learn** (`#/learn`) is eight short, step-by-step chapters, from one request end to end through copies, caches, replicas and async queues. Every number in a chapter is an engine run, so moving a chapter's slider gives a true answer, and any step opens in the **Lab** (the workbench) to keep going. **Cheatsheets** (`#/learn/sheets`) put each chapter on one page: its rules of thumb, and a table of what every step and every slider setting measured, run fresh by the engine. The two share one top bar: switching keeps your chapter step, your design with its undo history, and your run settings, and a chapter opened over a design leaves that design one Undo away.

![The home screen: a system written one wire per line on the left, drawn as a schematic of boxes and wires on the right, with the primary database drawn inverted because it can't keep up at 50 requests a second](.github/assets/home.png)

## Quick start

The fastest way is the hosted site: **<https://azmuth.rakshak.dev>**.

To run it from source you need [Node.js](https://nodejs.org/en/download) 26.8.2 (see [.nvmrc](.nvmrc)) and [pnpm](https://pnpm.io/installation) 12.5.1:

```sh
npm install -g pnpm@12.5.1
git clone https://github.com/rak1337/azmuth-hld.git
cd azmuth-hld
pnpm install --frozen-lockfile
pnpm dev:web
```

Open <http://127.0.0.1:5173>. You should see the home screen with an example system; drag the **Traffic** slider and the diagram replays a run.

> [!TIP]
> The compiled engine is checked in, so you don't need Rust unless you change the engine.

## A first session

**1. Write a system and push traffic.** The home screen is a live stress test. Pick an example, or type your own system, one wire per line:

```text
users -> api x3 -> orders db, cache   # x3 runs three copies; a comma fans out
api -publishes-> jobs                  # name the relationship between dashes
worker x2 -consumes-> jobs
payments (external)                    # pick a kind in brackets
```

Each part's kind is guessed from its name (`db`, `cache`, `queue`, `cdn` and so on). If the engine can't accept a line, it is underlined with the reason. Drag **Traffic** from *a trickle* to *a stampede*; each time you let go, the engine runs your system and the headline names the part that can't keep up, using that part's own numbers.

From there, **Replay this run** opens it in Simulate, **Open in the workbench** opens it in Design, and **Or start with a question** offers guided runs such as *Where does a video platform slow down first?*

**2. Look closer in Simulate.** Three views, top right:

| View | What it shows |
| --- | --- |
| **One request** | A single request through every hop: travel, work and waiting. |
| **All traffic** | Every request on one timeline. Play, pause or drag to see the queues at any moment; click a box for details. |
| **What if** | Change a part's capacity and compare runs side by side. Watch the finished and turned-away counts as well as the times: more capacity doesn't always help. |

**Settings** sets the traffic level and run assumptions. **Run simulation** runs it again.

![A video platform in Simulate: 25 boxes with their queues and busy workers, the busiest part drawn inverted, and the What happened column on the right naming it](.github/assets/simulate.png)

**3. Draw your own in Design.** Choose **Add components** on the home screen, or switch to **Design**. Drag parts from the **Components** drawer, connect their ports, and click the title to name your system. The simulation follows exactly the wiring you draw, and boxes stay put when you switch between Design and Simulate.

**4. Save and share.** Use the **File** menu:

- **Save to this browser** keeps your system here. A reload goes back to the home screen, so save first.
- **Open saved system** brings it back.
- **Export & more commands** exports PNG, SVG, Mermaid or graph JSON, or copies a share link.

<details>
<summary><strong>Keyboard shortcuts</strong> (press <code>?</code> in the app for all of them)</summary>

| Action | Keys |
| --- | --- |
| Commands | `⌘K` / `Ctrl K` |
| Open the components drawer (Design) | `A` or `/` |
| Add a component | `N`, or double-click the canvas |
| Select / pan | `V` / `H`, or hold Space |
| Rename a component | Double-click its name, or `F2` |
| Undo / redo | `⌘Z` / `⇧⌘Z` (`Ctrl` on Windows and Linux). The last 200 edits are kept, and undoing past an opened design or import also restores the run settings it brought. |
| Play or pause the replay (Simulate) | `Enter` |
| Step through the replay | `←` / `→` |
| Jump to the next rejection or saturation | `R` / `S` |
| Walk through the system as a presentation | `W` |

</details>

## Reading the screen

Everything is black and white, so each mark has one meaning. The sun or moon in the header switches light and dark; your choice is remembered.

| You see | It means |
| --- | --- |
| **A box** | One part of the system: a service, database, cache, queue and so on. `x3` after a name means three copies. |
| **The bar inside a box** | How much of the run that part spent working. Full means busy the whole time. |
| **A dot moving along a wire** | A request the engine sent down that wire, slowed down so you can follow it. |
| **Ticks above a box** | Requests waiting their turn at that part. |
| **An inverted box** (white on black) | The bottleneck: the overloaded part where most work piled up or was turned away. If nothing was overloaded, simply the busiest part. |
| **What happened** | The verdict: which part limited the run, how many requests finished, were unfinished or turned away, and how long they took. |
| **Run details** | The raw numbers per workload. If the engine stopped the run before its end (it ran out of its event budget, or a request passed too many hops or visits), a row says when and why, and no target is judged on it. |
| **Try next** | Suggested experiments, like *Send twice the traffic* or *Give the database more capacity*. |

**Typical time** is the median: half the requests finished faster. **95% within** is the time 95% of finished requests stayed under, which is usually the more honest number. In the Design review a percentile carries the number of finished requests it was read from (`n`), and says how many were still queued at the end, because those are not in it.

## Reviewing a design

**Review** in the Lab's top bar (or *Design review* in the command palette, `⌘K`) opens the questions a design review asks. Every answer comes from engine runs on your design and your run settings, with the same seed, so two answers can be compared.

| Tab | What it answers |
| --- | --- |
| **Targets** | Does this run meet a p99, an error budget and a throughput floor, and does it keep up (no more requests left unfinished at the end than one p99's worth of throughput)? A p99 from fewer than 100 finished requests is not judged, and the turned-away share is exact, so one request in 3 000 still misses a zero budget. Pin a run as a baseline, change the design or the settings, and read both side by side. |
| **Capacity & cost** | How many copies of one part keep p99 under the target at a given load, or why no number does (another part binds first). The solver runs steady load at the rate it shows, says when that rate was rounded to a whole-millisecond interval, and sets the run's own workloads aside. What the design costs a month, at prices you can edit. |
| **Failures** | The same traffic through a healthy, failed, slow and protected dependency: an outage, a slow dependency, a retry storm, a circuit breaker, a deadline and a failover. Any drill can become the run, so you can watch it. |
| **Traffic** | Steady, burst and daily-curve shapes with a preview of the offered load, Poisson or fixed arrivals, a slow tail of service times, and autoscaling with a reaction delay. An endpoint mix splits the load across the routes to each place a request ends (say 60% cache, 30% database, 10% replica), runs them together and reports each route's p99 and turned-away count. When the run carries its own workloads (an imported trace replay, a mix or a shape), the tab opens with what each one will send: its route, arrival count and offered rate over the run, all on one scale, and **Back to steady load** clears them. **Replay a request log** sends the open design the traffic a web server logged (Nginx or Apache access logs, load-balancer logs, or JSON lines with a time and a path), at the times it logged it: ids in paths collapse (`/orders/42` reads as `/orders/:id`), each endpoint goes down the route whose end it names (`/orders/:id` to *orders db*), the rest follow the main flow, and a table shows where each endpoint went. The log is read in the browser and never sent anywhere. **User sessions** model people rather than single requests: sessions start at a set rate and take a list of steps (each a route), pausing between them, with a share going on at each step. The section shows requests per session, the load once every step is under way and the sessions in progress at once, and runs each step as its own workload. A **cold start** begins every session with the run, as after a launch or an outage, so later steps send nothing until their pauses have passed. A traffic window with an interval of 0 is quiet. When two workloads arrive in the same millisecond at a full queue, the seed decides which goes first, so neither always wins. |
| **Assumptions** | What every figure rests on, how much p99 moves when each one changes (sensitivity, which also lists the arrivals each row really sent), benchmark fixtures that hold the engine to queueing theory (D/D/1 exactly, M/D/1 within 15%), and what the engine does not model. |

Tail latency is reported down to p99.9 wherever the run has enough completed requests: p99 is judged from 100, p99.9 is shown from 1 000.

### Bring a design in, check it in CI

- **Import** (command palette): *Import a Terraform plan or OpenTelemetry trace…* reads `terraform show -json plan.out` or an OTLP JSON trace export and opens the design it describes. Terraform resources become parts and are wired through listeners, target groups, task definitions and event-source mappings; copy counts come from the planned values. A trace gives services from `service.name`, copies from distinct `service.instance.id`, and stores and queues from client and producer spans. It also sets the run's service times from the trace: each service's median self time (its handled spans minus the time its calls covered) and each store's median client-span time, one value per kind. A trace export with 10 or more user requests is also replayed: each request's route (followed down its deepest call) becomes a workload, and traffic windows send its requests at the times the trace recorded, each within one slot (a 32nd of the run, up to its first 60 s, made coarser only when a route needs more windows than the engine takes), with quiet windows between. Replays keep that timing with even arrivals; random spacing scatters each window's requests. The import says which resources it skipped. Check the result: an import is a starting point, not a measurement.
- **CI check**: *Download CI check* (Targets tab) writes `<graph>.azmuth-check.json`, holding the exact engine request and the targets. Commit it next to the design, and `azmuth-check` runs it through the same engine. It exits 0 when every target passes, 1 when one fails or can't be judged (a run the engine stopped early is never judged), and 2 when a file can't be read or the engine refuses it.

```sh
cargo run -q -p azmuth-hld-engine --bin azmuth-check -- designs/*.azmuth-check.json
```

```yaml
# .github/workflows/design.yml
on: [pull_request]
jobs:
  design-targets:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/checkout@v4
        with: { repository: rak1337/azmuth-hld, path: azmuth }
      - uses: dtolnay/rust-toolchain@stable
      - run: cargo run -q -p azmuth-hld-engine --bin azmuth-check -- ../designs/*.azmuth-check.json
        working-directory: azmuth   # so its rust-toolchain.toml applies
```

## What you can model

| Area | Covered |
| --- | --- |
| Architecture | Clients, services, databases, caches, queues and workers, connected through explicit ports |
| Capacity | Worker counts, service times, waiting queues, synchronous callers that hold a worker while they wait, backpressure |
| Traffic and networks | Several workloads at once, bursts, hot keys, propagation delay, payload size, bandwidth |
| Caching and storage | Hits and misses, LRU and TTL, write-through and write-back, shard contention, replica visibility |
| Failures | Outages, deadlines, bounded retries, per-wire timeouts with retries and backoff (abandoned calls keep running), failover, circuit breakers, broker restarts |
| Trade-offs | Side-by-side comparisons of capacity, cache size, bandwidth, key distribution and replication |

Seven editable reference systems ship with the app: a web service (built in), plus a video platform, streaming service, cloud control plane, code-hosting service, LLM chat product and LLM API product in [shared/examples](shared/examples). They illustrate common patterns and aren't copies of any company's real infrastructure.

> [!IMPORTANT]
> Azmuth is a teaching model, not a load test or a sizing guarantee.
>
> - Results follow from the service times, traffic, capacity and failures you declare. Change the assumptions and the answer changes.
> - The replay shows only events the engine reported. Very large runs hit trace limits, which can leave gaps.
> - Caches and replicas are logical models. The engine doesn't model stored values, consensus, elections, replica repair, real replication throughput or durability, and a wired read reply doesn't prove linearizability.

## Diagnoses

A weekly incident built on a real Azmuth run. Each one gives the symptom, the constraints and the evidence, asks you to call the cause, and then reveals the diagnosis. The request that produced it is saved next to the write-up.

| Date | Diagnosis | Topic |
| --- | --- | --- |
| 2026-11-29 | [The fix for slow orders took orders down](articles/2026-11-29-retries-that-took-orders-down/README.md) | timeouts, retries, queueing |
| 2026-11-30 | [Checkout refused 5,766 orders during a sale, then recovered the moment it ended](articles/2026-11-30-checkout-refused-the-sale/README.md) | autoscaling, warmup, bursts |

## How it works

```mermaid
flowchart LR
  UI["React UI<br/>(frontend/)"] -- "graph + workload" --> W["Web Worker<br/>(fresh per run)"]
  W --> E["Rust engine<br/>compiled to WebAssembly"]
  E -- "results + trace of reported events" --> W
  W --> UI
  E -. "same crates, optional" .-> API["HTTP API<br/>(backend/api, dev and tests)"]
```

1. The Rust crates in `backend/` define the graph rules and the simulation. They are the single source of truth.
2. `pnpm engine:build` compiles them to WebAssembly in `frontend/src/engine/generated/`, and Vite bundles that with the UI.
3. Each run happens in a fresh Web Worker, off the UI thread. Cancelling ends the worker, and every run has a 60-second budget.
4. The UI replays the trace the engine returns. Box positions live in the browser only and never go into the graph document.

The same Rust code can also run behind an optional HTTP API for development and tests. The website never falls back to a server.

<details>
<summary><strong>Project layout</strong></summary>

```text
frontend/                 React application and browser tooling
  src/app/                The hash route (Learn or Lab), the shared place tabs, the lesson-to-Lab hand-off and what each place remembers
  src/learn/              The course: lessons, the lesson player, cheatsheets, the isometric stage and saved progress
  src/review/             Design review: targets, baseline comparison, capacity solver, cost, failure drills, traffic shapes, endpoint mix, user sessions, sensitivity, benchmark fixtures, imports and the CI check file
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
  engine/                 Shared request execution, and the azmuth-check CI binary
  browser/                WebAssembly entry points
  api/                    Optional HTTP transport
shared/
  contracts/              Generated types, schemas and contract fixtures
  examples/               Reference architecture documents
tools/                    Repository checks and the simulate-fixture refresher
```

</details>

## Development

| You want to | You need |
| --- | --- |
| Change the UI | Node.js 26.8.2 and pnpm 12.5.1 |
| Change the engine, run the HTTP API or run `pnpm e2e` | Also [Rust](https://rustup.rs/) 1.94.0 (pinned by [rust-toolchain.toml](rust-toolchain.toml)) and the WebAssembly target |
| Run browser journeys | Also Playwright's Chromium |

```sh
rustup target add wasm32-unknown-unknown   # once, for engine work
pnpm exec playwright install chromium      # once, for browser journeys
```

`wasm-pack` is a dev dependency, so you don't install it yourself.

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
| Regenerate types after a contract change | `pnpm contracts:gen && pnpm validators:gen`; after an engine response change, run `cargo run -q -p azmuth-hld-engine --example export_response_schema` first |
| Refresh the recorded simulate fixtures after the engine's not-modelled list changes | `cargo run -q -p azmuth-hld-simulation --example export_trace_schema && python3 tools/refresh_sim_fixtures.py` |
| Browser journeys against the local API | `pnpm e2e` |
| Browser journeys against the static site | `pnpm e2e:browser` |
| Production build (engine and UI) | `pnpm build:production` |

> [!WARNING]
> Files in `frontend/src/engine/generated/`, `frontend/src/graph/generated/` and `shared/contracts/` are generated from the Rust contract. Regenerate them with the commands above; never edit them by hand.

`pnpm e2e` builds the app, serves it on port 5173 and starts the local API on port 8080, so both ports must be free. The API runs at most two engine jobs at a time. An extra request waits up to 10 s for a free job and is then answered with HTTP 503, and a run whose caller has gone away stops instead of finishing for no one. The test helpers retry a 503, so a few 503 lines in the log are expected. Canvas tests wait for the canvas to stop moving (`tests/e2e/helpers/settle.ts`) rather than for a fixed time, and `pnpm e2e:browser` also replays an imported trace through the WebAssembly engine with every API route blocked.

<details>
<summary><strong>Running against the optional HTTP API</strong></summary>

```sh
pnpm dev:api
```

Then, in another terminal:

```sh
VITE_ENGINE_TRANSPORT=http pnpm dev:web
```

The UI then calls the engine over `/api` instead of a Web Worker. Settings are in [backend/.env.example](backend/.env.example). Keep the API on loopback.

</details>

**CI** runs four jobs on every pull request: `rust` (format, Clippy, tests), `web` (production build, engine parity, typecheck, lint, unit tests, generated-file checks), `e2e` (browser journeys) and `integrity` (repository checks).

<details>
<summary><strong>Troubleshooting</strong></summary>

| Symptom | Fix |
| --- | --- |
| `Port 5173 is in use` | Another dev server or `pnpm e2e` is running. Stop it; the port is fixed so the tests and the API proxy agree on it. |
| `pnpm install` refuses the lockfile or the pnpm version | Install pnpm 12.5.1 and check that `node --version` matches `.nvmrc`. |
| Engine changes don't show up | Run `pnpm engine:build`, then reload. The UI uses the checked-in WebAssembly until you rebuild it. |
| `pnpm e2e` can't find a browser | Run `pnpm exec playwright install chromium`. |

</details>

## Build and deploy

```sh
pnpm build
pnpm --filter @azmuth-hld/web preview
```

The preview runs at <http://127.0.0.1:4173>. After Rust changes, use `pnpm build:production` to rebuild the engine and UI together.

The public site, <https://azmuth.rakshak.dev>, is served over HTTPS only from Cloudflare Workers static assets. Cloudflare Workers Builds runs `pnpm build:cloudflare` on every push to `main` and deploys **`frontend/dist/`** with [`wrangler.jsonc`](wrangler.jsonc); other branches get a preview URL. The build also writes `version.json`, and an open tab shows a *Reload* notice when a newer build is live. To host it elsewhere, upload `frontend/dist/` to any static host that terminates TLS.

<details>
<summary><strong>Static hosting checklist</strong></summary>

- Include the worker and `.wasm` files, serve WebAssembly as `application/wasm`, and leave `VITE_ENGINE_TRANSPORT` unset.
- `frontend/public/_headers` sets `Strict-Transport-Security` and `upgrade-insecure-requests`, and `_redirects` sends every path to the app. Cloudflare Pages and Netlify read both; on another host, set the same headers and fallback yourself.
- `.dev` domains are on the browsers' HSTS preload list, so the site is never loaded over plain HTTP.
- Analytics runs only on `https://azmuth.rakshak.dev`, and only after the visitor allows it. The measurement ID is in [frontend/.env.production](frontend/.env.production); other optional settings are in [frontend/.env.example](frontend/.env.example).

</details>

## Contributing

- [FEATURES.md](FEATURES.md) lists planned work and good first issues.
- [AGENTS.md](AGENTS.md) says where code belongs and which checks a change needs.
- Open an [issue](https://github.com/rak1337/azmuth-hld/issues) before a large change.
- A good pull request says what problem it solves, what changes for the user, and which checks you ran ([template](.github/pull_request_template.md)).

## License

[Apache 2.0](LICENSE).

---

Built by [Rakshak D S](https://rakshak.dev). Reuse is welcome under Apache-2.0: keep the [LICENSE](LICENSE) and [NOTICE](NOTICE) with it.
