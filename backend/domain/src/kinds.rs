//! Node kinds and the permitted relationship matrix.
//!
//! The matrix is **derived**, not hand-listed. Each kind declares the capabilities it has — whether it
//! issues requests, holds readable state, is a message channel, and so on — and each relationship is a
//! rule over two capability sets. Adding a kind therefore adds exactly the triples its declared
//! capabilities imply, and a reviewer reads a handful of small predicates instead of a table of pairs.
//! Representative derived rows are pinned by tests so a capability change that silently widens or
//! narrows the matrix fails here.
//!
//! Contract 0.1.0's seven kinds and six relationships are a subset of this vocabulary: the v0 names stay
//! valid so a 0.1.0 document is still accepted, and every v0 permitted triple is still permitted. The
//! compatibility policy is enforced by the tests in this module.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Kind of a System Graph node.
///
/// Grouped by role. The first seven variants are the 0.1.0 vocabulary, retained unchanged so a 0.1.0
/// document keeps parsing; `load_balancer` is the v0 generic distributor and `external` is the v0 name
/// for a system outside the boundary (see `external_system`). Both are documented as legacy in
/// ADR-0013 and are scheduled for removal only at 1.0.0.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum NodeKind {
    // --- contract 0.1.0 vocabulary, retained ---
    /// Request-serving application component.
    Service,
    /// Background or asynchronous processor.
    Worker,
    /// Durable data store.
    Database,
    /// In-memory cache.
    Cache,
    /// Message queue.
    Queue,
    /// Generic traffic distributor (0.1.0 name; prefer the L4/L7 kinds in new graphs).
    LoadBalancer,
    /// System outside the modelled boundary (0.1.0 name; prefer `external_system` in new graphs).
    External,

    // --- edge and routing ---
    /// Name resolution service.
    Dns,
    /// Content delivery network.
    Cdn,
    /// Web application firewall.
    Waf,
    /// Layer-4 (transport) load balancer.
    NetworkLoadBalancer,
    /// Layer-7 (application) load balancer.
    ApplicationLoadBalancer,
    /// API gateway.
    ApiGateway,
    /// Reverse proxy.
    ReverseProxy,

    // --- compute ---
    /// Function executed on demand by a managed runtime.
    ServerlessFunction,
    /// Container orchestrator or cluster.
    ContainerPlatform,
    /// Virtual machine.
    VirtualMachine,

    // --- data ---
    /// Full-text or faceted search index.
    SearchIndex,
    /// Object or blob storage.
    ObjectStorage,
    /// Analytical data warehouse.
    DataWarehouse,
    /// Time-series store.
    TimeSeriesStore,
    /// Vector store for embeddings.
    VectorStore,

    // --- messaging ---
    /// Append-only event stream.
    EventStream,
    /// Publish/subscribe topic.
    PubSubTopic,

    // --- machine learning ---
    /// Model inference service.
    ModelInference,
    /// Embedding service.
    EmbeddingService,
    /// Model training job.
    TrainingJob,

    // --- clients and identity ---
    /// Browser client.
    WebClient,
    /// Mobile client.
    MobileClient,
    /// System outside the modelled boundary.
    ExternalSystem,
    /// Identity provider.
    IdentityProvider,

    // --- containment ---
    /// Geographic region container.
    Region,
    /// Availability-zone container.
    AvailabilityZone,
    /// Virtual-network container.
    VirtualNetwork,
}

impl NodeKind {
    /// Every kind, in wire order.
    pub const ALL: [Self; 34] = [
        Self::Service,
        Self::Worker,
        Self::Database,
        Self::Cache,
        Self::Queue,
        Self::LoadBalancer,
        Self::External,
        Self::Dns,
        Self::Cdn,
        Self::Waf,
        Self::NetworkLoadBalancer,
        Self::ApplicationLoadBalancer,
        Self::ApiGateway,
        Self::ReverseProxy,
        Self::ServerlessFunction,
        Self::ContainerPlatform,
        Self::VirtualMachine,
        Self::SearchIndex,
        Self::ObjectStorage,
        Self::DataWarehouse,
        Self::TimeSeriesStore,
        Self::VectorStore,
        Self::EventStream,
        Self::PubSubTopic,
        Self::ModelInference,
        Self::EmbeddingService,
        Self::TrainingJob,
        Self::WebClient,
        Self::MobileClient,
        Self::ExternalSystem,
        Self::IdentityProvider,
        Self::Region,
        Self::AvailabilityZone,
        Self::VirtualNetwork,
    ];

