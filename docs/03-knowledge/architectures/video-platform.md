# Reference architecture: video platform

Status: **DRAFT — informed reference architecture, unreviewed.** Date: 2026-09-20. Graph document:
`content/architectures/video-platform.json`. Part of KNOW-002.

**This is an informed reference architecture, not a description of how YouTube or any other named
company builds its systems.** It is drawn from public specifications, published papers and product
documentation, plus ordinary engineering practice. The authors of this library do not have any
company's internals and do not claim to. Where a statement below is common practice rather than a
published fact, it says so. Where a quantity is not published, no quantity is given: every
configuration value in the graph document is a *declaration by that document*, never a measurement of
any real system.

## What it is

A user-generated video platform: a creator uploads a master file, the platform encodes it into a set
of renditions, publishes them for delivery over HTTP, and recommends what to watch next. The graph is
25 nodes and 44 edges, and it validated against the authoritative validator with
`outcome: valid` (see `docs/10-project/tasks/KNOW-002.md`, Evidence).

The shape it is trying to make recognisable:

- two client kinds, a public name service, and a **CDN that serves renditions from object storage and
  falls back to a playback service**;
- a **two-stage ingest**: upload intake writes the master and announces it on a topic, a separate
  orchestrator turns announcements into transcode work;
- **asynchronous encoding**, so the upload path never waits on a transcode;
- **read replicas and a cache in front of the catalogue**, because playback reads dominate;
- a **recommendation path that is separate from the catalogue path**, with its own vector index and
  ranking model.

## Component rationale

Every row is a node in `content/architectures/video-platform.json`. The **not** column is the part
that matters: it is what the node is deliberately *not* claiming to be.

