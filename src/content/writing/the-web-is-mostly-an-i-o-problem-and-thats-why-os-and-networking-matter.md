---
title: The Web Is (Mostly) an I/O Problem - And That's Why OS & Networking Matter
  More Than You Think
description: Why web systems spend much of their time moving and waiting on data, and how OS, storage, memory and networking shape performance.
pubDate: '2026-02-16'
category: "Systems & Performance"
readingTime: 9 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/the-web-is-mostly-an-i-o-problem-and-thats-why-os-and-networking-matter.svg
sourceImages: []
---


# The Web Is (Mostly) an I/O Problem - And That's Why OS & Networking Matter More Than You Think

We like to think we build computational systems, but:

- We aren't.
- We build systems that move data across slow boundaries.
- That distinction is not semantic. It is foundational.

Most of us were trained to think in terms of computation:

- Algorithms
- Data structures
- CPU complexity
- Big-O notation
- Parallelism
- Throughput scaling via cores

And all of that matters - in the right context.

> But most web systems are not CPU-bound mathematical engines. They are orchestration engines. They coordinate state across disks, machines, racks, regions, and clients. And that coordination is dominated by I/O.

Yet we continue to talk about performance as if CPU cycles are the scarce resource. ***They usually are not, waiting is.***

**Waiting on disk. Waiting on memory fetch. Waiting on network. Waiting on locks. Waiting on the scheduler. Waiting on retransmissions.**

**The CPU, in many production systems, is not busy computing. It is stalled, it is context-switching, it is idling between interrupts.**

And still, when something slows down, we instinctively reach for:

- More cores
- Bigger instances
- A new framework
- A rewrite

Very rarely do we say:

- What is our page cache hit rate?
- What does our disk queue depth look like?
- Are we saturating NVMe submission queues?
- What is our TCP retransmit percentage?
- What is the load average relative to CPU utilization?

***We are comfortable talking about abstractions. We are less comfortable talking about physics. That is the uncomfortable part.***

Because once you accept that the web is primarily an I/O problem, you must also accept that:

- The Operating System is not an implementation detail.
- Networking is not "infra’s problem".
- Disk behavior is not something the database magically handles for you.
- CPU utilization graphs tell half the story at best.

You also have to accept that many architecture debates are secondary compared to boundary crossings.

- Monolith vs microservices? **Interesting**.
- How many network hops per request? **More important**.
- Language choice? **Interesting**.
- How many times do you cross from memory to disk? **More important**.

***We celebrate distributed elegance while multiplying I/O. We add services and call it scalability. We add layers and call it abstraction.***

- But every layer adds coordination.
- Every coordination step adds waiting.
- Every wait lives in the lower half of the latency table - microseconds and milliseconds, not nanoseconds.
- That is where web performance is decided.

The web is not primarily about computing results. It is about fetching, persisting, transmitting, synchronizing, and replicating state.

It is about electrons moving across wires. It is about pages being faulted into memory. It is about interrupts waking sleeping threads. It is about congestion windows expanding and collapsing.

> It is physics disguised as software.

***And until we internalize that, we will keep optimizing the visible layers while the invisible ones quietly define our limits.***

## 1. Dissecting a Typical Web Call

Let us remove abstraction for a moment.

Take a “simple” request:

```text
Client → Load Balancer → App → Cache → DB → Message Bus → Downstream Service → Response
```



We describe this in architecture diagrams with clean arrows. Now let us translate that into physics.

Client to LB:

- DNS resolution
- TCP handshake
- TLS negotiation
- SYN, ACK packets
- Kernel socket allocation
- NIC interrupt handling

LB to App:

- Another network hop
- Another socket
- Thread scheduling in kernel
- Buffer copies from kernel space to user space

App to Cache:

- Network round trip
- Context switch
- Possible lock contention
- Memory lookup

App to DB:

- Query parsing
- Index traversal
- Buffer pool lookup
- Page cache lookup
- Disk read if page not present
- Interrupt
- Scheduler wake-up

DB to disk:

- I/O queue
- Controller scheduling
- NAND read
- Completion interrupt

App to message bus:

- Append to log
- fsync (if required)
- Replication over network

Then reverse all of it.

***Where exactly did the CPU do heavy computation? Almost nowhere.***

- It orchestrated.
- It waited.
- It moved bytes.
- It context-switched.