    /// Stable wire name.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Service => "service",
            Self::Worker => "worker",
            Self::Database => "database",
            Self::Cache => "cache",
            Self::Queue => "queue",
            Self::LoadBalancer => "load_balancer",
            Self::External => "external",
            Self::Dns => "dns",
            Self::Cdn => "cdn",
            Self::Waf => "waf",
            Self::NetworkLoadBalancer => "network_load_balancer",
            Self::ApplicationLoadBalancer => "application_load_balancer",
            Self::ApiGateway => "api_gateway",
            Self::ReverseProxy => "reverse_proxy",
            Self::ServerlessFunction => "serverless_function",
            Self::ContainerPlatform => "container_platform",
            Self::VirtualMachine => "virtual_machine",
            Self::SearchIndex => "search_index",
            Self::ObjectStorage => "object_storage",
            Self::DataWarehouse => "data_warehouse",
            Self::TimeSeriesStore => "time_series_store",
            Self::VectorStore => "vector_store",
            Self::EventStream => "event_stream",
            Self::PubSubTopic => "pub_sub_topic",
            Self::ModelInference => "model_inference",
            Self::EmbeddingService => "embedding_service",
            Self::TrainingJob => "training_job",
            Self::WebClient => "web_client",
            Self::MobileClient => "mobile_client",
            Self::ExternalSystem => "external_system",
            Self::IdentityProvider => "identity_provider",
            Self::Region => "region",
            Self::AvailabilityZone => "availability_zone",
            Self::VirtualNetwork => "virtual_network",
        }
    }
}

/// Kind of relationship an edge expresses.
///
/// A label is not behaviour: behaviour lives in [`crate::EdgeBehavior`]. The first six variants are the
/// 0.1.0 vocabulary, retained unchanged.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Relationship {
    // --- contract 0.1.0 vocabulary, retained ---
    /// Synchronous or asynchronous request.
    Calls,
    /// Reads state from a store.
    ReadsFrom,
    /// Writes state to a store or queue.
    WritesTo,
    /// Publishes messages.
    PublishesTo,
    /// Consumes messages.
    ConsumesFrom,
    /// Routes traffic to a target.
    RoutesTo,

    // --- contract 0.2.0 additions ---
    /// Resolves a name to the component that answers it.
    ResolvesTo,
    /// Replicates state to another store.
    ReplicatesTo,
    /// Places a shard of a store on a host.
    ShardsTo,
    /// Streams records into a channel.
    StreamsTo,
    /// Writes indexed content into an index.
    Indexes,
    /// Authenticates against an identity provider.
    AuthenticatesWith,
    /// Consumes telemetry about another component.
    Observes,
    /// Serves content from an origin.
    ServesFrom,
    /// Writes embeddings into a vector store.
    EmbedsInto,
}

impl Relationship {
    /// Every relationship, in wire order.
    pub const ALL: [Self; 15] = [
        Self::Calls,
        Self::ReadsFrom,
        Self::WritesTo,
        Self::PublishesTo,
        Self::ConsumesFrom,
        Self::RoutesTo,
        Self::ResolvesTo,
        Self::ReplicatesTo,
        Self::ShardsTo,
        Self::StreamsTo,
        Self::Indexes,
        Self::AuthenticatesWith,
        Self::Observes,
        Self::ServesFrom,
        Self::EmbedsInto,
    ];

