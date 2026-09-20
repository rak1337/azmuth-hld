# Knowledge entry comparison

**Status:** living document. Compares the three M0.4 entries on the axes [ENTRY_SCHEMA.md](ENTRY_SCHEMA.md)
captures. Numbers here are counted from the entry files by the authoring session, not estimated.

Compared entries: [postgresql](../../content/database/postgresql.md) (database),
[redis](../../content/cache/redis.md) (cache), [apache-kafka](../../content/queue/apache-kafka.md) (queue).
The three map to the built-in example topology's `primary`, `cache` and `queue` nodes
(`docs/10-project/tasks/UI-002.md`), which is why they are the first three.

## At a glance

| Axis | PostgreSQL | Redis | Apache Kafka |
| --- | --- | --- | --- |
| Category / example node | `database` / `primary` | `cache` / `cache` | `queue` / `queue` |
| Core model | MVCC snapshots + write-ahead log | In-memory structures, single-threaded data access | Partitioned replicated commit log |
| Ordering unit | Per statement snapshot; strictest level available | Command order on one instance; no cross-cluster order claim | Per partition, never per topic |
| What you lose by default | Nothing on commit (WAL); loses recent commits on async failover | Acknowledged writes can be lost on failover; keys evicted under memory pressure | Unread events are discarded when retention expires |
| Primary durability claim | WAL flushed before data files | RDB snapshots / AOF, `fsync` every second by default | Committed when all in-sync replicas have applied it |
| First thing to break at scale | VACUUM falling behind; connection ceiling | Memory ceiling and eviction policy; failover data loss | Network throughput; hot-key partition serialisation |
| Built-in escape hatch | Partitioning, read replicas | TTLs + eviction policy, cluster slots | Retention/compaction, partitions, replay |
| Case study | Notion, 2021 (sharding a monolith) | Stack Overflow, 2016 (L1/L2 cache) | Slack, 2022 (self-driving clusters) |
| Sources / claim markers | 11 / 20 | 11 / 24 | 8 / 19 |
| Sources with a stated publication date | 1 of 11 | 4 of 11 | 7 of 8 |
| Freshness mix | CURRENT + AGING | CURRENT + AGING | CURRENT + AGING |
| Entry length (words) | 1,856 | 2,200 | 2,055 |

## Explanation and model

All three are systems of state, but they answer different questions. PostgreSQL's guarantee is about
*transactions*: a statement reads a snapshot, and the WAL makes a committed change recoverable. Redis's
guarantee is about *speed under a memory ceiling*: commands execute against in-memory structures in one
data-access thread, and the eviction policy decides what the ceiling costs you. Kafka's guarantee is
about *ordered history*: events are appended to partitions and retained on a clock, so consumers are
readers of a log rather than claimants of a message.

The comparison that matters for a topology tool is the ordering unit. PostgreSQL gives a consistent
snapshot per statement and an optional serialisable level; Redis gives command order on one instance
but makes no ordering promise across a cluster; Kafka gives order strictly inside a partition. A graph
edge labelled `publishes_to` a `queue` node with `ordering: fifo` therefore means something different
for each candidate implementation, and the entry for Kafka says so explicitly.

## Failure modes compared

- **Loss of acknowledged writes.** Redis is the only one of the three where the documentation states
  that acknowledged writes can still be lost during failover. PostgreSQL loses the newest commits only
  when replication is asynchronous, and Kafka loses committed messages only when the in-sync replica
  set is violated. Ranked by how often the default configuration hides the risk: Redis first, then
  asynchronous PostgreSQL, then Kafka.
- **Silent capacity cliffs.** PostgreSQL has two: transaction ID wraparound, which stops writes
  outright, and the process-per-connection ceiling. Redis has one: the memory ceiling, where the
  configured policy decides whether the symptom is misses (`allkeys-*`), write errors (`noeviction`),
  or write errors because nobody set TTLs (`volatile-*`). Kafka's cliff is network throughput, which
  Slack's 2022 report identifies as the binding resource at petabyte scale.
- **Misleading configuration fields.** A `queue` node configured `ordering: fifo` is truthful for a
  single-partition Kafka topic and false otherwise; a `cache` node configured `eviction: lru` is an
  approximation rather than an exact LRU; a `database` node's engine name says nothing about whether
  synchronous replication is in use. Each entry records the gap between the field and the guarantee.
- **Operational drift.** PostgreSQL's documented incidents cluster around background maintenance
  (VACUUM) failing silently; Kafka's around rebalancing and metadata transitions, both of which changed
  materially in the 4.x line; Redis's around a licence history that changed twice in two years, which
  is not a failure mode of the software but very much one of the deployment plan.

## Applicability: how time-bound the claims are

The schema forces period, scale, constraints and version scope into every entry, and the three entries
are bound in visibly different ways:

| | PostgreSQL | Redis | Apache Kafka |
| --- | --- | --- | --- |
| Period anchor | 17.11 docs, 2026-09-20 (`/docs/current/` served 18.6) | redis.io `/docs/latest/`, Redis 8.x line, 2026-09-20 | Kafka 4.3 docs, last modified 2026-05-22 |
| Scale evidence | Notion's 32/480-shard fleet | Stack Overflow's 2+2 servers, ~160bn ops/month | Slack's 0.7 PB over 10 clusters |
| Most time-bound claim | Async failover window | Licence terms (changed 2024, 2025) | Consumer rebalance protocol (GA in 4.0) |

None of the three is timeless. The PostgreSQL entry is the most stable because its subject is a
long-lived storage engine; the Redis entry is the least stable because its licence changed twice while
the entry was being written; the Kafka entry is the most version-sensitive because two of its
operational pillars (rebalance protocol, metadata quorum) are mid-transition in the 4.x line.

## Alternatives: the entries reference each other

The alternative lists are not decoration — each entry names the others where relevant:

- PostgreSQL's alternatives include an analytical store and distributed SQL, but it stays the system of
  record; Redis and Kafka both sit *in front of* it in the example topology. Stack Overflow's case
  study is the clean illustration: all cached data came from the database, which remained the source of
  truth.
- Redis is named as an alternative to Kafka for small queues (Streams with consumer groups) and Kafka
  is named as an alternative to Redis when delivery guarantees and replay are requirements rather than
  nice-to-haves.
- Kafka's alternatives include RabbitMQ, which this spike deliberately did not write, with the reason
  recorded in the task packet: a work-queue model would have run closer to the Redis story and made the
  comparison shallow. RabbitMQ remains the obvious fourth entry.

## Evidence quality and honesty residue

The schema's `UNKNOWN` outcome exists because the truthful answer is often "the page does not say".
Counted from the entries: 10 of PostgreSQL's 11 sources, 7 of Redis's 11 and 1 of Kafka's 8 state no
publication date, and the entries record `UNKNOWN` rather than inferring one. PostgreSQL's official
documentation is versioned but undated per page; Kafka's 4.3 documentation is dated by its footer;
Redis's licence posts are precisely dated because they are announcements rather than reference pages.
No entry contains a benchmark figure produced by this spike: every number comes from a cited page, and
the two production case studies are labelled with their year, version and scale so they cannot be read
as current sizing advice.

## What this comparison does not cover

Three entries over three node kinds is a spike, not a catalog. The example topology's `load_balancer`,
`service`, `worker` and `external` nodes have no entries yet, and the most conspicuous missing entry in
the queue family is RabbitMQ. A knowledge UI is explicitly out of scope (it would collide with the
concurrent workbench rebuild) and is recorded as a follow-on in the task packet and handoff.