Web systems are coordination engines across slow boundaries.

> *My Philosophy:* If CPU is a bottleneck in your OLTP path, then the architecture is fundamentally flawed.

---

## 2. The Latency Hierarchy - The Physics Table

Let us ground this discussion in orders of magnitude.

```text
| ---------------- | -------------- |
| Layer            | Approx Latency |
| ---------------- | -------------- |
| L1 Cache         | ~1 ns          |
| L2 Cache         | ~4 ns          |
| L3 Cache         | ~10 ns         |
| RAM              | ~100 ns        |
| NVMe SSD         | ~100 µs        |
| Intra-DC Network | ~300–800 µs    |
| Cross-AZ         | ~1–3 ms        |
| Cross-Region     | ~30–100 ms     |
| ---------------- | -------------- |
```



| Layer | Illustrative latency |
|---|---:|
| L1 cache | ~1 ns |
| L2 cache | a few ns |
| L3 cache | ~10-20 ns |
| DRAM | tens to ~100 ns |
| NVMe SSD | tens to hundreds of µs |
| Intra-datacenter network | tens to hundreds of µs, depending on path |
| Cross-AZ | often around 1-3 ms, region/provider dependent |
| Cross-region | tens of ms, geography dependent |

These are broad orders of magnitude, not service-level guarantees. Actual values depend on CPU generation, memory topology, storage device, queue depth, network path and measurement boundary.

Notice the jump from nanoseconds to microseconds to milliseconds. Crossing from CPU caches to DRAM, storage or a network can add orders of magnitude of latency, but the actual ratio depends on hardware, access pattern, queueing and whether the data is already cached.

> CPU is fast. Memory is slower. Disk is much slower. Network is slower still.

Web systems live mostly in the bottom half of that table. That is why they are I/O systems.

---

### Disk I/O - The Storage Reality

Even with NVMe SSDs, storage is not free. When a database needs a page:

1. Buffer pool miss
2. Page cache miss
3. I/O issued
4. I/O queued
5. Device controller schedules
6. Data fetched
7. Interrupt fired
8. Scheduler wakes thread

***You experience this as “12ms query”. But it is a chain of physical events. Sequential access patterns behave very differently from random ones.***

That is why:

- Append-only logs scale
- LSM trees behave differently from B-Trees
- Write amplification exists
- Compaction spikes happen

> Storage is governed by physical constraints. Abstractions do not erase that.

---

### Memory I/O - The Invisible Layer

We often think if it is “in memory”, it is free, but it is not. Memory access has hierarchy:

- Cache lines
- NUMA nodes
- Memory controllers

***A DRAM access can be on the order of tens to a little over a hundred nanoseconds on many systems; NUMA locality, queueing and access pattern change the cost substantially. Millions of cache misses accumulate into milliseconds.***

- Deep object graphs.
- Pointer chasing.
- False sharing.
- Fragmented heaps.

> These are memory I/O phenomena. CPU stalls waiting for memory fetch are still I/O stalls.

---

### CPU Orchestration - The OS: Where Performance Is Won or Lost

The OS is the conductor of this orchestra. It decides:

- Which thread runs
- Which disk request is reordered
- Which page is evicted
- Which interrupt is handled first
- Which socket buffer fills

> We often look at CPU utilization and feel reassured. But CPU utilization without load average is half the truth.

You can have:

- 40 percent CPU
- High load average
- SLA violations

***Why?***

**Because threads are waiting. Blocked on disk. Blocked on network. Queued behind locks. Sleeping for interrupts.**

Linux load average counts runnable tasks and tasks in uninterruptible sleep (often, but not exclusively, waiting on I/O). It is not the same as the CPU iowait percentage.

***We gloss over this story. That is silly. And I say that humbly because I have seen teams do it.***

I have seen months spent rewriting service layers, changing frameworks, tuning thread pools, when the real issue was:

- Page cache thrashing
- Disk queue saturation
- I/O scheduler misalignment

The OS was the bottleneck. But we were debugging the controller layer.

---

## 3. Why OS Knowledge Is Not Optional

The OS is not an implementation detail, it is your runtime environment.

Page cache behavior alone can:

- Make a system appear fast when warm
- Collapse latency when working set exceeds RAM

I/O scheduling can:

- Make sequential workloads shine
- Punish random workloads brutally

Thread scheduling can:

- Increase context switches
- Destroy cache locality
- Amplify tail latency

