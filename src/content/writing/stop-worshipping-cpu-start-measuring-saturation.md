---
title: Stop Worshipping CPU. Start Measuring Saturation.
description: Why CPU utilization alone misses queueing and I/O pressure, and how to reason about Linux load, Little's Law, steal time and saturation.
pubDate: '2026-03-01'
category: "Systems & Performance"
readingTime: 9 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/stop-worshipping-cpu-start-measuring-saturation.svg
sourceImages: []
---


# Stop Worshipping CPU. Start Measuring Saturation.

Most engineers look at one graph to decide if their system is healthy.

> ***CPU percentage.***

- If it is 30%, they relax.
- If it is 50%, they panic.
- If it is 60%, they auto-scale.

This is cargo cult engineering.

CPU percentage is not capacity. It is not health. It is not headroom.

It is simply:

> The fraction of time the processor was not idle during a measurement window.

That is it.

- Nothing about queueing.
- Nothing about disk.
- Nothing about contention.
- Nothing about progress.

Just time spent non-idle.

And that is where the concept of ***Load Average*** comes in.

- Linux load average is a smoothed count of tasks that are runnable (R) or in uninterruptible sleep (D), commonly waiting on I/O. It is not a direct count of customers or requests waiting.

If you don't internalize that difference, and look at CPU metric in isolation, you will:

- scale late,
- scale wrong,
- or optimize the wrong subsystem entirely.

Let's build this from first principles.

---

## 1. CPU Percentage - What It Actually Measures

CPU percentage is just:

```text
CPU% = busy_time / total_time
```



```text
CPU% = busy_time / total_time × 100
```

If in 1 second:

- CPU worked for 0.8s
- CPU was idle for 0.2s

CPU = 80%.

That's it.

It says nothing about:

- how many tasks are waiting
- whether latency is rising
- whether disk is saturated
- whether locks are contended

It only answers:

> Are cores executing instructions right now?

Now the nuance most people skip:

Linux splits time into:

- user
- system
- irq
- steal
- iowait
- idle

And here's the uncomfortable truth:

- **iowait is not productive work.**

If you see:

- 25% user
- 40% iowait
- 35% idle

*The CPU is mostly idle during this interval while the kernel has outstanding I/O. `iowait` is an accounting state, not a measurement that the CPU itself is stalled waiting for disk. It can be useful evidence of I/O pressure, but it is not a direct measure of disk saturation and its accounting has caveats on multicore systems.*

If you react to 25% CPU by saying *"we have headroom"*, you are already wrong.

---

## 2. Load Average - The Pressure Indicator ( The Metric Cloud Vendors Hope You Ignore )

Load average answers a different question:

> How many tasks are in the system demanding progress?

It counts:

- running tasks
- runnable tasks (waiting for CPU)
- uninterruptible tasks (usually disk wait)

So load includes both:

- compute pressure
- I/O pressure

In plain words, ***an exponentially smoothed count of tasks that are runnable or in uninterruptible sleep.***

- Not how busy the CPU is.
- Not a count of HTTP requests.
- Not a literal instantaneous queue length.

That includes tasks blocked on disk.

- Not your async HTTP call to Google.
- But your disk flush.
- Your fsync.
- Your EBS throttling.

*And this is where physics starts leaking through abstraction.*

Now simple interpretation:

If you have N cores:

- Load relative to the number of logical CPUs is a rough clue, not a capacity verdict. A high load can include tasks blocked in D state; SMT, CPU quotas, affinity, steal time and workload mix all change effective capacity.

This is a rough signal, not a capacity verdict. Load average is an exponentially smoothed count of runnable tasks plus tasks in uninterruptible sleep. It is not a literal queue length, and the comparison must account for CPU topology, affinity, container limits and workload type.

---

### The Classic Misread

Single core machine:

**Case 1**:

- CPU = 99% Load = 1

This is perfect saturation.

- One task.
- No queue.
- Full utilization.

**Case 2**:

- CPU = 20% Load = 2

This is bad.

- You are not compute-bound.
- You are blocked.
- Probably disk. Maybe memory pressure, Maybe I/O throttling, but not CPU.

