---
title: "From Spinning Platters to Flash Cells - Why SSDs Changed Everything and Why We Still Must Understand Them"
description: "Storage physics, NAND flash endurance, write amplification and the engineering consequences of solid-state storage."
pubDate: '2026-02-19'
category: "Data & Storage Systems"
readingTime: "7 min read"
featured: false
status: draft
tags: [cpu, storage, systems, performance]
cover: /images/writing/from-spinning-platters-to-flash-cells.svg
---

### From Spinning Platters to Flash Cells — Why SSDs Changed Everything and Why We Still Must Understand Them

A very fine text written on SSD internals, from which my learnings stem:

🔗 <a href="https://codecapsule.com/2014/02/12/coding-for-ssds-part-1-introduction-and-table-of-contents/" target="_blank">https://codecapsule.com/2014/02/12/coding-for-ssds-part-1-introduction-and-table-of-contents/</a>

It is not surface-level content. It is not vendor marketing. It explains NAND physics, FTL behavior, garbage collection, and workload implications in real engineering terms.

This article builds on that spirit , but extends it into modeling, cloud infrastructure, endurance math, and real-world software design implications.

------------------------------------------------------------------------

## Introduction - The Lie We Tell Ourselves

Modern engineering teams believe:

- SSD = infinite random IOPS

- NVMe = no bottlenecks

- Cloud storage = infinite durability

- Writes are cheap

This belief is dangerously incomplete.

SSDs did not eliminate storage physics.

They **moved the constraints from mechanical motion to electrical endurance, voltage precision, controller firmware, and write amplification**.

And if you don’t understand that shift, you will:

- Overpay

- Overprovision

- Under-optimize

- Or hit invisible ceilings at scale

Let’s rebuild the mental model properly.

------------------------------------------------------------------------

## 1. HDDs - The Mechanical Discipline Era

A Hard Disk Drive is brutally simple:

- Rotating magnetic platters

- A single read/write head per surface

- Mechanical arm movement

- Seek latency

- Rotational delay

It is not “slow” because engineers were bad.

It is slow because metal must physically move.

### The Core Bottleneck

There is:

- One actuator assembly

- One seek position at a time

- Fragmentation means more seeks

- More seeks means more latency

Random I/O on HDD was catastrophic compared to sequential I/O.

This is why:

- Log-structured systems were born

- Append-only designs were favored

- Pre-allocation mattered

- Schema design matteredSequential I/O was king.

### Fragmentation in HDDs

Fragmentation meant physical scattering, which meant seek storms.

When data changes over time, especially with *update-in-place* semantics, the physical layout on disk becomes scattered. The disk head must now seek to many locations, turning logically adjacent data into physically distant operations.

Software engineers had to think about:

- Data locality

- Allocation patterns

- Clustering

- Write grouping

- Minimizing fragmentation

Not a fan of MongoDB, but something I liked about their design decision, in their early days, was rooted in HDD physics. It used:

- Power-of-two allocation strategy

- Reserved extra space for growing documents

- Reduced relocations for modest growth

This intelligent design *tried* to reduce fragmentation pain due to the expense of moving the disk head. This was storage-aware optimizations rooted in physics not abstractions.

------------------------------------------------------------------------

### And yes…

Designing schemas against HDDs was fun.

You had to:

- Think about clustering

- Think about index locality

- Think about write path

- Think about append vs update

Storage was not invisible.

It was a design parameter.

------------------------------------------------------------------------

## 2. SSDs - The Physics Changed, Not Disappeared

SSDs removed mechanical motion.

They introduced:

- NAND flash memory

- Voltage state encoding

- Embedded controller firmware

- Parallel internal channels

- Flash Translation Layer (FTL)

An SSD:

- Has no moving parts

- Is electrically addressed

Latency dropped from:

- ~10 ms (HDD random seek) to

- ~100 microseconds (SATA SSD) to

- ~10–20 microseconds (NVMe)

That is **three orders of magnitude improvement** (milliseconds to microseconds) in random access latency.

That is why:

- macOS suddenly “felt instant”

- Boot time became irrelevant

- Application expectations changed on account of

But new constraints emerged:

- No in-place overwrite

- Limited program/erase cycles

- Garbage collection overhead

- Write amplification

The physics shifted from metal to electrons.

------------------------------------------------------------------------

### No In-Place Write

This single rule defines SSD behavior:

> **You cannot overwrite a page in NAND flash.**

Let that sink in.

On an HDD:

- You can rewrite a sector.

- You can overwrite data in-place.

On NAND flash:

- You can only **program an empty page**.

- To reuse space, you must erase an entire block.

- Erase happens at block granularity, not page granularity.

This architectural asymmetry drives everything:

- Write amplification

- Garbage collection

- Wear leveling

- Overprovisioning requirements

- Latency spikes under pressure

------------------------------------------------------------------------

## 3. NAND Flash - Voltage Physics and Endurance

Let’s go deeper.

Flash cells store charge in floating-gate or charge-trap structures.

Each cell stores data by representing voltage thresholds.

Here’s the crucial distinction:

[Diagram or formula omitted from the LinkedIn export.]

Why this matters:

- Writing NAND is incremental pulse programming.

- The controller injects electrons in small steps.

