# redis — Redis

id: redis
title: Redis
category: cache
status: DRAFT
schema_version: 1
source_verification: VERIFIED
example_topology_node: cache
summary: An in-memory data-structure server used as a cache and a broker: memory ceilings with approximated LRU/LFU eviction, optional persistence, asynchronous replication, and a licence history that changed twice in two years.

## Explanation

Redis keeps data in memory and answers commands from a single thread for data access: Redis 6 kept "a core
single-threaded data-access interface" and moved socket reading and writing to I/O threads
[claim: redis-single-threaded-data-access]. Used as a cache, it is bounded by `maxmemory`, which sets
the maximum memory available for cache data [claim: redis-maxmemory-ceiling]; when the ceiling is
reached, the configured policy decides what leaves. The documented policies include `noeviction`,
`allkeys-lru`, `allkeys-lfu`, `volatile-lru`, `volatile-ttl` and others, and the `volatile-*` family
behaves like `noeviction` when no key carries a TTL [claim: redis-eviction-policies]. Under
`noeviction` the server refuses commands that would cache new data rather than evicting
[claim: redis-noeviction-error].

Eviction is probabilistic, not exact: LRU samples a small number of keys at random
[claim: redis-lru-approximation], and LFU, available since Redis 4.0, estimates access frequency with
a decaying counter [claim: redis-lfu-since-4]. Durability is optional and explicitly best-effort by
default: RDB takes point-in-time snapshots [claim: redis-rdb-snapshots], the AOF logs every write
operation, and the fsync policy ranges from never to every query, with every second as the default
[claim: redis-aof-fsync-policies]. Replication is asynchronous by default
[claim: redis-async-replication]; clients can request stronger acknowledgement with `WAIT`, which the
documentation says still does not make the deployment a CP system with strong consistency, because
acknowledged writes can be lost during failover [claim: redis-wait-not-cp].

Scale-out is Redis Cluster, whose key space is split into 16384 slots with the node owning
`CRC16(key) mod 16384` [claim: redis-cluster-16384-slots], and while 16384 sets a theoretical upper
limit, the documentation suggests keeping clusters to roughly a thousand nodes
[claim: redis-cluster-max-nodes]. Pub/Sub is fire-and-forget: at-most-once delivery, with a message
forever lost if a subscriber cannot handle it [claim: redis-pubsub-at-most-once]
[claim: redis-pubsub-message-lost]. Streams add consumer groups and explicit acknowledgement for
queue-like use [claim: redis-streams-consumer-groups], and from Redis 8.6 stream idempotent message
processing supports at-least-once delivery patterns without duplicate entries
[claim: redis-streams-idempotent]. Licensing is part of the engineering story: Redis 7.4 moved to dual
source-available licences (RSALv2 and SSPLv1) [claim: redis-7-4-dual-licence], the Valkey fork was
announced eight days later [claim: valkey-fork-timing], and Redis 8 added AGPLv3 as an additional
option [claim: redis-8-agpl-option].

## Use cases

- The `cache` node of the built-in example topology: absorbing repeated reads so the database sees less
  traffic. Stack Overflow's deployment is a worked example of exactly this shape — an L1 local cache in
  front of an L2 Redis cache, with the database as the source of truth [claim: so-l1-l2-cache]
  [claim: so-sql-source-of-truth].
- Session, fragment and rate-limit state where loss is survivable and rebuildable from the system of
  record.
- Data structures that are awkward in a relational schema: counters, sorted sets, sets, hashes,
  expiring keys.
- Stream consumer groups when a job queue with acknowledgement and replay is wanted without adding a
  separate broker [claim: redis-streams-consumer-groups].
- Pub/Sub for best-effort fan-out where a missed message is tolerable: cache-invalidation broadcasts
  [claim: so-pubsub-invalidation] or presence notifications [claim: redis-pubsub-at-most-once].
- Workloads that must avoid copyleft or source-available terms remain possible on the last
  BSD-licensed line or on forks, but that is a licensing decision with a support and maintenance cost,
  not a technical one [claim: redis-7-4-dual-licence] [claim: redis-8-agpl-option]
  [claim: valkey-fork-timing].

