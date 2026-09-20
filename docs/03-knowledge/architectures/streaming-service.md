# Reference architecture: streaming service

Status: **DRAFT — informed reference architecture, unreviewed.** Date: 2026-09-20. Graph document:
`content/architectures/streaming-service.json`. Part of KNOW-002.

**This is an informed reference architecture, not a description of how Netflix or any other named
company builds its systems.** It is assembled from public specifications, a vendor's own published
programme documentation and ordinary engineering practice. The authors of this library do not have any
company's internals and do not claim to. Statements that are common practice rather than published
fact are labelled as such below. Every configuration value in the graph is a *declaration by that
document*, never a measurement.

## What it is

A subscription streaming service: a curated catalogue, a playback-licensing step before playback, an
encoding pipeline that chooses encoding effort per title, and delivery through a regional edge tier.
The graph is 25 nodes and 49 edges. It uses the contract's containment kinds for the first time here:
`region-primary` contains `vnet-app`, which contains the application, storage and observability nodes.
It validated against the authoritative validator with `outcome: valid` (see
`docs/10-project/tasks/KNOW-002.md`, Evidence).

The shape it is trying to make recognisable:

- **the catalogue is curated, not user-uploaded** — so the ingest path is out of the modelled boundary
  and `obj-masters` has no writer inside the graph (stated as a simplification below);
- **licensing is a distinct service on the playback path**, because entitlement and key/licence
  exchange are separate from byte delivery;
- **per-title encoding** — a complexity model is consulted by the encoder, and its embeddings are kept
  for similarity;
- **regional edge delivery**: the CDN serves from object storage as its origin and falls back to the
  streaming-session service;
- **a telemetry store that observes the delivery, encoding and catalogue nodes** rather than being
  wired into the request path.

## Component rationale

Every row is a node in `content/architectures/streaming-service.json`.