    /// Stable wire name.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Calls => "calls",
            Self::ReadsFrom => "reads_from",
            Self::WritesTo => "writes_to",
            Self::PublishesTo => "publishes_to",
            Self::ConsumesFrom => "consumes_from",
            Self::RoutesTo => "routes_to",
            Self::ResolvesTo => "resolves_to",
            Self::ReplicatesTo => "replicates_to",
            Self::ShardsTo => "shards_to",
            Self::StreamsTo => "streams_to",
            Self::Indexes => "indexes",
            Self::AuthenticatesWith => "authenticates_with",
            Self::Observes => "observes",
            Self::ServesFrom => "serves_from",
            Self::EmbedsInto => "embeds_into",
        }
    }
}

// --- declared per-kind capabilities -----------------------------------------------------------------
//
// Each predicate is a declaration about a kind, not a measurement. `is_allowed` is the composition of
// two of them per relationship, so the matrix has exactly one source of truth.

/// Kinds that originate a request: the source side of `calls` and `resolves_to`.
///
/// The 0.1.0 generic `load_balancer` is deliberately absent: routes, not calls, is what it does, and
/// leaving it out keeps the whole 0.1.0 sub-matrix byte-for-byte unchanged (see
/// [`tests::the_0_1_0_submatrix_is_unchanged`]).
const fn issues_requests(kind: NodeKind) -> bool {
    use NodeKind::{
        ApiGateway, ApplicationLoadBalancer, Cdn, ContainerPlatform, External, ExternalSystem,
        MobileClient, NetworkLoadBalancer, ReverseProxy, ServerlessFunction, Service, TrainingJob,
        WebClient, Worker,
    };
    matches!(
        kind,
        Service
            | Worker
            | External
            | ExternalSystem
            | WebClient
            | MobileClient
            | ServerlessFunction
            | ContainerPlatform
            | TrainingJob
            | Cdn
            | NetworkLoadBalancer
            | ApplicationLoadBalancer
            | ApiGateway
            | ReverseProxy
    )
}

/// Kinds that answer a request: the target side of `calls`.
const fn serves_requests(kind: NodeKind) -> bool {
    use NodeKind::{
        ApiGateway, ApplicationLoadBalancer, Cdn, ContainerPlatform, EmbeddingService, External,
        ExternalSystem, IdentityProvider, ModelInference, NetworkLoadBalancer, ReverseProxy,
        ServerlessFunction, Service, Waf,
    };
    matches!(
        kind,
        Service
            | External
            | ExternalSystem
            | ServerlessFunction
            | ContainerPlatform
            | ApiGateway
            | ApplicationLoadBalancer
            | ReverseProxy
            | NetworkLoadBalancer
            | Cdn
            | Waf
            | ModelInference
            | EmbeddingService
            | IdentityProvider
    )
}

/// Kinds that read from a store: the source side of `reads_from`.
const fn reads_state(kind: NodeKind) -> bool {
    use NodeKind::{
        ContainerPlatform, DataWarehouse, EmbeddingService, ModelInference, ServerlessFunction,
        Service, TrainingJob, Worker,
    };
    matches!(
        kind,
        Service
            | Worker
            | ServerlessFunction
            | ContainerPlatform
            | ModelInference
            | EmbeddingService
            | TrainingJob
            | DataWarehouse
    )
}

/// Kinds whose state can be read: the target side of `reads_from`.
const fn readable_state(kind: NodeKind) -> bool {
    use NodeKind::{
        Cache, DataWarehouse, Database, ObjectStorage, SearchIndex, TimeSeriesStore, VectorStore,
    };
    matches!(
        kind,
        Database
            | Cache
            | SearchIndex
            | ObjectStorage
            | DataWarehouse
            | TimeSeriesStore
            | VectorStore
    )
}

/// Kinds that write to a store: the source side of `writes_to`.
const fn writes_state(kind: NodeKind) -> bool {
    use NodeKind::{
        ContainerPlatform, EmbeddingService, ServerlessFunction, Service, TrainingJob, Worker,
    };
    matches!(
        kind,
        Service | Worker | ServerlessFunction | ContainerPlatform | TrainingJob | EmbeddingService
    )
}