| Node | Kind | Why it is here | What it does | What it is not | Source |
| --- | --- | --- | --- | --- | --- |
| `web-viewer` | `web_client` | A browser is one of the two ways a viewer arrives. | Resolves the public name and calls the application front door. | Not a measured client population; the contract's `web_client` kind carries no configuration in 0.2.0. | — |
| `mobile-viewer` | `mobile_client` | Mobile playback is a distinct delivery problem (different ABR ladders, different codec support). | Same role as the web client. | Not a statement about device share. | — |
| `web-creator` | `web_client` | Upload is a different traffic shape from playback, with a different front door. | Calls the upload front door and authenticates. | Not a studio or desktop tool; the vocabulary has no separate creator-client kind. | — |
| `dns-edge` | `dns` | Delivery and API names must resolve before anything else happens. | Answers name lookups for the three clients. | Not a traffic director; in 0.2.0 `dns` is only ever the *target* of `resolves_to`. | — |
| `cdn-video` | `cdn` | Segment delivery is the bulk of bytes and is the reason a CDN exists here: the HLS design explicitly anticipates "compatibility with large-scale HTTP caching infrastructure" for delivery to large audiences. | Serves renditions from object storage as its origin and can fall back to the playback service with `routes_to` and `calls`. | **Not** a claim about any CDN's internal topology, cache-fill policy or footprint. The contract cannot express "a client is routed *to* the CDN" — see Simplifications. | [SRC-1] |
| `nlb-upload` | `network_load_balancer` | Ingest is connection-heavy and long-lived, which is what an L4 balancer is for. | Routes creator connections to upload intake and terminates TLS with the identity provider. | Not an L7 router: it does not inspect the media or the request path. | — |
| `alb-api` | `application_load_balancer` | The API tier needs request-level routing to several different services. | Routes viewer and creator API calls to playback, recommendation and metadata, and authenticates. | Not a service mesh or an API gateway; there is no per-route policy in the graph. | — |
| `idp-viewers` | `identity_provider` | Both viewers and creators must be authenticated before anything else; uploads require an authenticated creator identity. | Issues and validates viewer/creator identity; declared as OAuth 2.0 because that is the protocol family the vocabulary names. | Not a claim about which protocol a real platform uses for its first-party apps. | — |
| `svc-upload` | `service` | Upload needs an intake that produces a resumable target and records that the upload exists. | Writes the master to object storage, records metadata, publishes an upload-complete event. | Not a transcoder; it never inspects media content. | [SRC-2] |
| `svc-metadata` | `service` | Titles, descriptions, visibility and stats are read far more often than they are written. | Serves metadata from a read replica and a cache, writes to the primary, and indexes the search index. | Not the recommendation path; it returns the record, not a ranking. | — |
| `svc-playback` | `service` | A player needs a manifest and a session before it can fetch segments from the CDN. | Issues playback sessions and manifests; reads the catalogue replica and cache. | Not the segment server itself; it hands out references, and the CDN carries the bytes. | [SRC-1] |
| `svc-recommend` | `service` | "What to watch next" is a distinct, latency-sensitive read path with its own dependencies. | Reads the similarity index and the catalogue replica, calls the ranking model, caches results. | Not a claim about the ranking model's architecture, features or training. | [SRC-6] |
| `svc-orchestrate` | `service` | Turning "an upload finished" into concrete encoding work is a control-plane job. | Reads the catalogue, emits transcode work to the queue, records job state, consumes upload-complete events. | Not the encoder; it plans and tracks work. | [SRC-2] |
| `wrk-transcode` | `worker` | Encoding is long-running, parallel and must not block a request. | Consumes the work queue, reads the master, writes renditions, records results, publishes completion. | Not a per-title optimiser here; that is the streaming-service architecture's concern. | [SRC-2] |
| `model-ranking` | `model_inference` | Ranking is a model-serving workload with its own hardware class. | Serves ranking scores to the recommendation service. | Not a claim about the model's size, training data or accuracy. `accelerator: gpu` is a declared deployment choice. | [SRC-6] |
| `svc-embed` | `embedding_service` | Similarity search needs content embeddings produced as content arrives. | Consumes completion events, reads renditions, writes embeddings into the vector store. | Not a claim about which embedding model is used. | — |
| `db-catalog` | `database` | The catalogue is the system of record: losing it loses the platform. | Accepts writes from upload, orchestration, encoding and metadata. | Not a claim about schema, sharding key or engine choice in any real platform. `engine: postgres` is a declaration. | [SRC-3] |
| `db-catalog-replica` | `database` | Playback and recommendation read far more than they write, so reads are served from a copy. | Serves reads to metadata, playback, recommendation and the ranking model. | Not a claim about replication lag or mode (the contract's `replicates_to` says a copy exists, not how it is kept current). | [SRC-3] |
| `cache-playback` | `cache` | Hot catalogue and recommendation reads should not reach the replica. | Served by metadata, playback and recommendation; read for hot records. | Not a claim about hit rate or eviction tuning. `eviction: lru` is a declared policy. | — |
| `obj-uploads` | `object_storage` | Masters are large, immutable and written once. | Stores original uploads; read by the encoder. | Not a filesystem; no path semantics are claimed. | — |
| `obj-renditions` | `object_storage` | Encoded output is what the CDN serves; it is written once and read many times. | Stores renditions; the CDN's origin and the embedding service's input. | Not a claim about how many renditions exist or at what bitrates — that is the ABR ladder, and the ladder is deliberately not quantified here. | [SRC-2] |
| `idx-search` | `search_index` | Text search over titles and descriptions is a different query shape from the catalogue. | Indexed by the metadata service. | Not the recommendation path; it answers keyword queries, not "what next". | — |
| `vec-similar` | `vector_store` | Similarity is a nearest-neighbour problem, not a relational one. | Stores content embeddings and answers similarity reads. | Not a claim about index algorithm or recall. `vector_metric: cosine` is a declared choice. | — |
| `topic-upload-complete` | `pub_sub_topic` | Ingest completion has several independent consumers; the uploader should not know about them. | Carries upload-complete events to orchestration and the embedding service. | Not a claim about delivery guarantees; the contract has no delivery-semantics field. | — |
| `queue-transcode` | `queue` | Encoding work must be distributed to workers and survive a worker restart. | Carries transcode work from orchestration to workers. | Not a claim about partitions, retries or dead-letter policy. `ordering: fifo` is a declared choice, not a measured property. | — |

### Encoding and delivery, stated as design intent rather than fact

The graph places the *shape* of the media pipeline (master in, renditions out, manifest issued
separately, CDN serving segments) but deliberately does not model the media format itself. The
publicly documented mechanics this shape follows are:

- HTTP Live Streaming splits a presentation into **Media Segments** listed by a **Media Playlist**, and
  offers **Variant Streams** at different bitrates in a **Master Playlist**, so the client can switch
  variants as network conditions change [SRC-1].
- A transcoding service typically takes assets from object storage, emits containers such as MPEG-4,
  DASH and HLS at several bitrates and resolutions, and is explicitly **asynchronous** — the Google
  Cloud Transcoder API documents that it "does not provide strong guarantees around the timing of job
  processing and is therefore unsuitable for interactive applications where a user waits for the
  result" [SRC-2].
- The set of bitrates, resolutions and codecs is called the **ABR ladder**, and providers tune their
  own ladder for CDN cost, device mix and in-region bandwidth [SRC-2]. This library does not state a
  ladder.
- Content encryption for DRM is container- and scheme-specific; the same documentation lists, for
  example, HLS/fMP4 with FairPlay using MPEG-CENC `cbcs`, and MPEG-DASH/fMP4 with Widevine or
  PlayReady using `cenc` or `cbcs` [SRC-2]. The graph models none of this, because the vocabulary has
  no DRM node kind.
- AV1 defines a bitstream format and decoding process [SRC-5]. Its **switch frame** concept exists
  precisely for the streaming case: an inter frame that can be used to switch between sequences, so a
  server can start sending chunks from a lower-bitrate encoding without paying for a full key frame
  [SRC-5].

### Where scaling pressure actually lands

Two published, dated statements are worth recording because they are about the *kind* of problem, not
about any platform's current numbers:

- The Vitess project states that Vitess "served all YouTube database traffic for over five years", and
  describes sharding MySQL behind a proxy (`VTGate`) with a topology service holding cluster state
  [SRC-3]. That is the project's own statement about a historical period; it is not a current figure
  and this library does not treat it as one.
- Slicer (Google, OSDI '16, November 2016) separates "a reliable data plane [that] forwards requests"
  from "a smart control plane [that] makes load-balancing decisions off the critical path", and reports
  that it "currently handles 2-7M req/s of production traffic" and that "the median production
  Slicer-managed workload uses 63% fewer resources than it would with static sharding" [SRC-4]. Both
  numbers are scoped to that paper: Google production traffic, and the paper's own measurement, as of
  2016. They are cited here as evidence that control/data plane separation is a real large-scale
  pattern, **not** as properties of any video platform.

## Simplifications

What is left out, approximated, or would differ in a real system.

1. **The client-to-CDN hop is not expressible.** In contract 0.2.0, `cdn` is not a target of `calls`,
   is not `routable`, and is not a name resolver. A client kind therefore has no relationship that can
   point at a CDN node. The graph carries the CDN's *outbound* edges (`serves_from` its origin,
   `routes_to`/`calls` the playback service) and describes in prose that the CDN is what viewers
   actually fetch segments from. This is a vocabulary gap, recorded rather than papered over.
2. **No media format, codec or DRM node exists.** Renditions, ABR ladders, manifests, CENC schemes and
   key servers are all outside the vocabulary. The graph marks where renditions are produced and where
   they are served; everything about how they are encoded is prose (above).
3. **No numeric configuration anywhere.** Every numeric key available for these kinds (for example
   `replicas`, `ttl_seconds`, `shards`) is left unset. A number in a reference architecture that is not
   published is an invented figure, and this library does not invent figures. Categorical values
   (`engine`, `role`, `eviction`, `storage_class`, `vector_metric`, `ordering`, `record_type`,
   `tls_termination`, `identity_protocol`, `accelerator`) are *declarations of intent* by the document
   and are labelled as such. Note the consequence: `service`, `worker`, `event_stream`, `pub_sub_topic`,
   `time_series_store`, `region`, `availability_zone` and `virtual_network` have only numeric
   permitted keys or none at all, so most compute nodes here carry an empty configuration object. That
   is a statement about the contract's configuration palette, not about the services.
4. **No quota, moderation, rights or takedown path.** Real user-generated platforms have policy
   pipelines, copyright matching and appeal flows. None of that is modelled; the vocabulary has no
   kind for it.
5. **No live streaming.** The graph models video-on-demand ingest and delivery only. Live adds a
   low-latency segment path, a packager on the critical path, and different cache behaviour.
6. **No analytics or telemetry node.** A real platform has a metrics pipeline; here it would have added
   a node without adding a distinct architectural idea, so it is omitted. Other architectures in this
   library model it.
7. **The recommendation path is two boxes wide.** `svc-recommend` → `model-ranking` with a vector store
   for similarity is a recognisable outline, not a design. Real systems have candidate generation,
   filtering, feature stores, blending and online/offline evaluation; the published literature the
   landing page names describes a multitask ranking model for exactly this problem [SRC-6], but only
   the landing page was opened for this work, so no claim is drawn from the paper's contents.
8. **Single primary, single replica, one region.** There is no region/availability-zone containment in
   this graph and no cross-region replication, so nothing here implies a durability or failover
   topology. The cloud-control-plane architecture in this library is where containment is modelled.
9. **Ordering, retry and delivery semantics are absent.** `queue-transcode` is declared `fifo` and
   `topic-upload-complete` has no configuration at all, because `pub_sub_topic` permits only
   `partitions`, which is numeric and therefore unset. At-least-once vs exactly-once, retry policy and
   dead-lettering are not modelled and not implied.

## Applicability

- period: The specifications and documents cited were opened on 2026-09-20. RFC 8216 is the August
  2017 revision of HTTP Live Streaming (version 7 of the protocol). Slicer is the OSDI '16 paper
  (November 2016). The AV1 specification page states it was last modified 2023-05-25. The Vitess
  documentation page states it was last updated 2026-05-04. The contract this graph is written against
  is System Graph 0.2.0.
- scale: **No scale claim is made.** This architecture deliberately contains no request rate, no
  storage volume, no latency budget and no replica count. The only figures anywhere in this document
  are quoted from their sources with the source's own scope: Slicer's 2-7M req/s and 63% resource
  reduction (Google production, as measured for the OSDI '16 paper), and the Transcoder API's
  documented per-job limits (a product's declared limits, not a benchmark).
- constraints: The design assumes a global HTTP delivery tier in front of object storage, an
  asynchronous encoding pipeline, and an authenticated creator identity for uploads. It assumes the
  contract's rule that a document is judged by the Rust validator, not by schema acceptance.
- version_scope: System Graph contract 0.2.0 (`schema_version: 0.2.0`). The document also parses under
  a 0.1.0 consumer only if the new kinds are removed, which this document does not do.

## Sources

### SRC-1

url: https://www.rfc-editor.org/rfc/rfc8216
title: RFC 8216: HTTP Live Streaming
publisher: RFC Editor
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: hls-segments, hls-variant-streams
freshness: CURRENT

The page states the document is dated August 2017 and describes version 7 of the protocol; it does not
state a day, so no day is recorded.

### SRC-2

url: https://docs.cloud.google.com/transcoder/docs/concepts/overview
title: Overview of the Transcoder API
publisher: Google LLC
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: transcode-async, abr-ladder, drm-schemes
freshness: CURRENT

A product document. It is cited for how a transcoding service describes its own job model, not as a
description of any company's internal pipeline.

### SRC-3

url: https://vitess.io/docs/24.0/overview/whatisvitess/
title: The Vitess Docs | What Is Vitess
publisher: Vitess (Cloud Native Computing Foundation project)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: vitess-youtube, vitess-sharding
freshness: CURRENT

The page states it was last updated 2026-05-04. The URL as written in early drafts
(`https://vitess.io/docs/overview/whatisvitess/`) redirects here; the resolved URL is the one recorded.

### SRC-4

url: https://www.usenix.org/conference/osdi16/technical-sessions/presentation/adya
title: Slicer: Auto-Sharding for Datacenter Applications
publisher: USENIX Association
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: slicer-figures, control-data-plane-split
freshness: AGING

OSDI '16, November 2016. The page carries the abstract and the BibTeX record; the paper PDF was not
opened for this work, so only claims that appear on this page are drawn from it.

### SRC-5

url: https://aomediacodec.github.io/av1-spec/
title: AV1 Bitstream & Decoding Process Specification
publisher: Alliance for Open Media
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: av1-bitstream, av1-switch-frame
freshness: CURRENT

The page states it was last modified 2023-05-25 and carries its own notice that this HTML is an
internal working document and that the approved specification is a PDF linked from it. It is cited for
the definitions of bitstream, tiles and switch frames, which are stated on the page.

### SRC-6

url: https://research.google/pubs/recommending-what-video-to-watch-next-a-multitask-ranking-system/
title: Recommending What Video to Watch Next: A Multitask Ranking System
publisher: Google Research
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: video-ranking-literature
freshness: UNKNOWN

The page is a publication landing page; the fetched content confirmed the title and that it is a Google
Research publication, and nothing else was readable from it. **Only that is claimed.** The paper body
was not read, so no claim about its method, dataset or results is made here.

## What this document is not

It is not a blueprint, not a leak, not a review verdict, and not evidence about any company's system.
It is a starting canvas: a user can load `content/architectures/video-platform.json`, change it, and
have their change judged by the same validator that judged this document.
