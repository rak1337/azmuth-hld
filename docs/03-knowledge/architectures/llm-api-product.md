# Reference architecture: LLM API product

Status: **DRAFT — informed reference architecture, unreviewed.** Date: 2026-09-20. Graph document:
`content/architectures/llm-api-product.json`. Part of KNOW-002.

**This is an informed reference architecture, not a description of how Anthropic, OpenAI or any other
named company builds its systems.** It is assembled from a platform's own public product
documentation, a network provider's documentation of a general technique, a published paper, and
ordinary engineering practice. The authors of this library do not have any company's internals and do
not claim to. Where a statement below is common practice rather than published fact, it says so. Every
configuration value in the graph is a *declaration by that document*, never a measurement.

## What it is

An inference API product: machine callers authenticate with keys, every synchronous request is
rate-limited before it reaches a model, batch work is submitted and executed asynchronously, and token
usage is accounted for after the fact. The graph is 25 nodes and 45 edges. It validated against the
authoritative validator with `outcome: valid` (see `docs/10-project/tasks/KNOW-002.md`, Evidence).

The shape it is trying to make recognisable:

- **two callers and two credential paths**: a developer console behind human identity, and customer
  applications behind API keys, both entering through one API gateway;
- **authentication and rate limiting are separate services**, and neither is a library inside the
  inference path;
- **two inference pools, not one**: a streaming pool on the synchronous path and a batch pool behind a
  queue, because the two workloads have different latency and utilisation economics;
- **batch is a file-in, file-out product**: batch input and results live in object storage, and the API
  surface is "submit, poll, retrieve", not "hold a connection";
- **usage events are published, not written inline**, and a separate roll-up produces the billing
  warehouse table, because accounting must not be able to fail a generation.

## Component rationale

Every row is a node in `content/architectures/llm-api-product.json`.

