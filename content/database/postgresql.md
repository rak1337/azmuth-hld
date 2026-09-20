# postgresql — PostgreSQL

id: postgresql
title: PostgreSQL
category: database
status: DRAFT
schema_version: 1
source_verification: VERIFIED
example_topology_node: primary
summary: The relational system of record: MVCC snapshots for concurrency, a write-ahead log for durability and replication, and VACUUM to reclaim what MVCC leaves behind.

## Explanation

PostgreSQL is a relational database whose concurrency model is multiversion: readers and writers do not
block each other because a statement reads a snapshot rather than taking read locks [claim: mvcc-snapshot].
Internally there are three isolation levels, not four — Read Uncommitted behaves as Read Committed, and
Read Committed is the default [claim: read-committed-default] [claim: three-isolation-levels]. Durability
comes from the write-ahead log: changes to data files are written only after the WAL records describing
them have been flushed [claim: wal-write-ahead], which is also what makes online backup and
point-in-time recovery possible [claim: wal-pitr].

MVCC has a bill that arrives later. An UPDATE or DELETE does not remove the old row version
[claim: vacuum-dead-tuples]; dead tuples accumulate until VACUUM reclaims the space, and the transaction
ID space is 32 bits wide, so a long-running cluster can suffer transaction ID wraparound, which is why
every table in every database must be vacuumed at least once every two billion transactions
[claim: xid-wraparound] [claim: vacuum-every-two-billion].

Concurrency is per-process: PostgreSQL implements a process-per-user model in which the postmaster
spawns one backend process per connection [claim: process-per-connection], and `max_connections`
defaults to typically 100 [claim: max-connections-default-100]. Large tables are split logically into
partitions, where the parent is a virtual table with no storage of its own
[claim: declarative-partitioning-virtual], and queries on declaratively partitioned tables can use
partition pruning [claim: partition-pruning]. Replication ships WAL to a standby; streaming replication
is asynchronous by default [claim: async-streaming-replication], and requesting synchronous replication
makes each commit wait for confirmation [claim: sync-commit-latency]. The project ships under the
PostgreSQL License, a liberal licence similar to BSD or MIT, with no stated plan to change it
[claim: postgres-license].

## Use cases

- The system of record in the built-in example topology's `primary` node: data whose loss or silent
  corruption is not recoverable from anywhere else.
- Workloads needing multi-statement transactions with real isolation choices rather than a single
  fixed model, including the option of the strictest level at the cost of possible serialization
  failures.
- Read scaling by adding standbys that stream WAL, accepting that a default (asynchronous) standby can
  be slightly behind the primary [claim: async-streaming-replication].
- Point-in-time recovery and online backup, which the WAL design enables [claim: wal-pitr].
- Large single tables that need time-based or key-based slicing, where declarative partitioning plus
  partition pruning keeps queries bounded [claim: declarative-partitioning-virtual]
  [claim: partition-pruning].
- Deployments that cannot accept a copyleft or source-available licence: the PostgreSQL License grants
  use, modification and distribution without fee [claim: postgres-license].

## Strengths

- Read/write non-interference is a documented property, not an implementation accident: reading never
  blocks writing and writing never blocks reading [claim: mvcc-snapshot].
- Durability and recoverability share one mechanism. Because WAL is flushed before data pages, commits
  do not require flushing data pages [claim: wal-write-ahead], and the same log supports
  point-in-time recovery [claim: wal-pitr].
- Isolation is selectable and honestly described: four levels are accepted, three are implemented, and
  the docs say which collapses into which [claim: three-isolation-levels].
- Replication is a continuation of the same WAL the primary already writes, so a standby is a natural
  extension rather than a separate subsystem [claim: async-streaming-replication].
- Partitioning is declarative, with pruning handled by the planner rather than by application code
  [claim: declarative-partitioning-virtual] [claim: partition-pruning].
- Licensing is permissive and stable by the project's own statement [claim: postgres-license].

## Tradeoffs

- Every update leaves a dead tuple, so write-heavy or long-transaction workloads pay a background
  VACUUM tax in I/O and monitoring attention [claim: vacuum-dead-tuples]. In the spike's own experience
  of the sources, this is where production incidents cluster.
