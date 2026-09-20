# Reference architecture: code hosting

Status: **DRAFT — informed reference architecture, unreviewed.** Date: 2026-09-20. Graph document:
`content/architectures/code-hosting.json`. Part of KNOW-002.

**This is an informed reference architecture, not a description of how GitHub or any other named
company builds its systems.** It is assembled from the Git project's own reference documentation, a
host's public product documentation, and ordinary engineering practice. The authors of this library do
not have any company's internals and do not claim to. Where a statement below is common practice rather
than published fact, it says so. Every configuration value in the graph is a *declaration by that
document*, never a measurement.

## What it is

A code hosting service: a git front end for HTTP and SSH traffic, repository storage, issues and pull
requests, CI scheduling and runners, event fan-out to both internal consumers and customer webhooks,
and a code search index. The graph is 24 nodes and 44 edges. It validated against the authoritative
validator with `outcome: valid` (see `docs/10-project/tasks/KNOW-002.md`, Evidence).

The shape it is trying to make recognisable:

- **two different front doors for one product**: an API gateway for the web UI's request/response
  traffic, and a repository front door for git, which routes both HTTPS clone/push and SSH into one git
  HTTP service;
- **the repository event stream is the spine**: repository storage, the issue service and CI runners
  all write to it, and the webhook service, CI scheduler and search indexer all consume from it — so
  the producers do not know their consumers;
- **the indexer reads the object store, not the database**, because code search indexes code;
- **artifact bytes and metadata are separate stores**: CI artifacts and release assets go to object
  storage, issue and repository metadata to a relational store with a read replica;
- **`streams_to` appears here** for the runner streaming log and status records into the event stream,
  as distinct from `publishes_to` for discrete events.

## Component rationale

Every row is a node in `content/architectures/code-hosting.json`.

