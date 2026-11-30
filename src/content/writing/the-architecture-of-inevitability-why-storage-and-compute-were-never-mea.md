---
title: 'The Architecture of Inevitability: Why Storage and Compute Were Never Meant
  to Live Together'
description: How changing hardware economics made storage-compute separation practical, from Hadoop data locality to object storage, disaggregated databases and ephemeral compute.
pubDate: '2026-03-09'
category: "Data & Storage Systems"
readingTime: 8 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/the-architecture-of-inevitability-why-storage-and-compute-were-never-mea.svg
sourceImages: []
---


# The Architecture of Inevitability: Why Storage and Compute Were Never Meant to Live Together

There is a pattern in systems design where a constraint gets mistaken for a feature.

- Engineers work around it long enough that the workaround becomes a paradigm.
- The paradigm attracts tooling.
- The tooling attracts investment.
- *Eventually, the constraint gets buried under enough abstraction layers that nobody remembers why the system was built that way in the first place.*

***Collocated storage and compute is one such paradigm.***

For decades we built systems where the machine that **stored data** was also the machine that **processed it**.

- The database server, the Hadoop worker, the message broker.
- Storage and compute arrived as a bundle.

That coupling survived long enough that it began to feel natural.

*It never really was.*

And the moment the physical constraints around storage and networks began to change, the illusion started to collapse.

---

### Systems Follow Hardware Economics

Many architectural ideas in software are really reflections of hardware economics.

- When disk space was scarce and expensive, data models optimized for minimal redundancy.
- When networks were slow, systems optimized for locality.
- When machines were unreliable, systems optimized for replication.

What often looks like an architectural philosophy is simply an adaptation to the cost model of the underlying hardware.

Early relational databases emerged in an environment where storage was both expensive and limited.

- Disk capacity was measured in megabytes, not terabytes.
- Redundant data was not merely inefficient, it was economically costly.
- Normalization became the dominant design principle partly for correctness reasons and partly because it minimized duplication.
- If multiple tables contained the same information, updates could become inconsistent.
- But avoiding redundancy also meant conserving precious disk space.

The relational model therefore encouraged structures that stored each piece of information exactly once and reconstructed relationships through joins.

***This was a perfectly rational response to the economics of the time.***

As **storage costs dropped and capacity increased dramatically**, the **pressure to minimize redundancy weakened**. Denormalized structures, columnar storage formats, and materialized views became acceptable trade-offs when they improved query performance.

The same pattern appears repeatedly across system design.

> Architectures often evolve when the underlying economics shift.

---

### The Hadoop Premise Was an Apology

That dynamic was visible again when large-scale data processing emerged.

**Apache Hadoop** was not born from a philosophical insight about distributed computing.

- It was an engineering response to the infrastructure constraints of its era.
- Networks were slow.
- Commodity disks were unreliable.
- Shared storage at large scale was prohibitively expensive.

The solution was to distribute data across machines and process it locally.

This is why **HDFS** existed.

- It aggregated the local disks of many servers into a distributed storage system.
- MapReduce then executed computation on the machines that already held the required blocks.
- The scheduler attempted to run jobs on nodes that physically contained the data.

This idea became famous as **data locality**.

*Move the computation to the data, because moving the data to the computation is too expensive.*

- It was not a universal principle of distributed systems.
- It was an apology for the network and for the absence of cheap shared storage.

> And in the mid 2000s, it was exactly the right apology.

---

### The Assumptions Expired

*What changed was not the architecture first, it was the environment around it.*

- Datacenter networks improved dramatically.
- Bandwidth increased from gigabits to tens of gigabits.
- Some modern datacenter fabrics achieve very low network latency, but the latency of a remote storage operation includes transport, queueing, protocol, service and media costs. It is not universally a microsecond operation.
- Remote reads became practical for many workloads, although locality, bandwidth, tail latency, egress cost and contention still matter.

At the same time another shift occurred that mattered just as much.

- Large scale object stores such as **Amazon S3** and **Google Cloud Storage** made it possible to treat storage as a durable shared service rather than something attached to a specific machine.

*Object stores can expose high aggregate throughput to many clients, subject to request rates, partitioning, object sizes, client concurrency, network capacity and service-side scaling limits.*

- For many workloads, durable storage no longer had to be attached to the compute nodes themselves. Local storage can still be valuable for caching, scratch space, low-latency access and data-local processing.

Another quiet change reinforced this shift.

- Mechanical disks were gradually replaced by solid state drives (SSDs).
- Traditional hard drives were constrained by seek latency.
- Random access was expensive, and system design had to carefully manage disk layout to avoid excessive seeks.
- SSDs changed that balance.
- Random access latency dropped dramatically and storage systems became far more parallel.
- When combined with fast networks, the difference between local and remote reads began to shrink.

*None of these changes alone would have transformed distributed systems.*

- But together they altered the economics of data movement.

> Fast networks, cheap shared storage, and fast random access devices changed the assumptions that earlier architectures had optimized around.

---

### The Real Question

Once those assumptions changed, a different question emerged.

The old question had been:

- How do we process large datasets without drowning in network overhead?

The new question is simpler.

- Why are we coupling two fundamentally different resource dimensions at all?

***Compute scales with demand.*** You need more CPU for a query or a workload spike, and then the demand disappears.

***Storage scales with accumulation.*** Data grows over time and persists long after the computation that produced it has finished.

*These resources have completely different lifecycles.*

