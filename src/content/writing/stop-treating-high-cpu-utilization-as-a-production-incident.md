---
title: Stop Treating High CPU Utilization as a Production Incident
description: Stop Treating High CPU Utilization as a Production…
pubDate: '2026-11-20'
category: "Systems & Performance"
readingTime: 29 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/stop-treating-high-cpu-utilization-as-a-production-incident.svg
sourceImages: []
---


# Stop Treating High CPU Utilization as a Production Incident

*CPU utilization, load average, hyperthreading, Linux scheduling, Kubernetes CPU limits, and why a green dashboard doesn't necessarily mean a healthy system.*

***We have confused resource consumption with resource contention. And Kubernetes has made that confusion even more interesting.***

There is a peculiar thing that happens in production engineering.

- Someone opens Grafana, sees CPU utilization at 90%, posts a screenshot in the engineering channel, and starts asking whether we need to scale the service.
- Someone else suggests increasing the instance size.
- Another person looks at Kubernetes CPU limits.
- Eventually, somebody changes a few resource configurations.
- The graph turns green. Everyone is happy.

But there is one question nobody seems to ask:

- **Was there actually a problem in the first place?**

I have always found this approach to infrastructure monitoring somewhat backwards. We seem to have developed an instinct to treat high resource utilization as something inherently undesirable.

***Why?***

If I have provisioned 32 CPU cores, why should I be worried that my application is using all 32 of them? Isn't that precisely why I provisioned them?

I don't buy the idea that a healthy production system must have substantial idle capacity at all times.

A CPU is a resource meant to execute instructions. *Keeping it idle merely to maintain an aesthetically pleasing utilization graph is not an engineering objective.*

Of course, ***headroom matters.*** Traffic bursts, failover capacity, workload variability and recovery requirements all need to be considered. But these are capacity-planning considerations, not evidence that 100% CPU utilization is itself a performance problem.

---

I think we have confused three very different things:

- **Utilization:** How much of the resource are we consuming?
- **Saturation:** How much work is waiting because the resource cannot serve it immediately?
- **Application health:** Is the system actually delivering the expected throughput and latency?

These are not interchangeable concepts.

Understanding this distinction is fundamental to operating distributed systems, particularly when running them on Kubernetes.

---

## 1. A CPU at 100% can be perfectly healthy

Let's start with a simple example.

- You have a machine with eight physical CPU cores.
- Your application is processing incoming requests, performing computation, serializing responses and doing some background processing.
- All eight cores are consistently busy.

Your dashboard reports:

```text
CPU utilization:      100%
Request throughput:   10,000 requests/second
P99 latency:          40 ms
Error rate:           0.01%
Request queue:        Stable
```



*What exactly is wrong?*

- **Nothing**, based on these observations.

The machine is doing useful work, the application is making progress, and requests are completing within their latency objectives.

*If the workload is predictable and throughput is stable, this might actually be a very efficiently utilized machine.*

---

Now consider another machine:

```text
CPU utilization:        45%
P99 latency:            900 ms
Request queues:         Growing
Load average:           25
Blocked tasks:          Several
```



---

**Which machine is healthier?**

- I would investigate the *second machine first.*

The point is simple:

- CPU utilization tells us how busy the processor is. It does not tell us whether the application is making progress efficiently.
- A processor can be busy doing useful work. It can also be busy because of excessive context switching, inefficient computation, garbage collection, spin loops or unnecessary background activity.
- Likewise, a processor can be relatively idle while application threads are blocked waiting for disk, network, locks or other dependencies.

**Utilization alone cannot distinguish these situations.**

---

## 2. How is CPU utilization actually calculated?

Before interpreting CPU utilization, it is worth understanding where that percentage comes from.

*The processor does not continuously report a utilization percentage or a health score.*

Linux maintains cumulative CPU accounting statistics, exposed through "***/proc/stat"***, which record how much time each logical CPU has spent in different states since boot.

A typical excerpt looks something like this:

```text
cpu  12000  200  4000  80000  500  100  200  0  0  0
cpu0 3000   50   1000  20000  100   25   50  0  0  0
cpu1 3000   50   1000  20000  100   25   50  0  0  0
```



The first line, , represents aggregate accounting across all logical CPUs.

The subsequent lines provide accounting for individual logical CPUs.

The columns represent:

- **User:** Time spent executing application code in user space.
- **Nice:** Time spent executing lower-priority processes.
- **System:** Time spent executing kernel code.
- **Idle:** Time when the CPU had no task to execute.
- **I/O wait:** Accounting for time associated with waiting for I/O completion while the CPU is idle.
- **IRQ / SoftIRQ:** Time spent handling hardware and software interrupts.
- **Steal:** Time a virtual CPU was ready to run but could not execute because the hypervisor scheduled other work.
- **Guest / Guest Nice:** Accounting associated with virtual CPUs executing guest workloads. These values overlap with user/nice accounting and should not be independently added again.

These are cumulative counters, generally reported in ***USER\_HZ*** clock ticks.

Tools such as ***top****,* ***mpstat*** and ***vmstat*** take observations at different points in time and calculate the differences.

```text
       SAMPLE 1                  SAMPLE 2
          |                         |
          v                         v
     CPU counters              CPU counters
          |                         |
          +------------+------------+
                       |
                       v
                 Calculate deltas
                       |
                       v
              Time spent in each
                  CPU state
                       |
                       v
               Calculate percentages
```



Conceptually:

For a simplified calculation:

```text
CPU utilization = (Total time - Idle time)
                  ------------------------- x 100
                         Total time
```



Suppose we observe a CPU over a one-second interval.

- It spends 750 milliseconds executing work and 250 milliseconds idle.

```text
CPU utilization = (1000 - 250) / 1000 x 100

                = 75%
```



The same principle applies to multiple logical CPUs.

- If a machine has eight logical CPUs and they collectively spend six CPU-seconds doing work during one second of wall-clock time:

```text
Total available CPU time = 8 CPU-seconds

CPU time consumed        = 6 CPU-seconds

Aggregate utilization   = 6 / 8 x 100

                         = 75%
```



One important accounting detail: ***I/O wait is not CPU execution time.***

The CPU is generally available to execute other work while an I/O operation is outstanding. Linux accounts for **I/O wait** separately, and the accounting has some limitations, particularly on multicore systems.

Monitoring tools can differ in how they treat I/O wait and other states when calculating displayed utilization. The formula above is therefore a useful simplification, not a universal description of every tool's implementation.

- The important takeaway is that CPU utilization is calculated over a sampling interval.
- It is not an instantaneous property of the processor.
- A short burst can disappear into the interval average, while sustained activity becomes visible.

And this brings us to another distinction.

---

## 3. Utilization versus saturation: where the actual problem begins

Imagine an eight-logical-CPU machine. For simplicity, let's initially assume *one hardware execution context per core.*

---

**Scenario A: Eight runnable threads**

All eight CPUs are executing work.

```text
                 8 CPU CORES

    CPU 0  [ Thread 1  ]
    CPU 1  [ Thread 2  ]
    CPU 2  [ Thread 3  ]
    CPU 3  [ Thread 4  ]
    CPU 4  [ Thread 5  ]
    CPU 5  [ Thread 6  ]
    CPU 6  [ Thread 7  ]
    CPU 7  [ Thread 8  ]

    Runnable threads: 8
    CPU utilization:  100%
    CPU backlog:     None
```



The processor is fully occupied, but there is no competing runnable work waiting for CPU time.

This is not necessarily a problem.

---

**Scenario B: Forty runnable threads**

Now imagine that 40 threads are continuously runnable.

The machine still has only eight execution slots.

```text
                 8 CPU CORES

    CPU 0  [ Thread 1  ]
    CPU 1  [ Thread 2  ]
    CPU 2  [ Thread 3  ]
    CPU 3  [ Thread 4  ]
    CPU 4  [ Thread 5  ]
    CPU 5  [ Thread 6  ]
    CPU 6  [ Thread 7  ]
    CPU 7  [ Thread 8  ]

             COMPETING FOR CPU

    Thread  9   Thread 10   Thread 11
    Thread 12   Thread 13   Thread 14
    Thread 15   Thread 16   Thread 17
    Thread 18   Thread 19   Thread 20
    Thread 21   Thread 22   Thread 23
    Thread 24   Thread 25   Thread 26
    Thread 27   Thread 28   Thread 29
    Thread 30   Thread 31   Thread 32
    Thread 33   Thread 34   Thread 35
    Thread 36   Thread 37   Thread 38
    Thread 39   Thread 40
```



The operating system scheduler must distribute execution time among these threads.

- They cannot all execute simultaneously.
- They compete for available CPU time.

A request might need several CPU-bound operations to complete. If its thread repeatedly waits for a scheduling opportunity, overall request latency increases.

The CPU is still at 100%, but now we have evidence of contention.

This is the distinction:

**High utilization means the resource is busy. Saturation means demand is competing for the resource.**

*They are related, but they are not the same thing.*

---

## 4. Load average: a useful metric that is frequently misunderstood

*Load average is one of those Linux metrics that gets quoted frequently and understood less frequently.*

- CPU utilization tells us how much time the CPUs spent executing work.
- Load average tells us something different.

On Linux, load average represents the average number of tasks in either:

- Runnable state **(****)**: Running or waiting to get CPU time.
- Uninterruptible sleep **(****)**: Tasks blocked in uninterruptible sleep, commonly while waiting for I/O.

Linux exposes three load-average values, representing exponentially smoothed averages over the last 1, 5 and 15 minutes.

```text
load average: 8.00, 12.00, 10.00
```



For example:

These are three separate time-window averages.

- They are not added together, ***and they are not divided by the number of processors.***

A common misconception is that load average is already expressed per CPU.

- It isn't.

A load average of 8 means that, over the relevant averaging period, an average of eight tasks contributed to system load.

The number of logical CPUs becomes relevant when we interpret that value.

Consider an eight-logical-CPU machine:

```text
Machine:      8 logical CPUs
Load average: 8
```



It is tempting to conclude that the machine is at 100% CPU utilization.

That conclusion would be incorrect.

Load average does not tell us how much CPU time was actually consumed. It tells us how many tasks were runnable or in uninterruptible sleep.

We can normalize it against the number of logical CPUs as a rough heuristic:

```text
Load per logical CPU = Load average / Logical CPUs
```



But this is an interpretation we perform. Linux does not normalize the load average itself.

---

Let's compare two machines.

```text
Logical CPUs:       8
CPU utilization:  100%
Load average:       8

Runnable tasks:     8
D-state tasks:      0
```



**Machine A**

The machine may be doing useful work across all its CPUs, with little or no CPU queueing.

```text
Logical CPUs:       8
CPU utilization:   45%
Load average:      24

Runnable tasks:     2
D-state tasks:     22
```