- The 32-bit transaction ID space is a hard, non-optional horizon: vacuuming is not optional
  housekeeping but a precondition for continuing to accept writes [claim: xid-wraparound]
  [claim: vacuum-every-two-billion].
- The connection model is the opposite of a thread pool: one backend process per connection
  [claim: process-per-connection], with a default ceiling of typically 100
  [claim: max-connections-default-100]. Concurrency is therefore a budget to be designed, not a knob to
  be raised casually, because each backend consumes memory and a process slot.
- Default replication trades durability of the newest commits for commit latency: asynchronous by
  default [claim: async-streaming-replication], and the synchronous alternative makes every commit wait
  for confirmation [claim: sync-commit-latency].
- Declarative partitioning adds planning and maintenance surface (partition creation, constraint
  management) in exchange for bounded scans [claim: partition-pruning].

## Failure modes

- **Transaction ID wraparound.** Approaching the 32-bit limit, PostgreSQL stops accepting writes rather
  than corrupting data [claim: xid-wraparound]. This is a stop-the-world-for-writes event, and it can
  arrive because autovacuum fell behind rather than because of a single bad query.
- **Table and index bloat.** Old row versions are only reclaimed by VACUUM [claim: vacuum-dead-tuples],
  so a long-running transaction, a disabled autovacuum on one table, or sustained write volume can grow
  storage and slow scans while every health check still says the server is up.
- **Connection exhaustion.** With one backend per connection and a default ceiling near 100
  [claim: process-per-connection] [claim: max-connections-default-100], a traffic spike can exhaust
  slots and reject new clients even though the machine is idle. This is a capacity cliff, not a gradual
  degradation.
- **Standby divergence from the primary's latest commits.** With asynchronous streaming replication,
  failover to a standby can lose the most recently committed transactions
  [claim: async-streaming-replication]; the synchronous setting that closes this window converts it into
  commit latency instead [claim: sync-commit-latency].
- **A vacuum stall as the first symptom of a sharding problem.** Notion's account describes exactly
  this: VACUUM began to stall consistently and the database could not reclaim space from dead tuples,
  with transaction ID wraparound as the more worrying prospect [claim: notion-vacuum-stall]
  [claim: notion-wraparound-risk].

## Applicability

- period: The 17.11 documentation pages cited here, all fetched on 2026-09-20; the project's
  `/docs/current/` path served PostgreSQL 18.6 documentation on the same day [claim: docs-current-version].
  Nothing in this entry is asserted for releases older than those cited, nor for PostgreSQL-derived
  forks.
- scale: The cited documentation states no throughput figures, and none are asserted here. The only
  numbers it does state are limits: typically 100 default connections
  [claim: max-connections-default-100], a vacuum interval of at least once every two billion
  transactions, and a 32-bit transaction ID space that is exhausted past roughly 4 billion transactions
  [claim: xid-wraparound] [claim: vacuum-every-two-billion]. The single scale data point in this entry
  is Notion's 2021 shard fleet [claim: notion-shard-fleet].
- constraints: Replication's safety window and VACUUM's ability to keep up both depend on operational
  discipline (synchronous_commit choice, autovacuum staying ahead of write volume), not on hardware
  alone [claim: sync-commit-latency] [claim: vacuum-dead-tuples]. Connection counts are bounded by the
  process-per-connection model [claim: process-per-connection], so any topology that fans out many
  application instances to one primary has to budget connections explicitly.
- version_scope: PostgreSQL 17.11 documentation (`/docs/17/`), plus the `/docs/current/` concurrency
  chapter, which resolved to the 18.6 documentation on the access date [claim: docs-current-version].

### Case studies

### notion-2021-sharding

- company_subsystem: Notion — the PostgreSQL monolith holding blocks and everything transitively related to them
- period: inflection point by mid-2020; the sharding account was published 2021-10-06
- scale: 32 physical databases, 15 logical shards each, 480 logical shards in total; upper bounds of 500 GB per table and 10 TB per physical database; at least 60K total IOPS required for existing demand [claim: notion-shard-fleet] [claim: notion-iops-requirement]
- constraints: Managed-RDS replication guarantees had to be preserved; transactions are atomic only within one datastore, so related rows spread across shards could diverge; the partition key had to keep most queries inside a single shard
- decision: application-level sharding over an opaque clustering layer, sharding all tables transitively reachable from the block table, partitioned by workspace ID [claim: notion-shard-fleet]
- outcome: a single database became a fleet of 32 physical databases with 480 logical shards; the documented trigger was a VACUUM that stalled and could not reclaim dead-tuple space, with transaction ID wraparound the larger worry [claim: notion-vacuum-stall] [claim: notion-wraparound-risk]