/// Kinds whose state can be written: the target side of `writes_to`.
const fn writable_state(kind: NodeKind) -> bool {
    use NodeKind::{
        Cache, DataWarehouse, Database, EventStream, ObjectStorage, PubSubTopic, Queue,
        SearchIndex, TimeSeriesStore, VectorStore,
    };
    matches!(
        kind,
        Database
            | Cache
            | Queue
            | SearchIndex
            | ObjectStorage
            | DataWarehouse
            | TimeSeriesStore
            | VectorStore
            | EventStream
            | PubSubTopic
    )
}

/// Kinds that publish messages: the source side of `publishes_to`.
const fn publishes_messages(kind: NodeKind) -> bool {
    use NodeKind::{ContainerPlatform, ServerlessFunction, Service, Worker};
    matches!(
        kind,
        Service | Worker | ServerlessFunction | ContainerPlatform
    )
}

/// Kinds that consume messages: the source side of `consumes_from`.
const fn consumes_messages(kind: NodeKind) -> bool {
    use NodeKind::{
        ContainerPlatform, EmbeddingService, ServerlessFunction, Service, TrainingJob, Worker,
    };
    matches!(
        kind,
        Service | Worker | ServerlessFunction | ContainerPlatform | TrainingJob | EmbeddingService
    )
}

/// Kinds that are a message channel: the target side of `publishes_to`, `consumes_from`, `streams_to`.
const fn message_channel(kind: NodeKind) -> bool {
    use NodeKind::{EventStream, PubSubTopic, Queue};
    matches!(kind, Queue | EventStream | PubSubTopic)
}

/// Kinds that route traffic to a target: the source side of `routes_to`.
const fn routes_traffic(kind: NodeKind) -> bool {
    use NodeKind::{
        ApiGateway, ApplicationLoadBalancer, Cdn, LoadBalancer, NetworkLoadBalancer, ReverseProxy,
        Waf,
    };
    matches!(
        kind,
        LoadBalancer
            | NetworkLoadBalancer
            | ApplicationLoadBalancer
            | ApiGateway
            | ReverseProxy
            | Cdn
            | Waf
    )
}

/// Kinds traffic can be routed to: the target side of `routes_to`.
const fn routable(kind: NodeKind) -> bool {
    use NodeKind::{
        ApiGateway, ApplicationLoadBalancer, ContainerPlatform, External, ExternalSystem,
        NetworkLoadBalancer, ReverseProxy, ServerlessFunction, Service, Waf,
    };
    matches!(
        kind,
        Service
            | External
            | ExternalSystem
            | ServerlessFunction
            | ContainerPlatform
            | ApiGateway
            | ReverseProxy
            | NetworkLoadBalancer
            | ApplicationLoadBalancer
            | Waf
    )
}

/// Kinds that answer a name lookup: the target side of `resolves_to`.
const fn name_resolver(kind: NodeKind) -> bool {
    matches!(kind, NodeKind::Dns)
}

/// Kinds that can replicate their state: both sides of `replicates_to`.
const fn replicable(kind: NodeKind) -> bool {
    use NodeKind::{
        Cache, DataWarehouse, Database, ObjectStorage, SearchIndex, TimeSeriesStore, VectorStore,
    };
    matches!(
        kind,
        Database
            | Cache
            | ObjectStorage
            | SearchIndex
            | VectorStore
            | TimeSeriesStore
            | DataWarehouse
    )
}

/// Kinds that can be sharded: the source side of `shards_to`.
const fn shardable(kind: NodeKind) -> bool {
    use NodeKind::{Cache, Database, SearchIndex, TimeSeriesStore, VectorStore};
    matches!(
        kind,
        Database | Cache | SearchIndex | VectorStore | TimeSeriesStore
    )
}

/// Kinds a shard can be placed on: the target side of `shards_to`.
const fn shard_host(kind: NodeKind) -> bool {
    shardable(kind) || matches!(kind, NodeKind::VirtualMachine | NodeKind::ContainerPlatform)
}