---

**Machine B**

Despite considerably lower CPU utilization, Machine B may be experiencing serious I/O pressure, with many tasks stuck waiting for I/O completion.

*Adding more CPU cores is unlikely to solve the underlying problem.*

This is why load average should never be interpreted in isolation or treated as another way of expressing CPU utilization.

- It is a measure of system load, not CPU consumption.

To understand whether the system is actually under CPU pressure, look at:

- runnable queue depth,
- CPU pressure stall information (PSI),
- I/O latency
- and application-level latency together.

**A high load average does not necessarily mean the CPUs are busy. And low CPU utilization does not necessarily mean the system is healthy.**

---

## 5. Hyperthreading: 16 logical CPUs are not 16 physical cores

There is another assumption hidden in almost every CPU utilization discussion: ***that a CPU reported by the operating system represents a physical CPU core.***

It doesn't necessarily.

Take an Intel server with eight physical cores and Hyper-Threading enabled.

The operating system sees 16 logical CPUs.

```text
                 PHYSICAL CPU PACKAGE

    +------------------------------------------+
    |                                          |
    |  PHYSICAL CORE 0                         |
    |  +---------------+  +---------------+    |
    |  | Logical CPU 0 |  | Logical CPU 1 |    |
    |  +---------------+  +---------------+    |
    |       Shared execution resources         |
    |                                          |
    |  PHYSICAL CORE 1                         |
    |  +---------------+  +---------------+    |
    |  | Logical CPU 2 |  | Logical CPU 3 |    |
    |  +---------------+  +---------------+    |
    |       Shared execution resources         |
    |                                          |
    |                  ...                     |
    |                                          |
    |  PHYSICAL CORE 7                         |
    |  +---------------+  +---------------+    |
    |  | Logical CPU 14|  | Logical CPU 15|    |
    |  +---------------+  +---------------+    |
    |                                          |
    +------------------------------------------+

             8 physical cores
             16 logical CPUs
```



**So, did Intel just double the processing capacity?**

- No.

Hyper-Threading is Intel's implementation of Simultaneous Multithreading (SMT).

A physical core has execution resources:

- instruction pipelines,
- execution units,
- registers,
- caches
- and other microarchitectural components.

With SMT, the core exposes multiple hardware execution contexts to the operating system.

- Each context has its own architectural state, but the contexts share significant underlying execution resources.

The objective is to improve utilization of those resources.

---

### Why does this help?

Consider a thread that is waiting for data from memory.

- Its execution may stall because the required cache line hasn't arrived.
- Without another runnable thread, some execution resources might remain underutilized during that period.
- With SMT, the processor can execute instructions from another hardware thread while the first thread is stalled, provided the available execution resources and dependencies permit it.

```text
             WITHOUT SMT

    Thread A:
    [Execute][Execute][Memory wait][Idle][Execute]



             WITH SMT

    Thread A:
    [Execute][Execute][Memory wait][  ][Execute]

    Thread B:
    [Execute][Execute][Execute][Execute][Execute]

    Both contexts share physical core resources.
```



This is a simplified illustration, but it captures the idea.

- SMT allows a processor core to exploit otherwise underutilized execution opportunities.
- It does not create another complete physical core.

Depending on the workload, SMT can improve aggregate throughput, sometimes meaningfully.

*But the improvement is workload-dependent.*

**Two compute-intensive threads competing for the same execution units may see much less benefit than two threads with complementary execution characteristics.**

In some workloads, *SMT can even hurt individual-thread performance because of resource contention.*

**Two logical CPUs sharing a physical core are not equivalent to two independent physical cores.**

---

### Why ARM servers generally don't have Hyper-Threading

Mainstream ARM server processors, particularly those based on Arm Neoverse designs, generally implement one hardware thread per physical core.

- **AWS Graviton**, for example, exposes **one vCPU per physical core**.

There are several reasons to make this trade-off.

- Single-thread-per-core designs avoid competition between sibling hardware threads for execution resources and simplify one aspect of performance isolation.
- They also allow processor designers to focus on physical core count, power efficiency and single-thread execution.

This doesn't eliminate contention elsewhere. *Caches, memory controllers, interconnects and DRAM bandwidth are still shared.*

It is a design trade-off, not evidence that ARM inherently cannot implement SMT.

---

### Why this matters in production

```text
       X86 SERVER             ARM SERVER

    Physical cores: 16     Physical cores: 16
    Threads/core:    2     Threads/core:    1
    Logical CPUs:   32     Logical CPUs:   16
    SMT:            Yes    SMT:            No
```



Consider:

- The x86 machine exposes twice as many schedulable hardware threads, **but it does not necessarily deliver twice the throughput**.
- Likewise, the ARM machine having 16 logical CPUs **does not mean it has half the processing capacity.**

Its individual cores may have different execution characteristics, clock frequencies, cache structures and memory bandwidth.

- You need actual workload benchmarks to compare them.

This also matters when interpreting load average. Normalizing load against logical CPUs is useful, but it does not make different CPU topologies equivalent.

---

## 6. Kubernetes: why are we putting artificial ceilings on CPU?

Now let's get to the part I find particularly interesting.

Kubernetes has two CPU resource concepts: **requests** and **limits**.

Unfortunately, many configurations treat them as a pair that must always be specified together.

I don't think that's a good default for general-purpose application workloads.

```text
resources:
  requests:
    cpu: "2"
  limits:
    cpu: "4"
```



---