## Strengths

- Bounded memory is a first-class configuration rather than an operational hope: `maxmemory` plus an
  explicit policy makes cache behaviour predictable under pressure [claim: redis-maxmemory-ceiling]
  [claim: redis-eviction-policies].
- Eviction policy is a genuine choice matched to access patterns — LRU for a hot subset, LFU when
  frequency matters more than recency, TTL-based policies when short-lived keys dominate
  [claim: redis-lru-approximation] [claim: redis-lfu-since-4].
- The single-threaded data-access model removes intra-command locking questions, which is a large part
  of why the data structure semantics are easy to reason about [claim: redis-single-threaded-data-access].
- Recovery and durability are selectable rather than assumed: snapshots, an append-only log, and an
  fsync policy that can be tuned from performance to durability [claim: redis-rdb-snapshots]
  [claim: redis-aof-fsync-policies].
- Scale-out by consistent hashing over a fixed slot count is a well-specified, statically analysable
  partition scheme [claim: redis-cluster-16384-slots].
- The operational ceiling is high for read-mostly cache work: Stack Overflow reported about 160 billion
  operations a month on its Redis servers with every instance below 2% CPU [claim: so-redis-scale].

## Tradeoffs

- Asynchronous replication is the default and the documentation is explicit that acknowledged writes
  can be lost on failover even with `WAIT` [claim: redis-async-replication] [claim: redis-wait-not-cp].
  Redis is therefore a cache and a broker, not a system of record.
- Eviction is approximate. The LRU implementation samples keys rather than tracking exact recency, so a
  hot key can in principle be evicted, and the sample size is a memory-versus-accuracy knob
  [claim: redis-lru-approximation]. LFU's counter saturates and decays, so a once-hot key eventually
  loses its protection [claim: redis-lfu-since-4].
- Under `noeviction`, writes fail rather than degrade; under the `volatile-*` policies, a dataset with
  no TTLs behaves the same way, which makes TTL hygiene part of the correctness story
  [claim: redis-eviction-policies] [claim: redis-noeviction-error].
- Pub/Sub gives no delivery guarantee: a subscriber that is slow, disconnected or restarting simply
  loses the message [claim: redis-pubsub-at-most-once] [claim: redis-pubsub-message-lost].
- Cluster resharding is not free: manual resharding can make multi-key operations unavailable for a
  period while single-key operations continue [claim: redis-resharding-multikey], which punishes
  schemas that rely on multi-key commands or transactions across slots.
- The practical node ceiling is far below the theoretical one; the documentation suggests clusters on
  the order of a thousand nodes at most [claim: redis-cluster-max-nodes].
- Licensing is a moving target by the vendor's own account, and it changed the ecosystem: source-
  available terms arrived with 7.4 [claim: redis-7-4-dual-licence], the fork followed within days
  [claim: valkey-fork-timing], and AGPLv3 was added with Redis 8 [claim: redis-8-agpl-option]. An
  entry written before 2024 would have said something different, which is why version_scope matters.

## Failure modes

- **The cache is not a database, and a failover can prove it.** Because replication is asynchronous by
  default and acknowledged writes can still be lost during failover, a design that treats Redis as
  durable storage can lose data that was already confirmed to a client
  [claim: redis-async-replication] [claim: redis-wait-not-cp].
- **Eviction under memory pressure silently changes behaviour.** When write volume outgrows
  `maxmemory`, keys are evicted according to policy; a misconfigured policy turns a cache into a
  generator of misses and a thundering herd on the database, while `noeviction` instead returns errors
  on new writes [claim: redis-maxmemory-ceiling] [claim: redis-noeviction-error].
- **TTL-less keys defeat volatile policies.** `volatile-*` policies degrade to `noeviction` when no key
  has a TTL, so a forgotten `EXPIRE` surfaces as write errors rather than evictions
  [claim: redis-eviction-policies].
- **Pub/Sub loses messages by design.** No retry, no backlog, no acknowledgement: a slow or
  disconnected subscriber misses messages permanently [claim: redis-pubsub-at-most-once]
  [claim: redis-pubsub-message-lost].
