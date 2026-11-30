---
title: SSDs - The Black Box We Stopped Questioning
description: What NAND flash actually does, why SSDs amplify writes, how endurance is rated, and where storage physics meets database design.
pubDate: '2026-02-25'
category: "Data & Storage Systems"
readingTime: 16 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/ssds-the-black-box-we-stopped-questioning.svg
sourceImages: []
---

# SSDs - The Black Box We Stopped Questioning

We have reached a strange point in engineering history.

- We carry terabytes in our pockets.
- Our laptops resume almost instantly.
- Our databases advertise millions of operations per second.

And storage? It has disappeared from architecture conversations. It is just "SSD-backed." Attach a volume. Format it. Ship it.

That convenience did not remove the physics. It moved the physics behind another layer of firmware.

With HDDs, the constraint was loud. You heard the seek. You waited for rotation. Random access had a visible cost.

With SSDs, the constraint is electrical and microscopic. There is no actuator arm to blame when latency rises. There is a flash translation layer, a pool of erased blocks, background garbage collection, write amplification and a finite endurance budget.

The constraint did not disappear. We stopped seeing it.

And when we stop seeing a constraint, we tend to design as if it does not exist.

---

## The HDD era - when physics was not optional

A hard disk drive was brutally honest.

A spinning platter, an actuator arm and a read/write head had to move to the location containing the data. A random read could involve:

- Seek time: commonly a few milliseconds, depending on the drive and seek distance.
- Rotational latency: at 7,200 RPM, one full rotation takes about 8.33 ms, so average rotational latency is about 4.17 ms.
- Transfer time: the time required to move the requested bytes once the head is in position.

A random access could therefore cost several milliseconds before the data had even been transferred.

A commodity HDD might deliver around a hundred or a few hundred random IOPS, depending on the device, request size, queue depth and access pattern. Sequential access was a different story.

We could feel the pain at commodity scale. Not Facebook or Google scale, but at Goibibo scale.

That reality shaped software:

- Append-only logs.
- Clustering related data.
- Preallocation.
- Careful index design.
- Log-structured write paths.

Storage was not an implementation detail. It was a design parameter.

Fragmentation made the cost tangible. When logically related records became physically scattered, one logical operation could trigger several seeks. The database had to care about where data landed, not merely whether an index existed.

Historically, MongoDB's document padding in the MMAPv1 era and PostgreSQL's HOT (Heap-Only Tuple) updates were different responses to the cost of relocating data. HOT can avoid new index entries when indexed columns are unchanged and the new tuple version fits on the same heap page. They are not interchangeable techniques, but they reflect the same engineering instinct: understand the storage substrate.

I miss the days when the hardware made the cost visible. At least the system was honest with us.

---

## SSDs - the physics changed, not disappeared

An SSD removed mechanical movement. It did not turn storage into infinitely fast, infinitely rewritable memory.

An SSD combines:

- NAND flash memory.
- A controller.
- Firmware.
- A Flash Translation Layer (FTL).
- Internal channels and parallel NAND dies.
- DRAM or other metadata-management mechanisms, depending on the design.

The host generally addresses logical block addresses (LBAs). It does not tell the drive which physical NAND page to use.

That separation is important. The controller decides where data is placed, how old versions are invalidated, when blocks are reclaimed and how wear is distributed.

Latency improved dramatically compared with HDDs. But avoid treating one number as the latency of "an SSD":

- HDD random access is commonly measured in milliseconds.
- SATA SSD access is commonly measured in hundreds of microseconds or less, depending on the operation and measurement boundary.
- NVMe devices can deliver much lower latency, often in tens of microseconds or below for suitable workloads and measurement points.

Those are broad orders of magnitude, not guarantees. Queue depth, device generation, firmware, request size, host stack, contention and whether the measurement includes the application all matter.

The new constraints are different:

- NAND must be erased before a programmed location can be reused.
- Erasure happens at a larger granularity than programming.
- NAND has finite program/erase endurance.
- The controller performs background work that the host does not see.
- Internal writes can exceed the bytes submitted by the host.

The physics shifted from moving metal to managing electrical state.

---

## NAND - the rule that changes everything

NAND stores information by placing charge in a cell and sensing the resulting electrical state.

The details vary by NAND technology. Some designs use floating-gate cells; others use charge-trap structures. The simplified mental model is that the cell's threshold voltage represents one of several states.

This is analog physics presented to software as digital storage.

Programming and erasing stress the cell. Over repeated program/erase cycles, the cell becomes harder to distinguish reliably. Error correction, read-retry and controller management help keep data usable, but they do not make endurance infinite.

### Pages and blocks - the asymmetry