Consider:

**What does this mean?**

- The request of two CPUs is primarily used by the Kubernetes scheduler when deciding where to place the pod.
- It also influences the container's relative CPU weight when there is contention.

The limit of four CPUs is different.

- It creates a hard CPU bandwidth ceiling enforced through Linux cgroups.

These are fundamentally different mechanisms.

---

### What happens when we specify a CPU request but no limit?

```text
resources:
  requests:
    cpu: "2"
```



Consider:

There is no CPU limit.

The scheduler accounts for the two-CPU request when placing the pod.

**Under CPU contention, the container receives a relative share of CPU time based on its configured weight.**

However, when the node has spare CPU capacity, the container can consume more than its request.

This is an important distinction.

***A request is not a hard ceiling.***

It is also not a reservation of two permanently dedicated physical cores in ordinary Kubernetes scheduling.

The request helps determine placement and relative entitlement under contention. It doesn't prevent the workload from using otherwise idle CPU capacity.

---

### Let the scheduler do its job

Linux already has a CPU scheduler. It knows how to schedule runnable tasks and distribute CPU time among competing workloads.

Kubernetes translates CPU requests into relative CPU weights, which are used by the kernel when distributing CPU time under contention.

- On cgroup v1, this is traditionally represented through CPU **shares**.
- On cgroup v2, through **cpu.weight**.

The exact distribution is hierarchical and depends on which workloads are competing within the relevant cgroup hierarchy.

But the principle is straightforward:

- Workloads with larger requests receive a greater relative share when CPU is contested.

Consider a simplified node:

```text
                 KUBERNETES NODE
                     16 CPUs

    +--------------------------------------+
    |                                      |
    |  POD A                               |
    |  CPU request: 2                      |
    |  Actual usage: 5                     |
    |                                      |
    |  POD B                               |
    |  CPU request: 4                      |
    |  Actual usage: 4                     |
    |                                      |
    |  POD C                               |
    |  CPU request: 2                      |
    |  Actual usage: 1                     |
    |                                      |
    |  Remaining capacity: 6 CPUs          |
    |                                      |
    +--------------------------------------+
```



These numbers are illustrative, but they demonstrate the point.

- A pod requesting two CPUs can use five when capacity is available, provided it isn't constrained by a CPU limit or another CPU affinity restriction.

Now imagine another workload arrives and the node becomes CPU-contended.

- The scheduler and cgroup CPU weights determine how CPU time is distributed.
- The workload with a larger request gets a larger relative weight under contention.

This is a softer form of resource control than imposing a hard quota.

Why should we prevent an application from using otherwise idle CPU capacity when the kernel already has mechanisms to share CPU fairly under contention?

**That's the question I think we should be asking.**

---

## 7. CPU limits introduce a second scheduling constraint

When you specify a CPU limit, Kubernetes configures a CPU bandwidth quota through Linux cgroups.

- This is not simply a request to the scheduler to give your application fewer CPU cycles.
- It is a hard limit on the aggregate CPU time the cgroup can consume over a scheduling period.

For a simplified example, assume a 100 ms CFS bandwidth period.

A two-CPU limit gives the container:

```text
    CPU quota = 2 x 100 ms

              = 200 ms of aggregate
                CPU time per 100 ms period
```



The container can consume this quota across multiple CPUs simultaneously.

```text
                 100 ms PERIOD

    Core 0:  [ Running for 100 ms ]
    Core 1:  [ Running for 100 ms ]

    Total CPU time consumed = 200 ms

    QUOTA EXHAUSTED

    Remaining period: Container is throttled until quota
    becomes available again.
```



- The application might have more work waiting.
- The node might have 20 completely idle cores.
- But the container is still restricted by its own configured quota.

```text
          KUBERNETES NODE: 32 CPUs

    +---------------------------------------+
    |                                       |
    |  POD A: CPU LIMIT = 2                 |
    |                                       |
    |  QUOTA EXHAUSTED                      |
    |  [ THROTTLED ]                        |
    |                                       |
    |  POD B:                               |
    |  [ RUNNING ]                          |
    |                                       |
    |  POD C:                               |
    |  [ RUNNING ]                          |
    |                                       |
    |  Remaining CPUs: IDLE                |
    |                                       |
    +---------------------------------------+
```



- The container cannot consume arbitrary spare CPU capacity beyond its quota.

This is where things become particularly unpleasant for latency-sensitive workloads.

- A request might arrive just after the container has exhausted its quota.
- Its worker thread wants to execute, but the cgroup must wait for quota replenishment.
- The request gets delayed even though there are idle CPUs elsewhere on the machine.

The issue isn't necessarily physical CPU scarcity.

**It is the enforcement of an artificial bandwidth ceiling.**

The 100 ms period is a common default, not a universal constant. The actual period and quota depend on the cgroup configuration.

---

## 8. Why I generally prefer CPU requests without CPU limits

***I want to make the argument carefully because this isn't about removing all resource controls.***

For general-purpose application workloads, **we should strongly consider specifying CPU requests without imposing CPU limits by default.**

The reasoning is straightforward.

---

- **First, the operating system already has a scheduler.**

We don't need to impose a hard quota on every container just because it has a CPU request.

Requests provide the scheduler with information about resource demand and influence relative allocation under contention.

---

- **Second, applications have their own concurrency models.**

The number of worker threads, runtime scheduling decisions and actual runnable work determine how much CPU an application can consume.

A CPU limit doesn't understand any of that. It only enforces a quota.

