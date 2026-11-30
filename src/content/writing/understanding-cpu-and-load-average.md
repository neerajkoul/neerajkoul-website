---
title: "Understanding CPU and Load Average: Why CPU Alone Misleads"
description: "How CPU utilisation, load average, hyperthreading and application response time describe different aspects of system pressure."
pubDate: '2026-03-01'
category: "Systems & Performance"
readingTime: "7 min read"
featured: false
status: draft
tags: [cpu, storage, systems, performance]
cover: /images/writing/understanding-cpu-and-load-average.svg
---

### Understanding CPU and Load Average: Why CPU Alone Misleads

When monitoring system performance, CPU percentage is often the first metric we look at. However, relying on CPU usage alone can lead to incorrect conclusions about system health and scalability. This note explores what CPU percentage and load average really represent, how they are measured, and why they must be interpreted together. We’ll also discuss hyperthreading, implications for auto‑scaling, and practical strategies to avoid common pitfalls.

------------------------------------------------------------------------

### 1. CPU Percentage: What It Is and How It’s Measured

**Definition** CPU percentage indicates the proportion of time the CPU spends executing non‑idle tasks over a given interval. It is typically broken down into several states:

- **user** – time spent running user‑space processes

- **system** – time spent in the kernel on behalf of processes

- **nice** – user space with modified priority

- **iowait** – time waiting for I/O to complete (this is still idle time, but the CPU is blocked because no progress can be made)

- **irq / softirq** – time servicing hardware/software interrupts

- **steal** – time waiting for the hypervisor to schedule the virtual CPU (in virtualized environments)

- **idle** – time doing nothing

**Measurement** The kernel maintains counters for each state. Tools like `[tool name omitted in the LinkedIn export]` sample these counters over a short interval (e.g., 1 second) and calculate the percentage of time spent in non-idle states. The export has lost the command names and the accompanying formula, so I have not reconstructed them here.

[Formula omitted from the LinkedIn export.]

The export also omits the terms in the following expression describing how iowait is treated. I have left that gap explicit rather than guessing at the original notation. However, many administrators treat iowait as a separate metric because it hints at disk bottlenecks.

**Example** On a single‑core machine, if over 1 second the CPU was busy for 0.8 s and idle for 0.2 s, CPU usage = 80%. If 0.3 s of that idle time was actually iowait, then the system was “busy” for 80% but 30% of the time it was blocked on I/O. This nuance matters.

------------------------------------------------------------------------

### 2. Load Average: The Bigger Picture

**Definition** Load average represents the average number of processes in a runnable or uninterruptible state over 1, 5, and 15 minutes. Historically, it only counted processes **running** or **waiting for CPU** (the run queue). Since Linux 2.6.x, it also includes processes in **uninterruptible sleep** (TASK_UNINTERRUPTIBLE), which typically means they are waiting for I/O (disk, NFS, etc.) **but not** for network I/O (which is interruptible). This change made load average a more holistic indicator of system pressure – it now reflects contention for both CPU and I/O resources.

**Calculation** Load average is an exponential moving average. Each time the kernel updates the load, it updates an exponentially weighted average. The export has lost the displayed equation:

[Load-average equation omitted from the LinkedIn export.]

Here, the task count is the number of tasks currently running or in uninterruptible sleep. The 1‑minute average decays faster than the 15‑minute average.

**Interpretation**

- Load average **≤ number of CPU cores** generally means the system can handle the current demand without excessive queuing.

- Load average **\> number of cores** indicates that some tasks are waiting – either for CPU (if they are runnable) or for I/O (if they are in uninterruptible sleep). It does **not** mean the CPU is 100% busy; it means there is more demand than the system can serve immediately.

**Example** On a 4‑core machine, a load average of 3.5 suggests that, on average, 3.5 tasks are actively competing for resources – that’s below core count, so likely no severe queuing. A load average of 8, however, indicates that tasks are piling up.

------------------------------------------------------------------------

### 3. Why CPU Alone Is Deceptive

CPU percentage tells you how hard the processor is working; load average tells you how many tasks are waiting for work to be done. The two metrics can diverge dramatically.

| CPU usage | Load average | Interpretation (single-core system) |
|---|---:|---|
| 99% | 1.0 | **Healthy:** the CPU is fully utilized by one compute-bound task, with no additional runnable work waiting. |
| 20% | 2.0 | **Potential problem:** tasks may be in uninterruptible I/O sleep, contributing to load while the CPU remains mostly idle. Inspect task states and I/O latency before concluding the cause. |

**Why this happens** When processes are in uninterruptible sleep (waiting for I/O), they contribute to load average but not to CPU usage. The CPU is idle because it has nothing to do until the I/O completes. This is a classic sign of an I/O bottleneck.

**Example** A web server with a slow disk may have hundreds of threads waiting for file reads. CPU usage stays low because threads are sleeping, yet response times skyrocket. Load average would be high, revealing the true pressure.

------------------------------------------------------------------------

### 4. Building a Correct Mental Model