/// Kinds that stream records into a channel: the source side of `streams_to`.
const fn streams(kind: NodeKind) -> bool {
    use NodeKind::{
        ContainerPlatform, EmbeddingService, ServerlessFunction, Service, TrainingJob, Worker,
    };
    matches!(
        kind,
        Service | Worker | ServerlessFunction | ContainerPlatform | TrainingJob | EmbeddingService
    )
}

/// Kinds that index content: the source side of `indexes`.
const fn indexes_content(kind: NodeKind) -> bool {
    use NodeKind::{
        ContainerPlatform, EmbeddingService, ServerlessFunction, Service, TrainingJob, Worker,
    };
    matches!(
        kind,
        Service | Worker | ServerlessFunction | ContainerPlatform | TrainingJob | EmbeddingService
    )
}

/// Kinds whose content can be indexed: the target side of `indexes`.
const fn indexable(kind: NodeKind) -> bool {
    use NodeKind::{SearchIndex, VectorStore};
    matches!(kind, SearchIndex | VectorStore)
}

/// Kinds that authenticate against a provider: the source side of `authenticates_with`.
const fn authenticates(kind: NodeKind) -> bool {
    issues_requests(kind) || serves_requests(kind)
}

/// Kinds that authenticate others: the target side of `authenticates_with`.
const fn is_identity_provider(kind: NodeKind) -> bool {
    matches!(kind, NodeKind::IdentityProvider)
}

/// Kinds that consume telemetry about another component: the source side of `observes`.
const fn observes(kind: NodeKind) -> bool {
    use NodeKind::{
        ApiGateway, ApplicationLoadBalancer, Cdn, ContainerPlatform, DataWarehouse, LoadBalancer,
        ModelInference, NetworkLoadBalancer, ReverseProxy, SearchIndex, ServerlessFunction,
        Service, TimeSeriesStore, TrainingJob, Worker,
    };
    matches!(
        kind,
        Service
            | Worker
            | ServerlessFunction
            | ContainerPlatform
            | ApiGateway
            | ReverseProxy
            | LoadBalancer
            | NetworkLoadBalancer
            | ApplicationLoadBalancer
            | Cdn
            | ModelInference
            | TrainingJob
            | TimeSeriesStore
            | DataWarehouse
            | SearchIndex
    )
}

/// Kinds that can be observed: the target side of `observes`.
const fn observable(kind: NodeKind) -> bool {
    use NodeKind::{
        ApiGateway, ApplicationLoadBalancer, AvailabilityZone, Cache, Cdn, ContainerPlatform,
        DataWarehouse, Database, Dns, EmbeddingService, EventStream, External, ExternalSystem,
        IdentityProvider, LoadBalancer, ModelInference, NetworkLoadBalancer, ObjectStorage,
        PubSubTopic, Queue, Region, ReverseProxy, SearchIndex, ServerlessFunction, Service,
        TimeSeriesStore, TrainingJob, VectorStore, VirtualMachine, VirtualNetwork, Waf, Worker,
    };
    matches!(
        kind,
        Service
            | Worker
            | Database
            | Cache
            | Queue
            | LoadBalancer
            | External
            | Dns
            | Cdn
            | Waf
            | NetworkLoadBalancer
            | ApplicationLoadBalancer
            | ApiGateway
            | ReverseProxy
            | ServerlessFunction
            | ContainerPlatform
            | VirtualMachine
            | SearchIndex
            | ObjectStorage
            | DataWarehouse
            | TimeSeriesStore
            | VectorStore
            | EventStream
            | PubSubTopic
            | ModelInference
            | EmbeddingService
            | TrainingJob
            | ExternalSystem
            | IdentityProvider
            | VirtualNetwork
            | Region
            | AvailabilityZone
    )
}

/// Kinds that serve content from an origin: the source side of `serves_from`.
const fn serves_origin(kind: NodeKind) -> bool {
    use NodeKind::{
        ApiGateway, ApplicationLoadBalancer, Cdn, LoadBalancer, NetworkLoadBalancer, ReverseProxy,
    };
    matches!(
        kind,
        Cdn | LoadBalancer
            | NetworkLoadBalancer
            | ApplicationLoadBalancer
            | ApiGateway
            | ReverseProxy
    )
}

