---
title: SSDs - The Black Box We Stopped Questioning
description: SSDs - The Black Box We Stopped…
pubDate: '2026-02-25'
category: The Physics of Computing
readingTime: 19 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/ssds-the-black-box-we-stopped-questioning.svg
sourceUrl: https://www.linkedin.com/pulse/ssds-black-box-we-stopped-questioning-neeraj-koul-wxd0c
sourceImages:
- https://media.licdn.com/mediaD5612AQH5kXH32nSrlA
- https://media.licdn.com/dms/image/v2/D5612AQH-S4QX1GqBuA/article-inline_image-shrink_1000_1488/B56ZyTikJVKAAU-/0/1772001838158?e=1796860800&v=beta&t=xSRQ4O866qRy-udgPIQWVMd1eFGxi1fx6FGnpZno_ic
- https://media.licdn.com/dms/image/v2/D5612AQFXWRStHksjVQ/article-inline_image-shrink_1500_2232/B56ZyTiz9pI0AU-/0/1772001903345?e=1796860800&v=beta&t=lmO-PniA36gpz5ogGXYQxq92akPiP3adMgL0jxOrOf0
- https://media.licdn.com/dms/image/v2/D5612AQEzEnnfgbXRlQ/article-inline_image-shrink_1000_1488/B56ZyVv4YwKgAY-/0/1772038883392?e=1796860800&v=beta&t=kJPntZNbVlAZRP5F6vn5JaS54lrkGM2z-dv0scenmQA
- https://media.licdn.com/dms/image/v2/D5612AQESdQqTTyHWvw/article-inline_image-shrink_1500_2232/B56ZyVxdIXIIAU-/0/1772039296517?e=1796860800&v=beta&t=MxeUbje4f81g0FEqpVlynzKM0G3pGxOdVHa3-zXa_6E
- https://media.licdn.com/dms/image/v2/D5612AQErI7vVnBZV2g/article-inline_image-shrink_1500_2232/B56ZyVy6BZI0AU-/0/1772039676604?e=1796860800&v=beta&t=LO_iA4qP-RECfx3YFK0xeOt7gP2xNZbPA5ScV-JO7ZA
---

