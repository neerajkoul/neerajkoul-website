---
title: Database Is Just A Write Choice - But The Database Industry Has A Choice Addiction
description: An OLTP-focused comparison of page-oriented B-tree writes and append-and-reconcile LSM writes, and the operational costs of database sprawl.
pubDate: '2026-02-20'
category: "Data & Storage Systems"
readingTime: 5 min read
featured: false
status: published
tags:
- the-economics-of-software
cover: /images/writing/database-is-just-a-write-choice-but-the-database-industry-has-a-choice-a.svg
sourceImages: []
---

# Database Is Just A Write Choice - But The Database Industry Has A Choice Addiction

Let me scope this clearly.

This is about **OLTP systems**, the **transactional systems**. Rows changing under concurrency, Writes happening all day.

Look at the landscape.

Hundreds of databases.

- Distributed SQL
- Serverless document store
- NewSQL
- Cloud native HTAP
- Globally replicated edge KV

Every week a new logo.

Every pitch says:  **this changes everything.**

Here’s the uncomfortable truth: ***It doesn’t.***

Relational. Document. Distributed SQL. “Cloud native” store.

Different APIs. Different marketing.

Same write physics.

We are mistaking surface abstraction for architectural diversity.

> It genuinely pains me to see companies running five transactional databases that fundamentally share the same storage identity.

---

**A Tip:** This site is a handy tool for tracking database popularity. Their ranking system is well-researched and worth a look.

<https://db-engines.com/en/ranking>

---

## 1. Strip It Down - An OLTP Database Is A Write Choice

### They Are Just Two Write Philosophies Fighting Physics

If you strip away SQL dialects, marketing PDFs, and distributed buzzwords, many OLTP engines can be usefully compared through two broad write-path tendencies:

1. **Mutate in place**
2. **Append and reconcile later**

> When data changes, do you rewrite it in place, or append a new version and reconcile later?

That’s the axis.

Everything else is decoration.

Not SQL vs NoSQL. Not document vs relational. Not monolith vs distributed.

Those are second-order.

> The first-order identity is the write - **how bytes are rewritten on storage**.

---

## Model 1 - Mutate In Place (B-Tree World)

Representative systems:

- PostgreSQL
- MySQL
- Oracle Database

### What This Means Physically

- Data organized in fixed-size pages
- B+Tree maps keys to pages
- Updates modify existing pages
- WAL ensures durability
- Checkpoints flush dirty pages
- Vacuum reclaims dead versions

**Reads are predictable and range-friendly.**

![Diagram accompanying Model 1 - Mutate In Place (B-Tree World)](/images/articles/database-is-just-a-write-choice-but-the-database-industry-has-a-choice-a/image-003.webp)

In page-oriented engines, an update may dirty and later flush one or more database pages; MVCC, WAL, checkpoints and vacuum/reclamation add engine-specific write paths.

On SSD:

- Flash cannot overwrite without erase
- Erase happens at block granularity
- Small logical updates trigger larger physical rewrites
- Garbage collection adds background I/O

You now have:

Database write amplification × SSD write amplification.

That multiplication is what people ignore.

**This model optimizes read stability.**

**It taxes heavy-write workloads.**

---

## Model 2 - Append And Reconcile (LSM World)

Representative systems:

- RocksDB
- Cassandra
- TiDB/TiKV (with RocksDB-based storage in common deployments)

### What This Means Physically

- Writes hit memory first
- Flushed sequentially to immutable files
- Files organized in levels
- Background compaction merges and drops old versions

No in-place update.

![Diagram accompanying Model 2 - Append And Reconcile (LSM World)](/images/articles/database-is-just-a-write-choice-but-the-database-industry-has-a-choice-a/image-004.webp)

Sequential writes can align well with flash's erase/program asymmetry, but LSM compaction, read amplification, space amplification and device garbage collection remain workload-dependent costs.

But compaction rewrites data repeatedly.

**You trade random rewrite cost for structured rewrite cost.**

> LSM does not eliminate amplification, it schedules it.

---

## Other Indexes - Important But Not Foundational

Yes, OLTP systems may use:

- Hash indexes for equality
- Bitmap indexes for low-cardinality filters
- GIN / inverted indexes for text
- GiST and R-Trees for spatial
- Adaptive radix trees for in-memory acceleration

They optimize access paths.

They do not redefine the primary write path.

They sit on top of either page mutation or log structuring.

The write path still defines the system’s core behavior.

---

## 2. The Secondary “This Or That” Choices

After choosing write physics, databases diverge through composable decisions.

These matter operationally, but they are layered. Talking of a few choices:

---

### Cache Ownership

**OS page cache model**

- PostgreSQL
- Apache Kafka

Trust the kernel for caching and readahead.

Simpler. Less internal complexity. But less deterministic control.

---

**Custom buffer pool model**

- MySQL
- Oracle Database

Database controls eviction and hot pages.

More predictable memory behavior. But you own the memory policy.

This changes tuning philosophy dramatically.

---

### Consensus Layer (Distributed OLTP)

- CockroachDB - Raft
- TiDB - Raft
- Google Spanner - Paxos lineage

Consensus adds:

- Network round trips
- Replicated WAL
- Tail latency amplification

Storage stalls propagate cluster-wide.

Consensus is layered on top of write physics.

It does not replace it.

---

### Scaling Model

- Ring architecture - Cassandra
- Sharded clusters - MongoDB
- Globally coordinated SQL - CockroachDB

These decide:

- Partition mapping
- Cross-shard transaction complexity
- Metadata placement

But inside each shard, the same write decision holds.

---

### Concurrency Model

- Thread-per-connection
- Worker pools
- Event loops
- Shard-per-core coroutine designs

This affects CPU scheduling and context switching.

It does not change how data is rewritten on disk.

---

## 3. Cloud Cost - Where Write Physics Turns Into Money

Cloud providers bill across dimensions:

- Storage (GB-month)
- Provisioned IOPS
- Throughput
- Replication bandwidth

Your write model determines which dimension dominates.

---

### B-Tree Cost Profile

Under sustained write load:

- Random IOPS remain high
- Checkpoint bursts create spikes
- SSD internal GC adds hidden overhead
- Need headroom for worst-case flush

Teams overprovision IOPS to stabilize p99.

You are not buying storage.

You are buying immunity against flush storms.

---

### LSM Cost Profile

Under sustained write load:

- Sequential writes reduce random IOPS
- Compaction consumes bandwidth
- Temporary disk overhead grows
- Read amplification increases during merge waves

Cost shifts to:

- Disk capacity
- Sustained throughput

An LSM engine may be attractive when sequential throughput is cheaper than random IOPS for the target workload, but compare compaction bandwidth, read latency, storage capacity and operational overhead as well.

If storage cost and read latency dominate, B-Tree may be leaner.

This is not taste.

It is billing math.

---

## 4. The Lean OLTP Stack

Once you internalize this, something becomes obvious.

Many products can simplify their OLTP estate by avoiding multiple engines with overlapping transactional roles. The right count depends on workload boundaries, isolation, operational capability and product requirements.

A lean setup often suffices:

- One strong B-Tree system
- One LSM-based system for sustained write-heavy paths
- One inverted index for search
- One cache

That is a deliberately lean starting point for many workloads, not a universal OLTP architecture. A real system may need separate engines for isolation, search, analytics, global distribution or specialised access patterns.

Adding more systems with identical write physics multiplies:

- Operational surface area
- Tuning dimensions
- Failure modes
- Cognitive load

Without increasing fundamental capability.

---

## 5. A Practical OLTP Decision Framework

Before adopting another database, ask:

1. Is our workload write-heavy or read-heavy?
2. Are writes bursty or sustained?
3. Do we suffer more from IOPS limits or storage cost?
4. Are range scans dominant or key lookups?
5. Do we want to manage vacuum cycles or compaction cycles?

If the answer maps to a write model you already run, you likely don’t need another database.

---

## The Core Truth

In the OLTP world, a database is not defined by its query language.

- **It is defined by how it rewrites data.**
- In-place mutation or Append-and-reconcile
- Everything else is composable variation.

*Once you see that, the database ecosystem stops looking abundant, it starts looking like permutations over two physical strategies.*

*And that clarity makes excessive database sprawl look less like innovation, and more like architectural insecurity.*