| Node | Kind | Why it is here | What it does | What it is not | Source |
| --- | --- | --- | --- | --- | --- |
| `web-client` | `web_client` | Most repository work for a developer is browsing, issues, reviews and search in a browser. | Resolves the name, calls the API front door, authenticates. | Not a claim about client technology. | — |
| `git-client` | `external_system` | The command-line git client is the other half of the product, and it speaks a protocol the browser does not. | Resolves the name, calls the repository front door, authenticates. | Not a statement about traffic mix. It is modelled as an external system because git is a client this boundary does not own. | [SRC-2] |
| `dns-public` | `dns` | Names must resolve. | Answers lookups for both clients. | Not a traffic-steering or failover layer. | — |
| `idp-accounts` | `identity_provider` | Both front doors must know who is acting. | Provides account identity to both clients and both front doors, and to the SSH proxy. | Not an authorisation model. Repository permissions, team membership and branch protection have no vocabulary here. | [SRC-2] |
| `cdn-static` | `cdn` | Release assets and web assets are static bytes read by many people. | Serves release assets and artifacts from object storage. | Not connected to its clients: in contract 0.2.0 a `cdn` node cannot be a target of `calls` (see Simplifications). | — |
| `alb-git` | `application_load_balancer` | Git traffic is connection-heavy and has its own scaling behaviour, separate from API traffic. | Routes git clients to the git HTTP front end or to the SSH proxy, and authenticates. | Not needed for session affinity: Git's own HTTP protocol documentation states the protocol "is stateless from the perspective of the HTTP server side. All state MUST be retained and managed by the client process. This permits simple round-robin load-balancing on the server side" [SRC-2], which is why `sticky_sessions` is declared `false` here. | [SRC-2] |
| `proxy-ssh` | `reverse_proxy` | Git over SSH is a distinct protocol path from git over HTTPS. | Terminates SSH connections and forwards them to the same git HTTP front end, and authenticates. | Not a second implementation of git storage; it is a translation boundary. | [SRC-2] |
| `apigw-api` | `api_gateway` | The web product needs one authenticated entry point with per-route targets. | Routes API calls to issues, code search and webhook management, and authenticates. | Not a policy engine; per-repository authorisation is not modelled. | — |
| `svc-git-http` | `service` | Git's smart HTTP protocol needs a git-aware server: ref discovery, then upload-pack or receive-pack. The documentation describes `GET $GIT_URL/info/refs?service=git-upload-pack`, `POST $GIT_URL/git-upload-pack` with a want/have negotiation returning a PACK, and `POST $GIT_URL/git-receive-pack` carrying a command list and binary pack data [SRC-2]. | Speaks the git smart HTTP protocol, reads metadata from the replica, and calls the storage service for object work. | Not the object store and not the packfile writer. | [SRC-2] |
| `svc-git-storage` | `service` | Packfile writing, repacking and reference updates are expensive and deserve their own boundary. | Reads and writes the packed object store and repository metadata, and publishes repository events. | Not a claim about how a host lays repositories out. Git's own reference documentation places objects, packs and refs **inside the repository directory** — loose objects splayed across 256 subdirectories and packs under `objects/pack` — and explicitly supports borrowing objects through an alternates mechanism [SRC-1]. Putting packs in object storage is **this document's design choice**, not a requirement of the format. | [SRC-1] |
| `svc-issues` | `service` | Issues, pull requests and reviews are the collaboration surface and have a completely different data shape from git objects. | Serves and updates issue and pull-request state from the replica, the cache and the primary; publishes events. | Not a review or merge-queue design; merge policy, required checks and branch protection are absent. | — |
| `svc-webhook` | `serverless_function` | Consumers outside the platform need to be told what happened, and delivery is a product feature with its own retries and security. GitHub's documentation describes webhooks as "a way for notifications to be delivered to an external web server whenever certain events occur", used for "triggering CI … on an external CI server", notifications, updating external issue trackers, deployment and audit logging, and notes they "scale better than API calls" than polling [SRC-3]. | Consumes the event stream, reads repository metadata, and delivers customer and internal notifications. | Not a claim about retry policy, signing or delivery guarantees; the contract has no field for them. GitHub's page also states webhooks do not currently support IPv6 [SRC-3], which is the kind of concrete constraint this graph cannot express. **The `serverless_function` kind is this document's design choice** — outbound webhook delivery is spiky and event-driven, which is what the kind is for — and `runtime: python` is a declared runtime family, not a claim about any host's implementation. This is also the only node in the library that carries a categorical configuration for a function kind. | [SRC-3] |
| `svc-codesearch` | `service` | Searching code is a different query shape and a different engine from searching issues. | Reads the code search index and the cache. | Not an implementation of any particular search engine. `search_engine: elasticsearch` is a declared family, chosen from a vocabulary whose alternatives are OpenSearch, Solr and "other". The documented behaviour cited here is the *host's* code-search product and its limits, not this design's. | [SRC-4] |
| `svc-ci-scheduler` | `service` | A repository event has to be turned into a specific unit of CI work. | Consumes repository events, reads repository metadata, and publishes CI work. | Not a runner and not a workflow engine. | [SRC-3] |
| `wrk-ci-runner` | `worker` | CI work is long-running, resource-hungry and must be isolated from the request path. | Consumes CI work, reads git objects, writes artifacts and commit status, and streams log and status records into the event stream. | Not a claim about runner isolation technology. A host offers **both** platform-hosted and self-hosted runners and organises them into groups and scale sets; the self-hosted runners reference page fetched for this work was truncated after its navigation, so the runner taxonomy named here comes from that page's own section index and nothing further is claimed from it [SRC-5]. | [SRC-5] |
| `wrk-indexer` | `worker` | A search index only stays useful if it is updated as code arrives. | Consumes repository events, reads git objects, and writes the code search index. | Not a claim about incremental indexing strategy or index sharding (`shards` is numeric and unset). | [SRC-4] |
| `db-repos` | `database` | Repository, issue and pull-request metadata is the system of record. | Accepts writes from the storage service, the issue service and runners. | Not a claim about schema, sharding or engine; `engine: postgres` is a declaration. Note that this is *metadata*, not code. | [SRC-1] |
| `db-repos-replica` | `database` | Most metadata reads are reads, and the CI path must not starve the write path. | Serves reads to the git front end, issues, webhooks, the CI scheduler and the search path. | Not a claim about replication mode or lag. | — |
| `cache-session` | `cache` | Sessions and hot pages should not reach the database or the index. | Read and written by issues, and read by the git front end and code search. | Not a claim about hit rate; `eviction: lru` is a declared policy. | — |
| `obj-git` | `object_storage` | Packed git objects are large, content-addressed and mostly read. Git's own layout documentation describes packs as "files that store many objects in compressed form, along with index files to allow them to be randomly accessed" [SRC-1]. | Read and written by repository storage; read by runners and the indexer. | Not a claim that packs must live in object storage. Git places them in the repository directory and supports alternates [SRC-1]; this is a design choice. | [SRC-1] |
| `obj-artifacts` | `object_storage` | CI artifacts and release assets are large, write-once and not part of the repository. | Written by runners; served by the CDN. | Not a claim about retention or lifecycle policy. `storage_class: infrequent_access` is a declared access pattern. | — |
| `idx-code` | `search_index` | Full-text and symbol search over code needs an inverted index, not a relational query. | Written by the indexer and read by the code search service. | Not a claim about the index engine or its contents. A real host's code search excludes vendored and generated code, skips files over 350 KiB and lines over 1,024 characters, includes only UTF-8 files, may not index very large repositories, does not support exhaustive search, searches only the default branch, limits the query to 1,000 characters and returns at most 100 results [SRC-4]. Those are that product's documented limits, and this graph expresses none of them. | [SRC-4] |
| `stream-events` | `event_stream` | Event fan-out is the mechanism that keeps producers from knowing consumers. | Carries repository, CI and issue events to four consumers. | Not a claim about retention or ordering; `event_stream` permits only `partitions`, which is numeric, so this node carries no configuration. | — |
| `queue-ci` | `queue` | CI work must be distributed to runners, retried, and survive a runner restart. | Carries CI work from the scheduler to runners. | Not a claim about concurrency limits or dead-lettering; `ordering: fifo` is a declaration. The same documentation notes that webhook-driven triggering is preferred over polling partly because "calling the API for each resource may cause you to hit your API rate limit quota" [SRC-3], which is the kind of limit the contract cannot carry. | [SRC-3] |

