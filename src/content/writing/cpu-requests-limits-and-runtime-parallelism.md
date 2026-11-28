---
title: CPU Requests, Limits & Runtime Parallelism
description: CPU Requests, Limits & Runtime…
pubDate: '2026-08-01'
category: The Physics of Computing
readingTime: 33 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/cpu-requests-limits-and-runtime-parallelism.svg
sourceUrl: https://www.linkedin.com/pulse/cpu-requests-limits-runtime-parallelism-neeraj-koul-19roc
sourceImages:
- https://media.licdn.com/mediaD5612AQELocVW4ezbWg
- https://media.licdn.com/dms/image/v2/D5612AQFR8luogQtwnQ/article-inline_image-shrink_1500_2232/B56Z..ZeCjJgAQ-/0/1785605776582?e=1796860800&v=beta&t=NrE17dDvLPf1HbPzAgKyEXL6dUZcuvUbmHLcx9AHpPM
- https://media.licdn.com/dms/image/v2/D5612AQFp-5YE7qhXmw/article-inline_image-shrink_1500_2232/B56Z..Z8dyIMAQ-/0/1785605901495?e=1796860800&v=beta&t=o3_CAUTwhhpkHLqact_UJRuJU9eg8GgpF226HVL39KQ
- https://media.licdn.com/dms/image/v2/D5612AQG-0lVLZfk0iA/article-inline_image-shrink_1500_2232/B56Z..aOhGG8AY-/0/1785605974691?e=1796860800&v=beta&t=we2meVFy8rZW9LOtLLZZJeOrntB3j8UrOeolnxx4TzE
- https://media.licdn.com/dms/image/v2/D5612AQHfCX1gSEWhjg/article-inline_image-shrink_1500_2232/B56Z..bSzrGUAQ-/0/1785606254457?e=1796860800&v=beta&t=bDHTJnIFO-NRfU9Fw1A1fKdKYnY4z2ksVU_3K9CPa0o
- https://media.licdn.com/dms/image/v2/D5612AQGRVS9xYFMEPA/article-inline_image-shrink_1500_2232/B56Z..bs.1GQAQ-/0/1785606361489?e=1796860800&v=beta&t=oEwaMgC8GEr_L7ZqvIIQiM8HK-Lh-qjb1xFjHcRDFyI
- https://media.licdn.com/dms/image/v2/D5612AQFvBpU4y0odhA/article-inline_image-shrink_1500_2232/B56Z..b_mqHAAQ-/0/1785606438062?e=1796860800&v=beta&t=3Te0CuYkWDMO_oiNMNGSctljJihOD2GWUi1jwdx9GXw
- https://media.licdn.com/dms/image/v2/D5612AQHGc49qZeJYkQ/article-inline_image-shrink_1500_2232/B56Z..cJtUKwAQ-/0/1785606479760?e=1796860800&v=beta&t=-zRcu8pXwm4lF3tqd3u33khOOybeG02jM7RR6fdB718
- https://media.licdn.com/dms/image/v2/D5612AQFW9f0p-T2yeQ/article-inline_image-shrink_1500_2232/B56Z..cXaFKYAQ-/0/1785606535222?e=1796860800&v=beta&t=sYpC7vju1i0yLZW3A6-sCLolm3OrS7ix6myl6XmhyDQ
- https://media.licdn.com/dms/image/v2/D5612AQE5lOviRF3gNg/article-inline_image-shrink_1500_2232/B56Z..cf0bGsAQ-/0/1785606569762?e=1796860800&v=beta&t=PEnpdJ2InLaYnYJlSWOIL3apdFEdrfU8AzLOtwcRrpA
- https://media.licdn.com/dms/image/v2/D5612AQEekyKQCaxMcw/article-inline_image-shrink_1500_2232/B56Z..cj9yG0AQ-/0/1785606586743?e=1796860800&v=beta&t=xGDV4HSeWT5xiHSBBULNApJY7IXcjkAuocir0vX-sL8
- https://media.licdn.com/dms/image/v2/D5612AQGz888CecrPHA/article-inline_image-shrink_1500_2232/B56Z..cuVtG0AU-/0/1785606629345?e=1796860800&v=beta&t=vkCY0mnM2nqEWmsqpO0sCdCwpYvfIhLofh8rzdpwGWg
---

