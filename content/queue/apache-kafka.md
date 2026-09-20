# apache-kafka — Apache Kafka

id: apache-kafka
title: Apache Kafka
category: queue
status: DRAFT
schema_version: 1
source_verification: VERIFIED
example_topology_node: queue
summary: A partitioned, replicated commit log used as a message broker: order is guaranteed per partition rather than per topic, retention is configurable, and delivery semantics are a producer-and-consumer choice.

## Explanation

Kafka is a distributed log. Producers append events to a topic; each topic is divided into partitions
spread across brokers [claim: kafka-topics-partitioned]. Order is guaranteed inside a partition — any
consumer of a given topic-partition reads its events in exactly the order they were written
[claim: kafka-order-per-partition] — so the unit of ordering is the partition, not the topic. Within a
subscribing consumer group, each partition is consumed by exactly one consumer at any moment
[claim: kafka-one-consumer-per-partition], which is what lets a group scale out while keeping
per-partition order. The project describes the design as "more akin to a database log than a
traditional messaging system" [claim: kafka-commit-log-design].

Durability is replication plus acknowledgement: a message counts as committed only when all replicas in
the partition's in-sync replica set have applied it to their log [claim: kafka-isr-commit], and
`min.insync.replicas` sets the minimum in-sync replicas required for a write to succeed when a producer
uses `acks=all` [claim: kafka-min-insync-replicas]. Retention is per topic — events are discarded after
a configured period, seven days by default [claim: kafka-retention-per-topic]
[claim: kafka-retention-default-7-days] — or kept as the latest value per key under log compaction
[claim: kafka-compaction-latest-per-key]. Delivery semantics are explicit and layered: the project
describes its baseline as at least once [claim: kafka-at-least-once-default]; the idempotent producer
persists each message exactly once without duplicates or data loss [claim: kafka-idempotent-producer];
and transactions let an application produce to multiple partitions atomically
[claim: kafka-transactions-atomic].

Operationally, two long transitions define recent versions. Consumer-group rebalancing was redesigned:
from Kafka 4.0 the next-generation consumer rebalance protocol (KIP-848) is generally available, with
clients opting in via `group.protocol` [claim: kafka-kip848-ga]. Metadata moved from ZooKeeper toward a
self-managed quorum: the accepted KIP-500 describes controller nodes forming a Raft quorum that manages
the metadata log [claim: kafka-kraft-raft-quorum]. Kafka is Apache-licensed, and the project's own site
is published under the Apache License v2 [claim: kafka-apache-license].

## Use cases

- The `queue` node of the built-in example topology: an application publishes jobs and a worker
  consumes them. Kafka fits when the worker pool must scale horizontally while each key's ordering is
  preserved — order holds per partition [claim: kafka-order-per-partition], and one consumer per
  partition per group is the mechanism [claim: kafka-one-consumer-per-partition].
- Event streams that several independent consumers must each read in full, because consumers track
  their own position rather than competing for the same message.
- Replay and backfill: because events are retained on a configurable clock rather than deleted on
  acknowledgement, a new consumer can read history [claim: kafka-retention-per-topic].
- Compacted topics as a changelog: the latest value per key is kept indefinitely under the `compact`
  policy, which makes a topic usable as a materialised view's source
  [claim: kafka-compaction-latest-per-key].
- Pipelines that must not duplicate records under retry, where the idempotent producer or transactions
  are the relevant tools [claim: kafka-idempotent-producer] [claim: kafka-transactions-atomic].
- Deployments where the licence must be permissive and vendor-neutral: Apache License v2
  [claim: kafka-apache-license].

## Strengths

- Ordering semantics are stated precisely rather than as a slogan: per partition, not per topic
  [claim: kafka-order-per-partition]. A topology that models "the queue" as one ordered thing is
  therefore modelling something Kafka does not promise unless the topic has a single partition.