- More bits per cell = more precise voltage windows.

- More precision = more pulses.

- More pulses = more stress.

- More stress = fewer PE cycles.

Now combine this with endurance numbers:

[Endurance table or formula omitted from the LinkedIn export.]

More density gives:

- Lower cost per GB

- Lower endurance

- Slower programming

- Higher firmware complexity

That is the tradeoff.

------------------------------------------------------------------------

## 4. Devices You Use Every Day - Real PE Cycle Context

Let’s ground this.

### 💻 Typical Laptop SSD

- NAND: TLC (almost always)

- PE cycles: ~1,000–3,000

- Rated TBW: e.g., 600 TBW for 1TB drive

- Overprovisioning: ~7–10% hidden

You rarely exhaust it because:

- Consumer workloads are read-heavy

- Daily write volume is modest

------------------------------------------------------------------------

### 🔌 USB Pen Drive

- NAND: Often QLC or low-binned TLC

- PE cycles: ~200–1,000

- Minimal overprovisioning

- Weak controller

That is why:

- They slow down dramatically under sustained writes

- They degrade quickly under heavy write workloads

- They are terrible for databases

------------------------------------------------------------------------

### ☁ Cloud Provider SSDs

Cloud providers do not use cheap QLC for primary block storage.

They typically use:

- Enterprise TLC

- eMLC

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

------------------------------------------------------------------------

## 5. Overprovisioning - The Hidden 25% You Don’t See

When you buy a "1TB SSD", the actual raw NAND may be:

- 1.1TB

- 1.2TB

- Sometimes 1.25TB or more

The difference is reserved.

This spare area is used for:

- Garbage collection

- Wear leveling

- Bad block replacement

- Write amplification buffering

Enterprise SSDs often have 20–30% spare area.

Some write-intensive models go even higher.

Why?

Because more spare area:

- Reduces write amplification

- Improves sustained performance

- Increases endurance

It is one of the most powerful knobs in SSD design.

And cloud providers absolutely tune this aggressively.

------------------------------------------------------------------------

## 6. Write Amplification - The Mathematical Multiplier

Let’s model it simply.

If:

Host writes per day = 1 TB Write amplification = 3x

Actual NAND writes per day = 3 TB

If NAND endurance = 3,000 PE cycles And drive capacity = 1 TB

Total theoretical writes before wear-out:

3,000 TB raw NAND writes

But if WA = 3:

Effective host writes before wear-out:

1,000 TB

That’s a 66% reduction in usable endurance due to workload pattern alone.

Multiply that by scale.

This is not theoretical. This is cost.

------------------------------------------------------------------------

## 7. Garbage Collection and TRIM

SSDs cannot overwrite.

They must:

- Write new page

- Mark old page invalid

- Later clean entire block

Garbage collection moves valid pages and erases blocks.

Without TRIM:

- Deleted data looks valid

- GC moves useless pages

- WA increases

With TRIM:

- Controller knows what’s dead

- GC becomes efficient

Without TRIM, SSD performance degrades over time.

------------------------------------------------------------------------

## 8. Database Workloads and SSD Alignment

Traditional page-based databases:

- Frequent small updates

- Read-modify-write cycles

- Double write buffers

- Random page flushing

That means:

Database WA × SSD WA = amplified cost

LSM engines:

- Append-only writes

- Batched compaction

- Sequential heavy patterns

These align better with SSD internal architecture.

This is why:

Facebook built MyRocks (MySQL + RocksDB engine).

It reduced write amplification significantly at massive scale.

------------------------------------------------------------------------

## 9. Cloud Abstraction - The Premium Illusion

Cloud vendors abstract:

- NAND type

- Spare area

- Firmware behavior

- Real endurance limits

You see:

- IOPS

- Latency

- Price per GB

What you don’t see:

- Internal WA

- Internal overprovisioning ratio

- NAND generation

- Voltage window margin

- Wear leveling algorithm

You are buying managed flash physics.

And paying margin on top of it.

------------------------------------------------------------------------

## 10. The Uncomfortable Conclusion

If a company claims:

- Massive scale

- Heavy write workloads

- SSD-backed infrastructure

And they:

- Never measure write amplification

- Never think about spare area

- Never adjust write semantics

- Never reason about endurance math

Then one of these is true:

1.  They are not at that scale yet.

2.  They are massively overprovisioned.

3.  They are burning money to compensate for architectural inefficiency.

Storage physics always wins.

It always shows up.

Maybe not in latency. Maybe not in crashes.

But in cost, hardware replacement, and scaling ceilings.

------------------------------------------------------------------------

## Final Thought

HDD era engineers respected mechanical physics.

Modern engineers must respect electrical physics.

If you understand:

- NAND voltage precision

- Program/erase cycles

- Write amplification math

- Garbage collection mechanics

- Overprovisioning effects

Then you can design systems that:

- Last longer

- Cost less

- Scale cleaner

- Perform predictably

If you don’t?

You’re just renting ignorance at cloud rates.

------------------------------------------------------------------------

If you want, next we can add:

- A worked real-world scenario comparing InnoDB vs LSM under SSD

- A DWPD modeling exercise for cloud deployments

- Or a practical checklist for SSD-aware system design

Your move.
