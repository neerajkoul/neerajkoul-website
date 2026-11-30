---
title: Kubernetes CPU, From the Ground Up
description: Requests, limits, autoscaling and CPU pinning - what Kubernetes CPU settings really do, why limits can hurt latency, and how to isolate realtime workloads.
pubDate: '2026-07-04'
category: "Systems & Performance"
readingTime: 35 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/kubernetes-cpu-from-the-ground-up.svg
sourceImages: []
---

# Kubernetes CPU, From the Ground Up

*Requests, limits, autoscaling, and pinning - what the knobs really do, why CPU limits usually hurt, and how to keep a realtime workload quiet.*

Two of the most common Kubernetes settings are also two of the most misunderstood. Teams pad CPU requests "to be safe" and add CPU limits "to protect the cluster", and both habits quietly waste money and add latency. This is what requests and limits *really* do, built up from the kernel, through autoscaling, all the way to the heavy machinery you need for latency-critical work like realtime voice.

*No prior depth assumed. The through-line is simple:* ***requests get you a fair share and decide where you land; limits are only a runtime cap****, and once that clicks, most CPU mysteries dissolve.*

*Co-authored with* ***Claude****, just in case.*

---

### In this article, we cover

1. **Why requests and limits exist at all**
2. **QoS classes: how Kubernetes ranks your pods**
3. **What requests really do: CFS shares**
4. **What limits really do: CFS quota — and why CPU limits usually hurt**
5. **Autoscaling on CPU, and why requests are the foundation**
6. **Pods with no requests and no limits (BestEffort)**
7. **The noisy-neighbour problem (and why shares aren't enough)**
8. **Static CPU scheduling & CPU pinning**
9. **Isolating system & kube services onto their own cores**
10. **Hyperthreading (SMT): should you turn it off?**
11. **The ideal config & checklist**

---

## 1. Why requests and limits exist at all

A node is a shared machine. Many pods land on it and all want CPU and memory. Requests and limits are how you tell Kubernetes, and the Linux kernel, how to share that machine fairly and safely.

There are really **two separate jobs** hiding inside that one resources: block, and almost all confusion comes from mixing them up:

![Diagram accompanying 1. Why requests and limits exist at all](/images/articles/kubernetes-cpu-from-the-ground-up/image-003.webp)

One block, two jobs. The scheduler reads requests to place the pod. The kernel reads requests and limits to enforce sharing once the pod is running.

- **request** -> ***"Account for this much when placing me, and use it to derive my relative CPU weight under contention."*** The scheduler uses requests in its fit calculation; the Linux CPU controller uses the request-derived weight when runnable workloads compete. It is not a reservation of CPU time or an absolute minimum share.
- **limit** -> **"Never let me use more than this."** A hard ceiling the kernel enforces. For memory, crossing it kills the pod (OOM). For CPU, crossing it throttles the pod — and that, as we will see, is where most CPU trouble starts.

Hold onto that split - **requests are about getting a fair share, limits are about being capped** - because the rest of this document is mostly the consequences of it. The single most important early lesson: *requests and limits do very different things, and CPU and memory behave very differently when you hit a limit.*

---

### The one-sentence version

**Requests influence placement and relative CPU weight under contention; limits impose runtime ceilings.** Memory-limit breaches can trigger OOM termination; CPU-limit breaches cause throttling.

---

## 2. QoS classes: how Kubernetes ranks your pods

The exact combination of requests and limits you set silently sorts your pod into one of three Quality-of-Service classes. This ranking decides who gets killed first under pressure — and, later, who is even allowed to get pinned cores.

![Diagram accompanying 2. QoS classes: how Kubernetes ranks your pods](/images/articles/kubernetes-cpu-from-the-ground-up/image-004.webp)

You don't set QoS directly - it is *derived* from your numbers. That trips people up: a pod becomes "Guaranteed" only when requests and limits match exactly. This matters a lot later, because **CPU pinning is reserved for Guaranteed pods with whole-number CPU requests.**

---

### Why this is here, before the deep dive

Keep QoS in the back of your mind. When we get to realtime voice and pinning, the recipe will be "make it Guaranteed with an integer CPU." This section is why that sentence works the way it does - it is the QoS rules in disguise.

---

## 3. What requests really do: CFS shares

A CPU request does two things: it tells the scheduler how much room to reserve, and it becomes a *weight* the Linux scheduler uses to divide CPU when the node is busy. It is not a reservation of specific cores - it is a share of time.

### Placement: the scheduler filters nodes using requests

When you submit a pod, the scheduler looks only at **requests** to decide where it fits. It adds up the requests already on each node and places your pod where the total still fits within the node's allocatable CPU. Limits are ignored for placement. If your request is larger than any node can offer, the pod sits in Pending forever.

### What request-based node filtering looks like

Picture each node as a box with a fixed amount of CPU, and each pod as a block sized by its *request*. The scheduler filters out nodes that cannot fit the Pod's requests. Limits do not enter this fit calculation; requests are compared with node allocatable capacity.

![Diagram accompanying What "bin-packing by request" looks like](/images/articles/kubernetes-cpu-from-the-ground-up/image-005.webp)

The scheduler sums the requests already in each box and drops the new pod where it still fits. P4 needs 2 cores: Node A has only 1 free, Node B has 3, so P4 lands on Node B. Actual CPU usage and limits are irrelevant here — only the request reserves

Two everyday consequences fall straight out of this picture:

- **Requests too high = wasted money.** If P1 only ever uses 0.3 cores but requests 2, it holds 2 cores of "space" in the box that nobody else can use. Fewer pods fit per node, and with node autoscaling you pay for extra nodes you didn't need. Aim requests near real steady-state usage (think p95).
- **Request bigger than any node = stuck forever.** A pod requesting 8 cores on a cluster of 4-core nodes never fits *any* box, so it sits in Pending indefinitely - not because the cluster is busy, but because no single box is big enough.

---

### When several nodes fit, which one wins? A worked example

Fitting is only half the story. Scheduling runs in two stages: **filter** (which nodes *can* hold this pod?) and then **score** (of those, which is *best*?). The fit example above was filtering. Scoring is where a surprise lives.

Take a concrete case. A pod requests **500m** of CPU. Two nodes survive the filter:

- **Node A** has **1 vCPU free**.
- **Node B** has **2 vCPU free**.

Both can clearly hold a 500m pod, so both pass the filter. Which one does Kubernetes pick?

Most people guess Node A - "pack it into the smaller gap, keep B roomy." **That is the opposite of what happens.** By default, Kubernetes picks **Node B, the emptier node.**

![Diagram accompanying When several nodes fit, which one wins? A worked example](/images/articles/kubernetes-cpu-from-the-ground-up/image-006.webp)

Both nodes fit, so the score stage decides. The default strategy prefers the node with more room - it spreads pods out, it does not pack them.

Why? The default scoring strategy is called **LeastAllocated**, and it favours the node with *more* unreserved CPU and memory. Its goal is to **spread** workloads across nodes for resilience - if one node dies, fewer of your pods go with it - not to cram them together. So the default Kubernetes scheduler, perhaps surprisingly, **does not bin-pack**. It does the reverse.

---

### If you actually want tight packing

Spreading is safe but leaves every node half-empty, which keeps your node count (and bill) high and stops the autoscaler from ever draining a node. To genuinely bin-pack - consolidate pods onto fewer nodes so empties can be removed - you switch the scoring strategy to **MostAllocated** (or ***RequestedToCapacityRatio***), which favours the fuller node and would have picked Node A. On managed clusters where you can't edit the scheduler config, you run a small custom scheduler for it. The trade-off: densely packed nodes hit contention and evictions sooner if your requests underestimate real peaks - which is exactly why spread is the default.

---

### Enforcement: the request becomes a CFS "share"


Once the pod is running, the kernel's scheduler takes over. Historically this is the **Completely Fair Scheduler (CFS)**; on newer kernels (6.6+) it is its successor, EEVDF - but the idea that matters is identical, so we'll say "CFS" throughout. Kubernetes converts your CPU request into a **share weight**:

**THE CONVERSION**

```text
1 CPU  = 1024 shares       # fixed reference
500m   = 512 shares        # half a core
250m   = 256 shares        # quarter core

# cgroup v1: cpu.shares
# cgroup v2: cpu.weight (different scale)
```



The crucial property: **shares only matter when the CPU is contended.** If the node has spare cycles, any pod can use them - your 250m pod can burn a whole core if nobody else wants it. Shares decide the split *only* when everyone wants CPU at once

![Diagram accompanying Enforcement: the request becomes a CFS "share"](/images/articles/kubernetes-cpu-from-the-ground-up/image-007.webp)

Shares are a contention-only mechanism. When CPU is free, requests don't constrain you. When it's tight, you get CPU in proportion to your request.

---

### How CFS actually picks who runs (the "least-served" idea)

This one is worth building up slowly. CFS gives every runnable task a number called its **virtual runtime** - think of it as a **"fairness meter"** that counts how much CPU the task has already had. The entire scheduler is one rule:

**The CFS rule, in one line**

*Always run the task with the LOWEST fairness meter. After it runs a little, bump its meter up, then look again.*

A task that has had little CPU has a low meter, so it gets picked. Once it runs, its meter rises and some other low-meter task becomes the next pick. Repeated thousands of times a second, this keeps everyone's meter roughly level - and "everyone's meter stays level" is exactly what fairness means.

### Example 1: three equal tasks on one core

Three busy tasks A, B, C, all with the *same* request (same shares), all wanting CPU non-stop, on a single core. Each time a task runs one slice, its meter goes up by 1. Watch the meters move:

![Diagram accompanying Example 1: three equal tasks on one core](/images/articles/kubernetes-cpu-from-the-ground-up/image-008.webp)

The meters stay neck-and-neck, so the three tasks simply take turns and each ends up with **one-third** of the core. No shares arithmetic is needed - equal tasks just alternate.

---

### Example 2: now make tasks "bigger" - 250m vs 500m vs 1000m

This is the part worth slowing right down on. Shares change exactly one thing: **how fast the fairness meter rises**. The rule is simple and it is *inverse*:

**The rate rule**

*More shares → the meter rises SLOWER per millisecond of CPU. (The rate is inversely proportional to your shares.)*

First, remember where shares come from - your request, at 1 CPU = 1024 shares:

- **250m** → 256 shares
- **500m** → 512 shares (2× the shares of 250m)
- **1000m** → 1024 shares (4× the shares of 250m)

Now pick the smallest task as our yardstick: say the **250m** task's meter rises by **+1.0 per millisecond** of CPU it runs. Because rate is inversely proportional to shares, the bigger tasks rise more slowly, in exact proportion:

- **250m** (256 shares): **+1.0 per ms** - our baseline.
- **500m** (512 shares): **+0.5 per ms** - twice the shares, so half the rate.
- **1000m** (1024 shares): **+0.25 per ms** - four times the shares, so a quarter the rate.

**Why the 500m task needs 2 ms to reach a meter of 1.0**

Here is the exact bit to nail. The 500m task's meter climbs by only **0.5 each millisecond** it runs. So to get from 0 up to 1.0 it has to run for *two* of those steps:

```text
after 1 ms of CPU:  meter = 0.5
after 2 ms of CPU:  meter = 1.0   <- reached 1.0, took 2 ms
```



The 250m task climbs +1.0 per ms, so it hits 1.0 in a single millisecond. The 1000m task climbs only +0.25 per ms, so it needs a full 4 ms. Same destination (meter = 1.0), very different amounts of CPU to get there:

![Diagram accompanying Example 2: now make tasks "bigger" - 250m vs 500m vs 1000m](/images/articles/kubernetes-cpu-from-the-ground-up/image-009.webp)

![Diagram accompanying Example 2: now make tasks "bigger" - 250m vs 500m vs 1000m](/images/articles/kubernetes-cpu-from-the-ground-up/image-010.webp)

---

Same finish line, different distances. To all reach a meter of 1.0, the three tasks must run 1, 2, and 4 ms - exactly their 250 : 500 : 1000 request ratio.

---

### Why that IS the CPU split

Recall the only rule CFS follows: always run whoever has the lowest meter. That constantly drags everyone's meter back toward the same level -nobody is allowed to race ahead. So during contention all three tasks hover at roughly the same meter value, which (from the table) means they ran in the ratio **1 : 2 : 4**. That ratio *is* the CPU split:

- The **1000m** task gets **4×** the CPU of the 250m task.
- The **500m** task gets **2×** the CPU of the 250m task.
- Out of every 7 ms of contended CPU, they take about 1 ms, 2 ms, and 4 ms respectively.

That is the punchline of the whole section: **under contention, your CPU request is your share of the CPU, in direct proportion.** Double your request, double your slice. The meter is just the bookkeeping that makes it come out that way.

---

### A note on the numbers

*The "+1.0 per ms" baseline is an illustrative unit picked to keep the arithmetic clean. The real kernel uses 1024 as its internal reference, so the absolute rates differ - but the ratios, and therefore the CPU split, are exactly as shown. What's real and what matters: the meter rate is inversely proportional to your shares, and your shares come straight from your request.*

---

That is the whole trick. The scheduler only ever does "pick the lowest meter," and your request quietly sets how fast your meter climbs. Each pick lasts about a millisecond before CFS looks again, which is why CPU sharing feels smooth rather than lurching between tasks. (Newer kernels call the scheduler EEVDF and refine the bookkeeping, but the picture - a fairness meter, weighted by your request - is the same)

![Diagram accompanying A note on the numbers](/images/articles/kubernetes-cpu-from-the-ground-up/image-011.webp)

CFS in a loop: serve the least-served task; a bigger request makes your meter climb slower, so you are served more often.

---

**Takeaway for requests**

*A CPU request is a* ***scheduler input and a relative weight under contention*** *- not a guaranteed floor of CPU time. It does not stop you using idle CPU, and it does not pin you to a core. Size it from observed demand and the capacity you need to place safely.*

---

### 4. What limits really do: CFS quota - and why CPU limits usually hurt

A CPU limit is a hard ceiling enforced by a stopwatch. Every short window, your container gets a budget of CPU time; when it's spent, the kernel **freezes** your threads until the next window, even if the whole machine is idle. That mechanism is why CPU limits so often do more harm than good.

---

### The mechanism: quota and period

```text
cpu.cfs_period_us = 100000       # 100 ms window (common default)
cpu.cfs_quota_us  = limit * period

# 500m -> 50000us  = 50ms CPU time per 100ms window
# 1 CPU -> 100000us = 100ms CPU time per 100ms window
# cgroup v2 represents this as cpu.max = "quota period"
```

A CPU limit maps to two cgroup values:




Inside each 100 ms window your container may run until it has used its quota. The instant it does, it is **throttled** — descheduled and made to wait for the next window to start, with a fresh budget. Throttling happens *regardless of whether the node has free CPU*. The kernel is enforcing your ceiling, not reacting to scarcity.

---

### Why this hurts: throttling when there was CPU to spare

Here is the classic trap. Suppose a request needs 20 ms of CPU work, and you set a limit of 100m (a quota of just 10 ms per 100 ms window). The work cannot finish in one window — it does 10 ms, gets frozen for the rest of the window, and only resumes 90 ms later. A task that should have taken 20 ms now takes over 100 ms, **even though the cores were sitting idle the whole time.**

![Diagram accompanying Why this hurts: throttling when there was CPU to spare](/images/articles/kubernetes-cpu-from-the-ground-up/image-012.webp)

The same 20 ms of work, with and without a CPU limit. The limit didn't save resources — it just added ~90 ms of pure waiting on an idle machine.

This is the heart of the argument: **requests already give you a fair floor, and the scheduler already bin-packs by requests.** A CPU limit adds nothing to fairness — it only stops you from using spare capacity you could have had for free. For latency-sensitive services it converts idle headroom into artificial slowness, and it shows up as mysterious tail latency that no amount of "the CPU graph looks fine" will explain.

---

**Watch the throttling metric, not just CPU usage**

*Throttling is invisible on a CPU-usage graph — a throttled pod looks under-utilised because it was forced to stop. The tell-tale signs are* ***container\_cpu\_cfs\_throttled\_periods\_total*** *and* ***container\_cpu\_cfs\_throttled\_seconds\_total*** *climbing. If those are rising while latency is bad and the node is not busy, a CPU limit is almost certainly the culprit. (Older Linux kernels also had CFS bandwidth bugs that over-throttled even below the limit — another reason to stay on a current kernel.)*

---

### Runtime gotchas that make it worse

Some runtimes read the host's CPU count, not your limit, and misbehave under a quota:

- **Go:** GOMAXPROCS defaults to the host's core count, so a Go app on a 64-core node with a small quota spins up 64 OS threads fighting over a tiny budget — lots of throttling and context switching. Fix: the automaxprocs library, or set GOMAXPROCS to the (floored) limit.
- **JVM:** garbage-collection threads scale to host cores too, and a quota can stretch stop-the-world pauses badly. Give it enough quota and tune GC thread counts.

---

### "But don't limits protect us?" — facing the fear head-on

Most people who insist on CPU limits are picturing one nightmare: *"if I don't cap it, one greedy pod will eat the whole node and starve everyone else."* It's a reasonable fear — and it is **already handled by requests**, with no limit needed. Let's walk through the exact scenario the fear imagines.

### The scenario, played out

A 4-core node. Pod X and Pod Y each **request 1 core**. Pod X goes haywire and tries to consume everything. What actually happens?

- **When Y is idle** (say 3am, no traffic): X uses all 4 cores. This is *good* — X finishes its work faster on cycles that would otherwise be wasted, and harms no one.
- **The instant Y wakes up and wants CPU:** CFS enforces the requests immediately. Y gets at least its 1-core floor, and X is squeezed back down — not by a quota, but simply by Y being there and competing. Y is protected the moment it needs protecting.

So the protection people reach for limits to get is **already provided by requests** — and provided *better*: Y is shielded under load, while X stays free to use idle cycles when Y doesn't want them. Add a limit on X and you change exactly one thing: X can no longer use those idle 3am cores. That is *zero* extra protection for Y, bought with pure waste. You made X slower and helped nobody.

---

**Why CPU is different from memory (the key insight)**

*The fear is borrowed from memory, where it's correct. Memory is* ***not reclaimable by sharing****: if a pod allocates 10 GB, it holds 10 GB, and the only way to get it back is to kill the pod — so a memory limit is a genuine safety belt. CPU is the opposite: it is* ***time-sliced and instantly reclaimable****. A pod "hogging" CPU hands it all back the microsecond a higher-priority task wants it. There's nothing to protect against, because nothing is being held onto.* ***Set memory limits; you almost never need CPU limits.***

---

### "But won't an un-limited pod ruin my latency?"

Backwards, in fact. The thing that *ruins* latency is the limit (throttling, as we just saw). An un-limited latency-sensitive pod gets its guaranteed floor from its request *and* grabs spare cycles to answer faster when they're free. Capping it can only slow it down. If your real worry is a different, genuinely abusive workload sharing the node, the right tool is a well-sized *request* that reserves your floor — or, in true multi-tenant setups, the deliberate isolation covered later.

---

### So when DO CPU limits make sense?

Not never — and the honest version of this advice has an important twist. The *legitimate* use of a CPU limit is almost always to set it **equal to the request** (a Guaranteed pod), deliberately trading burst headroom for predictability. That is very different from the common trap: a limit set *above* the request but *below* real demand, which just throttles you off idle CPU for no benefit. With that distinction in mind, here are the cases where a CPU limit earns its place:

- **Hard multi-tenancy.** When untrusted teams or customers share a cluster, requests alone only guarantee floors — they still let a busy tenant soak up all the idle CPU others were counting on to burst. A limit stops any single tenant from consuming a disproportionate share, keeping access fair and predictable for everyone.
- **Predictable, reproducible performance.** Without a limit, the CPU a pod actually gets depends on whichever neighbours happen to be busy that minute. A noisy neighbour can quietly steal the burst capacity your service relied on, so your performance history stops being trustworthy. Pinning the allocation (limits == requests) gives each pod what amounts to its own small, consistent machine — valuable for latency-sensitive services under strict SLAs. This is the classic *predictability versus efficiency* trade, and sometimes predictability is worth the price.
- **Guaranteed QoS — which unlocks two things.** Setting requests == limits for CPU and memory places the pod in the **Guaranteed** class. That class is (a) the *last* to be evicted under node pressure — the right choice for critical platform components like DNS — and (b) the *only* class eligible for exclusive CPU pinning via the static CPU Manager policy (section 8). In other words, **if you want a pod pinned to dedicated cores for realtime work, you must give it CPU limits equal to its requests.**
- **SLAs, chargeback, and capacity planning.** When you must promise or bill a tenant exactly N cores, a hard cap makes behaviour and cost deterministic rather than "whatever the node had spare."
- **Runaway protection and benchmarking.** A hard cap bounds the blast radius of a buggy, CPU-spinning process on a shared node, and makes staging or benchmark runs behave as if they only ever have N cores — useful when you want results that don't depend on how idle the node was.

---

### The rule of thumb

*For most single-tenant services:* ***set CPU requests, leave CPU limits off****, and* ***set memory requests and limits*** *(memory is the dangerous one — no ceiling means OOM risk for the whole node). CPU has no equivalent disaster: an un-limited pod can only ever use idle cycles others aren't using, and gives them back the instant they're needed. Reach for a CPU limit deliberately — for multi-tenant fairness, predictable/Guaranteed QoS, CPU pinning, or an SLA — and when you do, prefer setting it equal to the request rather than somewhere above it.*

---

## 5. Autoscaling on CPU, and why requests are the foundation

The Horizontal Pod Autoscaler (HPA) adds and removes pods to keep a metric near a target. When that metric is CPU, everything rests on your *requests* being right — because HPA measures utilization relative to the request, not the limit.

### The calculation, worked through

```text
desiredReplicas = ceil(currentReplicas * (currentMetric / targetMetric))

# 4 Pods, each request 500m; target 50%; each currently uses 300m
utilization = usage / request = 300m / 500m = 60%
desiredReplicas = ceil(4 * (60% / 50%))
                = ceil(4.8)
                = 5
```

The HPA wakes up periodically, reads its metric, and solves for how many replicas would bring that metric back to target:

**The HPA formula**

```text
desiredReplicas = ceil( currentReplicas * (currentMetric / targetMetric) )
```



Put real numbers in. Say you run **4 pods**, each **requesting 500m**, with a target of **50% CPU**. Right now each pod uses **300m**. The HPA measures utilization *as a percentage of the request*:

```text
utilization = usage / request = 300m / 500m = 60%

desiredReplicas = ceil( 4 * (60% / 50%) )
                = ceil( 4 * 1.2 )
                = ceil( 4.8 )
                = 5          # scale up from 4 to 5 pods
```



**Step by Step**

![Diagram accompanying The calculation, worked through](/images/articles/kubernetes-cpu-from-the-ground-up/image-013.webp)

The HPA pipeline. Notice the second box: usage is always divided by the request. That single number anchors the entire decision.

---

### Same real usage, different request, different decision

This is the part to internalise. Keep the actual CPU burn identical at 300m per pod, and change *only* the request label:

![Diagram accompanying Same real usage, different request, different decision](/images/articles/kubernetes-cpu-from-the-ground-up/image-014.webp)

The pods do the *exact same work* in all three rows — only the request label changed — yet the HPA decides to run 5, 10, or 3 of them. That is why **right-sized requests are a prerequisite for sane CPU autoscaling**, not a nicety. (And with no request at all, there is no percentage to compute, so CPU-based HPA simply does nothing.)

---

### Where do limits appear in this math? Nowhere.

Here is the clean mental model. Walk through every decision Kubernetes makes about CPU and ask: "does it read the request, or the limit?"

The CPU **limit is a mute spectator** in every decision that places pods or scales them. It contributes nothing to where a pod lands, nothing to its fair share under contention, and nothing to the autoscaler's arithmetic. It has exactly one job, and only at runtime: *throttle the container the instant it tries to exceed the ceiling*. A limit can never help you *get* capacity — it can only take capacity away.

---

### The trap this creates with the HPA

Because the limit acts only as a brake, it can quietly sabotage autoscaling. A throttled pod physically can't use more CPU, so its measured usage *flattens at the ceiling*. The app is slow and users are hurting, but the CPU metric looks merely "full," and the HPA — which scales on that metric — under-reacts. You end up throttled *and* under-scaled at once. Drop the CPU limit and real demand shows up in the metric, so the HPA can actually respond.

---

### Autoscaling policies: fast up, slow down

```yaml
behavior:
  scaleUp:
    stabilizationWindowSeconds: 0
  scaleDown:
    stabilizationWindowSeconds: 300
```

The HPA re-checks roughly every 15 seconds and ignores changes within a 10% tolerance, so it never twitches at noise. Its default temperament is deliberately asymmetric:

**Scaling behaviour (close to defaults)**

```text
behavior:
  scaleUp:
    stabilizationWindowSeconds: 0      # add capacity immediately
  scaleDown:
    stabilizationWindowSeconds: 300    # wait 5 min before removing pods
```



Scale up fast because being under-provisioned hurts users; scale down slowly (it uses the highest recommendation seen over a 5-minute window) so a brief dip doesn't remove pods a moment before they're needed again. Aggressive scale-down causes **flapping** — pods removed and recreated in a loop.

- **Scale on a meaningful metric**

CPU is the default but a poor proxy for I/O-bound, latency-bound, or queue-driven work. For those, scale on requests-per-second, concurrency, or queue depth via custom/external metrics (often through KEDA or a Prometheus adapter).

- **Mind the reactive lag**

The HPA reacts *after* load rises and lags by measure + decide + schedule + boot + readiness — often a minute or more. Set minReplicas high enough to survive the first minute of a spike, and remember a full node may need provisioning (minutes) if the cluster is out of room.

- **Watch sitting at max**

If desiredReplicas is pinned at maxReplicas, you're capacity-bound and users feel it — raise the cap or the node pool.

---

**The short version**

*The HPA has a whole lifecycle of its own — reactive lag, readiness gating, and different tempers for scaling up versus down. But the CPU-specific slice is the part that trips people up most:* ***requests anchor the math; CPU limits distort it.*** *Size requests to real usage, and the autoscaler behaves.*

---

## 6. Pods with no requests and no limits (BestEffort)

What happens if you leave the resources: block empty? The pod becomes **BestEffort** — the lowest tier. It still runs, but it reserves nothing, scavenges leftover CPU, and is first out the door under pressure. Here's exactly how each piece behaves.

### CPU: the floor of 2 shares

Recall from section 3 that a CPU request becomes a *share weight* (1 core = 1024 shares). With no request, Kubernetes can't give you zero — the kernel needs *some* weight — so it assigns the minimum CPU weight used by the cgroup implementation (the representation differs between cgroup v1 shares and cgroup v2 weight). That's the same tiny weight a 2m request would get, which is why people say a BestEffort pod "gets 2m."

Two shares out of a node total in the thousands is almost nothing. Back to the fairness-meter picture from section 3: with so few shares, a BestEffort pod's meter races upward, so it almost always looks "most-served" and gets picked **last**. In plain terms:

- **When the node has spare CPU:** the BestEffort pod can use it freely — it runs fine, even fast.
- **The moment anything with real shares wants CPU:** the BestEffort pod is squeezed down to almost nothing. It is a *scavenger*, living on whatever cycles others don't want.

### Placement: it fits anywhere — even a "full" node

The scheduler bin-packs by request (section 3). A BestEffort pod's request is **zero**, so it takes up *no space* in any box. That means **no node is ever too full for it** — the scheduler won't filter out a single node, and the pod can land even on a node whose cores are already fully reserved by others.

![Diagram accompanying Placement: it fits anywhere — even a "full" node](/images/articles/kubernetes-cpu-from-the-ground-up/image-019.webp)

---

A BestEffort pod reserves nothing, so it slips onto nodes that are "full" for everyone else. Handy for soaking up spare capacity — risky for anything that matters, because it has no floor to stand on.

---

### Memory: nothing reserved, nothing capped

Memory works the same way at schedule time and is more dangerous at runtime, because memory is *not* reclaimable (section 4):

- **At scheduling:** with no memory request, the scheduler reserves **zero** memory for the pod. There is no "base" or default memory assumed — it counts as needing none, so it can be placed on a node that has very little memory free.
- **At runtime:** with no memory limit, nothing caps it — it can grow until the *node* runs out of memory. And because it's BestEffort, when that pressure hits, **it is the first pod the kubelet evicts or the kernel OOM-kills.** A leaky BestEffort pod can even take neighbours down with it before it loses the coin toss.

---

**One exception worth knowing**

*If the pod's namespace has a* ***LimitRange*** *with defaults, those default requests/limits get injected automatically and the pod is not BestEffort — it inherits whatever the LimitRange specifies. Everything above assumes a truly empty block with no LimitRange in play. Setting a LimitRange is the standard way to stop accidental BestEffort pods.*

---

### Can you autoscale a BestEffort pod with the HPA?

```yaml
metrics:
- type: Resource
  resource:
    name: cpu
    target:
      type: AverageValue     # absolute target, not a percentage
      averageValue: 200m
```

Partly — and the distinction is genuinely useful:

![Diagram accompanying Can you autoscale a BestEffort pod with the HPA?](/images/articles/kubernetes-cpu-from-the-ground-up/image-020.webp)

Percentage-based CPU autoscaling needs a request to be the denominator. Absolute and custom-metric autoscaling do not.

So the **percentage** path (type: Utilization, the most common HPA setup) simply **cannot work** without a request — there's no number to take a percentage *of*, and the HPA reports the metric as unknown. But you can still autoscale on an **absolute** target, which reads raw usage directly:

**Autoscaling a no-request pod on absolute CPU**

```text
metrics:
- type: Resource
  resource:
    name: cpu
    target:
      type: AverageValue     # absolute, NOT a percentage
      averageValue: 200m     # add pods to keep ~200m of CPU per pod
```



Here the basis is "keep average real CPU per pod near 200m" — no request required. The same is true of custom/external metrics like requests-per-second or queue depth, which never looked at requests in the first place. **Bottom line:** you *can* autoscale BestEffort pods, just not on the usual CPU-percentage target.

![Diagram accompanying Can you autoscale a BestEffort pod with the HPA?](/images/articles/kubernetes-cpu-from-the-ground-up/image-021.webp)

---

### When is BestEffort OK?

*It's fine for genuinely* ***disposable, interruptible*** *work that should only run on spare capacity - opportunistic batch jobs, low-priority background crunching, dev scratch pods. It is a poor choice for anything users depend on: no CPU floor, no memory safety, first to be evicted. For those, set at least a* ***request*** *(Burstable), and a* ***memory limit****. The easiest guardrail across a whole namespace is a LimitRange that injects sensible defaults so nothing lands as BestEffort by accident.*

---

## 7. The noisy-neighbour problem (and why shares aren't enough)

Everything so far shares CPU *time* fairly. But fair time is not the same as *isolation*. For ordinary services that's fine. For a realtime workload like voice, the gap between "fair share of time" and "predictable, jitter-free execution" is exactly where things break.

Recall how shares work: CFS hands each pod slices of CPU time in turn. Even when the split is perfectly fair, your threads are constantly being **moved around**:

- **Core migration.** CFS may run your thread on core 3 this slice, core 7 the next. Each move abandons the warm CPU caches on the old core — the new core's caches are cold, so the first work there is slow.
- **Context switching.** Your thread is paused so a neighbour can run, then resumed later. Each switch costs time and disturbs caches and branch predictors.
- **Shared-resource contention.** Even when you're running, a noisy pod on a nearby core can thrash the shared last-level cache and memory bandwidth, so your *own* instructions run slower than they did a moment ago.

![Diagram accompanying 7. The noisy-neighbour problem (and why shares aren't enough)](/images/articles/kubernetes-cpu-from-the-ground-up/image-022.webp)

Fair CPU time still produces jitter. For voice — where every audio packet has a tight deadline — the variance, not the average, is what users hear.

---

### Why this matters for realtime voice

*A voice pipeline processes audio in tiny, deadline-bound chunks (often every 10–20 ms). It doesn't need a lot of CPU — it needs the CPU it has to be there* ***reliably and immediately****, every single time. Average throughput can look great while occasional 30 ms stalls from a core migration or a noisy neighbour cause audible glitches, robotic artefacts, or dropped frames. Fixing this isn't about giving the pod more share — it's about giving it* ***cores of its own****, which is the rest of this document.*

---

## 8. Static CPU scheduling & CPU pinning

To kill jitter you stop sharing time and start handing out *whole cores*. Kubernetes does this through the kubelet's **CPU Manager static policy**, which pins eligible pods to dedicated cores that nothing else may use.

### The two CPU Manager policies

- **none (default)**

The world we've described so far: CFS shares and quota decide everything, pods float across all cores.

- **static**

The kubelet maintains a **shared pool** of cores plus the ability to carve out **exclusive cores**. A qualifying pod gets specific cores assigned to it alone (via Linux cpuset), and every other container is migrated *off* those cores.

---

### Who qualifies for exclusive cores

```yaml
resources:
  requests:
    cpu: "2"
    memory: "4Gi"
  limits:
    cpu: "2"
    memory: "4Gi"
# Guaranteed QoS + integer CPU request
# With CPU Manager static policy, eligible containers get exclusive CPUs.
```

```yaml
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
cpuManagerPolicy: static
reservedSystemCPUs: "0-1"
```

Two conditions, both required:

1. The pod is **Guaranteed** QoS (requests == limits for CPU and memory — section 2).
2. Its CPU request is a **whole integer** (1, 2, 4 — not 500m, not 1500m).

Meet both and the container is pinned to that many exclusive cores. Miss either — fractional CPU, or Burstable/BestEffort — and the container stays in the shared pool with everyone else. A fractional Guaranteed pod does *not* get pinned.

![Diagram accompanying Who qualifies for exclusive cores](/images/articles/kubernetes-cpu-from-the-ground-up/image-023.webp)

Under the static policy the node's cores split three ways. Only Guaranteed-integer pods land in the exclusive set; everything else shares what's left.







### Two bonuses that come for free

- **No CFS quota for eligible exclusive containers.** Under the static CPU Manager policy, eligible Guaranteed containers with integer CPU requests are bounded by their exclusive cpuset rather than CFS quota. This removes quota throttling for that container; it does not prevent preemption, interrupts, kernel activity, or hardware-level contention.
- **Cache locality.** Because it stays on the same cores, its CPU caches stay warm and it stops paying the migration penalty — the biggest single win for latency-sensitive code. Pinning can improve cache locality and reduce migration and scheduling interference, but the gain is workload- and hardware-dependent. Measure throughput, tail latency and jitter on the actual node rather than assuming a fixed multiplier.

---

**The catch that surprises everyone**

*"Exclusive" only means* ***exclusive from other pods****. By default the OS itself — the kubelet, the container runtime, kernel threads, interrupt handlers — can still run on your pinned cores. So the static policy alone removes pod-on-pod noise but* ***not*** *system-on-pod noise. For genuinely jitter-free realtime work you must also push the system off those cores, which is the next section.*

---

**NUMA alignment (one level deeper)**

*On multi-socket machines, accessing memory attached to a different socket is slower. The* ***Topology Manager*** *(paired with the CPU Manager) tries to give a pod cores and memory on the same NUMA node, so a pinned pod isn't reaching across the system for its memory. Enable it on realtime nodes; for single-socket nodes it matters less.*

---

### If a pinned pod still shows throttled time

**Start with an important version-aware correction:** under the current Kubernetes CPU Manager `static` policy, an eligible `Guaranteed` container with an integer CPU request receives exclusive CPUs and its CFS quota is disabled. The cpuset is the CPU boundary. Do not assume that every pinned container still has an active CFS quota.

If `container_cpu_cfs_throttled_periods_total` is nevertheless increasing, investigate what is actually running rather than treating the counter as proof that the exclusive container exhausted a quota.

1. **Verify that this container really received exclusive CPUs.**

   Check the effective CPU set (`cpuset.cpus.effective` on cgroup v2, or the corresponding cpuset file on v1), the kubelet CPU Manager policy, the container's QoS class and its integer CPU request. A Guaranteed pod is not enough by itself: a fractional CPU request remains in the shared pool. Also inspect sidecars and init/auxiliary containers separately.

2. **Inspect the effective quota at every cgroup level.**

   On cgroup v2, inspect `cpu.max`; on cgroup v1, inspect `cpu.cfs_quota_us` and `cpu.cfs_period_us`. Check the container cgroup and its parent cgroups. A quota can remain because of an older kubelet, a different policy/configuration, a manually applied cgroup setting, or a parent-level constraint. If an effective quota is present, CFS bandwidth accounting can throttle tasks when the available runtime is exhausted. Runtime is distributed to per-CPU local run queues in slices; the default slice is 5ms, but this is an accounting mechanism, not proof that every pinned pod is subject to a quota.

3. **Make sure the metric belongs to the container you think it does.**

   The pod can contain containers that are not eligible for exclusive CPUs. A sidecar or fractional-CPU container can remain in the shared pool and be throttled even when the main application container has exclusive CPUs. Use per-container metrics and cgroup inspection rather than a pod-level aggregate.

**What to do:** first establish the Kubernetes version, CPU Manager policy, effective cpuset and effective quota. If an eligible exclusive container still has a quota, investigate the kubelet/runtime configuration and parent cgroups before changing node-wide settings. Disabling `cpuCFSQuota` on an entire node changes enforcement for shared-pool workloads too; use it only as a deliberate node-pool policy with the isolation and capacity consequences understood.

The practical rule is simple: **exclusive CPU assignment and CFS bandwidth quota are different controls.** On the current static-policy path, eligible exclusive containers are bounded by their cpuset rather than CFS quota. A throttling metric should trigger inspection of the actual cgroup state, not an assumption about which mechanism is active.

---

## 9. Isolating system & kube services onto their own cores

The goal for a realtime node is a clean split: a few "housekeeping" cores run the OS and Kubernetes plumbing, and the rest are dedicated to the latency-critical pods with *nothing else* allowed to touch them. Pinning (section 7) does half of this; the kernel and systemd do the other half.

### The mental model: partition the node

```text
Housekeeping CPUs: 0-1
  OS, kubelet, container runtime, interrupts

Isolated CPUs: 2-7
  latency-critical application workloads
```

Pick, say, cores 0–1 as **housekeeping** and cores 2–7 as **isolated/application**. Then make every layer agree on that split

![Diagram accompanying The mental model: partition the node](/images/articles/kubernetes-cpu-from-the-ground-up/image-025.webp)

A partitioned realtime node. The trick is getting every layer — Kubernetes, systemd, the kernel, and interrupts — to respect the same boundary.

---

### The layers, and the knob for each (and what breaks if you skip it)

```text
# Kernel boot arguments
isolcpus=2-7 nohz_full=2-7 rcu_nocbs=2-7

# systemd: /etc/systemd/system.conf
CPUAffinity=0 1

# kubelet configuration
reservedSystemCPUs: "0-1"
cpuManagerPolicy: static
# strict-cpu-reservation is version/policy-option dependent
```

Four different systems each get to decide what runs on a core, and *all four* must be told the same thing: "cores 0–1 are for housekeeping, cores 2–7 are for the realtime pods." Miss any one and your jitter sneaks back in. Here is each, in plain terms.

**1. Kubernetes — keep ordinary pods off the realtime cores**

Tell the kubelet reservedSystemCPUs: "0-1" and turn on the strict-cpu-reservation option. **Plain meaning:** "cores 0–1 are for the system; never schedule normal pods there." **Skip it and:** a random Burstable pod can land on a core you wanted kept clear, and now it's competing with your voice pod.

**2. systemd — keep the OS and kubelet off the realtime cores**

Put CPUAffinity=0 1 in /etc/systemd/system.conf. **Plain meaning:** "every service the OS starts — including the kubelet and the container runtime — may only run on cores 0–1." **Skip it and:** the kubelet doing its routine bookkeeping can interrupt your voice pod right in the middle of a packet.

**3. The kernel — stop the kernel itself from using those cores**

Boot with isolcpus=2-7, plus nohz\_full=2-7 and rcu\_nocbs=2-7. **Plain meaning:** "kernel, pretend cores 2–7 aren't yours — don't load-balance onto them, don't run your periodic clock tick there, and do your cleanup work elsewhere." **Skip it and:** the kernel's own housekeeping threads keep ticking away on your realtime cores — the exact jitter you're trying to remove.

**4. Interrupts — send device interrupts elsewhere**

Steer network and disk interrupts onto cores 0–1 (ban the isolated cores in irqbalance, or set the smp\_affinity mask). **Plain meaning:** "when the network card shouts 'packet arrived!', handle it on a housekeeping core, not on a voice core." **Skip it and:** a busy network card can fire thousands of interrupts a second straight into your realtime pod.

**The easy button: tuned**

On RHEL-family systems, the cpu-partitioning profile with isolated\_cores=2-7 does layers 3 and 4 (and more) from a single setting — much harder to get wrong than wiring each one by hand.

---

Think of it as four fences around the same field. A fence with one side missing isn't a fence — if even one layer disagrees about which cores are off-limits, work leaks onto your realtime cores and the jitter returns.




---

**The number-one mistake: layers that disagree**

*If the kernel isolates cores 2–7 but the kubelet's reserved set is "0" only, or systemd's affinity includes a core you meant to isolate, you get the worst of both: either the system is starved onto too few cores, or "isolated" cores still see stray system work and your jitter never goes away.* ***Write the split down once and make every layer match it exactly.*** *And know the honest limit: firmware interrupts (SMIs) and thermal throttling can still cause rare jitter no software setting can fully remove.*

---

## 10. Hyperthreading (SMT): should you turn it off?

Hyperthreading makes one physical core look like two logical CPUs. It's great for throughput and bad for predictability — so for realtime voice the answer is often "yes, neutralise it," but there's a smarter way than a blunt BIOS switch.

### What SMT actually is

Simultaneous Multi-Threading (Intel calls it Hyper-Threading) runs **two hardware threads on one physical core**. They share the core's real execution units, L1/L2 caches, and other internals — the OS just sees two "CPUs." When one thread stalls (say, waiting on memory), the other can use the idle execution units, so total throughput goes up for mixed, bursty workloads.

![Diagram accompanying What SMT actually is](/images/articles/kubernetes-cpu-from-the-ground-up/image-026.webp)

Two SMT "CPUs" are not two cores. They are two threads contending for one core's real hardware.

### Why it hurts realtime

That sharing is exactly the problem for latency. If your voice thread runs on logical CPU A, a completely different workload on its sibling B is **competing for the same physical core's execution units and caches**. Your thread's speed now depends on what the sibling is doing — a built-in noisy neighbour you can't see in a "cores allocated" view. The result is jitter: the same code takes different amounts of time depending on the sibling. For deadline-bound audio, that variance is the enemy.

![Diagram accompanying Two ways to neutralise it — pick the right one](/images/articles/kubernetes-cpu-from-the-ground-up/image-027.webp)

### Two ways to neutralise it — pick the right one

```yaml
# Example CPU Manager policy option (Kubernetes v1.33+)
cpuManagerPolicy: static
cpuManagerPolicyOptions:
  full-pcpus-only: "true"
```

For most teams the sweet spot is full-pcpus-only on a dedicated realtime node pool: you keep hyperthreading's throughput everywhere else, but guarantee your voice pods own complete physical cores with no sibling interference. Fully disabling SMT is the bigger hammer — simpler to reason about and sometimes required by the strictest latency targets, at the cost of losing roughly half your logical CPUs on those nodes.

---

### So: disable it, or not?

***For realtime voice nodes, yes — remove sibling contention, but prefer*** *full-pcpus-only over a global BIOS disable unless your latency budget is truly unforgiving. For everything else (ordinary services, batch, throughput work), leave SMT on; you're paying for those extra threads and they help. Don't disable hyperthreading cluster-wide as a reflex — isolate the realtime workloads onto their own nodes and tune those. (A secondary note: SMT has also been the vector for some CPU side-channel attacks, so security-sensitive isolation is an occasional extra reason to disable it — but performance determinism is the main driver here.)*

---

## 11. The ideal config & checklist

Two recipes, because two very different worlds. Most services want the simple one. Realtime voice wants the whole machine.

![Diagram accompanying For ordinary services (the 95% case)](/images/articles/kubernetes-cpu-from-the-ground-up/image-028.webp)

![Diagram accompanying For realtime / low-latency nodes (voice, media)](/images/articles/kubernetes-cpu-from-the-ground-up/image-029.webp)

### For ordinary services (the 95% case)

### For realtime / low-latency nodes (voice, media)

---

### The five ideas to carry away

1. **Requests share, limits cap.** Two different jobs; don't conflate them.
2. **CPU requests are a contention-only floor** and a placement hint — never a core reservation.
3. **CPU limits usually just add latency** by throttling you off idle CPU. Set them only for real isolation/billing reasons. Memory limits are different — set those.
4. **Fair time is not isolation.** Jitter comes from migration, context switches, and shared-core contention — shares can't fix it.
5. **For realtime, hand out whole cores and get everything else off them.** Pinning + reserved cores + kernel isolation + IRQ steering + SMT discipline, all agreeing on one split.

---