NAND is organised into pages and erase blocks.

The important asymmetry is:

- Reads happen at page or sub-page granularity, depending on the device.
- Programming happens in pages, subject to device-specific programming rules.
- Erasing happens at block granularity.

A programmed page cannot simply be overwritten as if it were a magnetic disk sector. The containing erase block must first be erased, and that block contains many pages.

The exact page and block sizes vary by NAND generation and device. A one-megabyte erase block is a useful teaching example, not a universal property of SSDs.

This difference between the unit we want to update and the unit we must erase is the source of much of the complexity that follows.

![Diagram accompanying Pages and Blocks - The Asymmetry You Cannot Escape](/images/articles/ssds-the-black-box-we-stopped-questioning/image-003.webp)

### No simple in-place overwrite

Suppose the host updates a logical block.

The SSD typically does not overwrite the same physical NAND location. Instead, its controller can:

1. Program the new data into an available physical page.
2. Update the logical-to-physical mapping.
3. Mark the old physical page invalid.
4. Reclaim the block containing invalid pages later, after moving any still-valid pages elsewhere.

This is called out-of-place updating.

From the host's point of view, the LBA was overwritten. Inside the SSD, the physical write usually went somewhere else.

That distinction is the foundation of the Flash Translation Layer.

It is tempting to say that an SSD is simply an append-only device. That is a useful intuition for its internal update path, but it is not the complete model. The controller maintains a logical block interface, handles mapping, deals with power-loss and metadata requirements, and chooses when and how to reclaim physical space.

The host sees a block device. The controller manages a log-structured physical world underneath it.

---

## SLC, MLC, TLC and QLC - density is a trade-off

Why can a tiny device hold terabytes? One reason is that modern NAND stores more than one bit in a cell.

- SLC stores 1 bit per cell.
- MLC commonly means 2 bits per cell.
- TLC stores 3 bits per cell.
- QLC stores 4 bits per cell.

As more bits are stored in a cell, the controller has to distinguish more threshold-voltage states.

That generally means:

- Narrower voltage margins.
- More demanding sensing and error correction.
- Different read and program latency characteristics.
- Lower endurance per cell, all else being equal.

But do not turn that into a simplistic rule that every TLC device is slower than every MLC device, or that every QLC device is unsuitable for a particular workload. NAND generation, controller design, parallelism, firmware, caching, over-provisioning and workload all matter.

Density is not free. More bits per cell make the state space harder to manage. The controller and error-correction machinery do more work to preserve the reliability the host expects.

---

## The endurance vocabulary - TBW, DWPD and P/E cycles

Three terms are often mixed together.

**P/E cycles** describe how many program/erase cycles NAND can tolerate under a specified endurance model. This is a property of the flash and its qualification conditions, not a direct promise about how many terabytes an application can write.

**TBW (Terabytes Written)** is a drive-level endurance rating expressed as the amount of host data written over the rated life of the device. It is normally tied to a warranty and workload specification.

**DWPD (Drive Writes Per Day)** expresses the rated host-write budget relative to drive capacity over a stated warranty period.

The relationship is:

\[
DWPD = \frac{TBW}{Capacity_{TB} \times WarrantyYears \times 365}
\]

For example, a 1 TB SSD rated at 600 TBW over five years has a nominal rating of:

\[
\frac{600}{1 \times 5 \times 365} \approx 0.329\ DWPD
\]

That means an average of roughly 329 GB of host writes per day over the five-year rating period.

It does **not** mean the drive is guaranteed to fail after exactly 600 TB, nor that every workload consumes endurance at the same rate. TBW is a rated endurance measure under defined conditions, not a countdown timer.

The relationship between raw NAND endurance and host writes depends on write amplification, wear levelling, spare capacity and workload. A rough conceptual relationship is:

\[
HostWrites \approx \frac{RawNANDCapacity \times P/E\ cycles}{WriteAmplification}
\]

This is useful for understanding the variables. It is not a substitute for the drive's rated TBW or a vendor's qualification method.

### Consumer, USB and enterprise devices

It is tempting to assign fixed P/E cycle counts and NAND types to "laptop SSD", "USB pen drive" and "cloud SSD". That is not reliable.

A laptop SSD may use TLC or QLC. USB drives vary enormously in NAND, controller quality, spare area and sustained-write behaviour. Enterprise SSDs are sold with explicit workload and endurance ratings, and may include power-loss protection and other data-centre features.

Cloud block-storage services add another layer of abstraction. A cloud volume's media, controller, replication and caching implementation may not be disclosed. You should not infer that a particular service uses TLC, eMLC or QLC, or assume a particular hidden over-provisioning percentage, unless the provider documents it.