![](https://media.licdn.com/mediaD5612AQH5kXH32nSrlA)

# [SSDs - The Black Box We Stopped Questioning](https://www.linkedin.com/pulse/ssds-black-box-we-stopped-questioning-neeraj-koul-wxd0c)

We have reached a strange point in engineering history.

- We carry terabytes in our pockets
- Our laptops resume instantly
- Our databases advertise millions of writes per second

And storage? Storage has disappeared from architecture conversations. It is just "SSD-backed." Attach volume. Format. Ship.

- That convenience did not simplify engineering. It removed friction.
- And friction is how engineers learn physics.

A generation now writes distributed systems without ever feeling storage as a constraint. Disk is "fast." That is the entire mental model.

- With HDDs, physics was loud. You heard the seek. You waited for rotation. You paid for randomness.
- With SSDs, physics is electrical, microscopic, and silent. But it did not vanish. It slipped below the abstraction line, which is worse.

Because now when latency spikes or endurance collapses, it feels like bad luck.

- It is not bad luck. It is arithmetic.
- SSDs did not remove limits. They changed their shape from mechanical delay to electrical endurance to controller firmware heuristics to write amplification math.
- The constraint did not disappear. We just stopped looking at it.

---

## The HDD Era - When Physics Was Not Optional

A hard disk drive was brutally honest.

- Spinning platter. Single actuator arm. One read/write head that had to physically move.

Every random read meant:

- **Seek:** 2–9 ms
- **Rotational latency:** 4–8 ms
- **Then transfer**

You could burn 10 ms because metal had to move. At ~100 random IOPS, a commodity disk was saturated.

*We could feel the pain at commodity scale. Not Facebook or Google, but at Goibibo Scale.*

- Random I/O was catastrophic. Sequential I/O was survival.
- That reality shaped software. We did not just "optimize." We adapted to physics.
- Append-only logs. Clustering. Preallocation. Log-structured designs.

Storage was not an implementation detail. It was the dominant design constraint.

- Schema design was storage-aware because ignorance was punished immediately.
- You did not need billion-user scale to hit disk walls. You just needed traffic, commodity traffic at that.

### Fragmentation Was Measurable Pain

On HDDs, the cost was not CPU. It was movement.

- When a row grew and no longer fit its page, it was relocated.
- Over time, logically related data became physically scattered.
- Fragmentation was not a theory. It was additional seeks.
- Each logical read turned into multiple physical movements. Latency multiplied.

Databases were forced to internalize disk behavior.

- **MongoDB** chose over-allocation inside documents. Waste bytes now to avoid relocation later. Burn space to save seeks. In a seek-bound world, that trade made sense.
- **PostgreSQL** went another way. MVCC meant UPDATE created a new tuple version. Beautiful for concurrency. Brutal for disk locality. To alleviate, it introduced HOT ( Heap-Only Tuples). If indexed columns are unchanged, PostgreSQL creates a new tuple version in the same page.

This was not premature optimization. It was understanding that software runs on physics.

HDDs forced engineers to confront that early.

---

### Oh God, do I miss HDD days badly…

Designing schemas against HDDs was fun.

You had to:

- Think about clustering
- Think about index locality
- Think about write path
- Think about append vs update

Storage was not invisible. It was a design parameter.

---

## SSDs - The Physics Changed, Not Disappeared

SSDs removed mechanical motion. They introduced:

- **NAND flash memory**
- **Voltage state encoding**
- **Embedded controller firmware**
- **Parallel internal channels**
- **Flash Translation Layer (FTL)**

An SSD:

- Has no moving parts
- Is electrically addressed

Latency dropped from:

- ~10 ms (HDD random seek) to
- ~100 microseconds (SATA SSD) to
- ~10–20 microseconds (NVMe)

*That is a* ***three orders of magnitude*** *improvement.*

- That is why macOS suddenly felt instant
- Boot time became irrelevant
- And application expectations changed.

But new constraints emerged:

- No in-place overwrite
- Limited program/erase cycles
- Garbage collection overhead
- Write amplification

The physics shifted from metal to electrons.

---

> If you want one serious, non-marketing deep dive on SSDs, read Emmanuel Goossaert’s [**Coding for SSDs**](https://codecapsule.com/2014/02/12/coding-for-ssds-part-1-introduction-and-table-of-contents/). It treats storage as physics, not as branding.

> **Note:** This is too vast a topic to be covered in a single article. What follows is an attempt to distill the essential physics needed to understand modern storage, stripping away the marketing to reveal the arithmetic underneath.

---

### Why We Must Re-Learn Storage - Even Now

It is tempting to think this no longer matters. Latency is in microseconds. IOPS are in the millions. Cloud providers abstract the hardware.

So why care?

- **Because performance is no longer bounded by mechanical motion.** It is bounded by multiplication.
- **When systems slow under sustained write load, it feels random.** It is not random. It is layered write amplification surfacing.
- **When SSDs fail earlier than expected, it feels like bad luck.** It is not bad luck. It is endurance arithmetic catching up.

Modern operating systems and cloud platforms are excellent at hiding complexity. You attach a volume. It works.

- But abstraction does not remove physics.
- It just delays when you meet it.
- And when you meet it, it is usually in production.

---

### Why Database Physics Still Matters

There is a dangerous assumption that SSDs made database internals less important. They did not. They changed which mistakes hurt you.

- In the HDD era, poor schema design hurt because of seeks.
- In the SSD era, poor write patterns hurt because of amplification.

**Traditional B-Tree engines** were designed for disks that allowed in-place updates. On SSDs, that "rewrite" becomes:

- Append elsewhere
- Invalidate old
- Later relocate during garbage collection
- Eventually erase entire block

Database-level churn multiplies SSD-level churn.

- If your engine produces 4× write amplification, and the SSD produces 2× internally, you are at 8× physical writes.
- The NAND does not care that your logical write was small. It only sees total movement.

This is why engines aligned with log-structured design, like RocksDB, became attractive under heavy write workloads. Not because they are fashionable. Because they cooperate with flash asymmetry.

- But even LSM trees are not magic. They trade random update churn for compaction churn.
- There is no free architecture. There is only alignment or misalignment with substrate constraints.
- If you ignore database physics because "SSDs are fast," you are reasoning at the wrong layer.

---

## Opening the Device

### NAND - The Rule That Changes Everything

At the heart of an SSD is NAND flash.

- A NAND cell is a floating-gate transistor. It stores charge.
- The amount of trapped charge shifts the voltage threshold.
- The voltage threshold determines the bit value.
- This is analog physics disguised as digital logic.

Data is not stored as a 0 or 1 in some abstract register. It is stored as electrical potential inside an oxide layer.

- Every time we program or erase a cell, we stress that insulation slightly.
- Electrons tunnel through oxide. Oxide degrades. Margins shrink.
- The device is mortal.

---

### Pages and Blocks - The Asymmetry You Cannot Escape

Cells are grouped into pages. Pages into blocks. This hierarchy encodes a fundamental asymmetry:

- **You read at page granularity**
- **You write at page granularity, but only if empty**
- **You erase at block granularity**

You cannot erase a page. You must erase an entire block. A block may be megabytes in size.

- So even if you want to change 4KB, the device's erase primitive operates at megabytes.
- That mismatch is the root of everything that follows.
- Garbage collection. Write amplification. Latency cliffs. Endurance math.
- This is not an implementation detail. This is the governing equation.

![](https://media.licdn.com/dms/image/v2/D5612AQH-S4QX1GqBuA/article-inline_image-shrink_1000_1488/B56ZyTikJVKAAU-/0/1772001838158?e=1796860800&v=beta&t=xSRQ4O866qRy-udgPIQWVMd1eFGxi1fx6FGnpZno_ic)

---

### No Overwrite in Place - The Law That Breaks Intuition

- On HDDs, you could overwrite sectors.
- On SSDs, you cannot.

If a page has data, it is immutable until erased. To update data:

1. Write the new version somewhere else
2. Mark the old page invalid
3. Later erase the entire block containing it

This means SSDs are inherently log-structured devices.

- Even if your filesystem is not.
- Even if your database is not.
- Even if you pretend it is a "block device."

Underneath, it is append-only until garbage collection intervenes.

- Every random update becomes: Append → Invalidate → Eventually relocate → Eventually erase.
- You did not ask for that complexity. Physics did.

---

### PE Cycles - The Hidden Budget

Each block survives only a finite number of Program/Erase cycles.

After enough erasures:

- Charge retention weakens
- Bit errors increase
- ECC overhead rises
- Eventually the block is retired

This is not theoretical. Your workload consumes a write budget.

- If your SSD supports 3,000 PE cycles and contains N blocks, the total lifetime writes are bounded.
- Write more aggressively, die earlier. It is that simple.
- Performance tuning without endurance awareness is incomplete reasoning.

### SLC, MLC, TLC, QLC - Density Bought by Selling Margin

Why does a thumbnail-sized device hold terabytes? Because we stopped storing 1 bit per cell.

- Instead of just "charged" or "not charged," we now store multiple voltage levels.

One NAND cell can store:

- SLC (Single Level Cell) - 1 bit
- MLC (Multi Level Cell)- 2 bits
- TLC (Triple Level Cell) - 3 bits
- QLC (Quad Level Cell)- 4 bits

More bits per cell means:

- *Narrower voltage margins*
- *Slower reads (multiple sensing passes)*
- *Higher error rates*
- *Lower endurance ( PE Cycles )*
- **SLC:** Robust but expensive
- **TLC/QLC:** Dense but fragile

Density is not free.

- It is a controlled degradation of per-cell strength.
- We traded physics margin for capacity, and that trade bleeds into performance consistency and lifespan.
- *This is how we get terabytes of storage in a thumbnail-sized device* - by sacrificing the speed and endurance of each individual cell for density.

![](https://media.licdn.com/dms/image/v2/D5612AQFXWRStHksjVQ/article-inline_image-shrink_1500_2232/B56ZyTiz9pI0AU-/0/1772001903345?e=1796860800&v=beta&t=lmO-PniA36gpz5ogGXYQxq92akPiP3adMgL0jxOrOf0)

![](https://media.licdn.com/dms/image/v2/D5612AQEzEnnfgbXRlQ/article-inline_image-shrink_1000_1488/B56ZyVv4YwKgAY-/0/1772038883392?e=1796860800&v=beta&t=kJPntZNbVlAZRP5F6vn5JaS54lrkGM2z-dv0scenmQA)

---

### Devices You Use Every Day - Real PE Cycle Context

## A couple of concepts first

***TBW*** -> **Total Bytes Written** (measured in Terabytes), and it represents the "warranty life" of the drive, not its storage capacity. When you see **"600 TBW"**, it means you can overwrite the entire drive roughly **600 times.**

***DWPD*** -> Drive Writes Per Day ( indicates **how many times you can overwrite** the drive's **entire capacity every single day** throughout its warranty period )

### Typical Laptop SSD

- NAND: TLC (3 bits in a cell, almost always)
- PE cycles: ~1,000–3,000
- Rated TBW: e.g., 600 TBW for 1TB drive
- Overprovisioning: ~7–10% hidden

You rarely exhaust it because:

- Consumer workloads are read-heavy
- Daily write volume is modest

---

### USB Pen Drive

- NAND: Often QLC ( 4 bits in a cell) or low-binned TLC ( 3 bits in a cell )
- PE cycles: ~200–1,000
- Minimal overprovisioning
- Weak controller

That is why:

- They slow down dramatically under sustained writes
- They degrade quickly under heavy write workloads
- They are terrible for databases

---

### Cloud Provider SSDs

Cloud providers do not use cheap QLC for primary block storage.

They typically use:

- Enterprise TLC ( 3 bits in a cell)
- Or eMLC ( Enterprise Multi-Level Cell ( 2 bits in a cell) )
- Higher-grade NAND binning
- Heavy overprovisioning (often 20–30% or more internally)
- Firmware tuned for consistent latency

Typical endurance targets:

- 1–3 Drive Writes Per Day (DWPD)
- 5-year lifecycle
- Predictable latency under load

You are paying for:

- Better NAND
- Better firmware
- Larger spare area
- Replacement guarantees

---

## A Simple Write Example

![](https://media.licdn.com/dms/image/v2/D5612AQESdQqTTyHWvw/article-inline_image-shrink_1500_2232/B56ZyVxdIXIIAU-/0/1772039296517?e=1796860800&v=beta&t=MxeUbje4f81g0FEqpVlynzKM0G3pGxOdVHa3-zXa_6E)

Assume:

- Page size = 4 KB
- Block size = 256 pages = 1 MB

**First Write:** You write 4 KB. The controller programs an empty page. Clean. Simple.

**Overwrite the Same 4 KB:** You update that same 4 KB. But NAND cannot overwrite a programmed page. So the SSD:

1. Writes the new data to another empty page
2. Marks the old page invalid
3. Updates the logical mapping

This is an out-of-place update. Garbage is born.

**When Space Runs Out:** Eventually, the block contains a mix of valid and invalid pages. To reclaim space, the SSD must:

1. Copy all valid pages to a new block
2. Erase the entire 1 MB block
3. Return it to the free pool

To logically rewrite 4 KB, the device may internally move hundreds of KB and erase 1 MB.

- That is the asymmetry in action: Write small. Erase big.
- From this mismatch emerge garbage collection, wear leveling, and write amplification.

---

## Write Amplification - The Multiplication Nobody Budgets

If your 4KB update eventually causes 2MB of data to be moved during garbage collection:

**Write Amplification = 2MB / 4KB = 512**

- You asked for 4KB. The device internally shuffled megabytes.

This extra movement:

- Consumes erase cycles
- Burns internal bandwidth
- ***Increases latency under sustained load***
- Under light workloads, you do not see it.
- Under heavy random writes, arithmetic surfaces.
- Latency variance spikes. Endurance drops.

The SSD did not "become slow." You crossed a mathematical threshold.

---

## Wear Leveling - Engineering Against Hotspots

If certain logical addresses are updated frequently, their physical blocks would fail early.

- So the controller constantly remaps logical addresses to different physical locations.
- Hot logical blocks are rotated across colder physical blocks.
- The goal is synchronized aging - not peak performance, but survival.

This constant remapping is invisible to you. But it adds metadata complexity, DRAM usage, and background movement.

### The 5 Tyre Car Analogy To Understand Wear Leveling

Imagine 5 tyres. You always use 4.

One wears out early. You waste potential lifetime.

Instead: Rotate tyres. Distribute wear evenly.

SSD does same:

- Move cold data
- Spread erase cycles
- Maximize total lifetime

---

## The Flash Translation Layer - The Real Product

The NAND chips are commodities. The real differentiation is the Flash Translation Layer.

The FTL:

- ***Maps logical addresses -> physical pages***
- Tracks valid vs stale pages
- Schedules garbage collection
- Implements wear leveling
- Decides when to trigger compaction

It is effectively a log-structured storage engine implemented in firmware.

- Two drives with identical NAND can behave very differently because their FTL policies differ.
- *When you buy an SSD, you are buying controller intelligence. Not just flash.*

---

## Garbage Collection - The Latency Cliff

Garbage Collection is the FTL reclaiming space:

1. Identify blocks with many stale pages
2. Copy valid pages elsewhere
3. Erase the block
4. Return it to free pool

- Under idle conditions, GC is smooth.
- Under sustained random write pressure, GC competes with foreground IO.

Now you have host writes, internal relocations, and erase operations all contending for internal bandwidth.

- This is where SSDs exhibit latency cliffs.
- Not because they are "unreliable."
- But because you exhausted slack space and the arithmetic caught up.

![](https://media.licdn.com/dms/image/v2/D5612AQErI7vVnBZV2g/article-inline_image-shrink_1500_2232/B56ZyVy6BZI0AU-/0/1772039676604?e=1796860800&v=beta&t=LO_iA4qP-RECfx3YFK0xeOt7gP2xNZbPA5ScV-JO7ZA)

---

## When Storage Physics Leaks Into Database Design

Once you accept:

- No overwrite in place
- Erase at block granularity
- Finite PE cycles
- Write amplification as a multiplier

Then database design stops being stylistic preference. It becomes survival strategy.

---

### The Mismatch - B-Trees on Log-Structured Hardware

Traditional relational databases, InnoDB-style engines, were born in the HDD era.

B-Trees make sense when:

- Random reads are expensive
- In-place updates are allowed
- Writes modify pages directly

A B-Tree update typically means:

- Read page
- Modify record
- Write page back
- Potential index page splits

On SSDs, this hurts differently. Remember: SSDs cannot overwrite in place.

- Even if the database thinks it is modifying a page, the page is written elsewhere.
- The old page becomes stale. The block eventually undergoes GC.

Now add MVCC. An UPDATE creates a new version.

- More churn. More stale pages. More garbage collection pressure.
- The database thinks it wrote 16KB. The SSD internally may move megabytes.
- That is write amplification stacking on write amplification. ***Database-level WA × SSD-level WA.*** Multiplierscompound.

---

### The Facebook Moment - Arithmetic at Scale

Facebook ran massive MySQL infrastructure.

They observed:

- SSD failure rates higher than expected
- Write-heavy workloads burning drives
- InnoDB B-Tree random updates causing high WA

As discussed, in B-Tree engines:

- Updates modify pages in place (logically)
- On SSD, this becomes out-of-place at flash level
- Random write pattern increases internal copying

They built:

- ***RocksDB*** and then ***MyRocks***

LSM trees:

- Buffer writes in memory
- Flush sequentially
- Compact in batches

Logical write amplification exists in LSM. But physical pattern becomes more sequential.

Sequential writes:

- Fill blocks more cleanly
- Reduce GC pressure
- Lower physical WA

Result: Lower SSD wear. Better endurance. Better cost profile at scale.

This was not academic. It was production economics.

---

### Why LSM Trees Fit SSDs

An LSM-tree embraces the log-structured nature of flash.

- Instead of modifying pages in place, writes go sequentially into memtables
- Flushed to immutable SST files
- Compaction merges files sequentially

Benefits:

- Sequential writes reduce internal fragmentation
- Large, batched rewrites reduce small random churn

You still have write amplification - compaction is not free - but it is controlled, predictable, and aligned with the erase-block model.

- **LSMs cooperate with flash.**
- **B-Trees pretend flash behaves like disk.**

That difference matters under sustained write load.

---

### But LSM Is Not Magic Either

Let us not romanticize it. LSMs introduce:

- Compaction storms
- Read amplification
- Space amplification
- If compaction falls behind, latency spikes.
- If your workload is read-heavy and point-lookup dominant, B-Trees may still win.

This is not about ideology. It is about matching workload shape to storage physics.

---

### The Multiplication You Rarely Calculate

*Let us formalize what is actually happening.*

At a high level:

**Total Physical NAND Writes = Application Writes × Database WA × SSD WA**

Where:

- **Application Writes:** Logical data your system thinks it wrote
- **Database WA:** Amplification from MVCC, compaction, page splits, WAL, etc
- **SSD WA:** Amplification from garbage collection, wear leveling, block erasures

Most teams only look at the first term. The device suffers from the product of all three.

### Step 1 - Application-Level Writes

Suppose your system ingests **100 MB/sec** of logical writes.

Over one day:

- 100 MB/sec × 86,400 sec ≈ **8.64 TB/day**

That feels manageable. Now the multiplication begins.

### Step 2 - Database Write Amplification

**Case A - B-Tree Style Engine**

An update may cause:

- Data page rewrite
- Index page rewrite
- WAL append
- Occasional page splits

Effective Database WA might be **3× to 10×** depending on workload. Let us be conservative:

- Database WA = 5
- 8.64 TB/day × 5 = **43.2 TB/day** written to the block device

And we are still not at NAND.

**Case B - LSM Engine**

LSM systems reduce random in-place churn but introduce compaction. Depending on configuration, compaction can cause **2× to 20×** rewrite of data over time. Let us assume:

- Database WA = 4
- 8.64 TB/day × 4 = **34.56 TB/day** to the SSD

Better. But still amplified.

### Step 3 - SSD Write Amplification

Now the Flash Translation Layer enters. Because of garbage collection, block-level erase asymmetry, wear leveling, and fragmentation, the SSD itself may introduce a WA factor between **1.2× and 5×**.

- Under healthy over-provisioning and sequential workloads: maybe ~1.3×
- Under random, high-utilization workloads: can spike much higher

Let us assume:

- SSD WA = 2

Now calculate total NAND writes.

For the LSM case:

- 34.56 TB/day × 2 = **69.12 TB/day**

Your application thought it wrote 8.64 TB. The NAND endured ~69 TB. **An 8× multiplier.** And we used moderate assumptions.

---

### Endurance Budget - Now It Gets Real

Assume:

- 1 TB SSD
- 3,000 PE cycles (typical TLC class)
- Effective usable lifetime writes ≈ 3,000 TB (simplified, ignoring OP and ECC overhead)

If NAND sees 69 TB/day:

- 3,000 TB / 69 TB/day ≈ **43 days**

Forty-three days. Even if real-world factors extend this, the direction is obvious. Small inefficiencies compound violently.

Now imagine:

- Replication factor 3
- Backup rehydration
- Rebalancing
- Index rebuilds

Your write budget collapses faster than intuition predicts.

---

## Layered Amplification - The Real Enemy

Write amplification is **multiplicative** across layers.

If:

- Database WA = 4
- SSD WA = 2
- Total WA = 8

If you improve SSD WA from 2 to 1.5:

- Total WA becomes 6
- That 25% improvement at the device level yields a 25% increase in lifetime

But if database WA spikes from 4 to 8 due to poor compaction tuning:

- Total WA = 16
- You just halved endurance

The dominant multiplier wins. This is why shallow optimization at one layer while ignoring another is naive.

---

## The Fiction of the 4KB Block

We like to believe storage is standardized.

- 4KB blocks.
- Clean alignment.
- Predictable behavior.

That is true at the OS interface. It is not true inside the SSD.

- NAND page sizes vary.
- Erase blocks are megabytes in size.
- Vendors do not disclose exact block geometry or FTL mapping granularity.

You are writing against an abstraction whose real physical boundaries are hidden.

And erase still happens at block granularity.

If your workload causes partial-block invalidation repeatedly, the FTL must relocate valid pages elsewhere before erasing. *Relocation means amplification.*

---

## Designing for Unknown Geometry - The Aerospike Example

Aerospike made a deliberate choice years ago to cap object sizes around 1MB.

Why?

Because erase blocks are typically on the order of megabytes.

Writing in large, contiguous chunks reduces the probability of scattering writes across many blocks and triggering excessive relocation.

- 1MB was not magic.
- It was a hardware-aligned compromise.
- Large enough to respect erase economics. Small enough to remain practical.

### When Ecosystem Reality Interferes

Later, customer pressure pushed them to change maximum object sizes higher - *toward 8MB.*

- That made workloads more flexible.
- But it also increased the likelihood of cross-block spillover and higher internal movement.

This is the trade-off most systems ignore:

- Logical freedom vs physical alignment.
- The SSD will absorb the mismatch.
- But it will charge you in write amplification.

---

## The Hidden Role of Over-Provisioning

When you buy a "1TB SSD", the actual raw NAND may be:

- 1.1TB
- 1.2TB
- Sometimes 1.25TB or more

Vendors often reserve 20%–30% of physical NAND as hidden spare area.

Why?

Because **free space is the lubricant of garbage collection.**

More spare area means:

- Lower SSD WA
- Smoother GC
- Better endurance

This is not a feature.

- It is breathing room.
- When you fill an SSD to 95%, you are not being efficient. You are starving the controller.

---

### Latency Is the First Symptom

Before endurance collapses, performance warns you.

- As utilization increases, free blocks shrink
- GC frequency increases
- Background relocation competes with foreground IO
- Tail latency spikes

You call it "***SSD jitter***".

- It is not jitter.
- It is the garbage collector fighting for eraseable blocks.
- You crossed the free-space threshold where the system can no longer hide its asymmetry.

---

## The Real Architectural Shift

In the HDD era, we optimized for seeks.

In the SSD era, we must optimize for amplification and erase efficiency. That means:

- Reducing small random updates
- Batching writes
- Choosing storage engines aligned with flash behavior
- Monitoring device-level write counters
- Treating endurance as a first-class SLO

*This is not premature optimization. This is respecting the substrate.*

---

## The Uncomfortable Conclusion

SSDs feel infinite because latency is low.

- But they are finite because endurance is bounded.

Constraint did not disappear.

It moved:

- From audible mechanical delay to silent electrical asymmetry to background compaction to layered write multiplication

If you ignore the multiplication across layers:

- Application × Database × Device

The arithmetic will eventually assert itself.

- Usually in production.
- Usually at scale.

> The black box was never magic. We just stopped questioning it.
