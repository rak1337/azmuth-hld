# Feature tracker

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
| LEARN-01 | Field guide: Reliability chapters | Chapters on timeouts, retries, circuit breakers, failover and partitions, each built from engine runs. Needs the engine to execute edge `timeout_ms` and `retries` and to model link outages first. | Engine failure modes |
| LEARN-02 | Field guide: Data chapters | Chapters on indexes, connection pools, hot partitions and replication lag, with numbers from the data models rather than written by hand. | DB-01 or DB-02 |
| LEARN-03 | Field guide: Whole systems | Longer chapters that walk one complete design (a feed, a video platform, a checkout) from one server to its final shape, opening each stage in the Lab. | LEARN-01, LEARN-02 |
| LEARN-04 | Connection setup in chapter one | Add DNS lookup and TCP/TLS handshake steps to "Follow one request", and show a setup segment in the timing bar, once the engine reports those phases. | Engine connection setup |

**First milestones in the Lab's Design review** (each item stays open for its remaining scope): TRAFFIC-01 has steady, burst and daily-curve shapes with an offered-load preview, Poisson or fixed arrivals, a slow service-time tail, and an endpoint mix that splits the load across routes and reads each one; user sessions are still open. TRAFFIC-02 imports an OTLP JSON trace as a design, seeds per-kind service times from its spans, and replays its user requests on their routes at their recorded timing (up to 8 routes and 60 s); request logs and calls a request made alongside its deepest one are still open. OPT-01 pins a baseline and compares runs on the same seed, and a solver finds the fewest copies of one part that meet a p99 target. MODEL-01 states the run's assumptions and measures p99's sensitivity to each one; benchmark fixtures are still open. CONNECT-01 reads a local `terraform show -json` plan, with no account access; CloudWatch and other providers are still open. An editable cost estimate and a CI check (`azmuth-check`) ship alongside these. LEARN-05 is done: each chapter has a cheatsheet of its rules of thumb and the numbers its steps measure, reachable from the course's top bar.

**Suggested order:** shared resource profiles and traffic scenarios → independently contributed provider, compute and database models → workload editing and comparisons → optional live integrations. Calibration and clear visualization belong with each model. The core workbench should continue to run as a static website without a cloud account; simulating a resource must not provision or contact one.

<details>
<summary><strong>How to pick up a feature</strong></summary>

Open an [issue](https://github.com/rak1337/azmuth-hld/issues/new) referencing its ID before starting, or check [existing issues](https://github.com/rak1337/azmuth-hld/issues) for work in progress. Propose a small first milestone, its assumptions, supported behavior and acceptance criteria. Link the issue from your pull request; update this table when a milestone is merged, leaving unfinished scope visible.

- Put resource semantics and deterministic simulation in `backend/domain/` and `backend/simulation/`; generate shared contracts from Rust.
- Put controls and explanations in `frontend/`, and small reproducible examples in `shared/examples/`.
- Include a normal case, an overload case and a comparison that demonstrates the modeled trade-off. Keep native and browser engine behavior aligned.
- Separate modeled service behavior from real-account integrations. Document limitations and data provenance; avoid claiming production accuracy from an uncalibrated profile.

</details>