And yet most dashboards will show green because CPU is "***low***". This is how outages brew quietly.

---

## 3. The Queueing Model - Little's Law (This Is the Part People Skip)

Let’s simplify the system.

Assume:

- 4 cores
- Each core can process 1 request at a time

So maximum parallel compute = 4.

Now apply **Little's Law**:

```text
L = λ × W
```



Where:

- L = average number of items in the chosen system boundary
- λ = average throughput/arrival rate for that same boundary
- W = average time an item spends inside that boundary

Linux load average is not itself the L in this equation.

*Little's Law applies to a stable system over a consistent boundary and long enough observation interval. Be careful to define what counts as an item in the system and what arrival/completion rate is being measured.*

Now imagine:

Each request:

- 2 ms CPU
- 18 ms disk wait

```text
CPU_fraction = 2 / 20 = 10%
```



Total time in the system W = 20 ms.

Now assume arrival rate:

λ = 1000 requests/sec

```text
L = 1000 × 0.020 = 20
```



Little's Law gives the average number of requests in the system:

```text
L_requests = λ × W
           = 1000 requests/sec × 0.020 sec
           = 20 requests
```

This means about 20 requests are in flight on average. It does **not** mean Linux load average is exactly 20: a request is not necessarily represented by one runnable or uninterruptible task, especially in an asynchronous server.

***But how much CPU is used?***

Each request consumes 2 ms CPU. Total CPU demand per second:

```text
1000 × 2 ms = 2000 ms CPU per second
```



```text
1000 requests/sec × 2 ms CPU/request = 2000 ms CPU/sec
```

On a 4-core system:

```text
2000 / 4000 = 50%
```



```text
Maximum nominal CPU capacity = 4 × 1000 ms = 4000 ms CPU/sec
CPU demand / nominal capacity = 2000 / 4000 = 50%
```

So this workload has:

- CPU demand = 2 CPU-seconds per second
- Nominal CPU capacity = 4 CPU-seconds per second
- Average in-flight requests = 20

The CPU demand is 50% of nominal capacity, while the 18 ms I/O component can create a large number of concurrent requests. The actual Linux load average depends on the server's execution model and how many tasks are runnable or in uninterruptible sleep; do not equate it directly with `L_requests`.

The example illustrates how latency and concurrency can rise while CPU demand remains moderate. Whether the bottleneck is disk, a downstream service or another wait state must be measured.

> If you scale on CPU > 70%, nothing happens.

***Latency explodes while CPU graph looks “moderate”. That is how production outages quietly build.***

---

## 4. A Production Incident - When CPU Autoscaling Failed The Cause

- 2 vCPU EC2 instance.
- Latency spikes.

Dashboards show:

- CPU ~25%
- Memory normal
- Network normal

Looks healthy.

*Load average?* ***36***

On a 2-core machine.

Interpretation:

- The load average is a smoothed average of roughly 36 tasks in runnable or uninterruptible-sleep states over its sampling windows.
- It is not an instantaneous snapshot of exactly 2 running and 34 waiting tasks.

Root cause?

- DEBUG logging enabled in production.
- Log volume exploded. EBS baseline IOPS exceeded. Disk writes queued. Threads blocked on flush. Threads entered uninterruptible sleep. Load shot up.
- CPU stayed low.
- They weren’t computing. They were waiting.

### Why autoscaling didn’t trigger

Rule was:

> Scale when CPU > X%.

CPU never crossed threshold.

Because CPU wasn’t the bottleneck, Disk was.

Autoscaling assumed:

- More demand → more compute → higher CPU.

Wrong assumption.

- Traffic steady.
- CPU per request steady.
- Disk I/O per request increased.

So:

- CPU flat
- Load exploded
- Latency degraded
- Autoscaler silent

### Would scaling out have helped?

*In this case, yes.*

Each instance had its own EBS volume.

- More instances can add independent EBS volumes and more aggregate I/O capacity, **if** each new instance gets its own appropriately provisioned volume and the workload partitions across them.