- **Resharding pauses multi-key operations.** Moving slots can temporarily make multi-key operations
  unavailable, which breaks assumptions in code that used them casually
  [claim: redis-resharding-multikey].
- **Licence and licensing-fork risk.** A deployment plan that assumes permissive terms can be invalidated
  by a relicensing, and the fork that follows has its own maintenance and support realities
  [claim: redis-7-4-dual-licence] [claim: valkey-fork-timing] [claim: redis-8-agpl-option].

## Applicability

- period: Documentation at redis.io fetched on 2026-09-20, describing the Redis 8.x line; the licence
  events are dated by the posts themselves (2024-03-20, 2025-05-01) [claim: redis-7-4-dual-licence]
  [claim: redis-8-agpl-option]. Any statement here is period-bound: the licence terms in particular
  were different before March 2024 and could change again.
- scale: The documentation states no throughput figures and none are invented here. The scale evidence
  is a 2016 first-person production report: 2 main Redis servers (master/slave) with 256 GB RAM and
  about 90 GB in use, plus 2 more dedicated servers for the ML instance with 384 GB RAM and about
  125 GB in use, together handling about 160 billion operations a month at below 2% CPU per instance
  [claim: so-redis-scale]. Cluster sizing guidance from the documentation is a slot count of 16384 and
  a suggested practical maximum on the order of a thousand nodes [claim: redis-cluster-16384-slots]
  [claim: redis-cluster-max-nodes].
- constraints: The claims assume Redis is used as a cache or broker in front of a system of record, not
  as that system of record [claim: so-sql-source-of-truth] [claim: redis-wait-not-cp]. Cluster-level
  availability assumptions depend on clients that tolerate multi-key operations being briefly
  unavailable during resharding [claim: redis-resharding-multikey]. Licensing constraints are
  version-specific and must be checked against the exact release being deployed
  [claim: redis-8-agpl-option].
- version_scope: redis.io documentation under `/docs/latest/` as served on 2026-09-20 (Redis 8.x),
  including features the pages date themselves — LFU since 4.0 [claim: redis-lfu-since-4], threaded I/O
  documented for 6.0 [claim: redis-single-threaded-data-access], stream idempotent processing since
  8.6 [claim: redis-streams-idempotent]. The Stack Overflow case study is scoped to the architecture as
  published in February 2016 [claim: so-redis-scale].

### Case studies

### stackoverflow-2016

- company_subsystem: Stack Overflow / Stack Exchange — the Redis cache and pub/sub tier behind the Q&A sites
- period: architecture as reported in February 2016
- scale: 2 main Redis servers (master/slave) with 256 GB RAM and about 90 GB in use, plus 2 dedicated servers for a machine-learning instance with 384 GB RAM and about 125 GB in use; the post reports about 160 billion operations a month with every instance below 2% CPU; the same post's week-long figures list 17,158,874 Redis hits and 2.8 hours spent serving them [claim: so-redis-scale]
- constraints: SQL Server was the single source of truth and all data in Redis came from it; each Q&A site needed its own cache namespace, separated by key prefix locally and by database ID in Redis; cache invalidation had to reach every web server
- decision: a two-level cache — L1 on the web servers, L2 in Redis — with values stored as Protobuf, an in-house client (StackExchange.Redis), and Pub/Sub used to clear L1 caches on other servers when a value was removed [claim: so-l1-l2-cache] [claim: so-pubsub-invalidation]
- outcome: Redis served cache and pub/sub duties at that scale with low CPU, and the report frames it as a stable dependency rather than a bottleneck, while explicitly keeping the database as the source of truth [claim: so-sql-source-of-truth]

Applicability note: this is Stack Overflow's architecture at its 2016 scale and hardware, with a
SQL Server system of record and two-level caching. It is evidence that the cache-aside pattern and
Redis pub/sub work at real scale; it is not evidence that the same sizing works elsewhere, and the
numbers are the post's own, not this spike's measurements.

## Alternatives