### On‑Premise Environments

- You control the entire hardware stack.

- CPU usage reflects your own workload’s compute demand.

- Load average gives a combined view of CPU and I/O pressure.

- **Steal time** is usually zero (unless you use virtualization).

- You can correlate load average with disk latency, network stats, etc., to pinpoint bottlenecks.

### Cloud Environments

- Virtualization adds **steal time** – time your VM is ready to run but the hypervisor schedules another VM. High steal time can inflate CPU usage artificially.

- Disk I/O performance may be throttled or burstable (e.g., AWS EBS with IOPS credits). I/O waits can spike load average while CPU stays low.

- **Noisy neighbors** can affect both CPU steal and I/O latency.

- Monitoring both CPU and load average becomes even more critical because the underlying infrastructure is shared.

------------------------------------------------------------------------

### 5. Hyperthreading: A Subtle Twist

Hyperthreading (HT) makes each physical core appear as two logical CPUs. The operating system sees twice as many cores, but each logical core shares execution resources with its sibling.

- CPU usage can show 100% on both logical cores even if the physical core is saturated – the metric is per logical CPU.

- Load average is measured in terms of tasks, not logical CPUs. If you have 4 physical cores with HT (8 logical CPUs), a load average of 6 might be acceptable for compute‑bound tasks (since the physical cores can handle roughly 4 threads at full speed, but HT can improve throughput when threads are not too heavy). However, if the tasks are I/O‑bound, load average 6 might still be fine because they are waiting, not contending for CPU.

**Misinterpretation risk** Some administrators divide load average by the number of logical CPUs. This can be misleading because a load of 8 on an 8‑logical‑CPU machine may actually mean the 4 physical cores are heavily overcommitted. Always consider the **physical core count** as the baseline for compute saturation, while remembering that I/O‑bound tasks can inflate load beyond that without hurting CPU.

------------------------------------------------------------------------

### 6. Auto‑Scaling on CPU Alone Is Not Enough

Many auto‑scaling policies rely solely on CPU utilization. The following real‑world incident illustrates the danger.

### A Cautionary Tale

> We had a service running on EC2 instances (4 vCPU, EBS volumes with ~3 IOPS/GB provisioned). One day, latency shot up, but CPU usage hovered around 25%. The load average, however, had spiked to 36. A developer had accidentally enabled DEBUG logging in production. The service wrote excessive logs to disk, saturating the EBS volume’s I/O capacity. Processes were spending most of their time in uninterruptible sleep waiting for disk writes, hence the low CPU usage. Because the auto‑scale trigger was CPU‑only, it never fired. Had it scaled out, new instances would have written to their own EBS volumes, potentially spreading the I/O load and reducing contention. The incident could have been mitigated.

**Why Load‑Based Auto‑Scale Is Rare**

- Cloud providers (like AWS) historically did not offer auto‑scaling on load average. Custom metrics are possible but require extra work.

- In containerized environments (Kubernetes), load average is a **host‑level metric** – it reflects all processes on the node, not just those in your container. Using it for container auto‑scaling would be inaccurate because other tenants’ workloads pollute the measurement.

- Hence, many teams fall back to CPU‑only scaling, missing critical I/O‑driven congestion.

### A Pragmatic Alternative: Response Time as a Proxy

If load average is hard to obtain in cloud/container setups, consider using **application response time** as a complementary signal. A policy like:

> **Scale if (CPU \> X%) AND (average response time \> Y ms) over the last N minutes**

- **Why it helps**: High response time can indicate internal contention (e.g., I/O, locks) even when CPU is low. The example above would have triggered because disk waits increased latency.

- **Why it’s not perfect**: Response time could rise due to a downstream dependency (e.g., a database or external API). Scaling your application won’t fix that; it might even worsen the problem by generating more calls.

- **Mitigation**: Proper circuit breakers and graceful degradation can prevent downstream issues from cascading. If those are in place, a sustained increase in response time is more likely to point to your own service’s bottleneck.

Response time metrics require application instrumentation (e.g., 95th or 99th percentile latency), but they are readily available in modern observability stacks. They provide a user‑focused view of performance that complements system‑level metrics.

------------------------------------------------------------------------

### 7. Conclusion: A Multi‑Metric Approach

- **CPU usage** tells you how much time processors spend executing work, but it does not count tasks sleeping while waiting for I/O.

- **Load average** reveals overall system pressure, including I/O contention, but it is less granular and harder to obtain in virtualized/container environments.

- **Always examine both** when troubleshooting. A low CPU with high load average is a classic I/O bottleneck.

- In the cloud, be aware of steal time and burstable I/O.

- For auto‑scaling, consider combining CPU with application‑level metrics like response time, or use custom metrics that approximate load average (e.g., run queue length if accessible).

- Remember that hyperthreading can skew CPU percentages; physical core count is a better reference for compute saturation.

By building a mental model that integrates these metrics, you can avoid the trap of trusting CPU alone and make more informed decisions about capacity and scaling.