### Two design choices that are choices, not facts

**Splitting git HTTP handling from repository storage.** Git's own documentation describes a repository
as a directory containing `objects/`, `refs/`, `HEAD`, `config` and so on, with packs under
`objects/pack` and the possibility of borrowing objects from alternate object stores [SRC-1]. Nothing
in the format requires a storage service or an object store. The split here exists because writing
packs is a different workload from speaking HTTP, and it is labelled as this document's design.

**Choosing an external search engine for code.** Git's documentation is silent on search; hosting
platforms implement it themselves. GitHub documents a code-aware search engine with regular
expressions, boolean operations, qualifiers and a `symbol:` qualifier for definitions, and documents a
long list of what it excludes [SRC-4]. The graph models "an index and a service that reads it" and
does not claim any engine's behaviour.

### What git's own documentation says that shapes the graph

- The smart HTTP protocol is discoverable per repository: a client begins a fetch or push by
  discovering references, then posts to `git-upload-pack` or `git-receive-pack`, and a pack is returned
  or accepted [SRC-2].
- Access control can be delegated to the HTTP server: "Because Git repositories are accessed by
  standard path components server administrators MAY use directory based permissions within their HTTP
  server to control repository access", Basic authentication is the expected baseline, SSL is
  recommended, and a repository that exists but is not accessible must answer `403` [SRC-2]. The graph
  models authentication (`authenticates_with`) but has no vocabulary for per-repository authorisation.
- Repository format versions are a compatibility contract: "An implementation of git which does not
  understand a particular version advertised by an on-disk repository MUST NOT operate on that
  repository; doing so risks not only producing wrong results, but actually losing data" [SRC-1]. The
  graph has no versioning vocabulary at all, which is a real gap for anyone modelling a live host.

## Simplifications

1. **`queue-ci` and `stream-events` are separate, and that separation is a choice.** A single log could
   carry both discrete events and streamed log records. Here `publishes_to` carries discrete events and
   `streams_to` carries the runner's record stream, which is also how the graph exercises both
   relationships.
2. **No forks, stars or social graph.** Fork networks, stars, watchers, followers and contribution
   graphs are absent. The fork model in particular changes storage and permission design materially.
3. **No permission model.** Repository roles, organisation and team structure, branch protection,
   required reviews and protected tags have no vocabulary. `authenticates_with` says who the caller is,
   not what they may do.
4. **No Git LFS, no submodules, no alternative object backends.** Large-file storage, partial clone and
   promisor remotes are absent; the graph reads and writes one `obj-git` store.
5. **The client-to-CDN hop is not expressible.** As in every architecture in this library that uses
   `cdn`, contract 0.2.0 gives a client kind no relationship that targets a CDN.
6. **No CI internals.** Secrets, caches, matrices, container images, artifact retention, runner
   autoscaling and runner isolation are all absent; `wrk-ci-runner` is one box.