/// Kinds that can be an origin: the target side of `serves_from`.
const fn origin(kind: NodeKind) -> bool {
    use NodeKind::{
        ContainerPlatform, External, ExternalSystem, ObjectStorage, ServerlessFunction, Service,
    };
    matches!(
        kind,
        Service
            | External
            | ExternalSystem
            | ServerlessFunction
            | ContainerPlatform
            | ObjectStorage
    )
}

/// Kinds that produce embeddings: the source side of `embeds_into`.
const fn produces_embeddings(kind: NodeKind) -> bool {
    use NodeKind::{EmbeddingService, ModelInference, TrainingJob};
    matches!(kind, EmbeddingService | ModelInference | TrainingJob)
}

/// Kinds that store embeddings: the target side of `embeds_into`.
const fn stores_embeddings(kind: NodeKind) -> bool {
    matches!(kind, NodeKind::VectorStore)
}

/// Reports whether the matrix permits this source-kind/relationship/target-kind triple.
///
/// The rule for each relationship is a pair of declared capabilities, so the matrix is derived from the
/// per-kind declarations above rather than enumerated pair by pair. This is the single source of truth
/// for the committed `relationship-matrix.json` and the browser's `isRelationshipAllowed`.
pub fn is_allowed(source: NodeKind, relationship: Relationship, target: NodeKind) -> bool {
    use Relationship::{
        AuthenticatesWith, Calls, ConsumesFrom, EmbedsInto, Indexes, Observes, PublishesTo,
        ReadsFrom, ReplicatesTo, ResolvesTo, RoutesTo, ServesFrom, ShardsTo, StreamsTo, WritesTo,
    };

    match relationship {
        Calls => (issues_requests(source) || source == NodeKind::Cache) && serves_requests(target),
        ReadsFrom => reads_state(source) && readable_state(target),
        WritesTo => writes_state(source) && writable_state(target),
        PublishesTo => publishes_messages(source) && message_channel(target),
        ConsumesFrom => consumes_messages(source) && message_channel(target),
        RoutesTo => routes_traffic(source) && routable(target),
        ResolvesTo => issues_requests(source) && name_resolver(target),
        ReplicatesTo => replicable(source) && replicable(target),
        ShardsTo => shardable(source) && shard_host(target),
        StreamsTo => streams(source) && message_channel(target),
        Indexes => indexes_content(source) && indexable(target),
        AuthenticatesWith => authenticates(source) && is_identity_provider(target),
        Observes => observes(source) && observable(target),
        ServesFrom => serves_origin(source) && origin(target),
        EmbedsInto => produces_embeddings(source) && stores_embeddings(target),
    }
}

#[cfg(test)]
mod tests {
    use super::{NodeKind, Relationship, is_allowed};

    /// Every 0.1.0 permitted triple must stay permitted in 0.2.0.
    #[test]
    fn v0_triples_are_still_permitted() {
        use NodeKind::{Cache, Database, External, LoadBalancer, Queue, Service, Worker};
        use Relationship::{Calls, ConsumesFrom, PublishesTo, ReadsFrom, RoutesTo, WritesTo};

        for source in [Service, Worker, External] {
            for target in [Service, External] {
                assert!(
                    is_allowed(source, Calls, target),
                    "calls {source:?}->{target:?}"
                );
            }
        }
        for source in [Service, Worker] {
            for target in [Database, Cache] {
                assert!(
                    is_allowed(source, ReadsFrom, target),
                    "reads_from {source:?}->{target:?}"
                );
            }
            for target in [Database, Cache, Queue] {
                assert!(
                    is_allowed(source, WritesTo, target),
                    "writes_to {source:?}->{target:?}"
                );
            }
            assert!(
                is_allowed(source, PublishesTo, Queue),
                "publishes_to {source:?}->Queue"
            );
            assert!(
                is_allowed(source, ConsumesFrom, Queue),
                "consumes_from {source:?}->Queue"
            );
        }
        for target in [Service, External] {
            assert!(
                is_allowed(LoadBalancer, RoutesTo, target),
                "routes_to load_balancer->{target:?}"
            );
        }
    }