This is not automatic linear scaling: EBS volume type, size, provisioned IOPS/throughput, instance EBS bandwidth, queueing and the application's write pattern all matter.

But autoscaling watched the wrong signal.

---

## 5. Hyperthreading - The Illusion Multiplier

Let’s say:

- 4 physical cores
- Hyperthreading enabled
- OS sees 8 CPUs

Important fact:

- Hyperthreads share execution units.
- They do not double compute power.

If a physical core delivers 1 unit of compute:

- 1 heavy thread → ~1 unit
- 2 heavy threads on same core → maybe 1.2–1.3 units total, not 2.

So if you see:

- Load = 8
- Logical CPUs = 8

Many people say:

> “We’re fine.”

**But, they are not.** If tasks are CPU-heavy, you are likely oversubscribed.

Better baseline:

Compare load to physical core count.

- Load > physical cores → potential compute contention.

---

## 6. Cloud Complicates Capacity Further

In cloud, your denominator is unstable.

You think you bought:

- 4 vCPU.

But what you really have is:

As a first-order approximation, if the guest reports 20% steal over the same measurement window:

```text
4 vCPUs × (1 - 0.20) = 3.2 vCPU-seconds of guest execution per second
```

This is a statement about scheduled guest CPU time, not a claim that the VM has exactly 3.2 physical cores. The performance delivered by that time still depends on the host CPU, SMT siblings, processor generation and shared-resource contention.

---

### CPU % Is a Ratio - But of What?

If CPU = 50% on 4 vCPU, you might initially estimate:

- About 2 vCPU-equivalents of scheduled busy time over the measurement interval

That estimate still says nothing about useful instructions retired, SMT sibling contention, CPU steal, quota throttling or the time requests spend waiting.

If the 50% metric is calculated over the guest's available execution time, that corresponds to roughly half of the guest CPU time actually delivered in that interval. Do not multiply percentages from different accounting domains unless their denominators and windows match.

As utilization approaches real capacity, latency rises non-linearly.

Queueing does not care what the AWS console shows.

---

### Burstable Disks - When Latency Becomes Concurrency

With burstable EBS, once credits exhaust:

- IO latency spikes.
- Now requests block on disk.
- Blocked threads increase **load average**.
- CPU may stay at 45%.
- Load jumps to 25.

```text
L = λ × W
```



Why?

Little’s Law:

*If arrival rate (λ) stays constant and average time in the system (W) increases 5×, Little's Law says average in-flight work (L) increases 5×, assuming a stable system and the same measurement boundary.*

- Traffic didn’t increase. Latency did.
- Autoscaling on CPU won’t trigger.
- But queueing delay explodes.

---

### Noisy Neighbors - Shared Physics

You share:

- CPU pipelines
- Cache
- Memory bandwidth
- Network
- Storage

If a neighbor saturates memory bandwidth:

- Your IPC drops.
- Throughput drops.
- Latency rises.
- CPU % may look normal.
- Effective work per cycle fell.

The denominator shifted again.

---

### Now Combine the Failure Mode

4 vCPU

CPU autoscale threshold = 70%

Reality:

- Steal = 15% → about 85% of guest vCPU time was scheduled during that interval. This is not a literal conversion to 3.4 physical cores.
- Disk credits exhausted
- Traffic slightly up

What happens?

- Effective capacity shrinks.
- Latency increases.
- Concurrency increases.
- Load rises.
- CPU shows 55–60%.

Autoscaler does nothing.

The guest may be close to its practical capacity despite a moderate CPU-utilisation graph; quantify this with workload throughput, steal, throttling and queueing metrics rather than a single derived percentage.

And near saturation, latency grows non-linearly.

---

### The Real Lesson

Cloud capacity is not just the vCPU count. Start with the CPU time the guest is allowed to schedule, then account for the constraints that can reduce useful throughput:

```text
vCPU × instances
```



