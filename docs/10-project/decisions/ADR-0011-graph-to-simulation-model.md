# ADR-0011: Deriving a simulation model from a System Graph

**Status:** accepted under recorded user authorization 2026-09-20; post-code review deferred by the user.

## Context

`azmuth-hld-simulation` at `sim-0.2.0` models exactly one station: one arrival stream, one server pool,
one queue (`Scenario { arrivals, service, queue, duration_ms, seed, limits }`). Its crate documentation
states that deriving a model from a System Graph was deliberately excluded because no mapping is
specified.

The UI-001 shell was therefore unable to run anything, and the user rejected that surface. See
[the UI-001 failure record](../reviews/2026-09-20-UI-001-failure-record.md).

The gap is semantic, not technical. Contract v0 declares `NodeKind`, an optional per-kind
`NodeConfiguration` (`replicas`, `concurrency`, `engine`, `eviction`, `ordering`, `algorithm`) and an
optional `EdgeBehavior` (`timeout_ms`, `retries`, `backoff_ms`, `concurrency`, `payload_bytes`). It
declares **no service time, no arrival rate and no queue capacity** — the three inputs `Scenario`
requires. Any run therefore needs values the document cannot supply.

## Decision

### 1. A graph is simulated as a queueing network, not as N independent single-node runs

One station per node; each edge is a routing rule. Simulating nodes in isolation would report
per-station queueing that the topology's shared dependencies never see, and would make the most
interesting result — load concentrating on a shared bottleneck — unreportable.

### 2. Structure comes from the document; demand and service times are explicit run inputs

| Model input | Source |
| --- | --- |
| stations | one per graph node |
| station kind | `node.kind` |
| servers | `configuration.replicas` for `service`; `configuration.concurrency` for `worker`; otherwise 1 |
| routing | the graph's edges, deduplicated by successor node |
| service time | run input, per node kind, editable; echoed into the report |
| arrival process | run input: ingress nodes, interval, duration |
| queue capacity | run input; default unbounded |
| budgets | run input: `max_events`, `max_sim_time_ms` |
| determinism | run input: `seed`; identical graph + identical run inputs replay exactly |

No service time and no arrival rate is ever invented for the user. Where the model needs a value the
document does not carry, that value is a stated run input and appears in the response beside the
metrics it produced.

### 3. Ingress is derived, not guessed

The default ingress set is the nodes with in-degree zero. If that set is empty and the run names no
ingress, the run is refused. The chosen ingress set is echoed in the report.

### 4. Every run echoes its assumptions

The response carries the run inputs and the derived model (stations, servers, service times, routes,
ingress, seed, model version) beside the metrics. No number is presented as a property of the
architecture when it is a property of the run inputs. The UI labels them as assumptions.

### 5. The mapping lives in `azmuth-hld-simulation`

As `model::from_graph(graph, run) -> Result<Network, ModelError>`; that crate already depends on
`azmuth-hld-domain`. `azmuth-hld-api` stays transport and composition (ADR-0003) and gains no mapping
rules.

### 6. Declared assumptions that must be visible in the report

- Requests completing at a station route to each distinct successor node; multiple edges between the
  same pair are one route and the duplication is reported, not counted twice.
- Traffic is split equally across a station's successors. This is a stated assumption of the model,
  not a measurement.
- `external` nodes are demand sources outside the modelled boundary: pass-through, no queueing, no
  service time.
- A request that reaches a station with no successors ends its journey; end-to-end latency is
  recorded from ingress to that completion.

### 7. What is explicitly not modelled

Cache hit ratio and eviction, database internals and replication lag, network round-trip time,
autoscaling, payload-size effects, and any cost model. In addition, declared `timeout_ms` and
`retries`/`backoff_ms` are carried into the derived model but **a run does not yet execute a timeout
or a retry**. These must be reported as not modelled rather than approximated.

### 8. A graph that cannot be mapped is refused, not approximated

No nodes, no derivable ingress, an ingress with no route, or a graph the authoritative validator
rejects each produce a typed refusal. No default is substituted silently.

## Alternatives and consequences

**Per-node isolated runs** were rejected: cheap, but it reports station behaviour the topology never
experiences and cannot show a shared bottleneck, which is the main reason to simulate a graph.

**Putting `service_ms` and arrival rate into the contract** was rejected for now (recorded as open
below). It would make the numbers architecture facts rather than run inputs, which is more honest in
the long run, but it is a `CONTRACT_VERSION` change to a contract whose v0 semantics are themselves
still awaiting review. Run inputs are the compatible path today.

**Consequences.** The product's core loop becomes real: author a topology, run it, see per-station
queueing, latency and the bottleneck. `Engine`/`Scenario` must gain multi-station support (SIM-002);
the existing single-station path, its determinism and its tests stay valid. Reported latency becomes
end-to-end as well as per station.

## Open questions carried forward

1. Should simulation-relevant parameters become first-class contract fields (a `GRAPH-003` and a
   contract version bump)?
2. Should the engine execute declared `timeout_ms` and `retries`/`backoff_ms`, and if so, does a
   timeout count as a rejection in conservation accounting?

## Evidence and review references

- [The UI-001 failure record](../reviews/2026-09-20-UI-001-failure-record.md)
- [SIM-002 packet](../tasks/SIM-002.md)
- [UI-003 packet](../tasks/UI-003.md)

## Revisit conditions

Revisit when the contract gains simulation parameters, when timeouts and retries are executed, or when
a reviewed run shows the equal-split assumption changing a bottleneck conclusion.