| Node | Kind | Why it is here | What it does | What it is not | Source |
| --- | --- | --- | --- | --- | --- |
| `cli-sdk` | `external_system` | The main caller of an inference API is a program, not a person. | Resolves the name, calls the API, and is authenticated by key rather than by session. | Not a claim about SDK design or about traffic mix. | [SRC-4] |
| `web-console` | `web_client` | Humans still create keys, workspaces and members, and that path is different from inference. | Resolves the name, calls the API, authenticates against human identity. | Not a claim about console technology. | [SRC-4] |
| `dns-public` | `dns` | Names must resolve. | Answers lookups for both callers. | Not a traffic-steering layer. | — |
| `idp-console` | `identity_provider` | Console access is a human identity problem with its own scopes and roles. | Provides console identity to the browser and the API gateway. | Not the machine-credential path. The two are deliberately separate nodes, which is the graph's way of saying that a console session and an API key are different credentials with different lifecycles — a distinction the platform's own documentation makes when it describes console login scopes as distinct from API key types [SRC-4]. | [SRC-4] |
| `apigw-public` | `api_gateway` | One authenticated, TLS-terminated entry point for inference, batch and administration. | Terminates TLS, authenticates console sessions, calls the credential service for machine keys, and routes synchronous and batch traffic to different services. | Not a rate limiter; limiting is a separate decision [SRC-6]. | [SRC-6] |
| `svc-key-auth` | `service` | Credentials must be issued, cached, validated and revoked, and that lifecycle is a service. | Caches and validates credentials, writes new ones, and reads the credential replica. | Not an authorization model. Workspaces, roles and per-key scoping exist in the real product this is modelled on [SRC-4]; the graph has no vocabulary for them. | [SRC-4] |
| `svc-ratelimit` | `service` | A metered API must limit consumption before it costs money, and the limit is not a property of the model. | Reads and updates counters, and reads account limits from the replica. | Not a claim about the limiting algorithm. The vocabulary offers only `eviction: ttl`; the published mechanics of this kind of component are richer — an expression to match traffic, a **period**, a **requests-per-period** threshold, a per-characteristic counter and a **mitigation timeout** during which the action applies [SRC-6]. | [SRC-6] |
| `svc-request-router` | `service` | Choosing a model, a pool and a replica is scheduling, and the caller should not do it. | Checks the rate limit, calls the streaming inference pool, and publishes usage events. | Not a serving engine and not a claim about routing policy. | [SRC-7] |
| `svc-batch` | `service` | Batch has a submit-and-poll API shape, not a streaming one. | Accepts batch submissions, reads and writes batch files, and publishes batch work. | Not the executor. The published product shape this stands for is: creating a batch from a set of requests, processing them asynchronously and independently, and polling for status and results [SRC-1]. | [SRC-1] |
| `svc-usage` | `service` | Token accounting must be durable, correct and off the request path. | Consumes usage events, reads the credential replica to attribute usage, writes usage records and time-series telemetry. | Not a billing system. Invoicing, spend limits and cost reporting are downstream of this node and out of scope. | [SRC-3] |
| `model-llm-stream` | `model_inference` | The synchronous path has its own latency target and its own batching behaviour. | Serves synchronous generation to the router, loading weights from object storage. | **Not a claim about any model, its size or its quality.** `accelerator: gpu` is a declared deployment class. | [SRC-7] |
| `model-llm-batch` | `model_inference` | Batch work can be scheduled for throughput rather than latency, which is a different pool. | Serves generation to the batch runner, loading weights from object storage. | Not a claim that a real provider runs physically separate pools; separating them here is a **design choice** that makes the latency/throughput tradeoff visible on the canvas. What *is* published is that throughput serving requires batching many requests and that KV-cache memory is what constrains batch size [SRC-7], and that a documented batch product finishes "most batches … in less than 1 hour" at a 50% cost reduction [SRC-1]. | [SRC-1] [SRC-7] |
| `wrk-batch-runner` | `worker` | Batch execution is long-running, retried and must not occupy a request thread. | Consumes batch work, reads and writes batch files, calls the batch pool, publishes usage events. | Not a claim about concurrency, ordering or expiry handling. The published product makes expiry real — batches expire if not complete within 24 hours [SRC-1] — and this graph cannot express that. | [SRC-1] |
| `wrk-usage-rollup` | `worker` | Per-request records are not a billing report; something must aggregate them. | Consumes usage events, reads usage records, writes the billing warehouse. | Not a claim about aggregation windows or pricing. A real product exposes time-bucketed usage at `1m`, `1h` or `1d` and breaks tokens into uncached input, cached input, cache creation and output [SRC-3]; this node is one box for all of that. | [SRC-3] |
| `db-keys` | `database` | Credentials, workspaces and their metadata are the system of record. | Accepts writes from the credential service; replicated to a read replica. | Not a claim about schema or about how secrets are stored. Key hashing, rotation and scoping are real concerns with no vocabulary here. | [SRC-4] |
| `db-keys-replica` | `database` | Every request reads a credential or a limit, which must not hit the write primary. | Serves reads to the credential service, the rate limiter and usage accounting. | Not a claim about replication mode or lag. | — |
| `db-usage` | `database` | Usage records must be durable and queryable per key and window. | Written by usage accounting; read by the roll-up. | Not a claim about schema or retention. | [SRC-3] |
| `cache-ratelimit` | `cache` | Rate-limit counters are read and incremented on every request and expire quickly. | Read and updated by the rate limiter and the router. | Not a claim about counter scope. In one published implementation counters are **per-data-centre**, and there "may be a delay of up to a few seconds between detecting a request and updating rate counters", so excess requests can still reach the origin [SRC-6]. That failure mode is real and has no expression in this vocabulary. | [SRC-6] |
| `cache-keys` | `cache` | Credential validation happens on every request and credentials change rarely. | Read by the credential service; written when credentials are created or changed. | Not a claim about invalidation strategy. | [SRC-4] |
| `ts-usage` | `time_series_store` | Token counts and request counts are time-series measurements. | Written by usage accounting; observes both inference pools, the router, the batch runner, the gateway, the accounting service and the rate limiter. | Not a claim about retention or cardinality; both available keys are numeric and unset. | [SRC-3] |
| `dw-billing` | `data_warehouse` | Cost reporting is an analytical workload over aggregated usage, not a transactional one. | Written by the roll-up. | Not a claim about the warehouse engine. The vocabulary's `engine` values are PostgreSQL, MySQL, SQLite and "other"; a columnar warehouse is not among them, which is why `engine: other` is declared — an honest admission that the palette does not name this kind of store. | [SRC-3] |
| `obj-batch` | `object_storage` | Batch is a file-oriented product: inputs in, results out. | Written by batch intake and the runner; read by both. | Not a claim about file formats, size limits or retention. The published product limits a batch to 100,000 requests or 256 MB and keeps results for 29 days [SRC-1]; none of that is expressed here. | [SRC-1] |
| `obj-model-weights` | `object_storage` | Model artifacts are large and pulled by every serving replica in both pools. | Read by both inference pools. | Not a claim about artifact format, versioning or rollout. | [SRC-7] |
| `queue-batch` | `queue` | Batch work must be distributed, retried and survive a restart. | Carries batch work from intake to the runner. | Not a claim about partitioning or dead-lettering; `partitions` is numeric and unset and `ordering: fifo` is a declaration. | — |
| `stream-usage` | `event_stream` | Accounting, telemetry and roll-up are three independent consumers of the same event. | Carries usage events from the router and the batch runner to accounting and the roll-up. | Not a claim about delivery guarantees. That matters more here than elsewhere: a lost usage event is unbilled usage. The graph records the risk and does not solve it. | [SRC-3] |