---

- **Third, hard quotas can introduce latency spikes.**

CFS bandwidth throttling can stop all runnable tasks in a cgroup for the remainder of a period after the quota is exhausted.

This can hurt tail latency even when the node has spare capacity.

---

- **Fourth, we should not confuse isolation with utilization control.**

If a workload is consuming too much CPU, we should understand why.

Is it receiving too many requests? Is it doing unnecessary computation? Is concurrency poorly configured? Is it stuck in a loop?

A hard CPU ceiling may contain the symptom while making application latency worse.

There is a distinction between limiting resource consumption and controlling application behaviour.

CPU limits do the former. They don't automatically do the latter.

---

## Does this mean CPU limits should never be used?

***No.***

There are legitimate use cases:

- Strong resource isolation between untrusted workloads.
- Environments with strict per-tenant CPU budgets.
- Shared platforms where runaway workloads must have hard ceilings.
- Workloads with known, carefully benchmarked CPU requirements.
- Environments where the operational consequences of unrestricted CPU consumption outweigh the throttling risk.

There are also other ways to manage noisy neighbours:

- sensible CPU requests,
- dedicated node pools,
- workload isolation,
- admission policies,
- concurrency controls
- and horizontal scaling.

***My argument is not that CPU limits are universally wrong.***

*It is that they should be an intentional exception based on a concrete requirement, rather than an automatic companion to every CPU request.*

**Don't impose a hard ceiling on every application simply because Kubernetes gives you a field to configure one.**

---

## 9. Your application runtime matters more than you think

There is another aspect that makes blanket CPU limits particularly interesting.

- Applications don't necessarily consume CPU in proportion to the number of CPUs available on the host.
- The runtime, language and concurrency model determine how much parallel work an application can generate.

---

### Consider Python.

In conventional GIL-enabled CPython, multiple threads can exist, but only one thread at a time can execute Python bytecode within a given interpreter.

Threads are still useful for I/O concurrency, and native extensions can release the GIL, but ordinary Python CPU-bound code does not automatically execute in parallel merely because the machine has 32 CPUs.

You can run multiple processes to achieve parallel execution, use native extensions, or use free-threaded CPython builds where appropriate.

The runtime's execution model matters.

---

### Now consider Go.

Go has a different concurrency model.

- It schedules goroutines over operating system threads, and determines how many goroutines can execute simultaneously.
- The Go runtime manages OS threads dynamically. *It does not simply create a fixed number of threads equal to the CPU count at startup.*

There is an important historical detail here.

- Before Go 1.25, the default was based on the logical CPUs available to the process. It generally ***did not account for a container's CPU quota.***
- Imagine a container running on a 64-logical-CPU machine with a CPU limit of two CPUs.
- The Go runtime could initially configure parallel execution for 64 logical CPUs, while the Linux kernel enforced a two-CPU quota.
- The application could run many goroutines in parallel, consume its quota quickly and then experience throttling.

This is precisely the kind of mismatch between runtime scheduling and kernel-level CPU enforcement that can affect tail latency.

Go 1.25 introduced **container-aware**  **defaults.**

On Linux, the runtime now considers the cgroup CPU quota, in addition to logical CPU availability and CPU affinity. *It also periodically updates the default when those values change.*

There is an important detail, though:

- **Go uses the CPU quota, not the Kubernetes CPU request, when making this calculation.**

This is particularly interesting when running Go applications without CPU limits.

- With no quota imposed, the runtime generally falls back to the logical CPUs available to the process, subject to CPU affinity and other constraints.
- It can therefore take advantage of additional idle capacity rather than being artificially restricted to its CPU request.

These defaults apply when the application uses the Go 1.25 runtime behaviour and has not overridden or disabled the container-aware defaults.

*This is one of the strongest practical arguments for understanding the interaction between application runtimes and Kubernetes resource configuration.*

**The same CPU limit can have very different consequences for applications written in different languages, with different concurrency models and runtime schedulers.**

---

**A CPU quota is not application-aware.**

- It doesn't know whether your workload has one runnable thread, 100 goroutines, a garbage collector, a native computation library or an I/O-heavy worker pool.
- It simply enforces aggregate CPU time.

That is a fairly blunt instrument to apply indiscriminately.

---

## 10. HPA: CPU utilization is relative to requests

Kubernetes introduces another interesting complication through the Horizontal Pod Autoscaler.

- A common configuration is to scale a deployment based on average CPU utilization, with a target of 70%.
- But utilization in this context is calculated **relative to the CPU request,** not simply the absolute capacity of the node.

```text
resources:
  requests:
    cpu: "1"
```



Consider:

If the container consumes 700 millicores:

```text
CPU request:        1 CPU
Actual consumption: 700m

CPU utilization:    70%
```



Now imagine someone changes the request to 500 millicores.

```text
CPU request:        500m
Actual consumption: 700m

CPU utilization:   140%
```



- Nothing about the workload changed.
- Nothing about the actual CPU consumption changed.
- Only the denominator changed.
- Yet the HPA can make a different scaling decision.

This is why ***CPU requests are not merely administrative numbers in a Kubernetes manifest***.

They influence:

- Scheduling and placement.
- Relative CPU allocation under contention.
- Autoscaling behaviour.

It is entirely possible to have an application that is performing well but is continuously scaling because the requests were poorly chosen.

**CPU-based autoscaling is useful, particularly for CPU-bound services, but it should be understood in the context of workload characteristics.**

