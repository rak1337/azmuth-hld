# Reference architecture: cloud control plane

Status: **DRAFT — informed reference architecture, unreviewed.** Date: 2026-09-20. Graph document:
`content/architectures/cloud-control-plane.json`. Part of KNOW-002.

**This is an informed reference architecture, not a description of how AWS or any other cloud provider
builds its systems.** It is assembled from the provider's own public whitepaper and product
documentation plus ordinary engineering practice. The authors of this library do not have any
provider's internals and do not claim to. Where a statement below is common practice rather than
published fact, it says so. Every configuration value in the graph is a *declaration by that
document*, never a measurement.

## What it is

A cloud provider's control plane: an API front door, identity and authorisation, per-service control
planes that accept change requests, and a regional data plane where provisioned resources actually
run. The graph is 25 nodes and 44 edges. It uses the contract's containment kinds in full —
`region` → `availability_zone` → `virtual_network` → `container_platform` → `service` — and it is the
one architecture in this library that models `shards_to`. It validated against the authoritative
validator with `outcome: valid` (see `docs/10-project/tasks/KNOW-002.md`, Evidence).

The shape it is trying to make recognisable:

- **the control plane is global and the data plane is regional** — the control-plane nodes sit at the
  top level with no containment, while everything that runs customer work is nested inside a region;
- **two regions, each with a zone, a network and a cluster**, rather than one flat pool;
- **`wrk-reconcile` is the only thing that writes into the regional data planes**, so the control plane
  pushes desired state outward and the data plane is not on the control plane's request path;
- **the data plane reads and writes artifacts, not the control-plane database**, which is the graph's
  way of expressing that provisioned resources keep working when the control plane does not;
- **authorisation is its own service**, called by the other control planes, not a library inside them;
- **one telemetry store observes everything**, which is what `observes` is for.

## Component rationale

Every row is a node in `content/architectures/cloud-control-plane.json`.