- The log abstraction gives retention-based replay that a classic work queue does not: consumers are
  readers of history, not claimants of messages [claim: kafka-commit-log-design]
  [claim: kafka-retention-per-topic].
- Consumer-group scaling is well defined: one consumer per partition per group, with the partition
  count as the parallelism ceiling [claim: kafka-one-consumer-per-partition].
- Replication decisions are explicit and tunable: commit requires in-sync replica acknowledgement
  [claim: kafka-isr-commit], and `min.insync.replicas` lets an operator choose how much durability the
  write path demands before acknowledging [claim: kafka-min-insync-replicas].
- Delivery guarantees are a spectrum the application chooses, from at-least-once to idempotent
  production and atomic multi-partition writes [claim: kafka-at-least-once-default]
  [claim: kafka-idempotent-producer] [claim: kafka-transactions-atomic].
- Rebalancing and metadata management have both been modernised within the 4.x line, addressing two of
  the historical operational pain points [claim: kafka-kip848-ga] [claim: kafka-kraft-raft-quorum].
- Permissive, foundation-governed licensing [claim: kafka-apache-license].

## Tradeoffs

- Ordering is a per-partition property, so global order costs a single-partition topic and with it the
  parallelism that made the broker attractive [claim: kafka-order-per-partition]
  [claim: kafka-topics-partitioned]. This is the single most common modelling mistake a topology tool
  should surface.
- Retention is time-based by default, not consumption-based: events are discarded after the configured
  period whether or not a consumer has read them [claim: kafka-retention-per-topic]
  [claim: kafka-retention-default-7-days]. A slow consumer does not hold data back.
- Compaction retains only the latest value per key, so it is a changelog rather than an audit trail
  [claim: kafka-compaction-latest-per-key].
- Exactly-once is not a property of the broker alone: it is the idempotent producer and transactional
  APIs used correctly under retry [claim: kafka-idempotent-producer]
  [claim: kafka-transactions-atomic].
- Durability configuration is a real choice with a real cost: requiring in-sync replica acknowledgement
  before a write succeeds trades write availability for durability under broker failure
  [claim: kafka-isr-commit] [claim: kafka-min-insync-replicas].
- The 4.x generation carries migration and compatibility weight: a new consumer rebalance protocol
  arrives with an opt-in client setting [claim: kafka-kip848-ga], and the metadata-quorum transition
  changed the operational shape of clusters that previously depended on ZooKeeper
  [claim: kafka-kraft-raft-quorum].
- A partition count is a long-lived decision: it caps consumer parallelism and constrains how keys can
  be redistributed later.

## Failure modes

- **A hot key serialises a topic.** Because one consumer consumes each partition within a group
  [claim: kafka-one-consumer-per-partition], traffic concentrated on one key lands on one partition and
  cannot be parallelised by adding consumers; the topology's queue node can look balanced while one
  partition lags.
- **Global-order assumptions break silently.** A service that assumes FIFO across the topic
  [claim: kafka-order-per-partition] gets interleaved processing with no error, only unexpected
  outcomes.
- **Retention deletes unread data.** With time-based retention and a default of seven days
  [claim: kafka-retention-per-topic] [claim: kafka-retention-default-7-days], a consumer that is down
  or far behind loses the events it had not yet read; there is no per-message back-pressure from the
  log.
- **Duplicate processing under retries.** The baseline is at least once
  [claim: kafka-at-least-once-default], so consumers must be idempotent or the producer path must use
  idempotence and transactions [claim: kafka-idempotent-producer] [claim: kafka-transactions-atomic].
- **Write unavailability when replicas fall behind.** If the in-sync replica set shrinks below
  `min.insync.replicas`, writes with `acks=all` cannot succeed — the correct, and deliberately
  unavailable-preserving, behaviour [claim: kafka-min-insync-replicas] [claim: kafka-isr-commit].