For an I/O-bound service, request concurrency, queue depth or latency might be more meaningful scaling signals.

Also, removing CPU limits does not mean removing CPU requests.

The latter remain important for scheduling and HPA utilization calculations.

---

## 11. What should we actually monitor?

If I were building an operational dashboard for a Kubernetes service, *we should not make CPU utilization the centrepiece of application health monitoring.*

We should monitor the relationship between resource consumption, resource pressure and application performance.

```text
    CPU UTILIZATION
    How busy is the processor?
             |
             v

    CPU SATURATION
    Is runnable work waiting?
             |
             v

    RESOURCE PRESSURE
    How much time is the workload
    losing because of contention?
             |
             v

    APPLICATION HEALTH
    Are latency, throughput and
    reliability within expectations?
```



There are several metrics worth correlating.

---

### CPU utilization

Useful for understanding resource consumption, capacity planning and changes in workload behaviour. High utilization alone is not a performance incident.

---

### Runnable tasks and run queue

A sustained backlog of runnable tasks relative to available logical CPUs is a stronger indication of CPU contention than utilization alone.

---

### CPU throttling

Particularly important if CPU limits are configured.

Monitor throttled periods and throttled time, and correlate them with application latency.

If you have chosen not to impose CPU limits, this particular form of quota throttling should no longer constrain the workload, although other scheduling and contention effects remain.

---

### CPU Pressure Stall Information (PSI)

This is one of the more interesting Linux facilities that deserves attention.

***PSI measures the time tasks spend stalled because of resource contention.***

```text
some avg10=20.00
```



For CPU, the metric indicates the percentage of time during which at least one runnable task was waiting for CPU.

For example:

- This means that, over the 10-second averaging window, at least one task experienced CPU contention for approximately 20% of the time.
- It is more informative than utilization alone because it tells us whether runnable work is actually being delayed.
- Unlike memory and I/O PSI, CPU PSI reports the metric rather than a metric at the system level.

You can inspect system-level pressure using:

```text
cat /proc/pressure/cpu
```



And on cgroup v2 systems, inspect the relevant workload cgroup:

```text
cat /sys/fs/cgroup/<path-to-cgroup>/cpu.pressure
```



---

### CPU steal

In virtualized environments, this indicates time when the VM wanted CPU but the hypervisor did not provide it.

---

### Application-level latency and throughput

Ultimately, this is what matters.

- A resource metric is useful because it helps explain application behaviour.
- If CPU utilization increases but latency, throughput and error rates remain healthy, there might be no immediate performance problem.
- If CPU utilization remains moderate but P99 latency deteriorates, we need to investigate other bottlenecks.

We should always correlate infrastructure metrics with application-level measurements.

---

## 12. What about headroom? Surely running at 100% leaves no room for bursts.

*Absolutely*.

This is where we should distinguish between two different engineering concerns:

**Performance health and capacity resilience.**

A system can be perfectly healthy at 100% CPU while having very little capacity to absorb an unexpected traffic spike.

Those are not contradictory statements.

---

Imagine a service processing 10,000 requests per second at 100% CPU.

- Its P99 latency is healthy, and throughput is stable.

---

Now traffic increases to 12,000 requests per second.

- The application cannot process requests as quickly as they arrive.
- Queues begin growing, latency increases, and eventually requests time out.

**We now have a capacity problem.**

But the original 100% CPU reading was not necessarily evidence of an existing performance problem.

It was evidence that the system had exhausted its immediately available CPU headroom.

That distinction is important when designing alerts.

We should rather have:

- A **capacity warning** when headroom becomes insufficient.
- A **performance alert** when latency or throughput violates an SLO.
- A **resource pressure alert** when contention is sustained and significant.

***These should not all be the same alert.***

- You can deliberately operate a batch-processing cluster at very high utilization because work can wait.
- You might choose substantially more headroom for an interactive API serving latency-sensitive requests.

The appropriate operating point depends on the workload, its burst characteristics, recovery requirements and latency objectives.

***There is no universal CPU utilization threshold that defines a healthy production system.***

---

## 13. How we should investigate a CPU-related incident

When an application starts experiencing latency or throughput degradation, and CPU utilization is high, my first instinct would not be to scale the number of CPUs or increase resource limits.

We should first establish;

- whether the system is actually CPU-constrained,
- whether work is accumulating somewhere,
- and what is preventing that work from making progress.

We should look at a few signals together rather than treating any single metric as the diagnosis.

### The diagnostic sequence

```text
              CPU utilization is high
                       |
                       v
             Is application latency or
                throughput degrading?
                  /           \
                NO             YES
                |               |
                v               v
          Check capacity    Investigate CPU
          and headroom      contention
                |               |
                |               v
                |         Is run queue
                |         consistently high?
                |            /       \
                |          YES        NO
                |           |          |
                |           v          v
                |       Investigate   Investigate
                |       CPU scheduling other bottlenecks
                |       contention     (I/O, locks,
                |           |          runtime, etc.)
                |           v
                |       Is there a
                |       CPU quota?
                |          /    \
                |        YES     NO
                |         |       |
                |         v       v
                |      Inspect   Investigate node-level
                |      throttling contention, steal,
                |      and quota  affinity and CPU profiles
                |         |
                |         v
                |      Correlate with
                |      latency and throughput
                |         |
                +---------+
                       |
              +--------+--------+
              |                 |
              v                 v
       Performance healthy   Bottleneck identified
              |                 |
              v                 v
       Is headroom enough?  Apply targeted fix:
           /      \         quota, capacity,
         YES      NO        application or
          |        |        I/O optimization
          v        v
       No action  Plan capacity
       needed     or scale
```