| Node | Kind | Why it is here | What it does | What it is not | Source |
| --- | --- | --- | --- | --- | --- |
| `web-console` | `web_client` | Operators and customers change resources through a console. | Resolves the endpoint, calls the API front door, authenticates. | Not a claim about console technology. | [SRC-3] |
| `cli-sdk` | `external_system` | Most changes arrive from automation, not a browser. | Same as the console, as a non-modelled external system. | Not a statement about traffic mix. AWS's own description of policy evaluation covers the console, the API and the CLI as three ways a request arrives [SRC-3]. | [SRC-3] |
| `dns-public` | `dns` | Service endpoints must resolve. | Answers name lookups. | Not a global traffic-steering layer. Anycast, health-checked steering and latency-based routing are all absent (see Simplifications). | — |
| `waf-public` | `waf` | A public cloud API is constantly attacked, and web-request filtering is a distinct function from routing. | Declared as a blocking web application firewall. | **Not connectable in this vocabulary.** See the note below: contract 0.2.0 gives `waf` no relationship to the resource it protects. | [SRC-5] |
| `apigw-front` | `api_gateway` | Every service control plane should not have its own public endpoint and its own authentication. | Terminates TLS, authenticates callers, and routes to the compute, storage and policy control planes. | Not a policy engine: it authenticates and routes, while authorisation is evaluated separately [SRC-3]. | [SRC-3] |
| `idp-control` | `identity_provider` | Authentication and authorisation are separate steps and separate systems. AWS's policy evaluation begins with authentication and then processes a request context against policy types [SRC-3]. | Provides principal identity to the clients, the front door and the control planes. | Not an authorisation service and not a claim about any provider's identity product. `identity_protocol: other` is an honest declaration: the vocabulary's protocol set is OIDC/SAML/OAuth 2.0/other, and a cloud IAM is none of the three named protocols. | [SRC-3] |
| `svc-policy` | `service` | Authorisation is a decision made on every request and needs one implementation. | Answers authorisation decisions for the front door and the control planes. | Not a policy language, not an organisation hierarchy and not a permissions-boundary model. The published evaluation logic — union of identity-based and resource-based policies, intersection with permissions boundaries, explicit deny overriding allow [SRC-3] — is not modelled here. | [SRC-3] |
| `svc-compute-cp` | `service` | Compute resources are created and changed through admin APIs, which is what a control plane is for: "administrative APIs used to create, read/describe, update, delete, and list (CRUDL) resources" [SRC-1]. | Accepts change requests, checks authorisation, records desired state, emits provisioning work. | Not the compute data plane. The running instance, volume or bucket is the data plane and is not this node [SRC-1]. | [SRC-1] |
| `svc-storage-cp` | `service` | Storage has its own admin surface and its own control plane. | Same shape as the compute control plane, and it also writes service artifacts to object storage. | Not the object store itself; it manages it. | [SRC-1] |
| `wrk-reconcile` | `worker` | Accepted changes must actually be applied, and applying them is asynchronous work. | Consumes provisioning work, calls the regional data planes, records the result. | Not a claim about reconciliation loop design or timing. | [SRC-1] |
| `queue-provision` | `queue` | Provisioning work must survive restarts and be retried. | Carries provisioning work from the control planes to the reconciler. | Not a claim about ordering or delivery guarantees; `partitions` is numeric and unset, and `ordering: fifo` is a declaration. | — |
| `region-a` | `region` | Regions are the top-level fault and legal boundary. AWS's documentation states that "Each Region is designed to be isolated from the other Regions" and that this "achieves the greatest possible fault tolerance and stability" [SRC-4]. | Contains one zone, network and cluster, and the control-plane resource store. | Not a claim about how many regions a provider runs. | [SRC-4] |
| `region-b` | `region` | A second region is what makes "regional data plane" a real statement rather than a label. | Contains a second zone, network and cluster, and the resource replica. | Not a claim about active-active versus active-passive; the graph does not say which regions serve traffic. | [SRC-4] |
| `az-a1` | `availability_zone` | Zones are the intra-region fault boundary: AWS describes them as "multiple, isolated locations within each Region" and notes that launching in multiple zones protects against the failure of a single location [SRC-4]. | Contains the region's network. | Not a claim about how many zones a region has. One zone per region is modelled, which understates real regions (see Simplifications). | [SRC-4] |
| `vnet-a` | `virtual_network` | Resources live in a private network, not on the public internet. | Contains the cluster, the control-plane store, the artifact store and the telemetry store. | Not a network security model. Subnets, route tables, security groups and network ACLs have no vocabulary here. | [SRC-4] |
| `cluster-a` | `container_platform` | The data plane runs on a cluster, and the cluster is a unit of containment as well as a shard host. | Hosts the regional data plane service and, per `shards_to`, the telemetry store's shards. | Not a claim about orchestrator version, node counts or tenancy. `orchestrator: kubernetes` is a declared choice. | — |
| `svc-data-a` | `service` | The data plane is where the primary function of the service happens: for AWS this is "the running EC2 instance itself, reading and writing to an EBS volume, getting and putting objects in an S3 bucket" and so on [SRC-1]. | Runs customer work; reads and writes artifacts. | Not the control plane, and deliberately **not** wired to the control-plane database — see the static-stability note below. | [SRC-1] [SRC-2] |
| `region-b`, `az-b1`, `vnet-b`, `cluster-b`, `svc-data-b` | `region`, `availability_zone`, `virtual_network`, `container_platform`, `service` | The second region repeats the first region's shape. | As above. | Not a claim that the two regions are symmetric in reality; this is a symmetric model for legibility. | [SRC-4] |
| `db-control` | `database` | The control plane is a system of record for desired and observed resource state. AWS's whitepaper describes control planes as "complicated orchestration and aggregation systems" [SRC-1]. | Written by the control planes and the reconciler. | Not a claim about schema, sharding or engine. | [SRC-1] |
| `db-control-replica` | `database` | Control-plane reads should not all hit the write primary, and a second region needs a local copy. | Serves reads to the control planes, the policy service and the reconciler. | Not a claim about replication mode or lag. Note that AWS's own documentation states regions are isolated and resources are **not** automatically replicated across regions [SRC-4], so putting a replica in region B is a deliberate design choice here, not a default being copied. | [SRC-4] |
| `obj-artifacts` | `object_storage` | Service images and artifacts are large, immutable and read by every region. | Written by the storage control plane, read and written by the data planes. | Not a claim about storage classes or durability; `storage_class: standard` is a declared access pattern. | — |
| `ts-telemetry` | `time_series_store` | Control planes and data planes both emit time-series health, and observing is a different relationship from calling. | Observes the front door, the firewall, all three control planes, the reconciler, both regions, both clusters, both data planes and the control store; its shards are placed on the region A cluster. | Not a claim about retention or cardinality; both available keys (`retention_days`, `replicas`) are numeric and unset. The single `shards_to` edge says where shards are hosted, not how many exist. | — |