- **Rebalance churn and metadata-quorum operations.** Rebalancing behaviour changed materially in 4.0
  [claim: kafka-kip848-ga], and the metadata layer is now a Raft quorum rather than ZooKeeper
  [claim: kafka-kraft-raft-quorum]; both are areas where version-specific operational knowledge matters
  more than generic broker advice.
- **Network-bound clusters.** At Slack's reported scale, network throughput on a large cluster was the
  binding constraint before storage or CPU [claim: slack-network-ceiling].

## Applicability

- period: Kafka 4.3 documentation, whose pages state "Last modified May 22, 2026" and were fetched on
  2026-09-20. Behaviour that the pages attribute to a release is recorded with that release: the
  next-generation consumer rebalance protocol is described as generally available from Kafka 4.0
  [claim: kafka-kip848-ga]. The metadata-quorum source is an accepted proposal last updated 2020-07-09
  [claim: kafka-kraft-raft-quorum], so it states intent and design rather than 2026 default behaviour.
- scale: The documentation states no throughput figures and none are invented here. The one production
  data point is Slack's February 2022 report: about 0.7 petabytes across 10 clusters on hundreds of
  nodes, millions of messages per second, 6.5 Gbps aggregate at peak, and a single 90-broker cluster
  saturating network throughput at 40,000 pps [claim: slack-scale] [claim: slack-network-ceiling]. The
  documentation does state defaults and limits: seven-day retention by default
  [claim: kafka-retention-default-7-days] and the `min.insync.replicas` rule for `acks=all`
  [claim: kafka-min-insync-replicas].
- constraints: Consumer parallelism is capped by partition count [claim: kafka-one-consumer-per-partition];
  ordering claims only hold within a partition [claim: kafka-order-per-partition]; and exactly-once
  depends on the producer APIs being used correctly, not on the broker alone
  [claim: kafka-idempotent-producer]. Slack's numbers are for self-managed clusters on Kafka 2.0.1
  [claim: slack-version-scope], so they do not transfer unchanged to 4.x or to a managed service.
- version_scope: Kafka 4.3 documentation (kafka.apache.org `/43/` paths) fetched 2026-09-20; KIP-98 for
  delivery semantics, whose page records a 2026-03-04 update over an earlier-era proposal; and KIP-500
  (2020-07-09) for the metadata-quorum design. Statements about the 4.0 rebalance protocol are scoped
  to 4.0 and later [claim: kafka-kip848-ga].

## Case studies

### slack-2022-self-driving-kafka

- company_subsystem: Slack — the Kafka clusters behind its data pipeline and observability streams
- period: reported 2022-02-11, describing clusters run on Kafka 2.0.1 [claim: slack-version-scope]
- scale: about 0.7 petabytes of data across 10 clusters on hundreds of nodes, processing millions of messages per second across hundreds of topics with 6.5 Gbps aggregate throughput at peak [claim: slack-scale]
- constraints: network throughput, not storage or CPU, was the binding resource — a single 90-broker cluster reached its tipping point on network throughput at 40,000 pps [claim: slack-network-ceiling]; operating that many clusters by hand did not scale
- decision: invest in self-driving cluster automation built from open-source components rather than manual operation [claim: slack-automation-decision]
- outcome: the report presents automation as the way the fleet was kept operable at that scale, with network cost called out as a dominant infrastructure cost [claim: slack-scale] [claim: slack-network-ceiling]

Applicability note: Slack's fleet is a self-managed Kafka 2.0.1 deployment in 2022, before the 4.x
rebalance and metadata changes. It is evidence that network becomes the limiting resource at petabyte
scale and that automation is an operational necessity there; it is not a sizing recommendation.

## Alternatives

- **RabbitMQ**: the classic work-queue broker, with per-message acknowledgement, dead-lettering and
  routing topologies as first-class features, and without the log-retention model. It is the closer fit
  for a topology whose queue node means "each job is delivered once and removed", and it should get its
  own entry rather than being represented by this one.
- **Redis Streams with consumer groups**: acknowledgement and replay with far less operational surface,
  appropriate while the queue is small and Redis is already present; it inherits Redis's replication
  caveats, including that acknowledged writes can be lost on failover.