7. **No rate limiting, abuse or spam path.** A real host limits API calls and abuse; neither appears.
   The cited documentation mentions API rate-limit quotas as a reason to prefer webhooks [SRC-3], which
   is the closest the graph's sources come to the topic.
8. **No numeric configuration anywhere.** Every numeric key (`replicas`, `shards`, `partitions`) is
   unset, and because `service`, `worker` and `event_stream` permit only numeric keys or none, most
   compute and messaging nodes carry an empty configuration object. That is a fact about the contract's
   palette, not about the services.
9. **The documented product limits cited here are the host's, not this design's.** The 350 KiB file
   limit, the 1,024-character line limit and the 100-result cap [SRC-4] are properties of one
   published product; the graph sets none of them and does not imply them.
10. **No repository-format or protocol-version vocabulary.** Git's repository format version rules
    [SRC-1] and the smart/dumb protocol split [SRC-2] are both real compatibility surfaces that the
    contract cannot express.

## Applicability

- period: All sources were opened on 2026-09-20. The Git reference pages are living documentation that
  tracks the current release; the `gitrepository-layout` page states it was last updated in 2.49.0 and
  the `http-protocol` page in 2.34.0, and neither states a publication date, so both are recorded as
  `UNKNOWN`. The GitHub Docs and GitHub Blog pages state no publication date. The contract this graph
  is written against is System Graph 0.2.0.
- scale: **No scale claim is made about this architecture.** The only quantities in this document are
  quoted from their sources and scoped to them: the host's documented code-search limits (350 KiB per
  file, 1,024 characters per line, 4,096 bytes for the multi-long-line exclusion, a 1,000-character
  query and 100 results) [SRC-4]. No repository count, request rate, storage volume or latency budget
  appears anywhere.
- constraints: The design assumes git smart HTTP and SSH as the two client protocols, an event stream
  that decouples producers from consumers, and metadata in a relational store with a read replica. It
  assumes the contract's rule that a document is judged by the Rust validator rather than by schema
  acceptance.
- version_scope: System Graph contract 0.2.0 (`schema_version: 0.2.0`). Git behaviour cited is from the
  reference documentation as served on the access date; nothing is asserted for a specific git release
  beyond the "last updated in" markers recorded above.

## Sources

### SRC-1

url: https://git-scm.com/docs/gitrepository-layout
title: Git - gitrepository-layout Documentation
publisher: Git project (Software Freedom Conservancy)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: git-object-layout, git-packfiles, git-alternates, git-format-version
freshness: CURRENT

The page states "gitrepository-layout last updated in 2.49.0" and lists per-release change markers.

### SRC-2

url: https://git-scm.com/docs/http-protocol
title: Git - http-protocol Documentation
publisher: Git project (Software Freedom Conservancy)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: git-smart-http, git-stateless-http, git-http-access-control
freshness: CURRENT

The page states "http-protocol last updated in 2.34.0". The document itself carries inline "TODO:
Document this further" markers in its upload-pack and receive-pack sections; only the parts that are
written are relied on here.

### SRC-3

url: https://docs.github.com/en/webhooks/about-webhooks
title: About webhooks - GitHub Docs
publisher: GitHub, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: webhook-purpose, webhook-uses, webhook-scaling, webhook-ipv6
freshness: CURRENT

### SRC-4

url: https://docs.github.com/en/search-github/github-code-search/about-github-code-search
title: About GitHub Code Search - GitHub Docs
publisher: GitHub, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: code-search-behaviour, code-search-limits
freshness: CURRENT

A product document describing one host's code search. Cited as that, with its limits scoped to it.

### SRC-5

url: https://docs.github.com/en/actions/concepts/runners/self-hosted-runners
title: Self-hosted runners - GitHub Docs
publisher: GitHub, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: runner-taxonomy
freshness: CURRENT

**Weaker source, recorded as such.** The fetched response was truncated after the page's navigation, so
only the section index was readable. It is cited solely for the taxonomy that index states — the
product distinguishes GitHub-hosted runners, larger runners, self-hosted runners, private networking,
runner groups, runner scale sets and Actions Runner Controller. Nothing about runner behaviour is drawn
from it.

## What this document is not

It is not a blueprint, not a leak, not a review verdict, and not evidence about any company's system.
It is a starting canvas: a user can load `content/architectures/code-hosting.json`, change it, and have
their change judged by the same validator that judged this document.