- **memcached**: the other classic cache. Simpler by design (no persistence, no data structures beyond
  key-value). Facebook's published deployment is the best-documented cache-at-scale case study and
  covers lease and stampede-control patterns that transfer to any cache; no memcached page is cited in
  this entry, so this alternative is named from general knowledge and not evidenced here.
- **A second, separate Redis deployment** for persistent keys rather than mixing caching and durable
  state in one instance, which the eviction documentation itself suggests when `volatile-*` policies
  would otherwise be used to protect persistent keys [claim: redis-eviction-policies].
- **A dedicated broker** (for example Kafka, covered by a sibling entry) when delivery guarantees,
  ordering and replay are requirements rather than nice-to-haves — Pub/Sub offers no retry
  [claim: redis-pubsub-at-most-once] and Streams' stronger delivery depends on the consumer group
  protocol [claim: redis-streams-consumer-groups].
- **An in-process cache only** when one process owns the data and the network hop is not worth it;
  Stack Overflow's L1 layer is a reminder that the fastest cache is local [claim: so-l1-l2-cache].
- **A managed cache service** when the operational burden of failover semantics, eviction tuning and
  licence compliance outweighs control.

## Sources

### SRC-1

url: https://redis.io/docs/latest/develop/reference/eviction/
title: Key eviction
publisher: Redis (Redis Inc.)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: redis-maxmemory-ceiling, redis-eviction-policies, redis-noeviction-error, redis-lru-approximation, redis-lfu-since-4
freshness: CURRENT

### SRC-2

url: https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/
title: Redis persistence
publisher: Redis (Redis Inc.)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: redis-rdb-snapshots, redis-aof-fsync-policies
freshness: CURRENT

### SRC-3

url: https://redis.io/docs/latest/operate/oss_and_stack/management/replication/
title: Redis replication
publisher: Redis (Redis Inc.)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: redis-async-replication, redis-wait-not-cp
freshness: CURRENT

### SRC-4

url: https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/
title: Redis cluster specification
publisher: Redis (Redis Inc.)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: redis-cluster-16384-slots, redis-cluster-max-nodes, redis-resharding-multikey
freshness: CURRENT

### SRC-5

url: https://redis.io/docs/latest/develop/pubsub/
title: Redis Pub/sub
publisher: Redis (Redis Inc.)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: redis-pubsub-at-most-once, redis-pubsub-message-lost
freshness: CURRENT

### SRC-6

url: https://redis.io/docs/latest/develop/data-types/streams/
title: Redis Streams
publisher: Redis (Redis Inc.)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: redis-streams-consumer-groups, redis-streams-idempotent
freshness: CURRENT

### SRC-7

url: https://redis.io/blog/diving-into-redis-6/
title: Diving Into Redis 6.0
publisher: Redis (Redis Inc.)
publication_date: 2020-04-30
accessed_date: 2026-09-20
claim_linkage: redis-single-threaded-data-access
freshness: CURRENT

### SRC-8

url: https://redis.io/blog/redis-adopts-dual-source-available-licensing/
title: Redis Adopts Dual Source-Available Licensing
publisher: Redis (Redis Inc.)
publication_date: 2024-03-20
accessed_date: 2026-09-20
claim_linkage: redis-7-4-dual-licence
freshness: AGING

### SRC-9

url: https://redis.io/blog/agplv3/
title: Redis is now available under the AGPLv3 open source license
publisher: Redis (Redis Inc.)
publication_date: 2025-05-01
accessed_date: 2026-09-20
claim_linkage: redis-8-agpl-option
freshness: CURRENT

### SRC-10

url: https://valkey.io/topics/history/
title: Documentation: History
publisher: Valkey project (LF Projects, LLC)
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: valkey-fork-timing
freshness: CURRENT

### SRC-11

url: https://nickcraver.com/blog/2016/02/17/stack-overflow-the-architecture-2016-edition/
title: "Stack Overflow: The Architecture - 2016 Edition"
publisher: Nick Craver
publication_date: 2016-02-17
accessed_date: 2026-09-20
claim_linkage: so-l1-l2-cache, so-redis-scale, so-sql-source-of-truth, so-pubsub-invalidation
freshness: AGING