| Node | Kind | Why it is here | What it does | What it is not | Source |
| --- | --- | --- | --- | --- | --- |
| `tv-client` | `web_client` | A large-screen client is the primary television experience and has its own ABR and codec profile. | Resolves the public name, calls the API and playback front doors, authenticates. | Not a claim about device mix; the vocabulary has no `tv_client` kind, so the closest client kind is used. | [SRC-1] [SRC-2] |
| `mobile-client` | `mobile_client` | Mobile playback differs from television in codec support and network behaviour. | Same role as the TV client. | Not a statement about traffic share. | — |
| `dns-public` | `dns` | Names must resolve before anything else. | Answers name lookups. | Not a traffic director; `dns` has no outbound relationship in 0.2.0. | — |
| `idp-subscribers` | `identity_provider` | Every playback request is tied to a subscriber entitlement. | Provides subscriber identity to the clients, the API gateway and the playback front door. | Not an entitlement or billing system; entitlement data lives in the catalogue store. `identity_protocol: oidc` is a declared protocol family, not a claim about any platform's login. | — |
| `region-primary` | `region` | Delivery and encoding are regional decisions, so the graph needs a region to contain them. | Contains the application network and the regional delivery tier. | Not a statement that one region is enough; multi-region failover is deliberately not modelled (see Simplifications). | [SRC-1] |
| `vnet-app` | `virtual_network` | Services, stores and queues are inside a private network boundary, not on the public internet. | Contains the application, data, messaging and observability nodes. | Not a network security model: the contract cannot express firewall rules or subnets. | — |
| `cdn-regional` | `cdn` | Delivery is the bulk of bytes and it is the one component with publicly documented first-party detail. Open Connect publishes that its appliances serve "the audio and video components that comprise each Netflix streaming title … directly to the customer client software via HTTP" using NGINX, and that a "central control system … in AWS … directs clients to sources of content" using topology gathered by BIRD [SRC-2]. | Serves encoded renditions from object storage as origin, and falls back to the session service. | **Not** a model of Open Connect. This node is one generic CDN; Open Connect is a specific programme with its own appliance hardware, peering model and steering control system, described in its own documents [SRC-1] [SRC-2]. The contract cannot express "a client is routed *to* the CDN" (see Simplifications). | [SRC-2] |
| `alb-playback` | `application_load_balancer` | Playback sessions are connection-oriented and need L7 routing to the session and licence services. | Routes client playback calls and authenticates. | Not a CDN and not a cache; it balances, it does not store. | — |
| `apigw-public` | `api_gateway` | Catalogue browsing, personalisation and licensing are request/response APIs with different policies from playback. | Routes API calls to catalogue, personalisation, session and licence services. | Not a policy engine; there is no per-route authorisation in the graph. | — |
| `svc-catalog` | `service` | The catalogue is what the product is: titles, artwork, availability windows, entitlements. | Serves catalogue reads from a replica and a cache, and writes catalogue changes to the primary. | Not the search or recommendation system; it returns records. | — |
| `svc-licence` | `service` | Playback of protected content requires a licence before decryption, and that is a separate trust boundary from the catalogue. | Issues playback licences, records issuance, reads entitlements from the replica and cache. | Not a DRM system. Encrypted Media Extensions is explicit that it "does not define a content protection or Digital Rights Management system" but "a common API that may be used to discover, select and interact with such systems", with "license/key exchange … controlled by the application" [SRC-3]. The licence *server* is out of the specification's scope and is application work. | [SRC-3] |
| `svc-manifest` | `service` | A playback session has to be established and a manifest issued before a client can fetch anything. | Issues streaming sessions and manifests, reads catalogue and cache, publishes playback events. | Not the segment server: the segments themselves come from the edge tier, as HLS's own design intends ("compatibility with large-scale HTTP caching infrastructure") [SRC-5]. | [SRC-5] |
| `svc-personalise` | `service` | What a subscriber sees first is a ranking problem, not a catalogue read. | Reads the replica and the title similarity index, calls the complexity/ranking model, caches results. | Not a claim about the ranking method or features. | — |
| `svc-encode-orch` | `service` | Encoding is expensive, long-running and must be planned and tracked. | Reads masters and the catalogue, emits encode work, records job state. | Not the encoder. | [SRC-4] |
| `wrk-encode` | `worker` | Encoding is the batch workload with per-title variable cost. | Consumes encode work, reads mezzanine masters, calls the complexity model, writes renditions and job results. | Not a claim about encoder software, codec or preset. | [SRC-4] |
| `model-complexity` | `model_inference` | Per-title encoding needs a per-title decision, which needs a model. | Scores title complexity for the orchestrator and the encoder, and writes title embeddings to the similarity index. | Not a claim about what the model predicts, how it was trained, or its accuracy. Per-title encoding is described here as **common practice** — see the note below. | [SRC-6] |
| `db-catalog` | `database` | The catalogue and entitlement state is the system of record. | Accepts writes from catalogue, licence, orchestration and encoding paths. | Not a claim about schema, sharding or engine in any real platform; `engine: postgres` is this document's declaration. | — |
| `db-catalog-replica` | `database` | Playback, licensing and personalisation read far more than they write. | Serves reads to four services. | Not a claim about replication mode or lag; `replicates_to` states that a copy exists, not how it is maintained. | — |
| `cache-session` | `cache` | Sessions and hot catalogue reads should not reach the database. | Read and written by session, licence, catalogue and personalisation services. | Not a claim about hit rate; `eviction: ttl` is a declared policy, and `ttl_seconds` is deliberately unset (it is numeric). | — |
| `obj-masters` | `object_storage` | Mezzanine masters are large and immutable. | Read by orchestration and encoding. | Not produced inside the modelled boundary: this is a curated catalogue, and the content-ingest path is out of scope. | — |
| `obj-encodes` | `object_storage` | Encoded output is written once and read by the edge tier many times. | Stores renditions; the CDN's origin. | Not a claim about how many renditions exist or at which bitrates. The set of bitrates/resolutions/codecs is the "ABR ladder" and providers tune their own for CDN cost, device mix and in-region bandwidth [SRC-4]; no ladder is stated here. `storage_class: infrequent_access` is a declared access pattern. | [SRC-4] |
| `vec-titles` | `vector_store` | Similarity between titles is a nearest-neighbour problem. | Stores title embeddings; read by personalisation. | Not a claim about index algorithm, recall or dimensions (`dimensions` is numeric and unset). `vector_metric: cosine` is a declared choice. | — |
| `queue-encode` | `queue` | Encode work must be distributed and survive worker restarts. | Carries encode work from orchestration to the encoder. | Not a claim about partitions, retries or dead-lettering; `partitions` is numeric and unset, and `ordering: fifo` is a declared choice. | — |
| `stream-playback-events` | `event_stream` | Playback telemetry has several consumers and should not be on the request path. | Carries playback events published by the session service. | Not a claim about retention or delivery semantics. `event_stream` permits only `partitions`, which is numeric, so this node carries no configuration at all. | — |
| `ts-telemetry` | `time_series_store` | Delivery and encoding health is time-series data, and observing is a distinct relationship from calling. | Observes the CDN, session service, encoder, catalogue and work queue. | Not a claim about retention or cardinality; both available keys (`retention_days`, `replicas`) are numeric and unset. | — |