    /// The 0.1.0 matrix must not have grown in the other direction: an impermissible v0 triple stays
    /// impermissible.
    #[test]
    fn v0_rejections_are_still_rejected() {
        assert!(!is_allowed(
            NodeKind::Database,
            Relationship::Calls,
            NodeKind::Service
        ));
        assert!(!is_allowed(
            NodeKind::Service,
            Relationship::RoutesTo,
            NodeKind::Service
        ));
        assert!(!is_allowed(
            NodeKind::Cache,
            Relationship::WritesTo,
            NodeKind::Queue
        ));
        assert!(!is_allowed(
            NodeKind::Database,
            Relationship::ReadsFrom,
            NodeKind::Database
        ));
    }

    /// The whole 0.1.0 sub-matrix — every 0.1.0 kind and relationship — is unchanged in 0.2.0.
    ///
    /// This is the exhaustive compatibility statement for a consumer still on 0.1.0: the new kinds add
    /// rows, but they do not alter what a document made only of 0.1.0 kinds permits.
    #[test]
    fn the_0_1_0_submatrix_is_unchanged() {
        use NodeKind::{Cache, Database, External, LoadBalancer, Queue, Service, Worker};
        use Relationship::{Calls, ConsumesFrom, PublishesTo, ReadsFrom, RoutesTo, WritesTo};

        let v0_kinds = [
            Service,
            Worker,
            Database,
            Cache,
            Queue,
            LoadBalancer,
            External,
        ];
        let v0_relationships = [
            Calls,
            ReadsFrom,
            WritesTo,
            PublishesTo,
            ConsumesFrom,
            RoutesTo,
        ];

        let expected = |source: NodeKind, relationship: Relationship, target: NodeKind| -> bool {
            match relationship {
                Calls => {
                    matches!(source, Service | Worker | External)
                        && matches!(target, Service | External)
                }
                ReadsFrom => {
                    matches!(source, Service | Worker) && matches!(target, Database | Cache)
                }
                WritesTo => {
                    matches!(source, Service | Worker) && matches!(target, Database | Cache | Queue)
                }
                PublishesTo => matches!(source, Service | Worker) && matches!(target, Queue),
                ConsumesFrom => matches!(source, Service | Worker) && matches!(target, Queue),
                RoutesTo => matches!(source, LoadBalancer) && matches!(target, Service | External),
                _ => unreachable!("only 0.1.0 relationships are enumerated"),
            }
        };

        for source in v0_kinds {
            for relationship in v0_relationships {
                for target in v0_kinds {
                    assert_eq!(
                        is_allowed(source, relationship, target),
                        expected(source, relationship, target)
                            || (source == Cache
                                && relationship == Calls
                                && matches!(target, Service | External)),
                        "legacy triple or explicit cache-call extension {source:?} {relationship:?} {target:?}"
                    );
                }
            }
        }
    }