### The published mechanics this design is drawn from

**Batch is asynchronous, file-shaped and cheap, with documented limits.** The platform documentation
describes submitting "multiple requests together for asynchronous processing", a cost reduction of
50%, and that "most batches finish[ing] in less than 1 hour". It states concrete limits: "A Message
Batch is limited to either 100,000 Message requests or 256 MB in size, whichever is reached first";
results are available "when all messages have completed or after 24 hours, whichever comes first";
"Batches expire if processing does not complete within 24 hours"; "Batch results are available for 29
days after creation"; batches are scoped to a workspace; and "because of high throughput and concurrent
processing, batches may go slightly over your Workspace's configured spend limit" [SRC-1]. Each of
those is a *product's* documented behaviour with its own scope, quoted here because it is the concrete
shape the `svc-batch` / `wrk-batch-runner` / `obj-batch` / `queue-batch` cluster is drawn from. None of
those numbers appears in the graph or is claimed for this design.

**Streaming is server-sent events.** The platform documentation states that setting `"stream": true`
"incrementally stream[s] the response using server-sent events (SSE)" [SRC-2]. The graph models the
synchronous path but not the wire shape of the stream; there is no node for it, and the reason the
streaming pool is a distinct node is latency economics, not the transport.

**Rate limiting is a counter with a window, a threshold and a mitigation timeout — and it is
approximate.** One provider's documentation of the general technique lists the parameters a rate
limiting rule needs: characteristics (what the rate is tracked per), a period, requests per period, and
a mitigation duration; and it warns that counters are per-data-centre and that there can be "a delay of
up to a few seconds between detecting a request and updating rate counters", so "excess requests could
still reach the origin before [the provider] enforces a mitigation action" [SRC-6]. That warning is the
honest version of this component: `svc-ratelimit` plus `cache-ratelimit` is an eventually-consistent
budget, not a hard guarantee.

**Accounting comes after the fact, at finer grain than a request.** The platform's monitoring
documentation describes an administrative API that returns historical usage and cost data, aggregates
in `1m`, `1h` or `1d` buckets, tracks uncached input, cached input, cache creation and output tokens
separately, and can filter or group by API key, workspace, model, service tier, context window, data
residency and speed [SRC-3]. That is why the graph splits "publish the event", "record it" and "roll it
up into the warehouse" instead of writing a billing row inside the request.

**Credentials have separate lifecycles.** The same documentation describes three credential types for
its administrative API — an admin API key sent in a header, an OAuth bearer token with an
organisation-scope, and a non-workspace-scoped personal or service-account key — notes that interactive
tokens are short-lived and must be refreshed, and points automated workloads at workload identity
federation instead of interactive login [SRC-4]. That is the substance behind `svc-key-auth` and
`cache-keys`.