- **Steal time:** time the guest wanted to run but the hypervisor did not schedule its vCPU.
- **Cgroup quota/throttling:** CPU time denied after a cgroup's quota is consumed.
- **Affinity/cpuset:** CPUs on which the process is permitted to run.
- **SMT and shared-resource contention:** two logical CPUs may share execution resources.
- **Memory and I/O stalls:** reduce application progress, but are not CPU-capacity multipliers.

These effects overlap and cannot be multiplied as independent percentages into a universal "effective cores" formula. Measure them separately and benchmark useful throughput.

You don’t own the hardware.

But your system still obeys physics:

- CPU cycles
- Memory bandwidth
- Disk latency
- Queue depth

Cloud hides the denominator.

Queuing theory does not forgive you for mis-measuring it.

---

## 7. Autoscaling on Proxy + Latency + Circuit Breakers

This is far superior to CPU-only scaling.

Why?

- Because CPU is internal.
- Proxy sees demand.

If RPS (Requests Per Second) doubles, proxy sees it immediately. CPU may still look “comfortable.”

Scaling on:

- RPS per instance
- In-flight requests
- p95 latency
- Error rate

reacts to **real saturation**, not just utilization.

---

### Why Latency Is a Better Signal

Queueing theory is unforgiving.

- As utilization → 100%, Latency increases non-linearly.
- Latency bends upward *before* CPU hits 100%.

```text
(vCPU × instances)
× (1 - steal)
× (1 - IO wait ratio)
× (1 - throttling impact)
× (1 - contention penalty)
```



If p95 jumps from 40 ms to 120 ms while CPU is 60%, something is shrinking your effective capacity:

- Steal time
- IO throttling
- Noisy neighbor
- Slow downstream

*Scaling on latency reacts to this early.*

That's much smarter in cloud, where the denominator shifts.

---

### Circuit Breakers

Circuit breakers dont add capacity.

They prevent collapse.

Instead of:

- Slow dependency → thread pile-up → exhaustion → total failure

You:

- Fail fast
- Shed load
- Protect core threads

*They control queue explosion, but they don’t create throughput.*

---

### What This Still Does Not Fix It Entirely

If:

- Steal = 20%
- Disk credits exhausted
- DB is bottleneck

Scaling app instances does not magically create capacity.

- You may double instances but not double effective throughput.
- Autoscaling increases parallelism.
- It does not guarantee linear scaling.

---

### The Mature View

Autoscale on:

- Demand (RPS)
- Queue depth
- Latency
- Errors

Use circuit breakers to contain damage.

But always ask:

- Is the bottleneck horizontal?
- If not, you are scaling noise.

Cloud hides hardware.

Queuing theory still decides who wins.

---

## 8. How to Interpret Metrics Correctly

Stop asking:

> Is CPU high?

Start asking:

1. Is load > core count?
2. Is latency rising?
3. Is iowait significant?
4. Is steal time non-trivial?
5. What is the queue length per core?

Then classify:

### Case A

High CPU, Low Load = Healthy saturation.

### Case B

Low CPU, High Load = I/O or lock bottleneck.

### Case C

High CPU, High Load = True compute overload.

### Case D

Low CPU, Low Load = High Latency (Probably downstream dependency)

Metrics are signals. Interpretation requires a model.

---

## 9. Scaling Correctly - Tie It Back to Queues

Throughput of a system:

```text
Throughput ≈ cores / service_time
```



*If service\_time increases because disk wait increases, throughput drops.*

Scaling CPU won't fix disk-bound service time.

Better scaling trigger:

```text
Scale if:
    (CPU > X)
OR  (p95 latency > Y)
```



Even better:

**Scale on:**

- **run queue length per core**
- **or request concurrency per instance**

Because those reflect L in Little’s Law.

CPU is only one variable. Queue length is the real stress indicator.

---

## 10. The Mental Model You Should Leave With

*Think in terms of queues, not percentages.*

```text
Load ≈ number of requests in system.
```



Little's Law:



```text
L = λ × W
```

- If W increases, L increases, even if CPU doesn't.

CPU answers:

- Are my workers busy?

Load answers:

- Are customers waiting?

If you confuse the two, you will optimize the worker while the queue grows outside the building.

*And in production, the queue is what kills you.*