- **A database-backed job table** (`SELECT ... FOR UPDATE SKIP LOCKED`): no new infrastructure, full
  transactional control, and a throughput ceiling that is honest about being a database
  [claim: kafka-commit-log-design] is the contrast — Kafka is designed as a log rather than a table.
- **Cloud provider queues** (SQS-class or Pub/Sub-class services): managed delivery semantics and no
  brokers to operate, at the cost of provider coupling and of the log's replay model.
- **A stream processor over the same log** when the requirement is derived state rather than delivery;
  that is a different node kind, not a replacement for the queue.

## Sources

### SRC-1

url: https://kafka.apache.org/43/getting-started/introduction/
title: Introduction | Apache Kafka
publisher: The Apache Software Foundation (Apache Kafka project)
publication_date: 2026-05-22
accessed_date: 2026-09-20
claim_linkage: kafka-order-per-partition, kafka-topics-partitioned, kafka-retention-per-topic
freshness: CURRENT

### SRC-2

url: https://kafka.apache.org/43/design/design/
title: Design | Apache Kafka
publisher: The Apache Software Foundation (Apache Kafka project)
publication_date: 2026-05-22
accessed_date: 2026-09-20
claim_linkage: kafka-one-consumer-per-partition, kafka-commit-log-design, kafka-isr-commit
freshness: CURRENT

### SRC-3

url: https://kafka.apache.org/43/configuration/topic-configs/
title: Topic Configs | Apache Kafka
publisher: The Apache Software Foundation (Apache Kafka project)
publication_date: 2026-05-22
accessed_date: 2026-09-20
claim_linkage: kafka-compaction-latest-per-key, kafka-retention-default-7-days, kafka-min-insync-replicas
freshness: CURRENT

### SRC-4

url: https://kafka.apache.org/43/operations/consumer-rebalance-protocol/
title: Consumer Rebalance Protocol | Apache Kafka
publisher: The Apache Software Foundation (Apache Kafka project)
publication_date: 2026-05-22
accessed_date: 2026-09-20
claim_linkage: kafka-kip848-ga
freshness: CURRENT

### SRC-5

url: https://cwiki.apache.org/confluence/spaces/KAFKA/pages/66854913/KIP-98+-+Exactly+Once+Delivery+and+Transactional+Messaging
title: KIP-98 - Exactly Once Delivery and Transactional Messaging - Apache Kafka - Apache Software Foundation
publisher: The Apache Software Foundation (Apache Kafka wiki)
publication_date: 2026-03-04
accessed_date: 2026-09-20
claim_linkage: kafka-at-least-once-default, kafka-idempotent-producer, kafka-transactions-atomic
freshness: AGING

### SRC-6

url: https://cwiki.apache.org/confluence/spaces/KAFKA/pages/123898922/KIP-500+Replace+ZooKeeper+with+a+Self-Managed+Metadata+Quorum
title: KIP-500: Replace ZooKeeper with a Self-Managed Metadata Quorum - Apache Kafka - Apache Software Foundation
publisher: The Apache Software Foundation (Apache Kafka wiki)
publication_date: 2020-07-09
accessed_date: 2026-09-20
claim_linkage: kafka-kraft-raft-quorum
freshness: AGING

### SRC-7

url: https://www.apache.org/licenses/
title: Licenses | Apache Software Foundation
publisher: The Apache Software Foundation
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: kafka-apache-license
freshness: CURRENT

### SRC-8

url: https://slack.engineering/building-self-driving-kafka-clusters-using-open-source-components/
title: Building Self-driving Kafka clusters using open source components | Engineering at Slack
publisher: Slack (Slack Engineering / Salesforce)
publication_date: 2022-02-11
accessed_date: 2026-09-20
claim_linkage: slack-scale, slack-network-ceiling, slack-version-scope, slack-automation-decision
freshness: AGING
