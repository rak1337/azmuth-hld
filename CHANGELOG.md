# Changelog

Every release is also on the [releases page](https://github.com/rak1337/azmuth-hld/releases).

## 1.2.1 (2026-12-30)

- On phones, the pressure panel no longer sits under the "What happened" button. It scrolls when it is long, and its
  labels are no longer cut off.
- The page fits a screen 320 px wide.
- The note at the foot of each exported card fits the card.
- Engine code that nothing used is gone. Results are the same.

## 1.2.0 (2026-12-30)

Wrong answers fixed in the engine, the load sweep, Simulate and exports. The published diagnoses give the same numbers.

### Fixed: engine
- A run that starts quietly, with autoscaling on, continues to its traffic. It used to end at the first check.
- A refused workload says what is wrong with it, such as a circuit breaker threshold out of range.
- A read quorum works whichever order its read and write wires were drawn in.
- A run that gives one kind two service times is refused. It used to take the first silently.
- When no load meets the budgets, the load sweep counts the points it considered instead of saying 0.
- The load sweep no longer reports saturation between two loads that send the same number of requests.
- Every point of a range sweep is held to the rate limit.
- Capacity guidance recommends a change that exists, not a service time it could not find.
- A schema version with a plus sign is refused, as the published schema says.

### Fixed: Simulate, design review and Learn
- Ctrl and Cmd shortcuts such as reload, find, save and print work again in Simulate. The app used to take them.
- W opens the presentation after you use the playback slider or a checkbox.
- Import warnings say what was skipped instead of "[object Object]".
- Request logs and traces with hundreds of thousands of requests replay instead of failing.
- A capacity answer keeps the component and p99 target it was solved for when you change the form.
- Number fields can be typed through values below their minimum, such as the 1 of 15.
- The app says when the load sweep leaves out the run's random arrivals, slow tail or autoscaling.
- A load sweep whose inputs changed no longer reads "sweeping" or "completed".
- The cache trial's failure note names the previous and current run, not doubled workers.
- The causal timeline fits its drawer when it was opened before the first run finished.
- A lesson's first step no longer shows a "What changed" card, and the next steps' runs are ready ahead of time.
- The front door draws its system even when its background worker fails to load.
- Following a second request moves the camera even when it starts where the last one stopped.
- Component details print the model version once.

### Fixed: export, notation and editing
- SVG and PNG exports include cards placed left of or above the canvas origin. They used to be cut off.
- Exported cache cards no longer list hits, misses and evictions as "not reported by the model".
- Exported relationship labels fit their plates and stay beside the wire they name. A narrow drawing is wide enough for
  its title, legend and note.
- Notation errors spell the verb: "can't write to" instead of "can't writ to".
- Long part names in non-Latin scripts are cut to the length the validator accepts.
- The design checks flag a database shard count outside 1 to 1,024.
- You can delete a container and everything inside it in one go.

## 1.1.3 (2026-12-24)

- Google Analytics is gone, along with the "Allow Google Analytics?" prompt and its cookies. Visits are counted by
  Cloudflare Web Analytics, which uses no cookies. The app and engine are otherwise unchanged.

## 1.1.2 (2026-12-21)

Documentation only; the app and engine are unchanged from 1.1.1.

- The README follows the standard layout shared by all rakshak.dev projects: quick start, features, usage, how it
  works, diagnoses, development, releases and deployment.
- The repository's website link points at azmuth.rakshak.dev.

## 1.1.1 (2026-12-02)

Azmuth 1.1.1 starts **Diagnoses**: a weekly incident built on a real engine run. Each one gives you the symptom, the constraints and the evidence, asks you to call the cause, then reveals the diagnosis with a table comparing fixes. The request behind every number is saved next to the write-up, so you can re-run it yourself. The app and engine are unchanged from 1.1.0.

### New diagnoses
- **[#1 The fix for slow orders took orders down](https://github.com/rak1337/azmuth-hld/blob/v1.1.1/articles/2026-11-29-retries-that-took-orders-down/README.md)** (timeouts, retries, queueing): a 100 ms timeout with 2 retries on a database that is 80% busy. The database ends up at 100% and only 12 of 2,424 orders finish. Adding backoff doesn't save it. A timeout set above the p99 keeps every order.
- **[#2 Checkout refused 5,766 orders during a sale, then recovered the moment it ended](https://github.com/rak1337/azmuth-hld/blob/v1.1.1/articles/2026-11-30-checkout-refused-the-sale/README.md)** (autoscaling, warm-up, bursts): the autoscaler checks every 30 s and new instances take 60 s to warm up, so they start serving the second a 90-second sale ends. Faster checks and shorter warm-up help but don't fix it. Only a floor of 6 instances keeps every order, with p99 at 121 ms.

### Try one
```bash
cargo run -q -p azmuth-hld-engine --example execute simulate < articles/2026-11-29-retries-that-took-orders-down/after.json
```

The README's **Diagnoses** table lists every diagnosis. A new one lands each week.

**Full changelog:** https://github.com/rak1337/azmuth-hld/compare/v1.1.0...v1.1.1


## 1.1.0 (2026-11-25)

Azmuth 1.1.0 adds a design review you can act on, executes wire timeouts and retries for real, and runs the engine about twice as fast.

### Highlights
- **Learn and the Lab are one app.** They share one shell with place tabs. A lesson hands its design to the Lab, and the Lab remembers where you were.
- **A Design review drawer.** It gives SLO targets with a pass/fail verdict, a same-seed comparison against a baseline, a capacity solver, failure drills, and an editable cost estimate. Its assumptions are listed in the open, with how sensitive the result is to each one. You can import from a Terraform plan or an OpenTelemetry trace.
- **Realistic traffic.** The engine runs bursts, ramps and daily cycles, and an endpoint mix splits the load across routes. User sessions are modelled as a funnel of steps with pauses between them. An imported trace or request log replays its arrivals at their recorded times.
- **Tail latency.** Reports now include p99 and p99.9, along with the number of requests each percentile was read from. Targets don't judge a run that was stopped early, a sample that is too small, or a backlog that is still growing.
- **Wire timeouts, retries and backoff are executed.** A caller stops waiting when the timeout passes, while the abandoned work keeps running at the dependency. This means a short timeout combined with retries causes the retry storm it would cause in production. Timeouts, retries and abandoned arrivals are reported per part.
- **`azmuth-check`.** This command runs a downloaded check file against the engine and exits non-zero when a target fails, so you can use it in CI.
- **Learn reads better.** Each chapter has a one-page cheatsheet. A step's reading now sits below the diagram at full width, and moving between steps changes only the text, so the page no longer jumps.

### Example: a timeout that makes things worse
`users -> api -> orders db`, with a single database server taking 40 ms per call. Users arrive at random, on average every 50 ms, which keeps the database about 80% busy. Each run lasts 120 s with the same seed. Only the `api -> orders db` wire changes between rows:

| Wire setting | Finished | Failed | p99 | Database busy |
| --- | ---: | ---: | ---: | ---: |
| no timeout | 2,423 | 0 | 521 ms | 81% |
| 100 ms timeout | 1,303 | 1,121 | 104 ms | 81% |
| 100 ms timeout, 2 retries | **12** | **2,412** | 191 ms | **100%** |
| 700 ms timeout, 2 retries | 2,423 | 0 | 521 ms | 81% |

The 100 ms timeout is shorter than the queueing tail at 80% load, so nearly half the calls give up even though the database is healthy. Adding retries makes it worse. Each retry re-sends work while the abandoned call is still running, so the database receives 5,363 calls instead of 2,427, fills its 1,000-slot queue, and almost nothing gets through. A timeout set above the p99 fires on none of these calls. To try it yourself, set the timeout and retries on the wire in the Inspector, or run the **retry storm** drill in Design review > Failures.

### Under the hood
- The engine costs roughly half as much per event. A video-platform run now takes 24 ms instead of 38 ms, and 84 recorded requests give byte-identical responses before and after the change. Benchmarks are in `backend/simulation/benches/engine.rs`.
- Run inputs and the full simulate and capacity responses are generated from the Rust contract, and CI checks the committed schemas.
- Benchmark fixtures compare the engine with queueing theory. D/D/1 must match exactly, and M/D/1 must land within 15% or 2 ms.
- The phone layout respects the notch and the browser's own bars.

### Deploying
Serve `frontend/dist/` from any HTTPS static host; no backend is required.

**Full changelog:** https://github.com/rak1337/azmuth-hld/compare/v1.0.0...v1.1.0


## 1.0.0 (2026-11-15)

The first stable release of Azmuth: write a system, send it traffic, and see which part can't keep up.

### Highlights
- **Stress-test your own system from the home page.** Type a system one wire per line (`users -> api x3 -> orders db, cache`). Kinds are guessed from names, bad lines are underlined with the reason, and the diagram re-runs as you drag the Traffic slider from *a trickle* to *a stampede*.
- **One named bottleneck.** The home page, the inverted box on the canvas, **What happened** and **Run details** now use one rule: the overloaded part with the most unfinished requests. Before, they could name different parts.
- **Black and white, in light or dark.** Every colour is a grey. Emphasis is inversion and status is weight and wording. The page follows your system setting until you pick with the sun/moon button.
- **A slim header and steady boxes.** One 48px header row. Boxes keep their style and position when you switch between Design and Simulate, and the run controls appear in one place.
- **A logo.** Two parts wired into an "A", one drawn inverted as the bottleneck. It's in the header, the favicon, the home-screen icon and link previews.
- **A README you can read in five minutes,** with a quick start, a guide to each mark on the canvas and an architecture sketch.

### Changed since 0.1.0
- The six colour themes (Lamplight, Blueprint, Phosphor, Abyss, Arcade, Forge), the Rich/Calm toggle and the handwritten napkin style are gone, replaced by the light and dark modes above.

### Under the hood
- Workbench panels, sheets and popovers are driven by one state machine (`workbench/surface.ts`), so two screens can't open at once.
- Browser-journey helpers retry only the API's HTTP 503 load-shed answer, which fixes flaky e2e runs under parallel load. Low-signal tests were removed.

### Deploying
Serve `frontend/dist/` from any HTTPS static host; no backend is required. The CI run's `azmuth-static-site` artifact contains a built copy.

**Full changelog:** https://github.com/rak1337/azmuth-hld/compare/v0.1.0...v1.0.0


## 0.1.0 (2026-11-12)

The first tagged release of the Azmuth workbench.

### Highlights
- **A home to start from.** A landing atlas with a live system sketch, question-led journeys and a gallery of reference systems, instead of an empty canvas.
- **Six themes with their own character.** Lamplight, Blueprint, Phosphor, Abyss, Arcade and Forge each set a typeface, a backdrop motif, a second ink and heading glow. A Rich/Calm toggle sets how busy the backdrop is. The Appearance menu previews each theme as a postcard drawn in its own colours.
- **A story for each run.** Handoff sparks come only from hops the engine reports. Each finished run names the limit it hit and suggests what to try next.
- **Faster front door.** The landing page's system sketches are drawn in a worker, and the layout's crossing count no longer allocates.

### Under the hood
- The connection explorer and the workbench keys are extracted out of `App` and `Canvas`.
- The vendored skills and the old candidate verification script are removed.
- CI runs the browser tests in their own job, against a production build. A full run takes about 5 minutes, down from 11+.

### Deploying
Serve `frontend/dist/` from any HTTPS static host; no backend is required. The CI run's `azmuth-static-site` artifact contains a built copy.

**Full changelog:** https://github.com/rak1337/azmuth-hld/commits/v0.1.0