### Per-title encoding: labelled as common practice

Choosing encoding parameters per title, rather than shipping one fixed ladder, is **common practice in
the industry**; this document does not present it as a published fact about any named service. What is
publicly documented and relevant is adjacent:

- The Google Cloud Transcoder API documents the ABR ladder as a provider-tuned choice [SRC-4] and
  documents per-container DRM mapping, for example HLS/fMP4 with FairPlay using MPEG-CENC `cbcs` and
  MPEG-DASH/fMP4 with Widevine or PlayReady using `cenc` or `cbcs` [SRC-4].
- VMAF is Netflix's own perceptual video quality assessment algorithm, published as open source with
  the C library `libvmaf` and a Python wrapper; the repository states that AOM specified VMAF as the
  standard implementation metric under the AOM common test conditions, that the code also implements
  PSNR, PSNR-HVS, SSIM, MS-SSIM and CIEDE2000, and that its licence changed from Apache 2.0 to
  BSD+Patent on 2020-02-27 [SRC-6]. The repository README links to Netflix Tech Blog posts for the
  method; those posts are on Medium, which **returned HTTP 403 to this work**, so they are not cited and
  nothing is claimed from their contents.
- The Netflix Tech Blog post that popularised the term "per-title encode optimization" is likewise on
  Medium and was blocked (HTTP 403) when this work attempted to open it. It is therefore **not cited**,
  and no claim is attributed to it.

### Delivery and licensing mechanics that are published

- Open Connect publishes that it partners with "over a thousand ISPs" and that embedded appliances
  "have the same capabilities as the OCAs that we use in our 60+ global data centers", that appliances
  are steered with BGP sessions configured between the partner and Netflix, and that health and system
  load feedback "is automatically incorporated into Netflix content routing decisions" [SRC-1] [SRC-2].
- Published appliance specifications on that site include, for the storage appliance, "Enough low cost
  NAND to reach 10GB/s of throughput", "6x10Gbps LAG or up to 2x100Gbps", "~200Gbps" operational
  throughput and "Up to 120 TB" raw storage; and for the global appliance "~80 Gbps" and "Up to 60 TB"
  [SRC-2]. These are the vendor's published hardware specifications for its own appliances, quoted with
  their scope. They are **not** used anywhere in this graph as a configuration value.
- The same site documents embedded-appliance failover: if one site's appliance is down, traffic is
  re-routed to the other site, and if both are down it is served from IX appliances [SRC-1]. That is
  the published behaviour of a specific programme; this graph does not model it (see Simplifications).
- Encrypted Media Extensions is explicit that its API covers "use cases ranging from simple clear key
  decryption to high value video", that only Clear Key is a required baseline, that content is
  "encrypted per container-specific 'common encryption' specifications, enabling use across key
  systems", and that a best practice is to encrypt each set of streams needing a meaningfully different
  policy under a distinct key so policies can be enforced independently [SRC-3].
- HTTP Live Streaming defines Media Segments listed by a Media Playlist and Variant Streams at
  different bitrates in a Master Playlist, which is the client-side mechanism that makes a ladder
  useful [SRC-5].

## Simplifications

1. **The client-to-CDN hop is not expressible.** In contract 0.2.0 a `cdn` node is not a target of
   `calls`, is not `routable` and is not a name resolver, so no client kind can point at it. The graph
   carries the CDN's outbound relationships only and says in prose that clients fetch segments from the
   edge tier.
2. **`obj-masters` has no writer inside the graph.** A subscription catalogue is curated; the content
   ingest, mezzanine delivery and quality-control path is outside the modelled boundary. This is
   deliberate: adding a worker to write masters would imply an ingest design that this document is not
   making.
3. **No numeric configuration anywhere.** Every numeric key (`replicas`, `shards`, `partitions`,
   `ttl_seconds`, `retention_days`, `dimensions`) is unset. Because `service`, `worker`, `event_stream`
   and `time_series_store` permit *only* numeric keys or none, most compute and messaging nodes here
   carry an empty configuration object. That is a fact about the contract's palette, not about the
   services. Every categorical value that is present is a declaration of intent.
4. **DRM is a service, not a graph.** There is no key-server, licence-policy or CENC node kind. The
   licence service marks the trust boundary; the encryption schemes, key IDs and per-policy key
   separation described by EME [SRC-3] are not modelled.
