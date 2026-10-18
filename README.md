# Azmuth

**Design a system. Connect the pieces. Explore how it behaves.**

Azmuth is a browser-based system-design workbench with a dark, canvas-first editor and a Rust simulation engine. Start with an empty canvas, add components, wire a flow, and switch to Simulate when you are ready.

**Deploy Azmuth as one static website. No VPS, running backend API or database is required.** The bundle includes the UI and the Rust engine compiled to WebAssembly; validation, simulation and capacity analysis run on the visitor’s device.

![Azmuth Design canvas with the editable video-platform reference system](.github/assets/workbench.png)

[Quick start](#quick-start) · [Architecture](#architecture) · [Production hosting](#production-hosting) · [Development](#development)

## What you can do

- **Draw directly:** click or drag components onto the canvas, connect their ports, and rename them in place.
- **Start from an example:** explore editable reference systems for video, streaming, cloud control planes, code hosting and LLM products.
- **Keep the canvas clear:** collapse the component library, pan, zoom, arrange and focus on a component's connections.
- **Explore a run:** Data flow replays a reported request through animated handoffs, processing and waiting, with a bottleneck summary and step controls. Replay controls sit below the canvas so they do not cover the flow. Visual handoffs are paced for readability; measured engine times stay unchanged. Full run plays all traffic in measured simulation time, with a scrubber for inspecting queues and busy servers, and Levers lets you explore capacity assumptions.
- **Keep your work:** explicitly save/load a graph and export PNG, SVG or Mermaid.

A fresh page starts empty. Save a drawing before reloading if you want to keep it. The example architectures are educational references, not claims about a company's internal infrastructure. Simulation results describe the declared model and its assumptions, not production measurements.

## Quick start

Requires **Node 26.8.2** and **pnpm 12.5.1**. Rebuilding the engine also requires **Rust 1.94.0**. The versions are pinned in the workspace.

```sh
git clone git@github.com:rak1337/azmuth-hld.git
cd azmuth-hld
pnpm install --frozen-lockfile
pnpm dev:web
```

Open **http://127.0.0.1:5173**. Choose **Add components** or **Load example**. Examples remain available in the component drawer after you start drawing.

No API server, cloud account or AI API key is required. Graph validation, simulation and capacity analysis run locally in a Web Worker using the canonical Rust engine compiled to WebAssembly. Graph documents stay in your browser.

## Drawing controls

| Action | Control |
| --- | --- |
| Add components | Components button, `A` or `/` in Design |
| Select / pan | `V` / `H`; hold Space to pan |
| Name the system | Click the title at the top; Enter saves, Escape cancels |
| Rename a component | Double-click a component's name or select it and press `F2` |
| Connect | Drag or click between component ports |
| Undo / redo | `⌘Z` / `⇧⌘Z` on macOS |
| See the whole graph | Fit |
| Simulation | Simulate tab |

## Architecture

```text
frontend/
  src/                 React canvas, editor, export and simulation playback
  ui/                  Reusable controls, icons and design tokens
  tests/               Browser journeys, benchmarks and Playwright configs
  tools/               Browser validator generation and performance tools
backend/
  api/                 Optional Axum HTTP API
  engine/              Shared request execution for browser and HTTP
  browser/             WebAssembly entry points
  domain/              System Graph validation and schema generation
  simulation/          Deterministic simulation and capacity models
  .env.example         Local API configuration reference
shared/
  contracts/           Generated transport types, schemas and contract fixtures
  examples/            Six reference System Graph documents
tools/
  check_repo.py        Repository integrity checks
  verify_candidate.sh  Verify a committed revision in a temporary checkout
  eslint.config.js     Common lint rules
  skills/              Two focused agent skills
```

The `backend/` directory contains the Rust source, not a requirement to run a server. The same engine has two execution paths:

| Execution path | Purpose | Server required? |
| --- | --- | --- |
| Browser WebAssembly (default) | Graph validation, simulation and capacity analysis in the deployed website | No; static hosting serves the bundle |
| Optional HTTP API | Local API development, transport tests and native integrations | Yes, only when explicitly using HTTP mode |

`backend/browser/` exposes Rust entry points to the browser, and `backend/engine/` shares request execution with the optional API. The generated browser runtime lives in `frontend/src/engine/generated/` and ships in the static build. A Web Worker keeps computation off the UI thread and terminates cancelled work. There is no automatic fallback to a remote API.

Rust owns graph validity and simulation semantics. The web app owns layout, selection and playback state. Transport types and browser validators are generated from the Rust contract; layout never enters the graph document.

## Development

Run these from the repository root:

```sh
pnpm check:repo         # Workspace paths, examples and local README links
pnpm typecheck
pnpm lint
pnpm test
pnpm contracts:check    # Rust/schema/TypeScript agreement
pnpm validators:check  # Generated browser validator drift
pnpm build
pnpm engine:check      # Native/WASM response parity
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

Unit tests live beside the modules they cover. Browser configs live under `frontend/tests/`:

```sh
pnpm exec playwright install chromium
pnpm e2e:functional     # Browser journeys against the real API and dev server
pnpm e2e:performance   # Timing journeys against a fresh production build in HTTP mode
pnpm --filter @azmuth-hld/web benchmark
```

These browser suites explicitly exercise the optional HTTP transport; their API dependency does not apply to the deployed browser engine. `pnpm engine:check` compares native and WebAssembly simulation/capacity responses. Browser suites own ports `8080` and `5173`; stop your own local servers before running them. Reports, traces and benchmark output go to ignored `frontend/test-results/`. `tools/verify_candidate.sh <git-ref> [--e2e]` checks a committed revision in a temporary worktree outside the repository.

## Production hosting

Deploy **one static artifact: the contents of `frontend/dist/`**. It includes HTML, CSS, JavaScript, the worker and the compiled `.wasm` engine. Do not upload Rust source or start the HTTP API. The host serves files; the visitor's browser does the computation.

To rebuild the engine and prepare the production bundle (Rust, Node and pnpm required):

```sh
rustup target add wasm32-unknown-unknown
pnpm build:production
```

For frontend changes with the committed engine runtime, `pnpm build` produces the same static output without installing Rust. When Rust engine code changes, use `pnpm build:production` to regenerate WebAssembly before bundling. Preview either build with:

```sh
pnpm --filter @azmuth-hld/web preview
```

Keep `VITE_ENGINE_TRANSPORT` unset for a standalone deployment; setting it to `http` builds a frontend that requires an API. Upload the entire output, including its hashed worker and WebAssembly assets, together. No server process, database or private key is needed. A worker can be cancelled and has a 60-second compute budget; very large simulations remain limited by the visitor's device.

Use **hld.azmuth.dev** for this project and reserve **azmuth.dev** for the future project hub. Subdomains for other projects use the same purchased domain; no additional domain purchase is needed. Keep the domain and DNS at Porkbun. The simplest zero-cost starting point is [Cloudflare Pages Free](https://pages.cloudflare.com/): upload the build, associate `hld.azmuth.dev` in Pages, then add the CNAME it provides at Porkbun. A subdomain does not require moving nameservers. The bundle includes Pages redirect and security-header files.

AWS remains an alternative when access is available: use a private S3 bucket behind HTTPS CloudFront, upload the same bundle, set `index.html` as the default object, and forward unknown application paths to it. Set `.wasm` content type to `application/wasm`, immutable caching for `/assets/`, and no-cache for HTML. Apply the bundled security headers through a CloudFront response headers policy; S3 does not read `_headers`. Porkbun DNS can point to CloudFront, so Route 53 is optional. Check CloudFront's free flat-rate plan eligibility and quotas before provisioning; ordinary pay-as-you-go S3/CDN configurations are not a promise of zero cost. Nothing is publicly deployed by these build commands.

`frontend/.env.example` documents the optional public Analytics measurement ID and HTTP transport override. The production measurement ID is public configuration in `frontend/.env.production`. Visitors can allow or decline Analytics and reopen their preference later. Analytics is restricted to the production hostname and does not receive graph content or system/component names.

## Optional local API

Skip this section for normal use and static deployment. Run the server only when developing HTTP integrations or exercising API behavior. In separate terminals:

```sh
pnpm dev:api
```

```sh
VITE_ENGINE_TRANSPORT=http pnpm dev:web
```

The browser then sends requests through Vite's `/api` proxy to the local API on port `8080`. Removing the override restores browser execution.

| Variable | Default | Purpose |
| --- | --- | --- |
| `AZMUTH_HLD_API_ADDR` | `127.0.0.1:8080` | API bind address; loopback only |
| `AZMUTH_HLD_API_PROXY_TARGET` | `http://127.0.0.1:8080` | Vite's API target |
| `AZMUTH_HLD_API_TOKEN` | Unset | Optional server-only bearer token |
| `AZMUTH_HLD_API_REQUESTS_PER_MINUTE` | `60` | Shared graph-request budget |
| `AZMUTH_HLD_LOG` | `info` | API log filter |

`backend/.env.example` lists the available settings. Export overrides in the terminal that starts each process. For an alternate web port, run `pnpm dev:web --port 5196`. If using a token, give the same value to the API and Vite; use 32–256 characters from letters, digits, `-._~`. Never put it in a `VITE_*` variable or commit it.

The API exposes `/health`, `/graphs/validate`, `/graphs/simulate` and `/graphs/capacity`. It is intended for optional local development and native integrations; the static frontend does not depend on it.

## Contributing

Keep changes focused, preserve the Rust/domain boundary, regenerate contracts when they change, and run checks that exercise the affected behavior. Include the result and verification in the pull request. [AGENTS.md](AGENTS.md) contains the short agent guidance.

The two vendored skills are [frontend-design](https://skills.sh/anthropics/skills/frontend-design) and [web-design-guidelines](https://skills.sh/vercel-labs/agent-skills/web-design-guidelines). The frontend-design license is kept alongside it; Vercel’s skill is retained with upstream attribution. Use a skill when relevant; the user's task takes precedence.

## License

[Apache 2.0](LICENSE). The frontend-design skill retains its upstream license; the Vercel skill is attributed to its source.

## System-design enhancement tracker

| Enhancement | Status | Next deliverable |
| --- | --- | --- |
| Simulation correctness and visual integrity | Priority 0: routing and stale-result isolation implemented; audit in progress | Verify routing, instantaneous pressure, playback and overlay containment across representative systems; live browser audit remains |
| Distinct request paths | In progress: saved profiles and canonical concurrent workload engine implemented | Controlled doubled-worker trial implemented; browser verification remains |
| Branching and cache behaviour | In progress: cache lookups, wired hit returns and reserved caller responses | Async push acceptance and logical consumer acknowledgements implemented; bounded post-processing redelivery implemented; visibility leases, durable broker recovery and browser audit remain |
| Network behaviour | In progress: scheduled one-way link delay and truthful in-flight state | Browser verification |
| Failure scenarios | In progress: outages, deadlines, retries, failover, circuits and acknowledgement/reservation audits | Mixed async/read-copy outage and deadline regression implemented; broader interactions and browser verification remain |
| Traffic patterns | In progress: per-path demand, explicit burst windows and seeded hot-key traffic | Browser verification of key studies |
| Queues and backpressure | In progress: queue limits, observed throughput and rejection explanations | Stop-and-wait admission backpressure implemented; logical consumer acknowledgements implemented; bounded post-processing redelivery implemented; visibility leases, durable broker recovery and browser verification remain |
| Storage trade-offs | In progress: shard contention, keyed visibility and write-copy thresholds | Logical read-copy visibility barrier implemented; physical quorum-query semantics and browser verification remain |
| Evidence-based design feedback | In progress: component failure causes, wire constraints and bandwidth, replica-lag, fixed-key and hot-key distribution trials | Controlled doubled-worker trial and per-workload terminal failure comparisons implemented; further mixed-load trials and browser verification remain |

For an async queue immediately before a final worker, **Request route → Wait for consumer acknowledgement** adds an optional logical acknowledgement delay after worker processing. Processing frees the worker; the job remains active until acknowledgement or the original workflow deadline. A broker outage defers acknowledgement until recovery. Run details separately report recorded, pending and expired acknowledgements, and replay shows the wait after processing. An optional **Acknowledgement budget after processing** starts at consumer processing completion, independently of the overall workflow deadline. Missing this budget reports a consumer acknowledgement deadline, not a queue or workflow timeout; the job fails and late acknowledgements are ignored. With an acknowledgement budget enabled, **Redeliver after acknowledgement timeout** can schedule up to eight additional deliveries with fixed backoff. The broker retains the same job, so producer acceptance, ingress and initial broker processing are counted once. Each new attempt uses the existing consumer wire; a broker outage delays its readiness. Old acknowledgements cannot complete a later attempt. The original workflow deadline remains fixed, and processing can repeat without rollback or deduplication. This covers missed post-processing acknowledgements, not overlapping visibility leases or durable crash recovery. The final consumer’s component details distinguish whole-run acknowledgement waits and missed attempts from local queue pressure and failed-job totals, including recovered redeliveries. Missing acknowledgement timing stays unknown. Expiration does not undo processing or release a worker already reused by another job. Physical ACK traffic, durable broker state, consumer-pull, overlapping visibility leases and durable crash recovery remain unmodelled.

A logical read-copy barrier is available: choose an available-copy threshold for a read visiting a declared replication group. It waits for the selected primary or replica and the chosen number of available copies to expose the group primary’s key version captured at read arrival. Guarded failover must stay in the same group; primary fallback preserves the threshold, and peer visibility/recovery wakes backup readers. Later commits do not move that target. Queue timeout and the original workflow deadline still apply. This does not model physical read-query fan-out, repair, elections or consensus. Trace events report the required and available copy counts at that event. Paced replay labels the arrival observation separately, so later visibility cannot overwrite the earlier wait explanation; missing arrival evidence stays unknown. Native/WASM parity covers the barrier; live UI verification remains pending. A native mixed-workload regression checks independent read-copy and async acknowledgement waits through separate replica/broker outages, each workflow deadline, and clipped replay traces. This verifies aggregate isolation for those cases, not every policy combination.

Async queue handoff records producer acceptance independently of background job outcomes, and saved workload controls preserve the selected queue. Paced playback marks the engine’s actual acceptance event without inventing response traffic. Native/WASM parity covers the handoff; live browser verification remains. Acceptance releases upstream caller workers; the original workflow deadline still spans background work. This models push delivery with optional logical consumer acknowledgements and bounded post-processing redelivery. Durable broker acknowledgement and consumer-pull delivery remain unmodelled.

The doubled-worker trial reports terminal failure causes separately for each workload, using aggregate engine counters rather than component attempts or retained replay. Recovered retries and missed acknowledgements are excluded from terminal failure counts. Missing or non-reconciling breakdowns remain unavailable; equal rejection totals can still have different causes.

Implementation order: fix simulation/data-flow/pressure correctness and overlapping overlays first; then request paths, branching/cache behaviour, network behaviour, then failures. Existing queue and capacity controls remain available; their presence does not imply the richer behaviour above is implemented.

In Simulate → Settings → Workload path, choose **One wired path**, select its entry and destination, and name the workload. Each run and capacity sweep studies the shortest directed path in the existing wiring, using that workload’s arrival interval. It excludes other branches without editing the drawing. Deleted or unreachable paths are refused rather than silently falling back to the whole system. Use **Save workload profile** to keep named paths, arrival intervals and durations on this device, and load them again for the same drawing. Other simulation assumptions stay current. Select **Mix** beside two or more saved wired-path profiles to run them together against shared component workers and queues. Each profile retains its own arrival interval and duration; the observation window covers the longest profile. Loading one profile or clearing the mix returns to a single study. For a selected saved profile, expand **Request route** and choose the next wired component at any hop to explore an alternate branch. The remaining suffix initially follows the shortest route to the same destination; you can edit subsequent hops too. Cycles through the chosen prefix and disconnected hops are refused. Removed dependency settings are discarded. **Save pattern** preserves the exact chosen route, including for mixed runs.

Correctness acceptance: count live requests rather than departed station visits; reconcile ingress, terminal completions, rejections and active journeys; distinguish instantaneous worker occupancy/queue depth from whole-run utilisation; verify replay stages against trace events (including truncated/rejected journeys and equal-time handoffs); and keep overlays within their component or the dedicated controls. A frontend count matching an incorrect engine aggregate is not sufficient evidence.

Network `arrivals` counts visits across stations; `ingress_arrivals` counts entering journeys. Live-request conservation is `ingress_arrivals = completed + rejected + in_system`. Routed source visits retire when the destination arrival takes over; they are not additional active requests.

Hop-limited journeys are bounded closures, not successful completion of their remaining workflow. For compatibility they remain in the engine’s `completed` ledger, with `truncated_journeys` identifying the subset; the UI labels these counts as endings and warns that their latency is partial. Only actual closures count, not planned arrivals left unprocessed at a budget or cancellation. Component `hop_limited` counters close these visits separately from service completions, so they do not remain in component inventory at the observation boundary. Older limited reports without this breakdown show component inventory as unavailable. Trace `hop_limited` marks the terminal event, and replay does not invent processing at that final node. Capacity analysis and outcome comparisons exclude runs with these closures; a truncated retained trace alone does not invalidate complete aggregate metrics.


Editing the graph or run inputs immediately pauses playback and hides the old traffic and pressure gauges while the new run is prepared. Superseded run and capacity replies are discarded, including replies arriving during the rerun debounce. Clearing the canvas cancels pending work. Previous-run comparisons require the same system, component identities and wiring; capacity results also require the exact graph, run and sweep inputs. A followed request is cleared on each new run because numeric request IDs are local to that run.

Replay never substitutes zero for missing journey timing: a retained suffix can show a reported completion without claiming its earlier path or total duration is known. Component pressure is instantaneous: occupied workers without a queue are working, while full occupancy with waiting work indicates queued pressure. Component cards separately mark a declared admission outage at the playhead: new attempts are refused and waiting dispatch pauses, while service already running can finish. The cue comes from the run’s configured half-open outage windows, not an invented health check; worker and queue gauges remain tied to retained trace observations. Queue history stops at the playhead, and the next-pressure jump requires waiting work plus full workers after all events at that timestamp. Incoming traffic alone does not establish that an upstream worker is blocked. Capacity evidence shows the engine’s recommended trial and its actual verdict; below-threshold utilisation is an observation, not proof that scaling that station cannot help. Whole-run utilisation remains a separate engine metric. Missing station observations are shown as unavailable.

Trace handoffs carry the Rust engine’s `parent_request` visit ID. Playback never joins an ingress or missing parent to a route by timestamp or rotation. Paced replay also carries each exact visit ID, so repeated visits to the same component at the same timestamp retain their own cache, failover and recovery-probe outcomes. Both replay modes use the actual drawn wire geometry; missing geometry produces no guessed diagonal packet, and missing gauges remain unknown. Missing destination arrivals remain unknown instead of creating a guessed wire animation. Trace schema, types and validators are generated with `cargo run -p azmuth-hld-simulation --example export_trace_schema`, `pnpm contracts:gen` and `pnpm validators:gen`; CI checks schema drift.

Queue summaries integrate actual waiting depth over model time (whole-request averages rounded down), including unchanged backlog across bucket boundaries. Requests assigned immediately to a free worker do not emit a waiting event. Inspect a component and open **Queue behaviour** for its limit, observed completion rate and rejected work. Component explanations separate failed attempts from terminal journeys and use engine-accumulated rejection causes and retries, independently of retained trace. Queue-full, queue-timeout, outage and deadline counts are distinct; recovered read attempts do not become terminal failures. Older reports without cause counters show them as unavailable. In **Request route**, enable **Wait for … admission** on an eligible service/worker hop to use stop-and-wait backpressure. The sender keeps its worker through forward transmission until the next component accepts into service or its local queue. Arrivals to a full queue wait outside that bounded queue, retaining sender capacity; this can propagate blocking upstream. Paced replay separates admission waiting from later local queueing. Queue timeouts include both waits, workflow deadlines remain in force, and admission feedback is instantaneous rather than physical return traffic. New arrivals during declared outages still fail; already blocked transfers resume on recovery. Cyclic mixed paths can remain blocked at the observation cutoff.

The Rust simulation boundary accepts optional `run.workloads`: named directed node paths with independent `arrival_interval_ms` and `duration_ms`. Workloads share the same station workers and queues, follow only their declared wiring, and finish at their path destination. Trace `workload_id` identifies each visit. Omitting workloads preserves default ingress traffic. Browser mix selection is available beside saved profiles. Run details shows Rust-reported entered, completed, rejected and active journeys plus p95 latency for each workload. These totals remain valid with a truncated replay trace. Data flow’s **Replay workload** selector follows a retained request from the selected workload. If none of its visits are retained, it shows an unavailable message instead of borrowing another workload’s request. For selected workloads, expand **Mixed-load sweep → Try twice the workers** to compare the current mix with one service’s replicas or worker’s concurrency doubled. This runs both cases through the Rust engine without editing the drawing. Comparison requires identical demand and all other model settings, equal complete observation coverage, and exactly one doubled station. Per-workload results show completed, rejected, active and completed-journey p95, plus producer acceptance and acknowledgement p95 for asynchronous workloads; a regression in any workload prevents a clear-improvement verdict. When configured, redelivery and missed-acknowledgement counts are also compared per accepted job, so accepting more work is not mistaken for a worse retry rate. Missing counters for a declared policy make the comparison unavailable. It is a single measured trial, not a safe capacity or cost recommendation. Input edits cancel and invalidate it. For selected workloads, **Mixed-load sweep** runs ½×, 1×, 2× and 4× demand against the complete graph through the canonical Rust engine. Every steady and burst interval scales by the same factor, rounds up to whole milliseconds and bottoms out at 1 ms; actual steady intervals are displayed. Paths, generation durations, wire/cache/outage assumptions, service, queues, seed and observation stay fixed. Results show entered, completed, rejected, active and p95 latency directly from each report. Expand **Evidence** at a demand level for individual workload outcomes, up to five largest observed component queue peaks and up to five largest wire queues remaining at the observation boundary. Component queue peaks and end-of-run wire waiting remain separate measurements; missing observations are unavailable rather than zero. Refusals stop the sweep, cancellation discards unfinished results, and changed inputs invalidate the displayed comparison. Incomplete runs display their observation coverage and cannot establish a comparable capacity limit. Evidence also compares each workload’s measured entered/completed journeys per second, rejected and unfinished shares of entered journeys, and completed-journey p95 against 1×. Throughput uses the full observed window, including drain time. More entered traffic with no increase in completions and a larger failed/unfinished share is flagged as an observed throughput limitation; the reader is directed to component, wire and dependency evidence rather than a guessed scaling remedy. Comparisons require complete runs with equal observation coverage and matching workloads with entered journeys. Latency excludes rejected and unfinished journeys; a lower p95 alone cannot establish improvement. These measurements do not identify a scaling remedy or establish a safe capacity limit. The richer single-stream saturation and scaling guidance remains separate.

Selected workload profiles expose **Traffic burst** controls in Settings. A half-open `[Start, End)` window overrides that workload’s arrival interval; outside it the steady interval applies. Each segment begins its clock at its inclusive start. Rust validates ordering, bounds and rates before allocation, and uses the same schedule for capacity limits and execution. Use **Save pattern** beside a selected profile to preserve its explicit path and burst windows on this device. Loading it restores the traffic pattern while keeping current service, queue and seed assumptions. Existing steady profiles remain compatible.

Named workloads can declare `cache_rules` for a CDN or application cache on their wired origin path. `hit_permille` is an explicit probability from 0 to 1000: after cache processing, a hit completes locally or follows its explicitly wired return, and a miss continues to the next wired origin station. Actual outcomes appear in trace `cache_outcome`; replay labels only reported outcomes. The seeded engine repeats the same outcomes. Keys, eviction, fills and cache write policies remain pending. Selected profiles with a cache before their destination expose **Cache lookup** controls in Settings. Hit rate is in per-mille; **Save pattern** preserves it, and loading a profile restores it. Profiles whose cache node changed to a non-cache kind or whose declared return wire disappeared cannot be loaded.

Workloads accept `link_delays` for their existing directed hops. `latency_ms` is an explicit one-way propagation assumption; the engine schedules destination arrival after that delay, without charging station worker time. Route events report the chosen `route_to` and scheduled `arrival_due_ms`, so Full run can show a request still in transit at the observation cutoff. A scheduled arrival is not a reported destination visit. Completed replay handoffs use the actual departure/arrival interval. Selected profiles expose **Link timing** controls for each existing hop. **Save pattern** preserves their latency assumptions. Shared bandwidth, payload size and regional delay are configured as described below.

Link assumptions now also accept `payload_bytes`, optional `bandwidth_bytes_per_sec`, and `cross_region_ms`. Transmission rounds up to whole milliseconds. Workloads on the same directed wire share serialization capacity and must agree on bandwidth and propagation; payload sizes may differ. Propagation begins after serialization and frees the wire for the next request. Trace reports scheduled transmission start/end separately from arrival, and playback holds wire-queued requests at the sender until transmission begins. This models one-way request transfer, not response RTT, congestion control or packet loss. **Link timing and capacity** exposes propagation, regional delay, bandwidth in bytes/s and workload payload bytes. Bandwidth zero means unlimited. Shared wire edits propagate across selected workloads, preserving their individual payload sizes; newly included profiles join the active wire assumptions. **Save pattern** preserves all these inputs. Browser verification remains pending.

Workloads accept timed `outages` naming path dependencies. Their physical outage windows affect every workload using that component. New arrivals during `[start_ms, end_ms)` are rejected with trace reason `unavailable`; queue overflow reports `queue_full`. Already-started work completes, pre-existing queued work pauses, and recovery dispatches it even without new traffic. Counts remain conserved; occupied worker time includes actual processing and any explicitly declared caller reservation. Utilisation uses the nominal configured worker window, not outage-adjusted availability. Selected profiles expose **Dependency outages** controls for path nodes. **Save pattern** preserves windows, and reload extends the observation window through recovery without extending the workload’s traffic generation. Journey deadlines, bounded read retries, known-unavailable failover and caller circuit breakers are described below.

A queued finite wire offers **Try 2× bandwidth** in Run details. It changes the shared wire input and reruns the canonical engine. The next report compares actual waiting, deliveries and journey outcomes only when graph, traffic, seed, other assumptions and observation window match. A trial is not a promised improvement; stale reports cannot trigger it.

Selected profiles expose **Demand** controls for independent arrival intervals and traffic durations. Use unequal rates to concentrate demand on a chosen wired branch or shared dependency; the engine runs each stream separately against shared workers and queues. Duration cannot cut off an existing burst window. The observation window grows to include longer traffic generation; shortening generation leaves the observation window available to drain pending requests. **Save pattern** preserves these inputs. This is per-path demand, not key-level partition or hot-key modelling.

Named workloads can set `queue_timeout_ms` (1–86400000 ms) to bound waiting at each component queue. Selected profiles expose this in **Demand**; 0 disables the browser setting. A request still queued at its deadline is removed and rejected with `queue_timeout`; its worker capacity is never consumed. Once a worker is reserved, the waiting timer has no effect. Existing service is not cancelled, and this is not an end-to-end response deadline. At timestamp ties, scheduler insertion order decides whether reservation or expiry happens first. **Save pattern** preserves the timeout. Run details and mixed-sweep evidence show Rust-accumulated queue-full, queue-timeout and unavailable counts per workload, independently of retained trace coverage. Older reports without this breakdown show it as unavailable. Replay labels only actual timeout rejections and preserves the measured enqueue-to-expiry waiting phase when both timestamps are retained; the rejected request leaves frame inventory immediately.

Cache rules now support `cdn` and application `cache` nodes. An optional `hit_return_to` must name the final workload response component and have a direct wire from the cache. Hits use that wire and skip the miss-path origin; misses traverse the full declared path. **Cache lookup** controls show the return option only when the wire exists. Rust permits explicit cache-origin and cache-response `calls` wires, with the browser matrix generated from the same rule. This represents sequential request/response stages; callers release before forwarding unless explicitly reserved. Writes bypass probabilistic read hits and continue to the origin. Keys, fills, eviction and cache write policies remain pending.

**Link timing and capacity** includes configured cache-hit return wires as well as miss-path hops. Return payloads, shared bandwidth, propagation and regional delay use the same canonical network schedule and metrics. Disabling a return removes its obsolete link override; changing the miss path retains an active return wire. Saved patterns validate both kinds of hop.

Selected workload **Demand** controls include **Read** and **Write** operations, saved with the profile. Omitted operation retains the legacy read behaviour. Reads use configured cache probabilities and hit returns; writes bypass cache lookup and follow their full declared origin path, even when hit probability is 100%. Trace `cache_outcome: bypass` is an actual reported write routing decision. This does not yet model cache invalidation, write-through/back policies, storage contents or consistency. Each read/write workload keeps its own wired route and demand in mixed runs.

In **Request route**, **Return response to entry** appears when the last component has a real directed wire back to the request entry. It appends a final response visit without introducing an edge; internal cyclic routing remains refused by the editor. The final caller can be revisited and edited without merging its separate request IDs. Existing hit-return rules are cleared because the response destination changed; configure the new hit return explicitly when wired. This models another service visit, not a worker held during the dependency call. Save pattern preserves the response route.

**Demand → Database partition key** enables an explicit shard-capacity study. If any selected workload explicitly enables shards or supplies a fixed key or key space, generic `database` nodes use their configured `shards` as independent single-worker lanes (default 1). A key binds database visits to a deterministic FNV-1a hash modulo the shard count; equal keys share the same lane, and different keys may collide. Workloads with neither a fixed key nor a key space can use any free lane. Queued work is FIFO within a lane; a blocked hot lane does not block dispatch on other lanes. Service time and global waiting limits still apply. This opt-in model leaves legacy runs without keys unchanged. It models contention, not stored values, replication or consistency; other storage kinds are not yet partitioned. Save pattern preserves the key.

Run details and mixed-sweep **Evidence** include **Database shard evidence** for keyed studies: per-lane observed occupancy, actual service completions and bound-key requests still waiting. These metrics come from full engine state and survive replay trace truncation. Unkeyed pooled waiting remains a component-level queue and is not attributed to an arbitrary shard. The panel shows the 20 most queued/busy lanes and explicitly separates whole-window occupancy from end-of-run waiting.

Shard evidence flags **keyed contention** only when the engine reports key-bound requests ready for service but waiting on an occupied lane, while another lane has zero observed busy time with known zero occupancy. It uses all reported lanes before truncating the table, keeps databases separate, and does not infer a diagnosis from missing occupancy or low average utilisation alone. The separate **Capacity wait** count excludes replica freshness barriers and outage pauses. Older reports without this classification cannot establish hot-key contention. This explains unused capacity without claiming that more shards automatically improve a single hot key.

**Demand → Key space** selects deterministic synthetic keys per request (1–1000000), as an alternative to a fixed partition key. The selection depends on workload name, run seed and ingress creation time and remains identical at every database visit of that journey. Keys then use the same shard hash as fixed-key studies. A key space may contain collisions and a finite run need not distribute demand equally; per-shard metrics show what actually happened. 0 disables the setting, and entering a fixed key clears key-space mode. Saved patterns and demand sweeps preserve the setting. With at least two keys, **Hot-key traffic (%)** optionally directs the declared share to `key-0`; remaining traffic selects among keys 1 through N−1. Blank retains the existing uniform distribution; 0% excludes `key-0`, and 100% sends every request to it. Selection stays seeded and stable through the journey, while finite runs need not match the exact percentage. Saving/loading and mixed workloads preserve each pattern’s own share. This is an explicit single-hot-key model, not a Zipf or arbitrary weighted distribution.

Keyed-run model assumptions explicitly state the lane count source, deterministic key binding, FIFO within lanes and the shared component waiting limit. A configured queue capacity is not multiplied by shard count. Keyed replica visibility can be combined with these processing lanes; quorum consistency and physical replication throughput remain unmodelled.

Selected workloads expose **Replica visibility** for explicit `replicates_to` wires between generic databases. A primary write commits at service completion; a visibility event applies that version after the configured delay, postponed through replica outages. Replica reads compare their actual key’s version with that key’s primary commit sequence at service completion. **Replica visibility evidence** reports boundary versions, applied updates, read counts and stale reads independently of retained trace. Rules are physical assumptions shared across the run and saved with profiles; a profile joining a mix adopts the active delay for the same replica pair. Database partition keys also select logical replicated registers. Fixed keys match across workloads by their literal value; finite key spaces select the same seeded synthetic key used for shard affinity. Workloads without keys share a separate default register. Freshness barriers capture the primary sequence for that read’s key, so a write to another key cannot block or stale it. Shard layouts may differ between primary and replica without changing key identity. The model refuses replication chains, conflicting replica owners and writes routed to replicas. It does not model replication bandwidth, durable log protocols or quorum consistency, and emits no invented replication packets into request replay.

Read workloads visiting a configured replication group can choose **Read freshness → Wait for primary version at arrival**. Rust captures a version floor at the selected member’s read arrival and queues the request until that version is visible and a worker is available. Queue limits and waiting deadlines still apply; replication visibility wakes eligible requests without polling or occupying workers. Trace `required_replica_version` reports the actual captured floor. This is a snapshot freshness barrier, not linearizability: a write committed after arrival can still make the eventual response stale relative to the newer primary version. The default reads the selected member without an extra freshness barrier. Same-time events use scheduler insertion order. Freshness coordination adds no network cost in this logical model. Save pattern preserves the policy; write workloads use eventual mode.

**Save pattern** captures shared wire timing/capacity, replica rules touching its path, and physical outage windows on its path, including assumptions contributed by other selected workloads. It preserves the selected workload’s own payload and demand instead of copying a peer’s payload. Overlapping/adjacent outage windows are merged without changing outage coverage. Conflicting wire assumptions and over-limit snapshots are refused instead of silently truncated. Loading a single profile restores these captured assumptions, but does not recreate traffic from other workloads.

**Enable configured database shards** explicitly enables shard lanes without forcing a key. Unkeyed requests can then use any free lane. A fixed key or key space also enables the shared shard study. **Save pattern** captures this shared mode for unkeyed database workloads when a peer enabled it, so loading the pattern alone retains its lane capacity without changing its request-to-key binding. Turning off a pattern’s shard setting clears its keys; another selected pattern may still enable the shared study. Logical key visibility remains independent of the physical lane chosen on each database.

**Demand → End-to-end deadline** bounds each journey from its actual ingress arrival (0 disables). Expiration rejects the journey once, removes queued work or cancels active service, releases its worker, and prevents late service events from completing a cancelled request or affecting a reused worker. Deadline counts are accumulated per workload. Already scheduled payloads keep their physical wire slots; late arrival signals are processed but do not become new application visits. Transit rejection is attributed to the last observed visit without double-counting a station that already completed. Replay stops the journey at its reported expiry, retaining actual partial processing and transit time. Same-time expiry/completion follows scheduler insertion order. This is cancellation in the model, not a claim that a real client timeout automatically cancels remote work; already committed writes and scheduled replica visibility are not rolled back.

Read workloads expose **Read retries** with 1–8 additional attempts and fixed positive backoff. A failed arrival due to queue capacity, queue timeout or dependency outage can repeat at that same component under one journey-wide budget. It preserves the original ingress time, wired path position and end-to-end deadline; deadline expiry is terminal and is never retried. Failed attempts count as station rejections, while network/workload rejection totals count only terminal journey failures. Full-state workload metrics report retries scheduled, even when replay events were dropped. Backoff is client journey time, not component queue occupancy or worker time. Replay uses explicit retry lineage and backoff phases without inventing a self-wire. Write retries are refused because idempotency is not modelled. This workload policy is separate from edge retry/backoff annotations, which remain descriptive. Save pattern preserves the policy.

**Known-unavailable failover** selects a same-kind service, worker or database backup when the primary is already in a declared outage at route departure and the backup is healthy. Rust requires a unique dependency position, a real caller→backup wire and a real backup→next-component continuation when needed. Adjacent backup choices execute only when the actual caller has a wire to that backup. Primary recovery restores normal routing for subsequent requests. Backup workers, queues, payloads and wire timing are shared normally; traces report `failover_from` plus the actual `route_to`, and workload metrics count decisions. No edge or layout is created. This assumes known availability; probes, capacity-based failover and mid-flight redirects are not modelled. Database failover is read-only and does not promote replicas. Same-component retries remain at the component that failed. Saved patterns retain policy, alternate-wire settings and backup outages.

**Caller circuit breakers** count consecutive unavailable, queue-full and queue-timeout attempts at a participating caller/dependency boundary. Opening skips new calls before wire departure, then admits one application request as a recovery probe after cooldown; concurrent probes are blocked. A successful probe closes the circuit, and a failed or deadline-cancelled probe reopens it. Retries check the same boundary before their next attempt and retain the original deadline. Policies are opt-in per workload; matching participating boundaries must agree on configuration. Edits synchronize connected participating profiles while leaving independent callers and unguarded profiles separate; joining a profile adopts the active boundary policy. This guards the dependency’s processing stage, not its whole downstream chain. **Circuit evidence (run end)** reports observed state, skipped calls and probes; replay labels only actual probe and circuit-open events. It does not simulate background health probes.

**Queue delivery direction:** `worker consumes_from queue` describes a subscription in the drawing. Simulation delivers messages **queue → worker** along that same wire, and derives demand sources from traffic direction. A connected consumer does not generate an independent ingress stream. Workload selection, route editing, link controls and replay use the Rust-generated direction rule while saved graph arrows stay unchanged. Starting service and removing a request from its waiting queue form one atomic event, so same-time traffic cannot expose a request missing from both waiting and service. Queue and worker visits remain sequential service stages. Explicit async acceptance, stop-and-wait producer admission, logical acknowledgements and bounded post-processing redelivery are supported; durable broker recovery and visibility leases remain unmodelled.

**Infrastructure wires:** `replicates_to` and `shards_to` retain their meaning in the drawing but do not forward application requests. A primary finishes the application visit locally instead of sending it through its replicas or shard hosts. Replica visibility runs only with an explicit workload **Replica visibility** rule; that rule must use an actual `replicates_to` wire. Background version updates are reported in replica evidence, without invented request packets. A passive replica or shard host does not become an independent default traffic source. To read from a replica, draw an application `reads_from` wire and include that visit in its workload.

When replica evidence reports stale reads, **Try half lag** updates that primary/replica pair’s declared visibility delay across all selected workloads and reruns the canonical engine. Whole milliseconds round down, so 1 ms becomes 0 ms. The drawing and other assumptions stay fixed. The resulting evidence compares actual stale/completed replica reads and journey completions, rejections and unfinished work with the previous run only when this pair’s lag is the sole changed model input and both runs have complete, equal observation coverage. A shorter declared lag is a what-if assumption, not a physical replication optimization, quorum guarantee or cost estimate. Trials are disabled while results are stale.

When shard evidence finds keyed waiting alongside lanes unused for the observed run, **Try 64 keys** offers a trial for fixed-key workloads visiting that database. It replaces one workload’s fixed key with the engine’s seeded 64-key space, at every database that workload visits; demand, shard counts and other assumptions stay fixed. The next result compares that workload’s actual completed, rejected and unfinished journeys only if key distribution is the sole model change and observation coverage is complete and equal. This studies a different workload key distribution; it cannot split an indivisible hot key or guarantee an improvement. For a pattern with a declared **Hot-key traffic** share and observed database capacity waiting, **Try uniform keys** removes that share while preserving its current key-space size. The next result compares actual outcomes only when the distribution policy is the sole executable model change and both runs have equal complete observation coverage. This trial may help or worsen the shared system; it changes demand distribution rather than physical database capacity.

Under a selected workload’s **Request route**, enable **Hold … worker until downstream journey ends** for a service or worker stage to model synchronous occupancy. The Rust engine retains that stage’s worker through downstream service, transmission and retry backoff, releasing it on journey completion or terminal failure/deadline. Nested callers can retain separate workers; occupied time includes dependency waiting and is not CPU time. `caller_wait` and `caller_release` trace events report actual reservation transitions, and card worker gauges follow those observations without adding duplicate requests. Existing card summaries distinguish dependency waiting from local processing and show queued/held counts together. A missing trace prefix leaves the retained-worker count unknown until observed zero occupancy establishes a new baseline; replay does not assume missing reservations were zero. **Save pattern** preserves `synchronous_callers`. Unselected stages retain release-before-forwarding behavior. A reserving caller appears once in the sequential path, optionally also as its final entry-response visit. On an explicit wired return to the entry, the response resumes that journey’s retained worker without joining the admission queue or competing for a new worker. This is continuation of already-admitted work, including during an admission outage; the declared response-stage processing time still applies. The reservation is converted atomically to response processing, and unrelated queued work waits until that worker finishes. Deadlines during return transit release reservations and suppress late response admission. Route edits retain compatible entry-return reservations and remove callers no longer on the route. Arbitrary internal cyclic response paths remain refused. Separate workload controls support asynchronous handoffs, logical consumer acknowledgements and stop-and-wait admission backpressure; synchronous reservations do not imply any of those policies.

Keyed **Replica visibility evidence** shows up to 20 keys in lexical order with their latest primary/applied sequences and completed/stale read counts, alongside the full observed key count. Whole-replica totals cover every key, independently of trace retention; maximum sequences across keys alone cannot establish that all keys are current. Database trace visits report their actual `storage_key`; unkeyed visits omit it. This remains logical register visibility rather than stored values, conflict resolution, physical replication traffic or read-quorum/consensus protocols.

For a write visiting one declared primary, **Demand → Visible copies before acknowledgement** sets `write_ack_copies` across the active primary/replica group, including the primary as one copy. Duplicate declarations do not add copies. The default returns after local processing; an explicit threshold waits until enough copies expose at least that key’s committed sequence. Replica outages defer visibility updates and can delay the threshold. A previously applied copy keeps counting during a later admission outage; this is acknowledged visibility, not current read availability. The primary worker is already free, while an explicitly reserved caller stays occupied. Component completions count local processing; acknowledgement-waiting journeys remain live without entering the ordinary component queue. **Run details** separates satisfied, pending and deadline-expired acknowledgements from whole-journey outcomes; these counts do not depend on retained trace. Full-run replay and paced data flow show actual `write_ack_wait`/`write_ack` events as acknowledgement waiting, distinct from processing and wire time. A deadline can expire after local commit: the journey fails, but the write is not rolled back and scheduled replica updates continue without resurrecting it. **Save pattern** captures the complete copy group and its replica outages so loading it alone retains the policy. Read workloads cannot set this threshold; changing the operation to Read clears it. Removing copies does not silently lower a declared requirement: an impossible threshold is refused. This is logical copy visibility without additional acknowledgement network delay, durable logs, elections, read quorums or consensus guarantees.