> Ignoring the OS is like designing a building without understanding soil strength. You might get away with it. Until you do not.

---

## 4. Networking - The Distributed Tax

Every network hop costs:

- TCP handshake (if new connection)
- TLS negotiation
- Congestion window ramp-up
- Packet transmission
- ACK cycles
- Retransmissions under packet loss

Inside a data center, you still pay:

- Switch buffer queuing
- NIC interrupt handling
- Kernel network stack traversal

Each hop adds:

- Latency
- Variance
- Tail amplification

I have seen production incidents where:

- Minor packet loss in a rack
- Misconfigured MTU
- Congestion on one link

led to cascading timeouts across services.

***Customers felt "the site is slow". We saw "CPU is fine". The issue was network retransmissions.***

> We rarely instrument network deeply enough. We assume it is reliable and cheap, and it is neither under load.

Attaching a diagram that i got from ( <https://blog.cloudflare.com/a-question-of-timing/> ), which summarises typical interaction on the web that the clients do

![Diagram accompanying 4. Networking - The Distributed Tax](/images/articles/the-web-is-mostly-an-i-o-problem-and-thats-why-os-and-networking-matter/image-006.webp)


---

## 5. Why Most Architecture Debates Miss The Point

We debate:

- Monolith vs microservices
- REST vs gRPC
- JVM vs Go
- Event-driven vs synchronous

These matter.

**But they are second-order concerns if you ignore I/O boundaries.**

If your architecture introduces:

- 7 network hops
- 3 disk touches
- 2 serialization layers

you multiplied I/O.

> Abstraction increases coordination. Coordination increases waiting. Waiting dominates performance.

---

## 6. What This Means For Engineers

If the web is primarily I/O-bound, then leverage lies in:

Understanding:

- Page cache mechanics
- Working set sizing
- Disk access patterns
- NUMA topology
- TCP congestion control
- Connection pooling
- Batching strategies

Optimizing:

- Sequential over random access
- Fewer network hops
- Smaller payload sizes
- Larger but fewer writes
- Locality of reference

> These changes can sometimes produce large gains, but the impact must be measured against the actual bottleneck. A 10x improvement is a possible case, not a general expectation.

---

## 7. A Hard Truth About Web Performance

Adding CPU cores will not fix latency when the dominant bottleneck is I/O, queueing or a serialized dependency. It can help when CPU capacity is genuinely limiting:

- CPU was not the first bottleneck
- Threads are blocked
- I/O dominates
- Tail latency compounds

You cannot parallelize waiting. At scale:

- p99 matters more than average
- Variance kills SLAs
- I/O variability drives variance

> Web performance is about minimizing and stabilizing I/O.

---

## 8. Architectures That Respect I/O

Systems that scale tend to:

- Use append-only logs
- Batch writes
- Co-locate services
- Cache aggressively but consciously
- Reduce cross-region chatter
- Avoid chatty protocols
- Design for locality

> Kafka respects disk by writing sequentially. Redis reshapes I/O by staying in memory. Well-designed systems minimize boundary crossings. That is not accidental. That is physics-aware design.

---

## 9. Why This Is Rarely Taught

We teach:

- Data structures
- Algorithms
- Distributed system theory
- Framework usage

We rarely teach:

- How page cache eviction works
- How disk queues behave
- What load average truly indicates
- How TCP retransmissions amplify tail latency
- How memory layout affects performance

> Because physics is messy. Frameworks are cleaner. But production rewards those who understand the messy parts.

---

## 10. The Mental Shift - Respect Physics

Instead of asking:

***"How should I structure my services?"***

Ask:

**"Where does this request wait?"**

Trace each boundary:

- CPU to memory
- Memory to disk
- Process to kernel
- Machine to network
- Service to service

> Each is a physics boundary, each multiplies latency, and Architecture is the art of minimizing slow boundary crossings.

---

## Closing Thoughts

The web feels abstract. In reality it is:

- Pages in memory
- Blocks on storage
- Packets in buffers
- Interrupts in kernels
- Threads in queues

***It is electrons, charge states, scheduling decisions.***

> If you ignore OS and networking, you are optimizing the visible surface while the invisible layers define your limits.

> The web is primarily an I/O problem. And once you truly internalize that, you stop building pretty systems. You start building fast, stable, physics-aware systems. That shift changes everything.