**Token counting is an estimate, and the tokenizer changes.** The platform documents a token-counting
endpoint that accepts the same structured inputs as a message and returns input-token counts, states
that "the token count is an estimate" and that "in some cases, the actual number of input tokens used
when creating a message might differ by a small amount", and notes that counts "may include tokens
added automatically … for system optimizations" for which the customer is not billed [SRC-5]. It also
states that "Claude 4.7 and later models … use a newer tokenizer. The same input text produces
approximately 30 percent more tokens than on earlier models" [SRC-5]. **That ~30% figure is a
documented product change with its own scope**, cited here to show why usage accounting is a service
with its own versioning problem, and it is not a claim about this design.

### The vocabulary gap this architecture hits hardest

`data_warehouse` permits `engine` and `replicas`. The engine vocabulary is PostgreSQL, MySQL, SQLite and
"other" — there is no value for a columnar analytical store. `dw-billing` therefore declares
`engine: other`, which is truthful but nearly uninformative. This is the same class of gap as the
`waf` problem recorded in the cloud-control-plane rationale: a kind exists, but its configuration
palette cannot describe what the kind is for.

## Simplifications

1. **No billing, invoicing, spend limits or pricing.** `dw-billing` is a destination, not a billing
   system. A real product enforces spend limits and can exceed them under load [SRC-1]; neither the
   limit nor the overrun is modelled.
2. **No rate-limit algorithm.** Token bucket, sliding window and fixed window are indistinguishable in
   this vocabulary; only `eviction: ttl` is available. The published mechanics — characteristics,
   period, threshold, mitigation timeout [SRC-6] — have no fields.
3. **Exactly-once usage accounting is not solved.** The graph publishes usage events to a stream and
   consumes them twice (accounting and roll-up). At-least-once delivery with idempotent writes is the
   ordinary answer, and the contract has no vocabulary for either.
4. **The two inference pools are a modelling choice.** A real provider may serve batch and synchronous
   traffic from one fleet with different scheduling; splitting them here makes the tradeoff legible and
   is labelled as a choice, not as a claim.
5. **No prompt caching, no tokenizer versioning, no context-window management.** The cited
   documentation shows all three are real product surfaces — a tokenizer change alone moved token
   counts by roughly 30% [SRC-5] — and none has a node.
6. **No workspace, role or key-scoping model.** Multi-tenancy is one of the largest differences between
   a toy API and a real one; here it is two credential nodes and a workspace-scoped batch limit
   mentioned only in prose [SRC-1] [SRC-4].
7. **No model catalogue.** Models, versions and deprecations are absent; there is one `model_inference`
   kind and no field for which model a pool serves.
8. **No abuse, fraud or account-takeover path.** Key leakage, credential stuffing and anomalous-usage
   detection are absent.
9. **No numeric configuration anywhere.** Every numeric key (`replicas`, `partitions`,
   `tokens_per_second_limit`, `max_batch_size`, `ttl_seconds`, `retention_days`) is unset. This is
   deliberate and load-bearing: the contract's own documentation says `tokens_per_second_limit` is a
   *declared ceiling*, so any value in it would read as a measured throughput. Because `service`,
   `worker`, `event_stream` and `time_series_store` permit only numeric keys or none, most compute and
   messaging nodes carry an empty configuration object.
10. **No streaming transport, cancellation or partial-failure semantics.** `stream: true` and SSE are
    stated in prose [SRC-2]; the graph does not model the wire format, client disconnects or resumable
    streams.

## Applicability

- period: All sources were opened on 2026-09-20. The Anthropic documentation pages state no publication
  date and are recorded as `UNKNOWN`; they describe the product as served on the access date, and the
  pages are versioned living documents. The Cloudflare page states "Last updated Aug 25, 2026". The
  cited arXiv paper was submitted 2023-09-12 and is SOSP 2023. The contract this graph is written
  against is System Graph 0.2.0.
- scale: **No scale claim is made about this architecture.** The quantities in this document are quoted
  from their sources with the sources' own scope: the documented batch limits (100,000 requests or
  256 MB per batch, 24-hour expiry, 29-day result availability, a 50% cost reduction, "most batches …
  in less than 1 hour") [SRC-1]; the documented tokenizer change (approximately 30% more tokens on
  newer models) [SRC-5]; the documented usage-aggregation buckets (`1m`, `1h`, `1d`) [SRC-3]; the
  documented per-data-centre counter scope and few-second counter delay [SRC-6]; and the paper's
  reported 2–4× throughput improvement for its serving system [SRC-7]. No request rate, token rate,
  batch size, GPU count or latency budget is asserted for this design.