### Control plane and data plane, and why the graph is wired this way

The AWS Fault Isolation Boundaries whitepaper is explicit, and it is a provider describing its own
design intent, so it is quoted rather than paraphrased:

- "AWS separates most services into the concepts of _control plane_ and _data plane_", where control
  planes "provide the administrative APIs used to create, read/describe, update, delete, and list
  (CRUDL) resources" and data planes "provide the primary function of the service" [SRC-1].
- Data planes "are intentionally less complicated, with fewer moving parts compared to control planes",
  which "makes failure events statistically less likely to occur in the data plane versus the control
  plane" [SRC-1].
- Static stability means "systems operate in a static state and continue to operate as normal without
  the need to make changes during the failure or unavailability of dependencies"; control planes "are
  statistically more likely to fail than data planes", and "data plane access to resources, once
  provisioned, has no dependency on the control plane" [SRC-2].

That is why the graph contains no edge from `svc-data-a` or `svc-data-b` to `db-control` or
`db-control-replica`. Wiring the data plane to the control-plane store would draw a dependency the
cited material says a static-stable design avoids. The reconciler pushes into the data plane; the data
plane keeps serving from its own state.

### Authorisation is a service, and evaluation is not one rule

AWS's published policy evaluation logic breaks a request into authentication, request-context
processing, and then evaluation, and it states that identity-based and resource-based policies combine
as a **union** while permissions boundaries combine with identity policies as an **intersection**, with
an explicit deny overriding any allow [SRC-3]. The graph models only "a policy service exists and is
called". The policy language, the union/intersection semantics and the organisation-level controls are
all outside this vocabulary — recorded rather than approximated.

### The web application firewall is present but not connectable

AWS's own description is that AWS WAF "lets you monitor the HTTP and HTTPS requests that are forwarded
to your protected web application resources" and lists the resource types it can protect — among them
an Application Load Balancer, an API Gateway REST API and a CloudFront distribution [SRC-5]. In other
words, a WAF is defined by its association with the resource it protects.

**Contract 0.2.0 cannot express that association.** `waf` is a target of `observes` and nothing else: it
does not issue requests, does not serve requests, does not route traffic and is not routable. So
`waf-public` in this graph carries `waf_mode: block`, sits at the top level, and is connected only by
the telemetry store's `observes` edge. A reader should treat the firewall's position in the layout as
the design statement, and should read the missing edge as a vocabulary limitation, not as a claim that
the firewall protects nothing. This is the sharpest vocabulary gap KNOW-002 found, and it is recorded
here so the follow-on UI or contract work can decide what to do about it.

## Simplifications

1. **One availability zone per region.** Real regions have several, and the whole point of zones is
   that you spread across them. Modelling one zone per region keeps the canvas legible at 25 nodes; it
   is not a claim about zone counts.
2. **No network security vocabulary.** Subnets, route tables, security groups, network ACLs and peering
   do not exist as kinds or relationships. `virtual_network` is a grouping, not a firewall.
3. **No organisation, account, quota or permissions-boundary model.** The published policy evaluation
   the policy service stands for [SRC-3] is much richer than one node.