![](https://media.licdn.com/mediaD5612AQELocVW4ezbWg)

# [CPU Requests, Limits & Runtime Parallelism](https://www.linkedin.com/pulse/cpu-requests-limits-runtime-parallelism-neeraj-koul-19roc)

---

*How the kernel actually enforces Kubernetes CPU settings, why runtimes misread them, and the three coherent strategies for getting full performance out of your cores.*

---

## The Two Ceilings

*Removing CPU limits doesn't make a pod faster by itself - your runtime has its own ceiling. This doc walks the whole chain in plain language: what the kernel enforces, how each language runtime decides how many threads to run, what daemon pods need, and how to keep only the alerts that come with an action.*

---

### Contents

1. The two dials: what requests and limits actually are
2. What a CPU limit does: the freeze, step by step
3. The second ceiling: your runtime
4. Runtime by runtime: tuning the second ceiling
5. Three setups that work
6. When memory runs out: QoS classes and eviction
7. Daemon pods: log collectors and node agents
8. Alerts that mean something: cutting the noise
9. The checklist

---

### Who this is for

Any dev on the team who has to fill in resources: in a pod spec, or who gets paged by the alerts built on top of it. No prior cgroup knowledge assumed. Every claim traces down to a kernel file you can cat yourself from inside a pod, so nothing here has to be taken on faith.

---

## 1. The two dials: what requests and limits actually are

Kubernetes doesn't enforce CPU settings itself. It translates your two YAML fields into two *completely different* Linux mechanisms. Almost every confusion in this area comes from treating them as one thing ("my CPU setting") when they are two:

![](https://media.licdn.com/dms/image/v2/D5612AQFR8luogQtwnQ/article-inline_image-shrink_1500_2232/B56Z..ZeCjJgAQ-/0/1785605776582?e=1796860800&v=beta&t=NrE17dDvLPf1HbPzAgKyEXL6dUZcuvUbmHLcx9AHpPM)

---

### The one-sentence version

The request decides ***who wins a fight***. The limit decides ***how much you may eat even when there is no fight***. A pod getting throttled on an idle node is not a bug — that is exactly what a limit is.

---

### 1.1 - See it for yourself

The kubelet writes these files when it creates the container. You can read them from inside any pod:

---

### 1.2 - Why "no CPU limit" is a defensible choice — and "no memory limit" never is

The usual fear: "without a limit, one pod will eat the node." For CPU, the request already answers that fear. If the node is idle, a bursting pod costs nobody anything — those cycles were being wasted. If the node gets busy, the kernel splits CPU *in proportion to requests*: a pod that requested 2 cores gets twice the share of a pod that requested 1. You can borrow idle capacity, but you can never push a neighbour below what it asked for.

---

**Warn — This logic is CPU-only**

CPU can be shared out microsecond by microsecond. Memory cannot: once RAM is handed out, the kernel can't smoothly take it back — it can only kill something (§6). So: skipping the CPU limit is a strategy. Skipping the memory limit is an outage. **Always set a memory limit**, and usually memory request == memory limit.

![](https://media.licdn.com/dms/image/v2/D5612AQFp-5YE7qhXmw/article-inline_image-shrink_1500_2232/B56Z..Z8dyIMAQ-/0/1785605901495?e=1796860800&v=beta&t=o3_CAUTwhhpkHLqact_UJRuJU9eg8GgpF226HVL39KQ)

Two YAML fields, two unrelated kernel mechanisms. Everything below follows from this picture.

---

## 2. What a CPU limit does: the freeze, step by step

This is the mechanism behind the classic mystery: *"p99 latency is terrible, but average CPU is only 40%."* Walk through it once and you'll recognise it from graphs forever.

---

### 2.1 - The accounting rules

Say **limits.cpu: 1,** so the budget is 100ms of CPU-time per 100ms window. The rules:

- Every 100ms, the budget refills.
- **All threads in the pod spend from the same budget, at the same time.** Two busy threads burn 2ms of budget per 1ms of real time. Eight busy threads burn 8ms per 1ms.
- Budget hits zero → the kernel **freezes every thread in the pod** until the next window. Not "slows down" — freezes. Including the thread handling your health check.

---

### 2.2 - The bad case: 8 threads, 1 core of budget

A Go service with GOMAXPROCS=8 (it saw the node's cores, not the limit — §3 explains how that happens) inside limits.cpu: 1. Traffic arrives, all 8 threads get busy at t=0:

![](https://media.licdn.com/dms/image/v2/D5612AQG-0lVLZfk0iA/article-inline_image-shrink_1500_2232/B56Z..aOhGG8AY-/0/1785605974691?e=1796860800&v=beta&t=we2meVFy8rZW9LOtLLZZJeOrntB3j8UrOeolnxx4TzE)

- **Average CPU looks fine.** If traffic is bursty and the pod is only hot 40% of the time, the utilisation graph reads 0.4 cores of a 1-core limit. Nothing looks wrong.
- **Latency is destroyed.** A request arriving at t=13ms waits ~87ms before its handler runs a single line of code. That's the p99.

---

### 2.3 - The good case: 2 threads, 2 cores of budget — why it can never freeze

Now flip it. Same window mechanics, but the thread count matches the budget: limits.cpu: 2 and exactly 2 threads. The pod needs at most 200ms of CPU-time per 100ms window — and the budget refills 200ms every window. Spending can never outrun refilling:

**WHAT IT SHOWS:** one 100ms window, budget = 200ms (limits.cpu: 2), 2 threads, both busy the whole time — the worst these threads can do

One more thing this picture explains: **why this pod can keep at most 2 of a 64-core machine busy.** A thread runs on one core at a time. Two threads therefore *occupy* at most two cores at any instant — the other 62 cores are unreachable not because the kernel forbids them, but because the process has nothing to put on them. That's the "second ceiling", and it's the whole subject of §3.

---

### 2.4 - Two details that explain weird incidents

**Detail 1 — the freeze punishes everyone in the pod, not the guilty thread.** The budget belongs to the pod, not to individual threads. Concretely: your service has a background goroutine that occasionally recomputes a cache — a tight loop. During one recompute it burns the whole budget by itself. The kernel doesn't freeze *that goroutine*; it freezes **the entire pod** — including the thread that was halfway through serving a user request, and including the thread that answers the readiness probe. The probe times out, Kubernetes marks the pod unready, traffic drains from a pod that was "90% idle". If you've ever seen probes failing on a service with low average CPU: this is usually it.

**Detail 2 — work you don't think of as "your code" spends your budget too.** The kernel charges CPU to whoever caused it. Three examples that surprise people: (1) time the kernel spends inside *your* syscalls — reading files, network sends — is charged to your pod; (2) when your pod is near its memory limit and the kernel reclaims memory on your behalf, that reclaim CPU is charged to you; (3) exec-style liveness/readiness probes start a new process **inside your pod's cgroup** — a probe script that costs 50ms of CPU, run every 5 seconds, quietly eats 1% of a 1-core budget, and a much bigger slice of a 100m one. On a tightly-limited pod, a heavyweight exec probe can cause the very throttling that then makes the probe fail.

---

## 3. The second ceiling: your runtime

Here is the moment that motivated this whole document. You read §2, got convinced, and removed the CPU limit. You check the kernel: cpu.max says max 100000 — budget disarmed, the freeze is impossible. The node has 60 idle cores. You send load and watch the pod... and it sits **flat at 2.0 cores**, latency climbing, while the node does nothing.

Nothing in the kernel is stopping it. **The runtime is.** The process runs GOMAXPROCS=2. Two threads can occupy two cores. Full stop.

---

### The core idea of this document

A pod's CPU use has **two ceilings**, and the lower one always wins:

- **Ceiling 1 — the kernel's:** cpu.max. How much CPU you are *allowed* to use. Set by limits.cpu; removed by removing the limit.
- **Ceiling 2 — the runtime's:** the thread count. How much CPU your process is *able* to use. One thread = one core, ten threads = ten cores, no matter what the kernel would permit. Removing limits lifts ceiling 1 only. If you don't also tune ceiling 2, "no limits" changes nothing.

---

### 3.1 - Scenario one: ceiling 2 too low — idle cores you can't touch

Pod:

- requests.cpu: 2, no limit,
- GOMAXPROCS=2.

Node:

- 64 cores, 62 of them idle.

**WHAT IT SHOWS:** which cores this pod can occupy at any instant, and where the queued work actually sits

Two things make this failure sneaky. First, **Kubernetes cannot see the queue** — it lives inside the process, so no pod metric goes red. Second, even PSI (§8.3) stays quiet: the kernel sees 2 threads that are being scheduled just fine. The only visible symptom is latency, and latency gets blamed on the code. If you meant the pod to burst, ceiling 2 is where the burst permission actually lives: GOMAXPROCS=3 or 4, not just a deleted limit line.

---

### 3.2 - Scenario two: ceiling 2 too high — 64 threads fighting for 2 cores' worth

Now the opposite mistake. Same pod, but nobody set the env var, so the runtime saw the node: GOMAXPROCS=64. On an idle node this actually flies — 64 threads, 64 cores, nothing pushes back. Then the node fills up, contention starts, and the request becomes what it always was: the pod's **fair share**. Requests total 2 cores → the pod is entitled to 2 cores' *worth of time*:

---

**WHAT IT SHOWS:** the fair-share math when 64 threads share a 2-core entitlement on a busy node

Same total CPU as 2 clean threads, radically worse latency — and it's invisible to throttle metrics because no limit exists. The counter that *does* see it is PSI (§8.3): the pod's tasks spend ~97% of their time waiting, and PSI is literally the measurement of time-spent-waiting. This scenario is also why "just remove limits everywhere" without step 2 of the routine (§4.7) trades one failure mode for a quieter one.

---

### Warn — with no limit, every runtime sees NODE cores

Scenario two is the default, not the exception, because when there is no limit there is nothing in the cgroup for a runtime to read except the request — **and no runtime reads the request.** Not Go (any version, with or without automaxprocs), not the JVM today, not Python, not Node, not .NET. They all fall back to counting the node's cores. The one exception in history proves the point: the JVM up to JDK 18 *did* fall back to the request, and it was removed in JDK 19 for producing absurd results (§4.4). If you've seen a Go pod whose GOMAXPROCS matched its request with no limit set, open the manifest — there's a Downward API line doing it explicitly. Which is exactly right, and it's the very next section.

---

## 4. Runtime by runtime: tuning the second ceiling

This section is the practical core: how each runtime picks its thread count, what that number secretly controls beyond your workers, the two fractional tricks, and the routine that makes it all stick. Plain language throughout — but real detail, because the differences between runtimes are exactly where pods go wrong.

---

### 4.1 - The behaviour you actually want: threads follow the request

Think about what the sane default *should* be for a normal service with no limit: the thread count should come from the **request**. The request is the honest statement of what the pod needs. It's the share the pod is guaranteed when the node gets busy. Sizing threads from it means the pod runs clean under contention and can still lean a little into idle capacity. No runtime does this by itself — but one block of YAML makes it true, permanently, on every version of everything:

---

**WHO READS IT:** the kubelet fills the env var at pod start; the runtime reads the env var · **WHEN:** pod creation · **WHERE:** the deployment manifest. Works for any runtime's env var — swap the name

Now the request is the single source of truth. Raise the request in a capacity review, and the thread count follows in the same deploy — no second place to forget. Want one core of burst headroom on idle nodes instead? Set the env var to a plain number, request + 1. Either way: **the number lives in the manifest, next to the resources block it must agree with**, where a reviewer sees both in one diff.

---

### So what number do I actually set?

**OK — the default that's right ~90% of the time**

**N = the CPU request, rounded up.** Add +1 only if you deliberately want burst on idle nodes (§3.1). That's the whole decision for most services. The table below is the per-runtime spelling of the same rule, plus the two honest exceptions.

![](https://media.licdn.com/dms/image/v2/D5612AQHfCX1gSEWhjg/article-inline_image-shrink_1500_2232/B56Z..bSzrGUAQ-/0/1785606254457?e=1796860800&v=beta&t=bDHTJnIFO-NRfU9Fw1A1fKdKYnY4z2ksVU_3K9CPa0o)

The shape of the exceptions is worth understanding: the rule "threads ≤ budget" is really about threads that *burn CPU*. Threads that mostly *wait* (IO workers, the libuv pool) barely spend budget, so you can run more of them. If in doubt, start at ceil(request), watch latency and PSI, and raise deliberately.

---

### 4.2 - The fractional game: what a ".1" or ".2" buys you

When a limit exists and a runtime detects it, the detected value is usually a fraction — 2200m is 2.2 — but thread counts are whole numbers. So every detector must round, and the two rounding directions turn the fraction above the integer into **two different tools**:

---

### Trick 1 — round-UP detectors: the fraction buys an extra thread

Detectors that round up: Go 1.25's built-in logic, the JVM, .NET. Here limits.cpu: 1 gives 1 thread — but limits.cpu: 1100m gives **2 threads**, because ceil(1.1) = 2. You bought a whole extra thread for 100m of budget.

Why you'd want it: a single-threaded process is fragile in ways that have nothing to do with throughput. One slow task blocks everything queued behind it. GC and request handling can't overlap. If the one thread parks in a syscall, the whole process is momentarily dead — nothing else can be picked up. Two threads means two things can genuinely happen at once. The honest cost: if *both* threads go fully busy, that's 2 cores of burn on a 1.1-core budget — running 55% of the time, frozen up to ~45ms per window (§2's math). So this trick suits bursty work — "mostly one core's worth, but never single-threaded" — and is wrong for sustained-hot work. Telling detail: Go 1.25 refuses to go below 2 threads on *any* limit. The runtime authors looked at this exact trade and made it for you.

---

**WHAT IT SHOWS:** limits.cpu: 1100m under a round-up detector → 2 threads on a 110ms budget

### Trick 2 — round-DOWN detectors: the fraction buys headroom

Detectors that round down: the popular automaxprocs Go library. Here limits.cpu: 2200m gives floor(2.2) = **2 threads, with 0.2 cores of budget spare**. The two busy workers can only ever burn 2.0. The spare 0.2 absorbs the background nibble — GC assist, the network poller, timer goroutines, exec probes — the small stuff that would otherwise drain an exactly-2.0 budget and freeze your workers mid-request. Result: the §2 freeze becomes structurally impossible. This is the anti-freeze trick.

---

**WHAT IT SHOWS:** limits.cpu: 2200m under a round-down detector → 2 threads on a 220ms budget

---

### The same pod spec, three outcomes

Watch what one manifest does under three toolchains — this is the trap in slow motion:

**WHAT IT SHOWS:** one pod spec, limits.cpu: 2200m, three Go configurations · **WHY IT'S NASTY:** the failure appears after a routine toolchain bump, with zero YAML changes

---

**Warn — the moral**

The fraction is a real tool, but only when *you* apply it: pick the thread count N first, then set the limit to N plus a deliberate margin (§5.3). Relying on a detector's rounding to produce the trick means your latency profile is decided by whichever direction your toolchain rounds this quarter.

---

### 4.3 - Go

![](https://media.licdn.com/dms/image/v2/D5612AQGRVS9xYFMEPA/article-inline_image-shrink_1500_2232/B56Z..bs.1GQAQ-/0/1785606361489?e=1796860800&v=beta&t=oEwaMgC8GEr_L7ZqvIIQiM8HK-Lh-qjb1xFjHcRDFyI)

One consequence worth spelling out: **GOMAXPROCS doesn't just size your workers — it sizes the garbage collector.** The GC's background workers target about a quarter of GOMAXPROCS, and GC "assist" work scales with allocation pressure per thread. An oversized GOMAXPROCS therefore inflates the GC's own claim on your CPU budget — and it does so hardest when you're allocating heavily, which is exactly when you can least afford surprise freezes. A wrong thread count is wrong twice.

Make every Go service print its decision at startup — this one log line ends every "what did it detect?" debate:

---

**WHO CALLS IT:** main(), first thing · **WHEN:** once per process start · **WHERE:** inside the container, reading its own cgroup files

---

### 4.4 - JVM

The JVM deserves extra care because its processor count is the most *load-bearing* number of any runtime. availableProcessors() is read by everything:

![](https://media.licdn.com/dms/image/v2/D5612AQFvBpU4y0odhA/article-inline_image-shrink_1500_2232/B56Z..b_mqHAAQ-/0/1785606438062?e=1796860800&v=beta&t=3Te0CuYkWDMO_oiNMNGSctljJihOD2GWUi1jwdx9GXw)

**WHO READS IT:** the JVM at start, via env — no image rebuild needed · **WHEN:** process start; the JVM reads it once and never re-checks · **WHERE:** pod spec env

### 

---

### 4.5 - Python

Python looks safe ("the GIL means no parallelism anyway, right?") and is dangerous in both directions because parallelism hides in two separate layers:

![](https://media.licdn.com/dms/image/v2/D5612AQHGc49qZeJYkQ/article-inline_image-shrink_1500_2232/B56Z..cJtUKwAQ-/0/1785606479760?e=1796860800&v=beta&t=-zRcu8pXwm4lF3tqd3u33khOOybeG02jM7RR6fdB718)

The classic meltdown is the two layers multiplied: the standard gunicorn formula workers = cpu\_count() \* 2 + 1 reads *node* cores — 129 workers on a 64-core node, in a pod that requested 2. Add unpinned BLAS and each of those workers starts up to 64 math threads: **thousands of threads sharing 2 cores' worth of weight.** Both layers must be pinned, separately.

The three lookups devs mix up, each answering a different question — plus the two Python won't give you, built by hand:

---

**WHO CALLS IT:** service startup (log it), or a kubectl exec debug session · **WHEN:** startup / while diagnosing · **WHERE:** inside the container

Sizing the web tier — the worker count comes from an env var the manifest controls, never a formula over cpu\_count():

**WHO READS IT:** the gunicorn master at startup · **WHEN:** process start · **WHERE:** gunicorn.conf.py; the env value comes from the pod spec, plain or via §4.1

And layer 2, pinned in every multi-process web tier — raise these only in dedicated numeric workers, on purpose:

---

### 4.6 - Rust, Node.js, .NET

### Rust / tokio

![](https://media.licdn.com/dms/image/v2/D5612AQFW9f0p-T2yeQ/article-inline_image-shrink_1500_2232/B56Z..cXaFKYAQ-/0/1785606535222?e=1796860800&v=beta&t=sYpC7vju1i0yLZW3A6-sCLolm3OrS7ix6myl6XmhyDQ)

---

### Node.js

![](https://media.licdn.com/dms/image/v2/D5612AQE5lOviRF3gNg/article-inline_image-shrink_1500_2232/B56Z..cf0bGsAQ-/0/1785606569762?e=1796860800&v=beta&t=PEnpdJ2InLaYnYJlSWOIL3apdFEdrfU8AzLOtwcRrpA)

### .NET

![](https://media.licdn.com/dms/image/v2/D5612AQEekyKQCaxMcw/article-inline_image-shrink_1500_2232/B56Z..cj9yG0AQ-/0/1785606586743?e=1796860800&v=beta&t=xGDV4HSeWT5xiHSBBULNApJY7IXcjkAuocir0vX-sL8)

---

### 4.7 - Best practices — the routine

![](https://media.licdn.com/dms/image/v2/D5612AQGz888CecrPHA/article-inline_image-shrink_1500_2232/B56Z..cuVtG0AU-/0/1785606629345?e=1796860800&v=beta&t=vkCY0mnM2nqEWmsqpO0sCdCwpYvfIhLofh8rzdpwGWg)

**WHO RUNS IT:** you, after the first deploy of a new or changed service · **WHEN:** once, then trust the startup log · **WHERE:** your terminal

---

### Warn — the four habits that undo all of this

- Sizing anything from cpu\_count() and friends.
- Relying on rounding direction (§4.2's trap — a toolchain bump flips it silently).
- Setting a limit smaller than the thread count — that's ordering §2's freeze on purpose.
- Forgetting the sidecar: it shares the pod's fate (§6.1), and if it runs a runtime, it needs its own env var and honest requests.

---

## 5. Three setups that work

There are only three internally-consistent ways to configure CPU for a pod. Each one keeps the two ceilings in agreement. The trouble always comes from mixing them — a limit from one setup with autodetection from another.

![](https://media.licdn.com/dms/image/v2/D5612AQFG0e5tDWRm6Q/article-inline_image-shrink_1500_2232/B56Z..dHFaHIAQ-/0/1785606730953?e=1796860800&v=beta&t=9ZbsZSB4ToJ-rQwylF_VTSakpYW22QcVgJnnV5xKBGc)

Pick one lane per workload and stay in it.

### 5.1 - Setup A — no CPU limit, threads follow the request (the default)

Right for most services: workers, APIs, queue consumers. The argument in three lines: the request already protects neighbours under contention (§1.2); the limit's only extra contribution is §2's freeze; so drop the limit and let idle capacity be used — *provided* you set ceiling 2 yourself, because with no limit the runtime would see node cores (§3).

**WHO WRITES IT:** you, in the deployment manifest · **WHEN:** deploy time · **WHERE:** read by the kubelet (resources) and the process (env)

Choosing the number: threads = request is fully predictable — behaviour under contention equals behaviour on an idle node, so load tests never lie. threads = request + 1 or 2 buys real burst on quiet nodes, at the price of slightly diluted per-thread share when the node is busy. Beyond +2 you're recreating the too-many-threads mess from §3. Pick predictability for latency-sensitive tiers, modest burst for batch-ish ones.

---

### Warn — the two honest objections to Setup A

- **Quiet-cluster load tests lie.** A no-limit pod on an idle staging node may be quietly enjoying extra cores; production contention snaps it back to its request, and you discover true capacity during an incident. Mitigation: capacity-test with threads = request and no burst, or on a deliberately busy node.
- **Policy may not let you.** Namespace LimitRanges/ResourceQuotas often mandate limits (a quota covering limits.cpu makes the field compulsory). If you can't win that argument, use Setup C properly.

---

### 5.2 - Setup B — pinned whole cores for the latency-critical tier

For workloads where the enemy isn't the freeze but *sharing*: cache-sensitive inner loops, model serving. With the kubelet running --cpu-manager-policy=static, a pod that is **Guaranteed** (requests == limits, every resource, every container) and requests a **whole number** of CPUs gets cores *exclusively* — removed from the shared pool, no neighbours, stable caches.

The price: pinned cores sit idle when the pod is idle and nobody can borrow them, plus you need node-level buy-in (kubelet flag, usually a dedicated node pool). Reserve it for the tier that measurably needs it.

---

### Info - where the full setup lives

The clean, step-by-step node setup for this — kubelet flags, dedicated node pools, NUMA/topology alignment, and how to verify a pod really got exclusive cores — was covered in detail in the earlier CPU resource-management reference shared with the team. This section only covers *when* to choose pinning and what it costs; go there for the *how*.

---

### 5.3 - Setup C — limits are mandated: do the fraction on purpose

---

### The rule

**Pick the thread count first. Derive the limit from it. Never the reverse.** Choose N. Set the runtime to exactly N (env var, §4). Set limits.cpu = N + 200m..500m. That margin isn't for your workers - they can only burn N - it's for the background nibble (GC assist, runtime threads, exec probes) that would otherwise drain an exactly-N budget and freeze the workers. This is §4.2's trick 2, done deliberately instead of via rounding luck.

**How big should the margin be?** Start at 200m. It isn't derived from a formula — it's an allowance for the background nibble (§4.2's diagram), and workloads differ: allocation-heavy Go services have more GC assist, pods with exec probes carry that extra cost. The acceptance test is simple and objective: **the throttle ratio (§8.3) should sit at zero for that pod for a week of normal traffic**. If it doesn't, either raise the margin toward 500m or drop one thread — both restore the invariant. And after any change, re-run §4.7's three-number check.

**Two extra levers when you live in limits-land:**

- **Shrink the window.** The 100ms window is a kubelet default, not physics. With cpuCFSQuotaPeriod: 10ms (behind the CustomCPUCFSQuotaPeriod feature gate — a node-level change, check your distro's stance), the budget refills ten times as often in slices a tenth the size. Total budget is unchanged, but any freeze that does happen lasts at most ~9ms instead of ~90ms. Pure p99 medicine for pods that must keep limits; the cost is a little extra scheduler bookkeeping.
- **Know that budget-banking exists.** The kernel (5.14+) has cpu.max.burst: a pod can save unspent budget from quiet windows and spend it in a spike. Kubernetes has no API field for it today, so using it means node-level tooling you'd build yourself — mentioned so you know the option exists, not as a recommendation.

---

## 6. When memory runs out: QoS classes and eviction

CPU shortage makes pods wait. Memory shortage makes pods *die* — the kernel can't take allocated RAM back, so something has to be killed to free it. Kubernetes has **two separate killers**. In one line each:

**Path 1 — kubelet eviction:** the *node* is running out of memory. The kubelet (a normal program, checking about every 10 seconds) picks the pod that most "deserves" it and removes it from the node; a replacement starts somewhere else. It's an administrative decision, made in userspace, by a ranking we'll walk through in §6.2.

**Path 2 — kernel OOM kill:** a hard stop. Either a container blows past *its own* memory limit, or the whole node runs out faster than the kubelet's 10-second heartbeat could react. The kernel shoots a process instantly — SIGKILL, no grace, no rescheduling; the container just restarts in place. It's a reflex, not a decision.

![](https://media.licdn.com/dms/image/v2/D5612AQE_zy_iAYOImg/article-inline_image-shrink_1500_2232/B56Z..do0EKoAU-/0/1785606868795?e=1796860800&v=beta&t=9kl9XJf66NkooNvSmHhRj4msicopU1dKnaR35J1AEJM)

---

### 6.1 - The three QoS classes — and BestEffort's secret 2 millicpu

- **Guaranteed:** every container has requests == limits for both CPU and memory.
- **Burstable:** at least one request or limit somewhere, but not Guaranteed.
- **BestEffort:** no requests, no limits, anywhere in the pod.

---

### Info — BestEffort is not zero CPU: the 2-millicpu floor

The kernel won't accept a CPU share of zero, so the kubelet writes the minimum legal value into a BestEffort pod: cpu.shares = 2 (v1) / cpu.weight = 1 (v2) — run §1.1's conversion backwards and that's an invisible requests.cpu: 2m. In practice: on an idle node a BestEffort pod bursts happily (weight only matters under contention). On a busy node its share of the fight is 2m worth — last and least, but never literally zero. This is why BestEffort feels fine in staging and collapses in production: the class didn't change, the contention did.

---

### Warn — Setup A makes your pod Burstable, always

No CPU limit means CPU requests ≠ limits, so the pod cannot be Guaranteed — even with memory request == limit. You give up static pinning eligibility (§5.2) and the -997 OOM protection (§6.4). Fair price for worker tiers; not for the pinned serving tier — that's why §5.2 is its own setup. And one sloppy sidecar without proper requests/limits drags the whole pod down a class.

---

### 6.2 - Path 1: how the kubelet picks who to evict

![](https://media.licdn.com/dms/image/v2/D5612AQHFkfbYSSE3EA/article-inline_image-shrink_1500_2232/B56Z..eAnNG4AQ-/0/1785606966533?e=1796860800&v=beta&t=TSDZvswigvmJnnyQDS_nrbpTIWXhD7ReJNzWvQuU8-s)

The whole algorithm. Notice what's missing: there is no box that reads the QoS class.

QoS only enters through a side effect: a BestEffort pod's request is 0, so *everything* it uses is overage — it's always in the candidate group. A Guaranteed pod's usage can never exceed its request, because its limit (equal to the request) OOM-kills it first via Path 2 — so it's never in the group at all. The correlation with class is real; the mechanism is the numbers. And the rule to remember: **when the candidates share a priority, the whole decision collapses to step 3 — the pod with the absolute maximum bytes above its request dies first.**

---

### 6.3 - Worked example: four pods, same priority, node runs low

![](https://media.licdn.com/dms/image/v2/D5612AQEQ_QMdVZA-Gw/article-inline_image-shrink_1500_2232/B56Z..eJU8KoAQ-/0/1785607001938?e=1796860800&v=beta&t=YxbRXI3W51UrfxjWIT9AjhzG7DOsGAmklENxdmZTZDg)

---

### Warn — "wait, shouldn't the BestEffort pod die first?"

That's the instinct nearly everyone has, so let's kill it explicitly. It assumes there's a step where the kubelet checks the class — BestEffort worst, Guaranteed best — **and that step does not exist.** Re-read the diagram in §6.2: after the more-than-request split, the only inputs are *priority* and *bytes over request*. C is BestEffort, yes — which put it in the candidate group (its request is 0). But inside the group it's just a number: 800 Mi. And 800 Mi < 2 Gi < 3 Gi, so both misbehaving Burstables go first. The "BestEffort dies first" folklore is only *usually* true, because BestEffort pods usually have big overages relative to their zero request — not because the class is consulted.

---

- **A dies before B despite B using more total memory.** Only bytes above the request count: 3 Gi beats 2 Gi. Ratios don't matter either.
- **Big usage alone is not dangerous.** D asked honestly and is the safest pod on the node. The request *is* the protection. Under-requesting to look cheap is volunteering to be evicted.

---

### OK — the actionable rule

For anything you care about, set **memory request == memory limit**. Usage can then never exceed the request, so the pod never enters the candidate group at all. The only way it dies for memory is its *own* limit — Path 2 — which is deterministic, shows up as OOMKilled on the guilty pod, and points straight at a sizing or leak problem there. Keep request < limit only for deliberately sacrificial tiers (caches, scrapers) where "evict me first" is a feature you're opting into.

---

Two footnotes: pods within their requests are effectively shielded — if the kubelet ever has to evict from that group, the node's own reservations (system-reserved / kube-reserved) were sized wrong, which is a node bug, not a workload bug. And eviction is per-resource: under memory pressure only memory-above-request matters.

### 6.4 - Path 2: the kernel OOM killer, and how the kubelet rigs it

The kubelet checks every ~10 seconds; a spike doesn't wait. When the kernel's global OOM killer fires, it knows nothing about pods — so the kubelet loads the dice in advance, writing an oom\_score\_adj for every container by QoS class:

**WHO WRITES IT:** kubelet, at container start · **WHEN:** once · **WHERE:** /proc/<pid>/oom\_score\_adj; the kernel adds it to a usage-based score, highest total dies

The far more common kernel path is the local one: a container hits *its own* memory limit. Plain OOMKilled, exit 137, restart in place — no eviction, no rescheduling. One detail for our Python tiers: modern kubelets on cgroup v2 set memory.oom.group=1, so the kill takes the whole container at once. Before that, the kernel would snipe a single process — kill one gunicorn worker and leave the master reporting healthy with a hole in its pool.

---

### Info — reading the postmortem from the reason field

Evicted → Path 1: the *node* was under pressure and this pod ranked worst on §6.2's sort. Fix is about requests and packing. OOMKilled, exit 137 → Path 2: the container hit *its own* limit. Fix is about sizing or a leak. Different reports; the status field tells you which to write.

![](https://media.licdn.com/dms/image/v2/D5612AQEXHAJ68rClDQ/article-inline_image-shrink_1500_2232/B56Z..efTcJoAQ-/0/1785607092512?e=1796860800&v=beta&t=WIbR4oVcX_2K6q1_9qhnzo2kt1k9GAquaAHeKdfq9hM)

Two kill paths, three entry points. Neither ranking reads the QoS class directly — both just correlate with it.

---

## 7. Daemon pods: log collectors and node agents

Every node runs a crew of helper pods from DaemonSets — one copy per node: the log collector (fluent-bit), the metrics agent (node-exporter, the OTel/SigNoz collector), maybe a security scanner, plus kube-proxy and the CNI. They get their own rules because they differ from app pods in three ways:

- **They are needed most when the node is doing worst.** A struggling node produces the most logs and metrics — exactly when the collector must keep up. An agent that only works on calm nodes is a decoration.
- **Their cost multiplies by the node count.** 200m requested by a daemon is 200m off *every node in the cluster*. Honest but tight.
- **An evicted daemon comes straight back.** DaemonSet pods automatically tolerate the memory-pressure taint, and the controller re-creates an evicted pod *on the same node*. Evicting one relieves nothing — it starts a kill-restart loop on a node already in trouble.

---

### 7.1 - Should daemons be BestEffort? No — it's the worst class for them

**Warn — three ways BestEffort breaks a daemon**

- **It goes blind during incidents.** BestEffort means ~2 millicpu of share under contention (§6.1). A melting node *is* a node under contention — the collector starves exactly when the interesting logs are written.
- **It gets evicted early, then loops.** Request of 0 → all usage is overage → near the front of the eviction queue (§6.2). Then the DaemonSet controller puts it right back. Kill, restart, kill.
- **It dies first in a global OOM.** oom\_score\_adj = 1000 (§6.4). The postmortem gets a hole exactly where the spike was.

---

### 7.2 - The right shape: small, Guaranteed, high priority

Give a daemon the most boring resources possible: **requests == limits, both resources** — Guaranteed. Fractional CPU is fine (only pinning, §5.2, needs whole numbers):

---

**WHO WRITES IT:** platform team, in the DaemonSet manifest · **WHEN:** once; reviewed when the agent's job grows · **WHERE:** applies alike to fluent-bit, OTel collectors, node-exporter and similar

What this buys, one line each: -997 OOM score, so the collector survives the spike and records it. No eviction, ever. And a hard CPU ceiling, so the agent can never hurt the workloads it watches.

---

### Info — yes, the opposite of the app-pod advice, on purpose

For app pods we argued *against* CPU limits (§5.1): a frozen request handler is user-visible pain. For a daemon the trade flips. In a log storm, which do you prefer: fluent-bit throttled for a while, buffering and retrying — or fluent-bit eating two cores that belonged to your workers? Collectors are *built* for backpressure. The honest statement: **a CPU limit on a daemon protects the workloads from the agent, at the price of possibly delayed telemetry during storms.** Decide the storm policy (delay vs. drop) inside the collector's buffer config — not by giving it unlimited CPU.

---

### 7.3 - Which signals still mean anything for daemons

State the rule cleanly first: **only pods that have a CPU limit can ever show throttling.** Throttling is §2's budget freeze; no limit means no budget, so the counter can't move. A BestEffort or no-limit daemon therefore shows nr\_throttled = 0 forever — a zero that means **"not measured"**, not "healthy".

So split daemons into the two cases:

- **Daemons set up per §7.2 (they have limits): the throttle ratio works, and it's genuinely useful.** Read it as a storm detector: a burst of throttled windows on fluent-bit means, concretely, "more logs arrived in those seconds than a 200m budget could ship". Short bursts = the backpressure design absorbing a storm, fine. Sustained throttling = the budget is undersized for normal traffic, raise it.
- **Agents deliberately run without limits: the throttle ratio is blind for them — watch these two instead:CPU pressure (PSI).** A kernel counter (defined fully in §8.3) answering: "what % of recent time did this pod's tasks *wait* for CPU instead of running?" It catches starvation with or without a limit — it measures the waiting itself, not the mechanism that caused it.**The agent's own loss counters.** Every serious collector counts its own failures: fluent-bit exposes dropped records, failed retries, and buffer fill; the OTel collector exposes exporter queue length and failed sends. Each answers a concrete question — "did I throw data away?" (drops), "am I falling behind?" (queue growing), "is the destination refusing me?" (failed sends). These work identically with or without limits, and they measure the thing you actually care about: whether telemetry is being lost.

---

## 8. Alerts that mean something: cutting the noise

Everything above was the mechanics. This is the payoff: which of the hundreds of possible Kubernetes alerts deserve to exist. The filter is one sentence:

---

### The filter

Every alert must complete this sentence: **"…and the on-call should now \_\_\_."** If you can't fill the blank with a concrete action, it is not an alert. It's a dashboard panel at best, a deletion at worst. An alert with no action doesn't just waste a page — it trains the team to ignore pages, which is how the real one gets missed.

---

### 8.1 - The noise hall of shame

Each of these is common, fires constantly, and has no action. This is the list to go delete today:

![](https://media.licdn.com/dms/image/v2/D5612AQFCEdYMjif9BA/article-inline_image-shrink_1500_2232/B56Z..fAn3G8AQ-/0/1785607228839?e=1796860800&v=beta&t=FJMmmqcCcoCnlpA0pO0qx-9hTq_c6PR96d9Eez-LIIg)

---

### 8.2 - The high-fidelity set

For each alert: **what to measure** (the exact metric), **when to fire** (threshold and how long it must hold), and **the action**. Split by urgency: **pages** fire on damage happening now; **tickets** fire on things that will hurt soon.

---

### Pages — damage is happening now

![](https://media.licdn.com/dms/image/v2/D5612AQGuIU_b56VBAg/article-inline_image-shrink_1500_2232/B56Z..fJfUJgAQ-/0/1785607265055?e=1796860800&v=beta&t=Bv2yqU9pzxbl6rF59dhgCdTfqjU3NOd6spCunaL9NgU)

---

### Tickets — will hurt soon

![](https://media.licdn.com/dms/image/v2/D5612AQEiyS5YxxEyGA/article-inline_image-shrink_1500_2232/B56Z..fRrZHUAQ-/0/1785607298614?e=1796860800&v=beta&t=NIo-1K3DMaCavButg1vGbthYf-YopDMImaEfKErnbXg)

---

### 8.3 - The two CPU lookups behind those alerts

---

**Lookup 1 — the throttle ratio.** What fraction of 100ms windows did the pod spend frozen (§2)? Only meaningful where a limit exists:

**WHO EXPORTS IT:** cAdvisor (inside the kubelet), scraped by the SigNoz k8s-infra collector · **WHEN:** continuously · **WHERE:** sourced from each container's cpu.stat (§1.1)

When it fires, **pair it with utilisation before touching anything** — same symptom, opposite fixes. Throttling while using only 40% of the limit = the burst outruns the budget in short spikes → a thread-count or margin problem, fix ceiling 2 (§4). Throttling while pinned at 100% of the limit = the pod genuinely needs more than it's allowed → raise the limit or add replicas. The utilisation number is the disambiguator, not the alert.

---

**Lookup 2 — PSI, for the pods where the throttle ratio is blind.** PSI stands for **Pressure Stall Information**, a standard Linux feature (kernel 4.20+). The kernel continuously answers one question, per pod and for the whole node: **"out of the recent past, what percentage of the time did tasks here want a resource and have to wait for it?"** There's a PSI file for CPU, one for memory, one for IO. The CPU one is our concern:

**WHO RUNS IT:** you directly, or your collector if your kubelet/cAdvisor version exports PSI (support is recent — verify what the SigNoz pipeline picks up; the file itself is always readable) · **WHEN:** a no-limit pod feels slow but shows zero throttling · **WHERE:** the pod's cgroup

Why it's the right substitute: the throttle counter answers "was I frozen *by my own budget*?" — a question that has no meaning without a budget. PSI answers "did my tasks wait, *for any reason*?" — budget freezes, losing the fair-share fight of §3.2, a saturated node, all of it. Waiting is the thing that actually hurts latency, and PSI measures waiting directly.

---

### 8.4 - The HPA puzzle: autoscaling is built on requests

One more place the request quietly runs everything: the Horizontal Pod Autoscaler. When you write targetCPUUtilization: 80%, the HPA computes, per pod: **actual usage ÷ the pod's CPU *request*** — not the limit, not the node. Request 2, target 80% → the HPA tries to keep each pod around 1.6 cores, adding replicas above that, removing below.

Now combine that with this doc's own advice and two puzzles appear:

- **Puzzle 1 — Setup A pods scale out for free lunches.** A no-limit pod on a quiet node bursts to 3 cores because the cores were *there* (§5.1). The HPA sees 3.0 ÷ 2 = 150% and adds replicas — even though no user was waiting and the burst cost nothing. The burst was free; the extra replicas aren't. Worse, the new replicas take the burst away (same work ÷ more pods), usage falls, the HPA scales back in, and you get a slow flapping cycle driven entirely by idle-capacity generosity.
- **Puzzle 2 — BestEffort pods can't be CPU-autoscaled at all.** Usage ÷ request with a request of zero is undefined. The HPA doesn't guess — it just can't compute a utilisation for that pod, and CPU-based scaling silently fails to work. Yet another way BestEffort is a dead end for anything real (§6.1, §7.1).

**Ways out, in order of preference:**

- **Best: scale on the signal you actually protect.** CPU is a *cause*; what users feel is latency and queue depth. For request-serving tiers, autoscale on latency or requests-per-second per pod; for queue consumers, autoscale on backlog — in our stack, JetStream consumer lag is the natural signal (via KEDA or a custom-metrics adapter). A pod bursting on idle CPU while the queue is empty then correctly triggers nothing.
- **Good: make 100% mean "actually busy".** Right-size requests so that usage ≈ request corresponds to genuinely working hard. If requests are honest, a high ratio really does mean load, and CPU-based HPA behaves.
- **Acceptable: raise the target and lengthen the window.** A target of 80% on bursty no-limit pods flaps; a higher target with a longer stabilisation window only reacts to sustained load. You're trading responsiveness for calm — sometimes the right trade.
- **Also fine: accept it.** For stateless tiers where replicas are cheap, "burst → scale out" is sometimes simply okay. Decide per service, on purpose — the failure mode is not deciding and then being surprised.

---

### OK — the shape of a quiet, honest cluster

One page-level umbrella per user-facing service (SLO burn rate). Three damage pages (OOMKill loops, telemetry loss, eviction bursts). A handful of tickets (sustained throttle, sustained PSI, memory slope, Pending, CrashLoop) — each naming its fix in the alert text. Autoscaling driven by latency or queue depth, not by burst. Utilisation, request-overage, and "node is busy" live on dashboards only. When a page arrives, it's real.

---

### 9. The checklist

1. **CPU is shareable, memory is not.** Skipping the CPU limit is a strategy (§5.1); skipping the memory limit is an outage. Requests stay honest always — they're the contention guarantee, the scheduler's input, and (§6) the eviction shield.
2. **Two ceilings, and the lower one wins.** Removing the limit lifts only the kernel's ceiling. Set the runtime's ceiling explicitly — one env var per runtime, N = ceil(request) as the default (§4.1) — or the idle capacity you unlocked stays untouched (§3.1).
3. **Never trust rounding.** The fraction above an integer is a real tool — an extra thread under round-up detectors, a safety margin under round-down ones (§4.2) — but only when *you* apply it. Explicit beats detected, on every version.
4. **If a limit exists, threads come first:** pick N, pin the runtime to N, set limit = N + 200–500m, and validate with a week of zero throttle ratio (§5.3). Never a limit below the thread count.
5. **Daemons are the exception:** small, Guaranteed, high priority, limit on purpose (§7). Never BestEffort.
6. **No action, no alert.** Page on damage (burn rate, OOMKill loops, telemetry loss, eviction bursts), ticket on trends (throttle ratio, PSI, memory slope, Pending, CrashLoop), dashboard the rest (§8). "CPU above request" is a description of the system working.
7. **Autoscale on the user signal, not the burst.** HPA divides usage by the *request*, so no-limit pods scale out on free bursts and BestEffort pods can't scale at all. Prefer latency or queue depth — for consumers, the backlog itself (§8.4).
