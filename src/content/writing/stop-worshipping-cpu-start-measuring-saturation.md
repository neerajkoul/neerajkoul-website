---
title: Stop Worshipping CPU. Start Measuring Saturation.
description: Stop Worshipping CPU. Start Measuring…
pubDate: '2026-03-01'
category: The Physics of Computing
readingTime: 9 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/stop-worshipping-cpu-start-measuring-saturation.svg
sourceUrl: https://www.linkedin.com/pulse/stop-worshipping-cpu-start-measuring-saturation-neeraj-koul-fw5xc
sourceImages:
- https://media.licdn.com/mediaD5612AQHaJ4yLHndrMA
---

![](https://media.licdn.com/mediaD5612AQHaJ4yLHndrMA)

# [Stop Worshipping CPU. Start Measuring Saturation.](https://www.linkedin.com/pulse/stop-worshipping-cpu-start-measuring-saturation-neeraj-koul-fw5xc)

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

- Load average tells you how many tasks want progress but may not be getting it.

If you don't internalize that difference, and look at CPU metric in isolation, you will:

- scale late,
- scale wrong,
- or optimize the wrong subsystem entirely.

Let's build this from first principles.

---

## 1. CPU Percentage - What It Actually Measures

CPU percentage is just:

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

*Your CPU is mostly doing nothing, it is stalled waiting for disk.*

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

In plain words, ***How many things are trying to make progress.***

- Not how busy the CPU is.
- How many are queued.

That includes tasks blocked on disk.

- Not your async HTTP call to Google.
- But your disk flush.
- Your fsync.
- Your EBS throttling.

*And this is where physics starts leaking through abstraction.*

Now simple interpretation:

If you have N cores:

- Load ≈ N → system is at capacity
- Load < N → headroom exists
- Load > N → queue forming

That's the mental model.

Ignore the exponential smoothing math for a second. Conceptually:

> Load is queue length.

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

Where:

- L = number of items in system (load)
- λ = arrival rate
- W = time each request spends in system

*This law is not optional. It always holds.*

Now imagine:

Each request:

- 2 ms CPU
- 18 ms disk wait

Total service time W = 20 ms

CPU fraction per request:

Now assume arrival rate:

λ = 1000 requests/sec

Then:

Load becomes 20.

***But how much CPU is used?***

Each request consumes 2 ms CPU. Total CPU demand per second:

On a 4-core system:

Max CPU capacity = 4 × 1000 ms = 4000 ms/sec

So CPU usage:

So you see:

- CPU = 50%
- Load = 20
- Cores = 4

This system is overloaded.

- Not on compute.
- On disk.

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

Meaning:

- 2 threads running
- 34 waiting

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

- More instances → more independent disks → more baseline IOPS.

Total disk capacity would scale linearly.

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

- Effective cores = vCPU × (1 - steal)

If steal time = 20%:

- 4 × (1 - 0.2) = 3.2 cores

Your dashboard still says “4 cores”.

Your mental model is already wrong.

---

### CPU % Is a Ratio - But of What?

If CPU = 50% on 4 vCPU, you assume:

- 2 cores busy 2 cores free

But if effective capacity is 3.2 cores:

- 50% of 3.2 = 1.6 cores

You have less headroom than you think.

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

Why?

Little’s Law:

*If latency (W) increases 5X, in-flight work (L) increases 5X.*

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

- Steal = 15% → effective 3.4 cores
- Disk credits exhausted
- Traffic slightly up

What happens?

- Effective capacity shrinks.
- Latency increases.
- Concurrency increases.
- Load rises.
- CPU shows 55–60%.

Autoscaler does nothing.

But real utilization vs effective capacity may already be 80%+.

And near saturation, latency grows non-linearly.

---

### The Real Lesson

Cloud capacity is not:

It is:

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

*If service\_time increases because disk wait increases, throughput drops.*

Scaling CPU won't fix disk-bound service time.

Better scaling trigger:

Even better:

**Scale on:**

- **run queue length per core**
- **or request concurrency per instance**

Because those reflect L in Little’s Law.

CPU is only one variable. Queue length is the real stress indicator.

---

## 10. The Mental Model You Should Leave With

*Think in terms of queues, not percentages.*

Little's Law:

- If W increases, L increases, even if CPU doesn't.

CPU answers:

- Are my workers busy?

Load answers:

- Are customers waiting?

If you confuse the two, you will optimize the worker while the queue grows outside the building.

*And in production, the queue is what kills you.*
