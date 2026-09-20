# Reference architecture: LLM chat product

Status: **DRAFT — informed reference architecture, unreviewed.** Date: 2026-09-20. Graph document:
`content/architectures/llm-chat-product.json`. Part of KNOW-002.

**This is an informed reference architecture, not a description of how OpenAI, Anthropic or any other
named company builds its systems.** It is assembled from published research papers, an inference-server
vendor's own documentation and ordinary engineering practice. The authors of this library do not have
any company's internals and do not claim to. Where a statement below is common practice rather than
published fact, it says so. Every configuration value in the graph is a *declaration by that
document*, never a measurement.

## What it is

An LLM chat product: an authenticated product API, a conversation gateway, a session and conversation
store, an inference fleet behind a router, retrieval over a user-supplied vector index, and a separate
tuning path. The graph is 25 nodes and 43 edges. It validated against the authoritative validator with
`outcome: valid` (see `docs/10-project/tasks/KNOW-002.md`, Evidence).

The shape it is trying to make recognisable:

- **the conversation gateway is the only component that fans out** to moderation, conversation state,
  retrieval and inference, so the client sees one endpoint and one turn;
- **session state is split** between a cache for the active conversation and a durable conversation
  store, because a chat turn is a read-modify-write of a growing transcript;
- **retrieval is two hops**: a retrieval service that reads a vector index and calls an embedding
  service for query vectors, and an ingestion worker that embeds documents as they arrive;
- **the model fleet reads its weights from object storage** rather than baking them into the image;
- **tuning is a separate job that observes serving and writes new artifacts**, not a path on the
  request plane;
- **usage events are published to a stream** so accounting is not on the request path. The product
  that exposes inference as an API — where usage accounting is the product — is the sixth
  architecture in this library.

## Component rationale

Every row is a node in `content/architectures/llm-chat-product.json`.