5. **One region, no multi-region failover.** `region-primary` is a single region. Open Connect's own
   published failover scenarios [SRC-1] are more interesting than what this graph can show, and the
   graph does not pretend otherwise.
6. **No live or linear service, no ads, no downloads.** Live linear TV, server-side ad insertion,
   DRM-based offline download and picture-in-picture are all absent. Live in particular changes the
   packaging and cache path materially.
7. **No quality metric is computed by the graph.** VMAF exists as a component in this design's story
   only as the reason a quality-aware encoder is worth having [SRC-6]; there is no metric node, and no
   quality target is asserted.
8. **Containment is decorative for layout, not a network model.** `region` → `virtual_network` is used
   to group nodes; the contract has no subnet, peering or firewall vocabulary, so nothing here implies
   network isolation.
9. **No player, no client-side ABR logic.** Variant switching, buffer management and codec negotiation
   happen in the client [SRC-5] and are entirely absent from the graph.

## Applicability

- period: All sources were opened on 2026-09-20. The W3C Encrypted Media Extensions document fetched
  is the Working Draft dated 07 July 2026 (the latest Recommendation is from September 2017). RFC 8216
  is dated August 2017 and describes version 7 of HTTP Live Streaming. The Netflix Open Connect pages
  state no publication date. The VMAF repository README's most recent news entry is dated 2026-06. The
  contract this graph is written against is System Graph 0.2.0.
- scale: **No scale claim is made about this architecture.** The only quantities in this document are
  quoted from their sources with the source's own scope: Netflix's own published statements about its
  Open Connect programme (over a thousand ISP partners; 60+ global data centers; appliance hardware
  throughput and capacity figures), and the dated licence change in the VMAF repository. None of them
  is a number this architecture asserts about itself. No request rate, catalogue size, storage volume
  or latency budget appears anywhere.
- constraints: The design assumes protected content, subscriber entitlement, and a curated catalogue
  with an ingest path outside the boundary. It assumes the edge tier can use object storage as origin
  and that sessions and licences are separate services on the playback path.
- version_scope: System Graph contract 0.2.0 (`schema_version: 0.2.0`). Some sources describe older or
  differently-scoped systems; nothing here is asserted for a release not cited.

## Sources

### SRC-1

url: https://openconnect.netflix.com/en/
title: Netflix | Open Connect
publisher: Netflix, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: openconnect-programme, openconnect-failover
freshness: CURRENT

The programme's own site. It is cited for what Netflix publishes about its own programme, with no
inference about the internal architecture behind it.

### SRC-2

url: https://openconnect.netflix.com/en/appliances/
title: Netflix | Open Connect Appliances
publisher: Netflix, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: oca-software, oca-hardware-specs, oca-routing
freshness: CURRENT

### SRC-3

url: https://www.w3.org/TR/encrypted-media/
title: Encrypted Media Extensions
publisher: World Wide Web Consortium (W3C)
publication_date: 2026-07-07
accessed_date: 2026-09-20
claim_linkage: eme-scope, eme-common-encryption, eme-key-per-policy
freshness: CURRENT

A Working Draft, and the page says so on its face: "This is a draft document and may be updated,
replaced, or obsoleted by other documents at any time. It is inappropriate to cite this document as
other than a work in progress."

### SRC-4

url: https://docs.cloud.google.com/transcoder/docs/concepts/overview
title: Overview of the Transcoder API
publisher: Google LLC
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: abr-ladder, transcode-async, drm-schemes
freshness: CURRENT

A product document, cited for how a transcoding service describes its own job model and for its
published DRM container/scheme mapping.

### SRC-5

url: https://www.rfc-editor.org/rfc/rfc8216
title: RFC 8216: HTTP Live Streaming
publisher: RFC Editor
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: hls-segments, hls-variant-streams, hls-caching
freshness: CURRENT

The page states the document is dated August 2017; it states no day, so no day is recorded.

### SRC-6

url: https://github.com/Netflix/vmaf
title: GitHub - Netflix/vmaf: Perceptual video quality assessment based on multi-method fusion.
publisher: Netflix, Inc. (repository on GitHub)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: vmaf-metric, vmaf-aom-ctc, vmaf-licence
freshness: CURRENT

The project's own repository README, fetched from `raw.githubusercontent.com` on the same day. It links
to Netflix Tech Blog posts on Medium for method detail; those posts were not readable (HTTP 403) and
are not cited.

## What this document is not

It is not a blueprint, not a leak, not a review verdict, and not evidence about any company's system.
It is a starting canvas: a user can load `content/architectures/streaming-service.json`, change it, and
have their change judged by the same validator that judged this document.