The distinction is important:

High utilization with healthy application performance is primarily a capacity-planning question.

High utilization with degraded performance requires an investigation into what is preventing the application from making progress.

---

### 1. Start with CPU utilization, but understand the denominator

Look at CPU utilization at both the node and container level.

- Establish whether the reported percentage is relative to total node capacity, a container's request, its limit, or another reference.
- High utilization by itself is not necessarily a problem.
- If the application is meeting its latency and throughput targets and there is no evidence of sustained contention, the CPU may simply be doing useful work.
- What we should look for is a change in utilization correlated with a deterioration in application performance.

A sudden increase in CPU consumption while throughput remains flat, for example, could indicate inefficient computation, excessive garbage collection, a busy loop or some other regression.

---

### 2. Check the run queue and load average

CPU utilization tells us how busy the CPUs are.

- The run queue tells us whether runnable tasks are waiting for CPU time.

On Linux, we should inspect the runnable task count using tools such as ***vmstat***, ***mpstat*** and ***sar***.

- A persistently growing run queue, relative to the available logical CPUs, is a much stronger indication of CPU contention than utilization alone.

We should also look at load average, but interpret it carefully.

- It includes both runnable tasks and tasks in uninterruptible sleep, commonly waiting for I/O.
- A high load average does not automatically mean the CPUs are overloaded.
- If CPU utilization is low but load average is high, we should investigate I/O latency and tasks stuck in D state before considering additional CPU capacity.

---

### 3. Check CPU pressure using PSI

Linux Pressure Stall Information provides a useful view of how much time tasks are losing because of resource contention.

```text
some avg10=20.00
```



For CPU pressure, the metric tells us the percentage of time during which at least one runnable task was stalled waiting for CPU time.

For example:

This means that, over the 10-second averaging window, at least one task experienced CPU contention for approximately 20% of the time.

We should correlate CPU PSI with run queue depth and application latency rather than treating it as an isolated alert.

---

### 4. If running in Kubernetes, inspect CPU throttling

***This is one of the first things we should check for a containerized application.***

Look at cgroup CPU statistics, particularly ***nr\_throttled*** and ***throttled\_usec*** on cgroup v2 systems.

- These indicate how often the container was throttled and how much time it spent being throttled.

Monitoring systems commonly expose related metrics such as:

```text
container_cpu_cfs_throttled_periods_total

container_cpu_cfs_throttled_seconds_total
```



The important question is not simply whether throttling exists.

- If a container has a CPU limit, some throttling may be expected.
- What matters is whether throttling is significant and correlates with increased latency, reduced throughput or growing application queues.
- A container can be throttled even when the node has spare CPU capacity.

That is precisely why ***we should examine its CPU limit before concluding that the node needs more cores.***

---

### 5. Check CPU steal and the underlying host

If the workload runs on virtual machines, we should inspect CPU steal time.

*A high steal value means the virtual CPU was ready to execute but the hypervisor did not schedule it because physical CPU resources were being used elsewhere.*

In that situation, the guest operating system may show CPU pressure even though the application itself has not suddenly become more computationally expensive.

- We should also check whether the workload is sharing physical cores through SMT, whether CPU affinity or cpusets restrict the CPUs available to it, and whether there are signs of host-level contention.
- This is particularly relevant when comparing workloads across different instance families or moving between x86 and ARM machines.
- The same advertised vCPU count does not necessarily represent equivalent physical execution capacity.

---

### 6. Finally, understand what the application is doing

Infrastructure metrics tell us that something is happening. They don't necessarily explain why.

We should look at:

- Application throughput and request latency.
- Application queue depth.
- Garbage collection behaviour.
- Thread or goroutine activity.
- Context switches.
- CPU profiles.

A CPU profile can help distinguish useful computation from time spent in serialization, compression, garbage collection, lock contention or an accidental hot loop.

The runtime matters too.

- A Python application constrained by the GIL behaves very differently from a highly concurrent Go service.
- A Go application with excessive parallelism can consume a container's CPU quota quickly, while a workload with insufficient parallelism may leave CPUs idle despite having pending work.

*The goal is to identify whether the bottleneck is the amount of available CPU, the application's ability to use it, or the way the operating system and container runtime are scheduling it.*

---

## Some practical commands we should use

These are the commands we should start with on a Linux host or inside the relevant container, depending on the metric being investigated.

```text
uptime
```



---

**Load average**

Shows the 1, 5 and 15-minute load averages.

Remember that load average includes runnable tasks and tasks in uninterruptible sleep. It is not CPU utilization.

---

**Per-CPU utilization**

```text
mpstat -P ALL 1
```



Reports CPU utilization for each logical CPU at one-second intervals.

This helps identify uneven distribution, individual CPUs being saturated, or workloads constrained by CPU affinity.

---

**Runnable tasks, blocked tasks and context switches**

```text
vmstat 1
```



Pay particular attention to:

```text
r:  Runnable tasks, including tasks waiting for CPU time.

b:  Tasks blocked in uninterruptible sleep.

cs: Context switches per second.

us: Time spent in user space.

sy: Time spent in kernel space.

wa: I/O wait.
```



- A persistently high relative to available logical CPUs can indicate CPU contention.
- A high count points towards blocked tasks, often requiring an I/O investigation.

---

