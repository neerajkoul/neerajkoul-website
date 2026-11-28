---
title: Your Threads Do Not Run When You Think They Do
description: Your Threads Do Not Run When You Think They…
pubDate: '2026-02-20'
category: The Physics of Computing
readingTime: 7 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/your-threads-do-not-run-when-you-think-they-do.svg
sourceUrl: https://www.linkedin.com/pulse/your-threads-do-run-when-you-think-neeraj-koul-ybjjc
sourceImages:
- https://media.licdn.com/mediaD5612AQEkTztiyb8lDQ
---

![](https://media.licdn.com/mediaD5612AQEkTztiyb8lDQ)

# [Your Threads Do Not Run When You Think They Do](https://www.linkedin.com/pulse/your-threads-do-run-when-you-think-neeraj-koul-ybjjc)

VMs are the norm now. In

- Cloud
- Hosted
- Even “dedicated”.

**Why VMs?**

- Because they solved the economics of compute.
- They let providers multiplex expensive hardware safely across tenants, drive utilization up, and turn idle servers into rentable inventory.
- Isolation, elasticity, live migration, and fault containment all come from that virtualization layer.

The entire public cloud model - on-demand instances, autoscaling, multi-tenancy, burst pricing - is built on abstracting physical cores into schedulable virtual ones.

And the world literally:

- Stopped buying machines.
- Started renting time.

**Now**

If you run inside a VM , your thread can be paused at any instruction boundary by a scheduler you do not control.

**Not by Linux, but by the hypervisor.**

If you are not reasoning about that layer, you are debugging an incomplete system.

---

## 1. The Mental Model Most Engineers Carry

They assume execution looks like this:

So when latency spikes, they tune:

- Thread pools
- Locks
- GC
- Kernel parameters

That model is correct on bare metal.

It is incomplete in virtualized environments.

---

## 2. The Model That Actually Exists

In a VM, the real path is:

The hypervisor is not passive plumbing.

It has:

- Its own run queues
- Its own fairness policy
- Its own preemption decisions

It does not know your lock graph. It does not know your thread priorities. It does not care about your p99.

You now have **double scheduling**:

- Guest scheduler thinks in threads
- Host scheduler thinks in vCPUs

No one guarantees fairness end-to-end.

---

## 3. Journey of a Thread in Code to Silicon

Let us trace a single thread.

Assume:

- Host machine: 8 physical cores
- 3 VMs running
- Your VM: 4 vCPUs
- All under load

Hypervisor could be:

- KVM
- VMware ESXi

The behavior differs slightly. The layering problem does not.

---

### Step 1 - Thread Is Created

Your application does:

JVM creates:

- One OS thread
- Linux creates task\_struct
- Thread enters CFS run queue

It is runnable. Not running.

---

### Step 2 - Guest Scheduler Runs

Inside the VM:

- CFS picks the thread
- Assigns it to vCPU 1

From inside the VM:

Thread is now running.

But what is vCPU 1?

---

### Step 3 - What a vCPU Really Is

In something like KVM:

Each vCPU is:

- A host kernel thread
- Scheduled by the host OS
- Competing with other VMs

So now:

Two schedulers. Two fairness models. Zero coordination.

---

### Step 4 - Host-Level Reality

Host sees:

- 12 vCPUs total
- 8 physical cores

It time-slices.

Your vCPU might:

- Run immediately
- Wait a few milliseconds
- Be preempted mid-execution

Inside your VM:

Your thread appears to be running.

In reality:

It might be stalled outside your visibility.

That stalled time is **steal time**.

---

## 4. The Metric Most Teams Ignore - %st

Inside the VM, run:

You’ll see:

%st = steal time CPU time requested by guest but denied by hypervisor.

It is not IO wait. It is not idle. It is invisible CPU starvation.

Rule of thumb:

- 0–1% → healthy
- 2–3% sustained → contention emerging
- 5%+ → structural starvation
- 10%+ → broken isolation

Most performance debugging sessions never look at it.

They tune everything except the landlord.

---

## 5. How Scheduling Distortion Amplifies Latency

### Lock Amplification

Thread T1 acquires a lock. Hypervisor preempts its vCPU.

T1 pauses holding the lock.

Other threads block.

Critical section was 200 microseconds. Preemption adds 5 ms.

Lock hold becomes 5.2 ms.

26x amplification. Nothing changed in your code.

---

### CPU-Bound Illusion

You configure:

- 4 vCPUs
- Thread pool size = 4

Inside VM:

CPU = 100%.

But host is overcommitted 2:1.

Your 4 vCPUs behave like ~2 real cores.

You are saturating virtual time, not physical compute.

---

### Hyperthreading - The Silent Multiplier

Most systems have SMT enabled.

Each physical core exposes 2 logical CPUs. But siblings share:

- Execution units
- L1/L2 cache
- Branch predictors
- Load/store buffers

Two CPU-heavy threads on one core do not give 2x throughput.

You might get 1.2x.

Now combine:

- Hypervisor overcommit
- vCPU migration
- SMT sibling contention

You may think you have 8 CPUs.

You might effectively have 4 physical cores with shared execution units and host contention layered on top.

---

## 6. Generic Tunings - Apply Everywhere

These apply in both on-prem and cloud VMs.

### a. Size Concurrency to Effective Compute, Not Advertised CPUs

Do not trust:

That returns logical CPUs.

If you have:

- 8 logical CPUs
- Backed by 4 physical cores

Running 8 CPU-heavy threads guarantees sibling contention.

Use physical core count as baseline for CPU-bound workloads.

---

### b. Keep Sustained CPU Below Saturation

Do not run sustained at 90%.

Target:

- 65–75% on controlled environments
- 60–70% in noisy environments

Why?

Because preemption events temporarily push effective utilization to 100%. Headroom absorbs that shock.

Without headroom, queueing explodes instantly.

---

### c. Reduce Coordination Sensitivity

Assume arbitrary preemption at any instruction boundary.

Design accordingly:

- Short critical sections
- Shard shared state
- Avoid global locks
- Keep transactions small
- Partition workloads

The less coordination-heavy your system, the less steal time amplifies.

---

### d. Always Monitor Steal Time

Make %st a first-class metric.

Correlate with:

- p99 latency
- Lock wait
- Replication lag
- Run queue length

If they move together, infra is the cause.

---

### e. Understand SMT Impact

If SMT is enabled:

- Logical CPUs ≠ physical cores
- Two heavy threads on one core compete

For latency-sensitive systems:

- Run one heavy thread per physical core
- Or disable SMT if you control hardware

Determinism > synthetic throughput.

---

## 7. On-Prem Specific Tunings

On-prem you still have:

- Hypervisor scheduling
- SMT
- NUMA
- Double scheduling

The difference is control.

You can eliminate structural distortion instead of merely tolerating it.

---

### a. Eliminate Overcommit Completely

Sustained steal time on dedicated infrastructure is a red flag.

If %st > 1–2% under load:

Fix host consolidation first.

Do not tune the application until steal is near zero.

---

### b. Pin vCPUs to Physical Cores

Without pinning:

- vCPUs migrate
- Caches go cold
- NUMA locality breaks

Pin:

- vCPU → specific physical core
- Avoid cross-socket migration

Determinism improves dramatically.

---

### c. Make a Conscious SMT Decision

Throughput-oriented workloads → SMT may help. Latency-sensitive workloads → SMT often hurts.

For critical systems:

- Disable SMT
- Or ensure one heavy thread per core

Predictability matters more than benchmark gains.

---

### d. Tune for NUMA Awareness

Multi-socket systems introduce:

- Memory locality penalties
- Cross-socket coherence traffic

Ensure:

- CPU and memory locality aligned
- vCPUs do not bounce across sockets

NUMA instability often looks like “random jitter.”

---

## 8. Cloud-Specific Tunings

In cloud, you do not control:

- Host overcommit
- Noisy neighbors
- vCPU placement
- SMT mapping

So tuning is about reducing sensitivity to scheduling noise.

---

### a. Prefer Isolation Over Density

Avoid:

- Burstable CPU credit instances
- Shared-core classes

Credits exhaust → hypervisor throttles → random latency spikes.

For latency-sensitive systems prefer:

- Dedicated-core instances
- Reserved CPU
- Dedicated hosts
- Bare metal

Isolation often yields bigger gains than thread tuning.

---

### b. Fewer vCPUs Can Improve p99

More vCPUs increase:

- Host scheduling contention
- Cache thrash
- Context switching

Four stable cores often beat eight noisy ones.

Throughput may drop slightly. Tail latency often improves.

---

### c. Cap Concurrency Aggressively

More threads under vCPU contention increases:

- Lock waits
- Context switching
- Run queue explosion

Lower concurrency often improves both stability and tail behavior.

---

### d. Keep Lower Sustained Utilization Than On-Prem

Because steal events are outside your control:

Target 60–70% sustained CPU.

Headroom absorbs bursty preemption.

Without headroom, latency collapses under noise.

---

## 9. Database-Specific Considerations

Databases amplify coordination distortion.

They are extremely sensitive to:

- Lock hold time
- Latch contention
- Cache warmth
- Execution unit contention

### Universal DB Guidance

- Cap active connections
- Align workers to physical cores
- Keep transactions short
- Reduce parallelism when p99 unstable
- Correlate lock waits with steal time

More concurrency rarely fixes CPU contention. It usually amplifies it.

---

### On-Prem Databases

You can:

- Pin DB to dedicated cores
- Disable SMT
- Align with NUMA boundaries

These often stabilize p99 dramatically.

---

### Cloud Databases

- Prefer isolation for primaries.
- If replication lag aligns with steal spikes:

The bottleneck is infra starvation, not replication tuning.

- Fix isolation before touching DB parameters.

---

## The Mental Shift

You are not scheduling threads onto cores.

You are requesting execution slices from:

Guest scheduler → which requests slices from Hypervisor scheduler → which maps onto hardware

- Two fairness policies stacked.
- Neither optimized for your lock hierarchy.

> In virtualization: You do not own cores. You rent time.

**Until your performance model includes that rental layer, you will continue debugging shadows.**