- Compute is elastic and short lived.
- Storage is durable and long lived.
- Binding them together was never elegant.
- It was simply the cheapest architecture available when networks were slow and shared storage was scarce.

*Once those constraints relaxed, the compromise stopped making sense.*

---

### The Separation That Followed

Modern systems increasingly treat storage and compute as independent layers.

- Storage becomes the durable substrate.
- Compute becomes an execution layer that reads from that substrate, processes data, and disappears.

One of the clearest large-scale examples of this model is **Google BigQuery**.

- Its execution engine, based on **Dremel**, reads from storage systems like **Google Colossus** while compute capacity is provisioned dynamically for each query.
- Thousands of workers may process petabytes of data for a single query and then disappear.
- The storage persists.
- The compute does not.

*This is not merely a cloud convenience. It is a cleaner abstraction.*

> Storage represents accumulated state. Compute represents a temporary question about that state.

---

### What New Systems Are Actually Doing

Across modern infrastructure the same architectural pattern appears repeatedly.

*Systems remove the assumption that the process executing computation must also own the data.*

**Amazon Aurora** separates database compute nodes from its distributed storage layer.

- Aurora separates database compute instances from a distributed, multi-AZ storage layer. The compute layer sends redo records to the storage service, which participates in durability, replication and page reconstruction; describing the compute as entirely stateless would be too strong.

**TiDB** decouples SQL execution from durable storage handled by **TiKV**.

- TiDB separates the SQL layer from the TiKV distributed key-value storage layer. Analytical workloads may use separate engines or columnar replicas (for example, TiFlash); isolation from transactional workloads depends on deployment and resource controls.

Messaging platforms show the same shift. **Apache Pulsar**:

- separates Pulsar brokers from the BookKeeper storage layer, allowing broker and storage capacity to be scaled separately. They remain coupled through network, metadata, bookie health and service-level bottlenecks.

*The pattern is consistent.*

> Storage becomes a shared platform, and compute becomes a replaceable client of that platform.

---

### The Architectural Principle

There is a deeper principle behind this transition.

- Every architecture is a bet about what should remain stable and what should change.
- The stable component should be the data layer. It represents accumulated state, the record of what has happened.
- The dynamic component should be the compute layer. It represents the current workload, the question being asked, the computation being executed.

*When storage and compute are tightly coupled, both layers inherit each other's constraints.*

- Capacity planning becomes tangled because adding disk also means adding CPU.
- Failures become expensive because losing a machine means losing both compute capacity and data.
- Scaling becomes operationally painful because expanding one resource requires migrating another.
- Separating the layers allows each to evolve independently.
- Storage focuses on durability and efficient retrieval.
- Compute focuses on elasticity and execution.
- The network made this separation practical.

*The economics made it inevitable.*

---

### Implications for Application Architecture

The interesting question is whether application architectures reflect this principle.

Many systems still do not.

- Modern applications often distribute business logic across microservices while leaving storage tightly coupled to individual services underneath.
- The application tier becomes distributed, but the underlying I/O assumptions remain monolithic.

***This mismatch creates several structural problems.***

- Traffic spikes can be absorbed by scaling application servers, but databases cannot always scale compute capacity at the same rate because storage and execution remain coupled.
- Transactional workloads and analytical workloads compete for the same storage engine even though their access patterns differ dramatically.
- Operational complexity increases because stateful services are harder to deploy, migrate, and scale than stateless compute.
- Workarounds appear in the form of caches, replicas, asynchronous pipelines, and secondary analytics systems.

> But these workarounds often compensate for a deeper architectural coupling.

---

### Designing With Decoupling in Mind

If compute and storage separation is the direction infrastructure is moving, application architectures should acknowledge that explicitly.

- Storage can be treated as its own plane with explicit guarantees around durability, consistency, availability and retrieval.
- Where the workload permits, compute should be replaceable and often ephemeral. Application nodes should be able to start, process requests and disappear without carrying irreplaceable state; caches, local scratch and stateful workers may still be useful when their lifecycle is explicit.
- This does not inherently require abandoning strong consistency. Systems such as Aurora and TiDB/TiKV demonstrate that compute-storage separation can coexist with transactional guarantees, although the guarantees are defined by each system's replication, commit and failure protocols.

The goal:

- is not weaker correctness.
- but clearer boundaries.

> Once those boundaries exist, each layer can scale, fail, and evolve independently.

---

### The Direction of Systems

The trajectory across the industry is becoming clear.

- Storage systems are evolving into durable platforms that multiple compute engines can access simultaneously.
- Table formats such as **Apache Iceberg** allow different execution engines to read the same underlying storage.
- Systems like **Snowflake** and **Databricks** push this separation even further.
- Serverless computing extends the same idea to application infrastructure.
- Functions appear, execute, and disappear while persistent state lives elsewhere.
- Across databases, analytics platforms, and application frameworks the pattern repeats.

> Compute becomes temporary. Storage becomes the anchor.

---

### The Lesson

*Architectures age badly when they embed assumptions about constraints that no longer exist.*

- Hadoop solved a real problem in an era when networks were slow and shared storage was scarce.

But the lesson it leaves behind is not that we should build a better Hadoop.

The lesson is simpler.

- When the physical economics of infrastructure change, the abstractions built on top of them must change as well.
- Storage and compute lived together because the network once forced them to.

Now that it no longer does, systems are rediscovering something that was always conceptually cleaner.

> ***Data should persist. Compute should come and go.*** And the interface between the two is where good architecture lives.