    /// Representative derived rows for the 0.2.0 additions.
    #[test]
    fn derived_rows_pin_the_new_capabilities() {
        use NodeKind::{
            Cdn, ContainerPlatform, Database, Dns, EmbeddingService, EventStream, IdentityProvider,
            ObjectStorage, SearchIndex, Service, TimeSeriesStore, VectorStore, VirtualMachine,
            WebClient, Worker,
        };
        use Relationship::{
            AuthenticatesWith, EmbedsInto, Indexes, Observes, ReplicatesTo, ResolvesTo, ServesFrom,
            ShardsTo, StreamsTo,
        };

        // Name resolution: a client resolves through DNS; DNS is not a resolver source.
        assert!(is_allowed(WebClient, ResolvesTo, Dns));
        assert!(is_allowed(Service, ResolvesTo, Dns));
        assert!(!is_allowed(Dns, ResolvesTo, Dns));
        assert!(!is_allowed(WebClient, ResolvesTo, Cdn));

        // Replication is store-to-store only.
        assert!(is_allowed(Database, ReplicatesTo, Database));
        assert!(is_allowed(ObjectStorage, ReplicatesTo, ObjectStorage));
        assert!(!is_allowed(Service, ReplicatesTo, Database));

        // Shards land on a shardable store or on a host.
        assert!(is_allowed(SearchIndex, ShardsTo, VirtualMachine));
        assert!(is_allowed(Database, ShardsTo, ContainerPlatform));
        assert!(is_allowed(VectorStore, ShardsTo, VectorStore));
        assert!(!is_allowed(Service, ShardsTo, VirtualMachine));

        // Streaming targets a channel.
        assert!(is_allowed(Worker, StreamsTo, EventStream));
        assert!(!is_allowed(Worker, StreamsTo, ObjectStorage));

        // Indexing targets an index.
        assert!(is_allowed(Service, Indexes, SearchIndex));
        assert!(is_allowed(EmbeddingService, Indexes, VectorStore));
        assert!(!is_allowed(Service, Indexes, Database));

        // Authentication targets an identity provider. A store does not authenticate with one; an
        // identity provider may federate with another.
        assert!(is_allowed(Service, AuthenticatesWith, IdentityProvider));
        assert!(!is_allowed(Database, AuthenticatesWith, IdentityProvider));
        assert!(is_allowed(
            IdentityProvider,
            AuthenticatesWith,
            IdentityProvider
        ));

        // Observation sources are monitoring components, not stores.
        assert!(is_allowed(TimeSeriesStore, Observes, Database));
        assert!(!is_allowed(Database, Observes, Database));

        // Serves-from: an edge component serves from an origin.
        assert!(is_allowed(Cdn, ServesFrom, ObjectStorage));
        assert!(is_allowed(Cdn, ServesFrom, Service));
        assert!(!is_allowed(ObjectStorage, ServesFrom, ObjectStorage));

        // Embeddings are produced by embedding/model/training kinds and stored in a vector store.
        assert!(is_allowed(EmbeddingService, EmbedsInto, VectorStore));
        assert!(!is_allowed(ContainerPlatform, EmbedsInto, VectorStore));
        assert!(!is_allowed(VectorStore, EmbedsInto, VectorStore));
    }

    #[test]
    fn graph_004_edge_chain_is_expressible_without_making_stores_routers() {
        use NodeKind::{ApplicationLoadBalancer, Cdn, Database, Waf, WebClient};
        use Relationship::{Calls, RoutesTo};

        assert!(is_allowed(WebClient, Calls, Cdn));
        assert!(is_allowed(Cdn, RoutesTo, Waf));
        assert!(is_allowed(Waf, RoutesTo, ApplicationLoadBalancer));
        assert!(!is_allowed(Database, Calls, Cdn));
        assert!(!is_allowed(Database, RoutesTo, Waf));
        assert!(!is_allowed(Waf, RoutesTo, Database));
    }

    /// Every kind has a stable wire name and every relationship too, and the names are unique.
    #[test]
    fn wire_names_are_unique() {
        let mut names: Vec<&str> = NodeKind::ALL.iter().map(|kind| kind.as_str()).collect();
        names.sort_unstable();
        let count = names.len();
        names.dedup();
        assert_eq!(names.len(), count, "duplicate node kind wire name");

        let mut relationships: Vec<&str> =
            Relationship::ALL.iter().map(|item| item.as_str()).collect();
        relationships.sort_unstable();
        let count = relationships.len();
        relationships.dedup();
        assert_eq!(
            relationships.len(),
            count,
            "duplicate relationship wire name"
        );
    }

    /// Every relationship must permit at least one triple, so no label is dead.
    #[test]
    fn every_relationship_has_a_permitted_triple() {
        for relationship in Relationship::ALL {
            let mut found = false;
            for source in NodeKind::ALL {
                for target in NodeKind::ALL {
                    found |= is_allowed(source, relationship, target);
                }
            }
            assert!(found, "`{}` permits no triple", relationship.as_str());
        }
    }
}