- constraints: The design assumes machine callers authenticated by key alongside human console sessions,
  rate limiting before inference, asynchronous batch execution over files, and usage accounted after the
  fact. It assumes the contract's rule that a document is judged by the Rust validator rather than by
  schema acceptance.
- version_scope: System Graph contract 0.2.0 (`schema_version: 0.2.0`). The product documentation cited
  is the version served on the access date and is not pinned to a release. Note that the product's own
  documentation changed hosts during this work: `docs.anthropic.com/...` now redirects cross-origin to
  `platform.claude.com/...`, and the resolved URLs are the ones recorded above.

## Sources

### SRC-1

url: https://platform.claude.com/docs/en/build-with-claude/batch-processing
title: Batch processing - Claude Platform Docs
publisher: Anthropic PBC
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: batch-async-shape, batch-limits, batch-cost-reduction
freshness: CURRENT

A product document describing one platform's batch API and its limits. Cited as that; every figure is
scoped to it.

### SRC-2

url: https://platform.claude.com/docs/en/build-with-claude/streaming
title: Streaming messages - Claude Platform Docs
publisher: Anthropic PBC
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: streaming-sse
freshness: CURRENT

The fetched response was truncated shortly after the page's first statement; only the statement that
`"stream": true` streams the response using server-sent events is relied on.

### SRC-3

url: https://platform.claude.com/docs/en/manage-claude/usage-cost-api
title: Usage and Cost API - Claude Platform Docs
publisher: Anthropic PBC
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: usage-buckets, usage-token-classes, usage-admin-credential
freshness: CURRENT

### SRC-4

url: https://platform.claude.com/docs/en/manage-claude/admin-api
title: Admin API - Claude Platform Docs
publisher: Anthropic PBC
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: admin-credential-types, admin-token-lifetime, admin-unavailable-individuals
freshness: CURRENT

### SRC-5

url: https://platform.claude.com/docs/en/build-with-claude/token-counting
title: Token counting - Claude Platform Docs
publisher: Anthropic PBC
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: token-count-estimate, tokenizer-change-figure, system-added-tokens
freshness: CURRENT

### SRC-6

url: https://developers.cloudflare.com/waf/rate-limiting-rules/
title: Rate limiting rules - Cloudflare Web Application Firewall (WAF) docs
publisher: Cloudflare, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: rate-limit-parameters, rate-limit-approximate
freshness: CURRENT

The page states "Last updated Aug 25, 2026"; no publication date is given. Cited for the general
mechanics of a rate-limiting rule and for its documented imprecision — not as a description of any
inference API's rate limiting.

### SRC-7

url: https://arxiv.org/abs/2309.06180
title: Efficient Memory Management for Large Language Model Serving with PagedAttention
publisher: arXiv (Cornell University); SOSP 2023
publication_date: 2023-09-12
accessed_date: 2026-09-20
claim_linkage: llm-batching-kv-cache, vllm-throughput-figure
freshness: CURRENT

Shared with the LLM chat product rationale. The abstract and metadata page were read; the paper body
was not.

### Sources that were reached but not usable

- `https://docs.anthropic.com/en/api/rate-limits` redirected cross-origin to
  `https://platform.claude.com/docs/en/api/rate-limits`, which was fetched successfully (HTTP 200) but
  whose body was truncated after its navigation. It is therefore **not cited for any behaviour**, and
  the rate-limiting mechanics in this document come from [SRC-6] instead.
- `https://openai.com/index/scaling-kubernetes-to-7500-nodes/` and
  `https://openai.com/index/march-20-chatgpt-outage/` returned HTTP 403 to this work and are not cited
  anywhere in this library.

## What this document is not

It is not a blueprint, not a leak, not a review verdict, and not evidence about any company's system.
It is a starting canvas: a user can load `content/architectures/llm-api-product.json`, change it, and
have their change judged by the same validator that judged this document.