The useful comparison is not "consumer versus enterprise NAND" as a slogan. It is the actual service contract:

- What performance is guaranteed?
- What endurance information is published?
- What happens when the workload exceeds the rated envelope?
- Is performance consistent under sustained writes?
- What durability and availability guarantees are provided?

You are buying a service and its guarantees, not just a NAND cell.

---

## A simple write example

![Diagram accompanying A Simple Write Example](/images/articles/ssds-the-black-box-we-stopped-questioning/image-006.webp)

Let's use deliberately simplified geometry to understand the mechanism.

Assume:

- NAND page size: 4 KB.
- Erase block: 256 pages.
- Erase block size: 1 MB.

These are illustrative values, not a claim about a particular SSD.

**First write**

The controller programs an available page with 4 KB of data.

**Update the same logical 4 KB**

The controller writes the new version to another available physical page and updates its mapping. The old page becomes invalid.

**Reclaim the block**

At some point, the controller selects a block containing both valid and invalid pages. It must:

1. Copy the valid pages to another location.
2. Erase the entire block.
3. Return the erased block to the free pool.

The host asked to update 4 KB. The controller may have to relocate much more than 4 KB to make progress.

The amount of relocation depends on how many pages in the victim block are still valid, the garbage-collection policy, available spare capacity and the workload.

That is the asymmetry in action:

**Write a small amount. Reclaim a much larger unit.**

---

## Write amplification - the multiplication nobody budgets

Write amplification is a ratio, not a synonym for "bytes moved".

At the SSD level:

\[
SSD\ WAF = \frac{NAND\ bytes\ programmed}{Host\ bytes\ written}
\]

If the host writes 1 GB and the NAND programming attributable to those writes is 2 GB, the device-level write amplification is 2.

The ratio depends on workload and device state. Random versus sequential writes, request size, queue depth, free space, TRIM information, over-provisioning, data lifetime and garbage-collection policy can all affect it.

Consider the often-quoted 4 KB versus 2 MB example.

If 2 MB of NAND programming is genuinely attributable to a 4 KB host write over a correctly defined measurement interval, the ratio is:

\[
\frac{2\ MB}{4\ KB} = 512
\]

That is a valid piece of arithmetic. It is not a representative write-amplification factor for an ordinary SSD update. Nor can we infer that ratio merely because 2 MB of data was copied or relocated during a garbage-collection episode. We need to know how much NAND was programmed and how much host data was written over the same accounting boundary.

The distinction matters. If we want to reason about endurance, we need measured bytes written, not a dramatic but ambiguous description of internal movement.

---

## Wear levelling and the Flash Translation Layer

If the same physical blocks were repeatedly programmed and erased, they would wear out before the rest of the device.

Wear levelling distributes erase cycles across the available NAND. The controller tracks physical block usage and makes placement decisions to avoid concentrating wear in a small region.

The Flash Translation Layer is responsible for much of this work.

It typically handles:

- Mapping logical block addresses to physical flash locations.
- Tracking valid and invalid data.
- Selecting blocks for garbage collection.
- Managing wear levelling.
- Maintaining metadata and recovery information.
- Coordinating internal parallelism and background work.

Two SSDs with similar NAND can behave differently because their controllers, firmware, spare capacity and workload handling differ.

The NAND is important. The controller is not an incidental detail.

---

## Garbage collection - when background work becomes foreground latency

Garbage collection reclaims blocks that contain invalid pages.

A simplified cycle looks like this:

1. Select a block with enough invalid pages to make reclamation worthwhile.
2. Copy its remaining valid pages elsewhere.
3. Erase the block.
4. Return it to the free pool.

![Diagram accompanying Garbage Collection - The Latency Cliff](/images/articles/ssds-the-black-box-we-stopped-questioning/image-010.webp)

That work consumes internal bandwidth. Under sustained write pressure, garbage collection can compete with host writes for controller time, NAND channels and available free blocks.

This is one reason SSD performance can change under sustained workloads. A short benchmark on an empty drive may measure a different operating regime from a long-running random-write workload after the drive's cache and spare space have been exercised.

But garbage collection is not the only cause of latency variation. SLC caching, thermal throttling, controller contention, queue depth, firmware policy, background media management and host-side bottlenecks can also matter.

The practical lesson is to measure the device under the workload and fill state you expect in production. Do not extrapolate sustained behaviour from a short burst benchmark.

---

## Over-provisioning - free space is part of the design

An SSD needs spare physical capacity to manage invalid pages, garbage collection, wear levelling and retired blocks.