4. **The data plane's own state is not modelled.** `svc-data-a` and `svc-data-b` read and write
   `obj-artifacts`; they plainly hold more local state than that in reality. Adding per-region state
   stores would have exceeded the node budget, so the graph understates the data plane and says so.
5. **Cross-region replication of the control-plane store is a deliberate divergence from the
   documented default.** AWS's documentation states that regions are isolated and resources are not
   automatically replicated across them [SRC-4]. The graph puts a control-store replica in region B.
   That is this document's design choice, and it is labelled as one.
6. **No global traffic layer.** One `dns` node stands in for endpoint resolution. Anycast, health-check
   based steering, edge locations and multi-region failover of the front door are absent.
7. **The firewall cannot be attached to anything**, as explained above. It is the one node in this
   graph whose posture is carried by prose rather than by an edge.
8. **No metering, billing, audit or quota path.** A real cloud records every control-plane call for
   audit and meters usage for billing. Neither is modelled here; the LLM API product architecture in
   this library is where usage accounting appears.
9. **No numeric configuration anywhere.** Every numeric key (`replicas`, `node_count`, `shards`,
   `partitions`, `retention_days`, `ttl_seconds`) is unset. Because `service`, `worker` and
   `time_series_store` permit only numeric keys or none, most nodes here carry an empty configuration
   object; that is a fact about the contract's palette, not about the services.
10. **Only one `shards_to` edge, used once to show the relationship.** It reads "this store's shards are
    hosted on that cluster". It is not a sharding plan and carries no shard count.

## Applicability

- period: All sources were opened on 2026-09-20. The AWS whitepaper pages and the IAM, EC2 and AWS WAF
  user-guide pages are living documentation and state no publication date; they are recorded as
  `UNKNOWN`. The contract this graph is written against is System Graph 0.2.0.
- scale: **No scale claim is made.** This document contains no request rate, no node count, no
  capacity, no availability target and no quota. Nothing in it is a service-level objective.
- constraints: The design assumes a global control plane with a regional data plane, authentication
  separated from authorisation, and an asynchronous reconciliation path from accepted change to applied
  state. It assumes the contract's rule that a document is judged by the Rust validator rather than by
  schema acceptance.
- version_scope: System Graph contract 0.2.0 (`schema_version: 0.2.0`). The cited provider
  documentation is the version served on the access date and is not pinned to a release.

## Sources

### SRC-1

url: https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/control-planes-and-data-planes.html
title: Control planes and data planes - AWS Fault Isolation Boundaries
publisher: Amazon Web Services, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: control-plane-definition, data-plane-definition
freshness: CURRENT

The provider's own whitepaper, describing its own design intent. It is cited as what the provider
publishes, which is a primary source for that and is not a description of any unpublished internal
system.

### SRC-2

url: https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/static-stability.html
title: Static stability - AWS Fault Isolation Boundaries
publisher: Amazon Web Services, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: static-stability, control-plane-failure-likelihood
freshness: CURRENT

### SRC-3

url: https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html
title: Policy evaluation logic - AWS Identity and Access Management
publisher: Amazon Web Services, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: policy-evaluation-steps, policy-union-intersection, explicit-deny
freshness: CURRENT

### SRC-4

url: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/using-regions-availability-zones.html
title: Regions and Zones - Amazon Elastic Compute Cloud
publisher: Amazon Web Services, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: region-isolation, availability-zones, no-automatic-cross-region-replication
freshness: CURRENT

### SRC-5

url: https://docs.aws.amazon.com/waf/latest/developerguide/what-is-aws-waf.html
title: What are AWS WAF, AWS Shield Advanced, AWS Shield network security director and AWS Firewall Manager?
publisher: Amazon Web Services, Inc.
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: waf-protects-resource
freshness: CURRENT

## What this document is not

It is not a blueprint, not a leak, not a review verdict, and not evidence about any provider's system.
It is a starting canvas: a user can load `content/architectures/cloud-control-plane.json`, change it,
and have their change judged by the same validator that judged this document.