| Node | Kind | Why it is here | What it does | What it is not | Source |
| --- | --- | --- | --- | --- | --- |
| `web-client` | `web_client` | A chat product is primarily a browser experience. | Resolves the name, calls the API front door, authenticates. | Not a claim about client technology. | — |
| `mobile-client` | `mobile_client` | Mobile is a distinct client with its own connectivity behaviour. | As above. | Not a statement about traffic share. | — |
| `dns-public` | `dns` | Names must resolve. | Answers lookups. | Not a traffic-steering layer. | — |
| `idp-users` | `identity_provider` | Conversations are private and must be tied to a person. | Provides end-user identity to both clients and the API front door. | Not a claim about any product's login. `identity_protocol: oidc` is a declared protocol family. | — |
| `apigw-public` | `api_gateway` | One authenticated entry point keeps per-service auth out of every service. | Terminates TLS, authenticates, routes to the conversation gateway. | Not a moderation or quota point; those live behind it. | — |
| `svc-chat-gateway` | `service` | A turn is a workflow: check quota, moderate, load context, retrieve, infer, record usage. Putting that in one place keeps clients simple. | Enforces rate limits from the counter cache, reads entitlements from the replica, calls moderation, conversation, retrieval and the inference router, queues document ingestion, publishes usage events. | Not the model and not the conversation store. It is a workflow owner. | — |
| `svc-conversation` | `service` | Conversation state is a growing, ordered transcript with its own read/write pattern. | Reads and writes the active-conversation cache and the durable conversation store. | Not a claim about storage layout or summarisation strategy. Long-context handling — truncation, summarisation, windowing — is not modelled. | — |
| `svc-inference-router` | `service` | Choosing a model and a replica is a scheduling decision the caller should not make. | Reads account entitlements and calls the inference fleet. | Not a serving engine. It routes; the fleet serves. | [SRC-5] |
| `svc-moderation` | `service` | Chat products apply safety policy to inputs and outputs before and after generation. | Called by the conversation gateway. | **Common practice, not a cited fact.** No source is cited for this node: it is included because a public chat product without a safety path would not be recognisable, and the classifier's design, labels and thresholds are entirely out of scope. | — |
| `svc-retrieval` | `service` | Grounding a response in the user's own documents is a retrieval problem, not a prompt-formatting problem. | Reads the vector index and calls the embedding service to embed the query. | Not a claim about chunking, re-ranking or citation strategy. | [SRC-2] [SRC-3] |
| `model-llm` | `model_inference` | The model is the product's central dependency and its own scaling problem. | Serves generation requests to the router, reading weights from object storage. | **Not a claim about any model, its size, its training or its quality.** `accelerator: gpu` is a declared deployment class. The serving techniques this node stands for are published: batching many requests at once is what high throughput requires, and KV-cache memory is the constraint that limits batch size [SRC-1]; a serving system exposes health and utilisation, throughput and latency metrics so a deployment framework can manage it [SRC-5]. | [SRC-1] [SRC-5] |
| `svc-embed` | `embedding_service` | Embeddings are produced at ingestion time and at query time, and both must use the same model. | Embeds text into the vector index, and reads documents from object storage. | Not a claim about embedding model, dimensionality or normalisation; `dimensions` is numeric and deliberately unset. | [SRC-3] |
| `wrk-ingest` | `worker` | Document ingestion is slow, batched and must not happen on a user's request. | Consumes ingestion work, reads uploaded documents, calls the embedding service, writes vectors. | Not a parser, chunker or OCR pipeline; document processing is not modelled. | — |
| `wrk-finetune` | `training_job` | A chat product periodically produces new model artifacts, and that is a distinct workload from serving. | Reads and writes model artifacts, and observes the serving fleet. | Not a claim about method. Fine-tuning with human feedback is a published technique — the InstructGPT work fine-tunes a pre-trained model with supervised learning on demonstrations and then with reinforcement learning from human feedback [SRC-4] — but this graph does not claim that method, and the node is a *declared* training workload. | [SRC-4] |
| `db-accounts` | `database` | Accounts, plans and entitlements are the system of record. | Accepts writes; replicated to a read replica. | Not a claim about billing (which is the sixth architecture's subject) or about schema. | — |
| `db-accounts-replica` | `database` | Every turn reads entitlements and quota, which must not hit the write primary. | Serves entitlement reads to the gateway and the inference router. | Not a claim about replication mode or lag. | — |
| `db-sessions` | `database` | Conversations must survive a cache eviction and a deploy. | Read and written by the conversation service. | Not a claim about schema, indexing or retention. Conversation retention and deletion policy are out of scope and are a legal, not architectural, question here. | — |
| `cache-sessions` | `cache` | The active conversation is read and rewritten on every turn. | Read and written by the conversation service. | Not a claim about hit rate; `eviction: lru` is a declared policy. | — |
| `cache-ratelimit` | `cache` | Per-user rate limits are counted frequently and expire quickly. | Read and incremented by the gateway. | Not a claim about the limiting algorithm. The vocabulary forces a choice: `eviction: ttl` is the closest declaration available, and the algorithm itself (token bucket, sliding window, fixed window) has no field. | — |
| `vec-knowledge` | `vector_store` | Retrieval needs approximate nearest-neighbour search over embeddings. | Stores embeddings written by ingestion and the embedding service; read by retrieval. | Not a claim about the index algorithm or recall. The published approach this stands for is a graph-based approximate nearest-neighbour structure with hierarchical layers and logarithmic complexity scaling, which the paper notes also admits a straightforward balanced distributed implementation [SRC-3]. `vector_metric: cosine` is a declared choice and `dimensions` is unset. | [SRC-3] |
| `obj-uploads` | `object_storage` | Uploaded documents are large, immutable and read by the ingestion path. | Stores uploads; read by the ingestion worker and the embedding service. | Not a claim about file types, size limits or virus scanning. | — |
| `obj-model-weights` | `object_storage` | Model artifacts are large, versioned and pulled by every serving replica. | Read by the inference fleet and the tuning job; written by the tuning job. | Not a claim about artifact format, registry or rollout strategy. | [SRC-5] |
| `queue-ingest` | `queue` | Ingestion must be distributed, retried and survive a restart. | Carries ingestion work from the gateway to the worker. | Not a claim about ordering or delivery guarantees; `partitions` is numeric and unset, and `ordering: fifo` is a declaration. | — |
| `stream-usage` | `event_stream` | Usage accounting and analytics must not block a generation. | Carries usage events published by the gateway. | Not a claim about retention, schema or exactly-once delivery. `event_stream` permits only `partitions`, which is numeric, so this node carries no configuration. | — |
| `ts-metrics` | `time_series_store` | Serving fleets expose utilisation, throughput and latency; that is time-series data. | Observes the fleet, the router, the front door, the gateway, the vector index, retrieval and moderation. | Not a claim about retention or cardinality; both available keys are numeric and unset. NVIDIA's own documentation for one inference server lists exactly this kind of metric — GPU utilisation, server throughput, server latency — as a product feature [SRC-5]. | [SRC-5] |

### Serving, retrieval and tuning: what the cited papers actually contribute

- **Batching is the throughput lever, and KV cache is the constraint.** The vLLM paper states that
  "high throughput serving of large language models (LLMs) requires batching sufficiently many requests
  at a time", that the key-value cache "for each request is huge and grows and shrinks dynamically",
  and that inefficient management wastes memory through "fragmentation and redundant duplication,
  limiting the batch size" [SRC-1]. Its PagedAttention algorithm is explicitly "inspired by the
  classical virtual memory and paging techniques in operating systems", and the paper reports that its
  serving system "improves the throughput of popular LLMs by 2-4× with the same level of latency
  compared to the state-of-the-art systems, such as FasterTransformer and Orca" [SRC-1]. **That figure
  is that paper's own evaluation of that system (SOSP 2023, submitted 2023-09-12).** It is not a
  property of this architecture, of any product, or of any deployment, and no such throughput claim is
  made here.
- **Retrieval is a two-memory design.** The RAG paper combines "pre-trained parametric and
  non-parametric memory", where "the parametric memory is a pre-trained seq2seq model and the
  non-parametric memory is a dense vector index of Wikipedia, accessed with a pre-trained neural
  retriever", and it states that "providing provenance for their decisions and updating their world
  knowledge remain open research problems" [SRC-2]. The graph's split between a model fleet and a
  vector index with an embedding service is a systems expression of that split; nothing about the
  paper's method is claimed for this design.
- **Nearest-neighbour search at scale is approximate and index-shaped.** HNSW builds "a multi-layer
  structure consisting from hierarchical set of proximity graphs (layers) for nested subsets of the
  stored elements", scales logarithmically, and its similarity to the skip-list structure "allows
  straightforward balanced distributed implementation" [SRC-3]. That is why `vec-knowledge` is a
  distinct kind rather than a `database`.
- **An inference server is a real component with real knobs.** The NVIDIA Triton documentation
  describes a filesystem model repository, requests arriving over HTTP/REST or gRPC, per-model
  schedulers, optional batching, ensembles and business-logic scripting, a model-management API, and
  readiness/liveness endpoints plus utilisation/throughput/latency metrics "to ease the integration …
  into deployment framework such as Kubernetes" [SRC-5]. `svc-inference-router` and `model-llm` are the
  two boxes that stand for that shape.

### Sources that were not usable, recorded

The most directly relevant first-party engineering writing for a ChatGPT-like product is on OpenAI's
own site. **Both `https://openai.com/index/scaling-kubernetes-to-7500-nodes/` and
`https://openai.com/index/march-20-chatgpt-outage/` returned HTTP 403 to this work on 2026-09-20.** They
are therefore **not cited**, nothing is attributed to them, and no figure from them appears anywhere in
this document — including any figure about cluster scale or incident duration. They are recorded here
because a reader checking the sources should know they were attempted and refused, and because the
absence of a first-party voice is part of what this rationale is.

## Simplifications

1. **No streaming transport is modelled here.** Token-by-token delivery, server-sent events and
   cancellation are properties of the response path; the sixth architecture in this library models
   streaming explicitly.
2. **No token counting, billing or quota arithmetic.** The gateway publishes usage events; what happens
   to them is out of scope here. Usage accounting is the sixth architecture's subject.
3. **No tool or plugin execution.** Function calling, code execution and browsing are absent, and the
   contract has no kind for a sandbox.
4. **No multimodal path.** Image, audio and file inputs would add ingestion and serving nodes; only
   text documents appear, as `obj-uploads`.
5. **No prompt caching, no KV-cache disaggregation, no speculative decoding.** All three are real
   serving techniques; none has a vocabulary, and modelling them as prose would not have added a node.
6. **No safety design.** `svc-moderation` is one box with no source, because a public chat product
   needs a safety path and this library has no published source for any particular one. Classifier
   design, labels, thresholds, appeals and red-teaming are all out of scope.
7. **No evaluation, observability of quality, or A/B path.** Offline evals, human preference
   collection and experiment assignment are absent, even though the tuning node implies they exist.
8. **No data retention, deletion or export path.** These are legal and product questions with real
   architectural consequences that this graph does not represent.
9. **No numeric configuration anywhere.** Every numeric key (`replicas`, `partitions`,
   `tokens_per_second_limit`, `max_batch_size`, `dimensions`, `epochs`) is unset. This matters most
   here: `tokens_per_second_limit` is documented by the contract itself as a *declared ceiling*, and
   putting any value in it would look like a measurement. Because `service`, `worker`, `event_stream`
   and `time_series_store` permit only numeric keys or none, most compute nodes carry an empty
   configuration object.
10. **No multi-region or tenancy model.** One deployment is modelled; data residency, regional
    inference and per-tenant isolation are absent.

## Applicability

- period: All sources were opened on 2026-09-20. The cited papers carry their own dates: the
  PagedAttention/vLLM paper was submitted 2023-09-12 and is SOSP 2023; the RAG paper's first version
  was submitted 2020-05-22 and the cited revision (v4) 2021-04-12, accepted at NeurIPS 2020; the HNSW
  paper's first version was submitted 2016-03-30 and the cited revision (v4) 2018-08-14; the
  instruction-following paper was submitted 2022-03-04. The NVIDIA Triton documentation states no
  publication date and is recorded as `UNKNOWN`. The contract this graph is written against is System
  Graph 0.2.0.
- scale: **No scale claim is made about this architecture.** The only figures in this document are
  quoted from their sources and scoped to them: vLLM's reported "2-4×" throughput improvement over
  FasterTransformer and Orca in that paper's evaluation, and InstructGPT's reported result that
  "outputs from the 1.3B parameter InstructGPT model are preferred to outputs from the 175B GPT-3,
  despite having 100x fewer parameters" in human evaluations on that paper's prompt distribution
  [SRC-1] [SRC-4]. No request rate, token rate, batch size, model size, GPU count or latency budget is
  asserted for this design.
- constraints: The design assumes authenticated end users, per-user rate limiting, a durable
  conversation store with a cache in front of it, retrieval over user-supplied documents, and a model
  fleet that loads artifacts from object storage. It assumes the contract's rule that a document is
  judged by the Rust validator rather than by schema acceptance.
- version_scope: System Graph contract 0.2.0 (`schema_version: 0.2.0`). The cited papers describe
  systems at their own dates; nothing is asserted about any current product or release.

## Sources

### SRC-1

url: https://arxiv.org/abs/2309.06180
title: Efficient Memory Management for Large Language Model Serving with PagedAttention
publisher: arXiv (Cornell University); SOSP 2023
publication_date: 2023-09-12
accessed_date: 2026-09-20
claim_linkage: llm-batching-kv-cache, paged-attention, vllm-throughput-figure
freshness: CURRENT

The abstract and metadata page were read; the paper body was not, so only claims made on that page are
drawn from it. The 2–4× figure is that page's own summary of the paper's evaluation.

### SRC-2

url: https://arxiv.org/abs/2005.11401
title: Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks
publisher: arXiv (Cornell University); NeurIPS 2020
publication_date: 2020-05-22
accessed_date: 2026-09-20
claim_linkage: rag-parametric-nonparametric, rag-provenance-open
freshness: AGING

Submitted 2020-05-22; the cited version (v4) is dated 2021-04-12. Abstract page only.

### SRC-3

url: https://arxiv.org/abs/1603.09320
title: Efficient and robust approximate nearest neighbor search using Hierarchical Navigable Small World graphs
publisher: arXiv (Cornell University)
publication_date: 2016-03-30
accessed_date: 2026-09-20
claim_linkage: hnsw-graph-index, hnsw-logarithmic, hnsw-distributed
freshness: AGING

Submitted 2016-03-30; the cited version (v4) is dated 2018-08-14. Abstract page only.

### SRC-4

url: https://arxiv.org/abs/2203.02155
title: Training language models to follow instructions with human feedback
publisher: arXiv (Cornell University)
publication_date: 2022-03-04
accessed_date: 2026-09-20
claim_linkage: rlhf-finetuning, instructgpt-preference-figure
freshness: AGING

Abstract page only. The 1.3B-versus-175B preference result is that page's own summary of the paper's
human evaluations.

### SRC-5

url: https://docs.nvidia.com/deeplearning/triton-inference-server/user-guide/docs/index.html
title: NVIDIA Triton Inference Server
publisher: NVIDIA Corporation
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: inference-server-architecture, inference-server-metrics
freshness: CURRENT

A vendor's product documentation, cited for how one inference server describes its own architecture and
exposes metrics — not as a claim about what any product runs.

## What this document is not

It is not a blueprint, not a leak, not a review verdict, and not evidence about any company's system.
It is a starting canvas: a user can load `content/architectures/llm-chat-product.json`, change it, and
have their change judged by the same validator that judged this document.