Applicability note: this is Notion's architecture for Notion's data model, scale and 2020–2021 managed
Postgres constraints. It is not advice that sharding is the right answer at other scales, and it is
recorded here as evidence that the failure modes above are real rather than theoretical.

## Alternatives

- **A managed PostgreSQL service** rather than self-managed: keeps the same engine and failure modes,
  moves replication, backup and some vacuum supervision to the provider. The cited material does not
  evaluate this choice, so the tradeoff is stated qualitatively.
- **MySQL/MariaDB**: the other relational default, with a different concurrency and replication
  implementation; within the product's contract it is a sibling value of the same `database` node kind
  (`engine: mysql`), so a topology can express either.
- **SQLite**: the same contract's third engine, appropriate when there is one writer and no server
  process to run — not a substitute for a shared system of record.
- **A distributed SQL system** (for example Spanner-class or CockroachDB-class engines) when
  single-primary write scaling is the binding constraint; this trades operational complexity and, in
  some systems, commit latency for horizontal write capacity. No such system is cited in this entry, so
  this alternative is named but not evidenced.
- **An analytical column store** when the workload is scans rather than transactions; a complementary
  system rather than a replacement.

## Sources

### SRC-1

url: https://www.postgresql.org/docs/17/mvcc-intro.html
title: PostgreSQL: Documentation: 17: 13.1. Introduction
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: mvcc-snapshot
freshness: CURRENT

### SRC-2

url: https://www.postgresql.org/docs/17/transaction-iso.html
title: PostgreSQL: Documentation: 17: 13.2. Transaction Isolation
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: read-committed-default, three-isolation-levels
freshness: CURRENT

### SRC-3

url: https://www.postgresql.org/docs/17/wal-intro.html
title: PostgreSQL: Documentation: 17: 28.3. Write-Ahead Logging (WAL)
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: wal-write-ahead, wal-pitr
freshness: CURRENT

### SRC-4

url: https://www.postgresql.org/docs/17/warm-standby.html
title: PostgreSQL: Documentation: 17: 26.2. Log-Shipping Standby Servers
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: async-streaming-replication, sync-commit-latency
freshness: CURRENT

### SRC-5

url: https://www.postgresql.org/docs/17/routine-vacuuming.html
title: PostgreSQL: Documentation: 17: 24.1. Routine Vacuuming
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: vacuum-dead-tuples, xid-wraparound, vacuum-every-two-billion
freshness: CURRENT

### SRC-6

url: https://www.postgresql.org/docs/17/connect-estab.html
title: PostgreSQL: Documentation: 17: 50.2. How Connections Are Established
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: process-per-connection
freshness: CURRENT

### SRC-7

url: https://www.postgresql.org/docs/17/runtime-config-connection.html
title: PostgreSQL: Documentation: 17: 19.3. Connections and Authentication
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: max-connections-default-100
freshness: CURRENT

### SRC-8

url: https://www.postgresql.org/docs/17/ddl-partitioning.html
title: PostgreSQL: Documentation: 17: 5.12. Table Partitioning
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: declarative-partitioning-virtual, partition-pruning
freshness: CURRENT

### SRC-9

url: https://www.postgresql.org/about/licence/
title: PostgreSQL: License
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: postgres-license
freshness: CURRENT

### SRC-10

url: https://www.postgresql.org/docs/current/mvcc.html
title: PostgreSQL: Documentation: 18: Chapter 13. Concurrency Control
publisher: The PostgreSQL Global Development Group
publication_date: UNKNOWN
accessed_date: 2026-09-20
claim_linkage: docs-current-version
freshness: CURRENT

### SRC-11

url: https://www.notion.com/blog/sharding-postgres-at-notion
title: Herding elephants: Lessons learned from sharding Postgres at Notion
publisher: Notion Labs, Inc.
publication_date: 2021-10-06
accessed_date: 2026-09-20
claim_linkage: notion-shard-fleet, notion-wraparound-risk, notion-vacuum-stall, notion-iops-requirement
freshness: AGING