Some spare area is reserved by the manufacturer. Additional user-visible capacity may be left unused, and TRIM or deallocate commands can tell the SSD which logical blocks no longer contain useful data.

More available spare area can reduce the amount of valid data that must be moved during garbage collection and can improve write amplification. The benefit depends on workload and controller policy; it is not a fixed linear relationship.

This is why a nearly full SSD can behave differently from an otherwise identical drive with more free space.

But "95% full means the controller is starved" is too categorical. The impact depends on the drive's internal reserve, whether the host sends TRIM, the workload's write pattern and the controller's garbage-collection strategy.

The useful operational habit is simple:

- Monitor device utilisation and endurance indicators.
- Ensure the filesystem and device can communicate discarded blocks.
- Leave capacity headroom when the workload is write-heavy.
- Benchmark at realistic fill levels, not only on a fresh, empty drive.

Free space is not necessarily wasted capacity. It can be part of the performance and endurance budget.

---

## When storage physics leaks into database design

Now connect the device to the database.

A database does not usually issue commands to individual NAND pages. It writes logical blocks through a filesystem or block interface. The SSD controller then maps those logical blocks to physical flash.

That means a database's write pattern influences the device's work, but the relationship is indirect.

### B-trees and page-oriented engines

A B-tree stores data in pages. An update may dirty a data page, an index page, or both. The database may also write to a write-ahead log (WAL), create MVCC versions, perform checkpoints and later reclaim obsolete versions.

The database's logical page update is not a physical NAND overwrite. The SSD FTL handles the physical placement.

That does not make B-trees inherently wrong for SSDs. They remain useful for many workloads, including workloads with point lookups, range scans and predictable read paths.

The important question is what the complete write path costs:

- How many database pages are dirtied?
- How much WAL is generated?
- How much work is caused by index maintenance and page splits?
- How much background vacuuming or checkpointing occurs?
- How many bytes reach the block device?
- How many NAND bytes are ultimately programmed?

A B-tree can generate significant write traffic, but the exact amplification depends on the database, schema, indexes, workload and configuration.

### LSM trees and append-oriented engines

An LSM-tree takes a different approach.

Writes are first accumulated in memory, commonly in a memtable, and later flushed into immutable sorted files (SSTables). Background compaction merges those files and discards obsolete versions.

This can turn many small random updates into larger sequential writes. That pattern can be attractive for flash.

But LSM trees do not eliminate write amplification. They move much of it into compaction.

They can introduce:

- Compaction write amplification.
- Read amplification.
- Space amplification.
- Write stalls when compaction cannot keep up.
- Latency variation during background work.

An LSM engine is not automatically faster or more durable than a B-tree engine. It is a different set of trade-offs.

**The right question is not B-tree versus LSM as ideology. It is which write path fits the workload, latency objective, storage device and operational budget.**

### The Facebook/MyRocks example

Facebook's MyRocks work is a useful production example.

Facebook wanted to keep using MySQL while benefiting from RocksDB's storage efficiency. Its engineering write-up describes InnoDB's space and write-amplification inefficiencies for its flash-backed workloads, and explains why it integrated RocksDB as a MySQL storage engine.

The comparison was not simply "B-trees are bad, LSM is good". The reported results depended on Facebook's data, workload, compression, configuration and measurement setup.

The broader lesson is more useful:

A storage engine's internal write pattern can materially affect both the amount of data written and the amount of work the SSD performs.

That is why the database write path and the device write path should be measured together.

---

## The multiplication across layers

We often talk about application writes, database writes and NAND writes as if they were the same number.

They are not.

Define three measurement boundaries over the same workload and time window:

- **Application logical bytes:** the data the application intends to persist.
- **Block-device host bytes:** the bytes submitted to the SSD by the operating system/database stack.
- **NAND programmed bytes:** the bytes the SSD actually programs into flash.

Then:

\[
Database\ WA = \frac{BlockDeviceHostBytes}{ApplicationLogicalBytes}
\]

\[
SSD\ WA = \frac{NANDProgrammedBytes}{BlockDeviceHostBytes}
\]

And, when the boundaries and measurement windows line up:

\[
Total\ WA = Database\ WA \times SSD\ WA
\]

This is the useful multiplication. It is only meaningful if the counters describe compatible data and time windows. Replication, WAL, filesystem metadata, compression, caching and background maintenance must be accounted for consistently.

### A worked example

Suppose an application produces 100 MB/s of logical writes.

Over one day:

\[
100\ MB/s \times 86,400s = 8.64\ TB/day
\]

Now suppose the database sends 4 times that amount to the block device:

\[
8.64 \times 4 = 34.56\ TB/day
\]

And suppose the SSD's measured write amplification over the same workload is 2:

\[
34.56 \times 2 = 69.12\ TB/day
\]

Under those assumptions, the device programs about 8 times as many NAND bytes as the application logically wrote.

This is an illustration, not a benchmark. The factors are not constants. A different schema, index set, compaction policy, fill level or write pattern can change them substantially.

The point is to measure each boundary instead of guessing.

---

## Endurance arithmetic - why the 43-day calculation is wrong

It is tempting to take a 1 TB drive, multiply it by 3,000 P/E cycles and conclude that it can absorb 3,000 TB of NAND writes.

That shortcut hides several assumptions:

- The raw NAND capacity equals the user-visible capacity.
- Every block has the same endurance.
- Wear levelling is perfect.
- The device's write amplification is known.
- Retention, error-rate and other qualification requirements do not constrain the rating.
- There is no spare area or retired-block complexity to account for.

Even if the arithmetic is useful as a rough physical intuition, it is not a drive-life prediction.

The 69.12 TB/day in the preceding example is a hypothetical NAND-write rate. Dividing a hypothetical 3,000 TB budget by that number to predict 43 days gives a false sense of precision.

For operational planning, start with the SSD's rated TBW or DWPD and compare it with measured host writes under the vendor's stated workload assumptions. If device-level NAND-write counters are exposed, use them to understand the actual write-amplification behaviour.

Do not derive a product's life expectancy from a generic TLC cycle count.

---

## What to measure in production

If storage is part of your latency or cost problem, measure the boundaries separately.

**At the application and database layer:**

- Logical bytes written per second.
- WAL bytes generated.
- Database page writes and checkpoint activity.
- Compaction bytes and pending compaction work for LSM engines.
- Vacuum or reclamation activity where applicable.
- Write latency percentiles, not just averages.

**At the block-device layer:**

- Host bytes written.
- Queue depth and utilisation.
- I/O latency distribution.
- Discard/TRIM behaviour.
- Device temperature and throttling indicators.

**At the SSD layer, where the device exposes them:**

- Data units written or host writes.
- NAND writes or vendor-specific write-amplification counters.
- Percentage used / endurance indicators.
- Media and data-integrity errors.
- Available spare and critical warnings.

Not every cloud volume exposes physical NAND counters. In that case, use the metrics the provider makes available and avoid pretending that host bytes are NAND bytes.

The objective is not to collect every counter. It is to know which layer is creating the extra work.

---

## The architectural shift

In the HDD era, we spent a lot of time optimising for seeks.

With SSDs, random access became dramatically cheaper, but write amplification, garbage collection, endurance and controller behaviour remained important.

That changes the questions we should ask:

- Are we writing more data than the application actually needs to persist?
- Are indexes and MVCC versions creating avoidable churn?
- Is compaction keeping up with the workload?
- Are we benchmarking after the device has reached steady state?
- Are we measuring host writes or actual NAND writes?
- Are we leaving enough free capacity for the expected workload?

There is no universal answer that says "batch everything", "use LSM", or "keep the SSD below 70%". The correct choice depends on the workload and the device.

But there is one universal mistake: treating the SSD as an infinitely fast, infinitely rewritable black box.

---

## The uncomfortable conclusion

SSDs feel infinite because latency is low.

They are not infinite. NAND has finite endurance. The controller has finite bandwidth. Garbage collection competes for resources. The database can amplify writes before the device amplifies them again.

The constraint did not disappear.

It moved:

- From mechanical movement to electrical state.
- From visible seeks to hidden relocation.
- From a single write path to amplification across layers.
- From obvious latency to background work that surfaces under sustained load.

If you ignore the path from application bytes to database bytes to NAND bytes, you are not really measuring the cost of a write.

You are measuring only the part the abstraction allows you to see.

> The black box was never magic. We just stopped questioning it.

---

## Further reading

- [SNIA - What is an SSD?](https://www.snia.org/education/what-is-ssd)
- [SNIA - Endurance of NVMe, SAS and SATA SSDs](https://www.snia.org/sites/default/files/SSSI/NVMe_SAS_SATA_Endurance_White_Paper.pdf)
- [Meta Engineering - MyRocks: A space- and write-optimized MySQL database](https://engineering.fb.com/2016/08/31/core-infra/myrocks-a-space-and-write-optimized-mysql-database/)
- [IBM Research - Write amplification analysis in flash-based solid state drives](https://research.ibm.com/publications/write-amplification-analysis-in-flash-based-solid-state-drives)
- [Emmanuel Goossaert - Coding for SSDs](https://codecapsule.com/2014/02/12/coding-for-ssds-part-1-introduction-and-table-of-contents/)