**Per-process CPU utilization**

```text
pidstat -u 1
```



Shows CPU consumption by individual processes at one-second intervals.

Useful for identifying which process is actually consuming CPU instead of relying only on aggregate host or container metrics.

```text
cat /proc/pressure/cpu
```



---

**CPU pressure**

Shows system-level CPU pressure.

The values indicate the percentage of time during which at least one runnable task was stalled waiting for CPU time.

---

**Container CPU statistics (cgroup v2)**

```text
cat /sys/fs/cgroup/<path-to-cgroup>/cpu.stat
```



Shows CPU usage and bandwidth-control statistics, including throttling information such as **nr\_throttled** and **throttled\_usec**.

Useful for establishing whether a container is exhausting its CPU quota.

---

**Container CPU pressure (cgroup v2)**

```text
cat /sys/fs/cgroup/<path-to-cgroup>/cpu.pressure
```



Shows CPU pressure for the container's cgroup.

This helps distinguish pressure experienced by a particular workload from pressure observed across the entire host.

The paths above are illustrative. On systems using cgroup namespaces or different mount layouts, you need to identify the actual cgroup directory for the container.

---

### The signals We should correlate

```text
CPU utilization       -> How busy are the CPUs?

Run queue             -> How much runnable work is waiting?

Load average          -> How many tasks are runnable or in D state?

CPU PSI some          -> How much time are tasks stalled for CPU?

CPU throttling        -> Is a cgroup quota restricting execution?

CPU steal             -> Is the hypervisor withholding CPU time?

Application latency   -> Is the user actually experiencing degradation?

Throughput / queues   -> Is the system making progress or falling behind?
```



For Kubernetes, we should correlate these with pod-level metrics and application telemetry.

In particular, we should want to know whether the problem exists at the node level or only within a particular container.

A node with spare capacity and a throttled pod tells a very different story from a node where every CPU is saturated and runnable queues are growing.

- In the first case, we should investigate the ***container's CPU quota***.
- In the second, we should investigate ***node capacity and competing workloads***.

*We should not scale a workload merely because CPU utilization crossed 80% or 90%. Nor would I assume that a low CPU percentage means everything is healthy.*

If utilization is high, but latency is stable, throughput is healthy and there is no meaningful queue buildup, I may not have an incident at all.

Conversely, a system running at 40% CPU can be in serious trouble if tasks are blocked on I/O, throttled by a quota or waiting behind a bottleneck elsewhere.

---

## 14. We have started optimizing dashboards instead of systems

I think this is the underlying engineering problem.

- We have become very comfortable looking at percentages and much less comfortable understanding what is happening underneath them.
- A dashboard showing 95% CPU is easy to understand.
- Understanding scheduler contention, cgroup quota enforcement, I/O wait, task states, CPU pressure and application queueing requires considerably more effort.

But that is precisely what systems engineering is about.

The same misconception exists elsewhere.

- A database connection pool at 100% utilization is not necessarily unhealthy if connections are being efficiently used and queries complete quickly.
- A disk operating at 100% utilization is not necessarily a problem if the I/O workload is being serviced with acceptable latency and there is no harmful queue buildup.
- A network interface operating near its bandwidth capacity is not necessarily unhealthy if the workload is meeting its delivery requirements.

The problem emerges when demand exceeds the resource's ability to serve it within the required time.

***We should be diagnosing contention, not celebrating idle resources. And we should be optimizing for useful work, not aesthetically pleasing graphs.***

---

## 15. What should we optimize for?

A production system should maximize useful throughput while satisfying its latency, reliability and availability objectives.

That means:

- Using available CPU capacity when there is useful work to do.
- Maintaining enough headroom for expected bursts and failure scenarios.
- Understanding whether runnable tasks are waiting for execution.
- Distinguishing CPU pressure from I/O pressure.
- Understanding the interaction between application runtimes and the operating system.
- Treating CPU limits as an intentional resource-control decision rather than a mandatory configuration.

For general-purpose Kubernetes workloads, we should start with a CPU request and deliberately evaluate whether a CPU limit is actually necessary.

Let the Linux scheduler distribute available CPU time under contention, and allow workloads to use spare capacity when it exists.

Introduce hard limits when there is a concrete isolation, governance or protection requirement.

- The goal isn't to keep CPU utilization at 40%.
- The goal isn't to keep it at 70%.
- And it certainly isn't to panic whenever it reaches 100%.

*The goal is to get the most useful work out of the infrastructure we have provisioned, without violating the performance and reliability guarantees we have made.*

Perhaps we should stop asking whether our CPUs are busy and start asking whether our systems are making progress.

Because a busy CPU is not necessarily a problem.

**A CPU that cannot keep up with the work being asked of it is.**

---

## A final thought

There is a difference between knowing how to read a dashboard and understanding the system represented by that dashboard.

- Knowing that CPU is at 95% is monitoring.
- Knowing whether that 95% represents useful computation, scheduler contention, SMT resource sharing, application-level parallelism or an actual capacity problem is engineering.

### We need considerably more of the latter.

---

*Technical references for further reading:*

- [Linux kernel: CPU load and accounting](https://docs.kernel.org/admin-guide/cpu-load.html)
- [Linux kernel: Pressure Stall Information](https://docs.kernel.org/accounting/psi.html)
- [Kubernetes: Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
- [Kubernetes: Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)
- [Go: Container-aware GOMAXPROCS](https://go.dev/blog/container-aware-gomaxprocs)

---
