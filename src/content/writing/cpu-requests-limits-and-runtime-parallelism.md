---
title: CPU Requests, Limits & Runtime Parallelism
description: How the kernel enforces Kubernetes CPU settings, why runtimes misread them, and three coherent strategies for using your cores effectively.
pubDate: '2026-08-01'
category: "Systems & Performance"
readingTime: 33 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/cpu-requests-limits-and-runtime-parallelism.svg
sourceImages: []
---

# CPU Requests, Limits & Runtime Parallelism

---

*How the kernel actually enforces Kubernetes CPU settings, why runtimes misread them, and the three coherent strategies for getting full performance out of your cores.*

---

## The Two Ceilings

*Removing CPU limits doesn't make a pod faster by itself - your runtime has its own ceiling. This doc walks the whole chain in plain language: what the kernel enforces, how each language runtime decides how much parallel execution to allow, what daemon pods need, and how to keep only the alerts that come with an action.*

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

![Diagram accompanying 1. The two dials: what requests and limits actually are](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-003.webp)

---

### The one-sentence version

The request influences a container's **relative CPU weight when it competes with sibling cgroups**. It is also used by the scheduler when placing Pods. It is not a reservation of CPU time or a guaranteed minimum share. The limit is a hard ceiling on CPU time, including when the node has idle capacity. A pod getting throttled on an otherwise idle node is therefore possible: the limit still applies.

---

### 1.1 - See it for yourself

The kubelet writes these files when it creates the container. You can read them from inside any pod:

```text
$ kubectl exec -it my-pod -- cat /sys/fs/cgroup/cpu.max
220000 100000     # limits.cpu: 2200m -> budget of 220ms CPU-time per 100ms window
                  # (that's what "2.2 cores" means, mechanically)

$ kubectl exec -it no-limit-pod -- cat /sys/fs/cgroup/cpu.max
max 100000        # no limit set. "max" in the first slot = the budget is
                  # DISARMED; the freeze in sec 2 can never happen here.
                  # The 100000 is just the window size, doing nothing.
                  # Only the request (cpu.weight) governs this pod now.

$ kubectl exec -it my-pod -- cat /sys/fs/cgroup/cpu.weight
20                # requests.cpu: 500m, converted. The conversion, spelled out:
                  #
                  # Step 1: millicores -> shares (the old cgroup v1 unit)
                  #   shares = millicores * 1024 / 1000        500m -> 512
                  #
                  # Step 2: shares -> weight (cgroup v2 uses a different scale)
                  #   v1 shares run from 2 to 262144   (length of scale: 262142)
                  #   v2 weights run from 1 to 10000   (length of scale: 9999)
                  #
                  #   weight = 1 + (shares - 2) * 9999 / 262142
                  #          = 1 + (512 - 2)   * 9999 / 262142  ≈  20
                  #
                  # The 9999 and 262142 are nothing deep -- they are just the
                  # LENGTHS of the two scales (10000-1 and 262144-2). The
                  # formula slides a point from the old ruler onto the new one,
                  # keeping its relative position: the smallest share (2) lands
                  # on the smallest weight (1), the biggest (262144) lands on
                  # 10000, and every ratio between pods is preserved -- which
                  # is all that matters, because weight is purely relative.

$ kubectl exec -it my-pod -- cat /sys/fs/cgroup/cpu.stat
nr_periods 412331         # how many 100ms windows have passed
nr_throttled 90114        # in how many of them this pod was FROZEN  <-- key number
throttled_usec 5512334211 # total time spent frozen
```



```bash
$ kubectl exec -it my-pod -- cat /sys/fs/cgroup/cpu.max
220000 100000     # limits.cpu: 2200m -> budget of 220ms CPU-time per 100ms window
                  # (that's what "2.2 cores" means, mechanically)

$ kubectl exec -it no-limit-pod -- cat /sys/fs/cgroup/cpu.max
max 100000        # no limit set. "max" in the first slot = the budget is
                  # DISARMED; the freeze in sec 2 can never happen here.
                  # The 100000 is just the window size, doing nothing.
                  # The request-derived `cpu.weight` influences its relative share when it competes with sibling cgroups; it does not reserve a fixed amount of CPU.

$ kubectl exec -it my-pod -- cat /sys/fs/cgroup/cpu.weight
20                # requests.cpu: 500m, converted. This is a relative weight, not a 500m reservation. The conversion:
                  #
                  # Step 1: millicores -> shares (the old cgroup v1 unit)
                  #   shares = millicores * 1024 / 1000        500m -> 512
                  #
                  # Step 2: shares -> weight (cgroup v2 uses a different scale)
                  #   v1 shares run from 2 to 262144   (length of scale: 262142)
                  #   v2 weights run from 1 to 10000   (length of scale: 9999)
                  #
                  #   weight = 1 + (shares - 2) * 9999 / 262142
                  #          = 1 + (512 - 2)   * 9999 / 262142  ≈  20
                  #
                  # The 9999 and 262142 are nothing deep -- they are just the
                  # LENGTHS of the two scales (10000-1 and 262144-2). The
                  # formula maps the endpoints and preserves the ordering of
                  # the scale. This integer mapping does not preserve every
                  # ratio exactly. The OCI runtime implements the conversion;
                  # check the runtime/version on your nodes before treating
                  # the displayed value as a universal constant.

$ kubectl exec -it my-pod -- cat /sys/fs/cgroup/cpu.stat
nr_periods 412331         # how many 100ms windows have passed
nr_throttled 90114        # in how many of them this pod was FROZEN  <-- key number
throttled_usec 5512334211 # total time spent frozen
```

---

### 1.2 - Why "no CPU limit" is a defensible choice — and "no memory limit" never is

The usual fear: "without a limit, one pod will eat the node." For CPU, the request already answers that fear. If the node is idle, a bursting pod costs nobody anything — those cycles were being wasted. If the node gets busy, Linux uses the CPU weights derived from requests to divide execution time among competing cgroups in the relevant hierarchy. In a simple two-cgroup comparison, a 2-CPU request has roughly twice the weight of a 1-CPU request. That is a relative share, not a hard floor: requests do not reserve physical CPU time, and the actual result depends on the other runnable cgroups and the cgroup hierarchy. A workload can therefore receive less CPU than its request when the node is heavily contended.

---

**Warn — This logic is CPU-only**

CPU can be shared out microsecond by microsecond. Memory cannot: once RAM is handed out, the kernel can't smoothly take it back — it can only kill something (§6). So: skipping the CPU limit is a strategy. Skipping the memory limit is an outage. **Always set a memory limit**, and usually memory request == memory limit.

![Diagram accompanying 1.2 - Why "no CPU limit" is a defensible choice — and "no memory limit" never is](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-004.webp)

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

### 2.2 - The bad case: 8-way Go parallelism, 1 core of quota

A Go service with GOMAXPROCS=8 (it saw more parallelism than the quota can sustain — §3 explains the runtime behaviour) inside limits.cpu: 1. Traffic arrives and eight Go Ps can execute CPU-bound goroutines concurrently:

![Diagram accompanying 2.2 - The bad case: 8 threads, 1 core of budget](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-005.webp)

- **Average CPU looks fine.** If traffic is bursty and the pod is only hot 40% of the time, the utilisation graph reads 0.4 cores of a 1-core limit. Nothing looks wrong.
- **Latency is destroyed.** A request arriving at t=13ms waits ~87ms before its handler runs a single line of code. That's the p99.

```text
T1  ████████████████████████  runs all 100ms  -> spends 100ms
T2  ████████████████████████  runs all 100ms  -> spends 100ms
                                 total spent:    200ms
                                 budget refill:  200ms per window

Worst-case spend  =  budget.  The tank never runs dry mid-window,
so the freeze mechanism simply has nothing to trigger on.
(In practice leave a small margin on top for background work --
that's sec 4.2's trick 2. But the core math is this simple.)
```



---

### 2.3 - The aligned case: 2-way Go parallelism with a 2-core quota

Now flip it. Same window mechanics, but the parallelism matches the CPU budget: limits.cpu: 2 and exactly 2 units of Go parallelism. The pod needs at most 200ms of CPU-time per 100ms window — and the budget refills 200ms every window. Spending can never outrun refilling:

**WHAT IT SHOWS:** one 100ms window, budget = 200ms (limits.cpu: 2), two Go execution streams busy throughout the window

```text
T1  ████████████████████████  runs all 100ms  -> spends 100ms
T2  ████████████████████████  runs all 100ms  -> spends 100ms
                                 total spent:    200ms
                                 budget refill:  200ms per window

Application CPU spend is approximately the quota in this simplified example.
Background runtime work, sidecars or extra runnable work can push the cgroup
above that budget, so the margin discussed in §5.3 may still be necessary.
```

One more thing this picture explains: **why this pod can keep at most 2 of a 64-core machine busy.** A thread runs on one core at a time. Two threads therefore *occupy* at most two cores at any instant — the other 62 cores are unreachable not because the kernel forbids them, but because the process has nothing to put on them. That's the "second ceiling", and it's the whole subject of §3.

---

### 2.4 - Two details that explain weird incidents

**Detail 1 — the freeze punishes everyone in the pod, not the guilty thread.** The budget belongs to the pod, not to individual threads. Concretely: your service has a background goroutine that occasionally recomputes a cache — a tight loop. During one recompute it burns the whole budget by itself. The kernel doesn't freeze *that goroutine*; it freezes **the entire pod** — including the thread that was halfway through serving a user request, and including the thread that answers the readiness probe. The probe times out, Kubernetes marks the pod unready, traffic drains from a pod that was "90% idle". If you've ever seen probes failing on a service with low average CPU: this is usually it.

**Detail 2 — work you don't think of as "your code" spends your budget too.** The kernel charges CPU to whoever caused it. Three examples that surprise people: (1) time the kernel spends inside *your* syscalls — reading files, network sends — is charged to your pod; (2) when your pod is near its memory limit and the kernel reclaims memory on your behalf, that reclaim CPU is charged to you; (3) exec-style liveness/readiness probes start a new process **inside your pod's cgroup** — a probe script that costs 50ms of CPU, run every 5 seconds, quietly eats 1% of a 1-core budget, and a much bigger slice of a 100m one. On a tightly-limited pod, a heavyweight exec probe can cause the very throttling that then makes the probe fail.

---

## 3. The second ceiling: your runtime

Here is the moment that motivated this whole document. You read §2, got convinced, and removed the CPU limit. You check the kernel: cpu.max says max 100000 — budget disarmed, the freeze is impossible. The node has 60 idle cores. You send load and watch the pod... and it sits **flat at 2.0 cores**, latency climbing, while the node does nothing.

Nothing in the kernel is stopping it. **The runtime is.** The process runs with GOMAXPROCS=2. That allows at most two Go Ps to execute Go code simultaneously. It does not mean the process has only two OS threads; the runtime may create more threads for syscalls, scheduling and runtime work.

---

### The core idea of this document

A pod's CPU use is shaped by **two ceilings**, and the tighter one constrains execution:

- **Ceiling 1 — the kernel's:** cpu.max. How much CPU you are *allowed* to use. Set by limits.cpu; removed by removing the limit.
- **Ceiling 2 — the runtime's:** its configured parallelism and worker concurrency. This controls how much CPU work the application can issue concurrently; it is not necessarily the OS thread count. Removing limits lifts ceiling 1 only. If you don't also tune ceiling 2, "no limits" changes nothing.

---

### 3.1 - Scenario one: ceiling 2 too low — idle cores you can't touch

Pod:

- requests.cpu: 2, no limit,
- GOMAXPROCS=2.

Node:

- 64 cores, 62 of them idle.

**WHAT IT SHOWS:** which cores this pod can occupy at any instant, and where the queued work actually sits

```text
node cores:   [T1][T2][ .......... 62 idle cores .......... ]

kernel ceiling:  none ("max 100000")  ->  would happily allow all 64
runtime ceiling: 2 threads            ->  can OCCUPY at most 2 cores

Incoming work doesn't spill onto the idle cores. It queues INSIDE the
process (Go's run queue of ready goroutines, gunicorn's socket backlog),
waiting for one of the 2 threads to free up.
```



```text
logical CPUs visible to process: [T1][T2][ .......... 62 idle CPUs .......... ]

kernel ceiling:  none ("max 100000")  ->  would happily allow all 64
runtime ceiling: GOMAXPROCS=2          ->  at most 2 Go Ps execute Go code at once

Incoming work doesn't spill onto the idle cores. It queues INSIDE the
process (Go's run queue of ready goroutines, gunicorn's socket backlog),
waiting for one of the 2 threads to free up.
```

Two things make this failure sneaky. First, **Kubernetes cannot see the queue** — it lives inside the process, so no pod metric goes red. Second, even PSI (§8.3) stays quiet: the kernel sees 2 threads that are being scheduled just fine. The only visible symptom is latency, and latency gets blamed on the code. If you meant the pod to burst, ceiling 2 is where the burst permission actually lives: GOMAXPROCS=3 or 4, not just a deleted limit line.

```text
fair share  = 2 cores' worth = 200ms of CPU-time per 100ms window
threads     = 64, all wanting to run
per thread  = 200ms / 64  ≈  3ms of running per window

T1   ▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░   ~3ms run, ~97ms wait
T2   ░░░▓░░░░░░░░░░░░░░░░░░░░░░░░░
T3   ░░░░░▓░░░░░░░░░░░░░░░░░░░░░░░
...                                   × 64 threads

nr_throttled: 0   <-- important! This is NOT the sec-2 freeze.
There is no budget here, so nothing "throttles". This is starvation
by fair-sharing: every thread crawls, each gets kicked off the core
before finishing anything, caches go cold on every switch.
```



---

### 3.2 - Scenario two: ceiling 2 too high — 64-way Go parallelism competing for a 2-CPU weighted share

Now the opposite mistake. Same pod, but nobody set the env var, so the runtime saw all 64 logical CPUs available to the process: GOMAXPROCS=64. On an idle 64-logical-CPU node this may run well — up to 64 Go Ps can execute Go code simultaneously, with OS threads scheduled beneath them. Then the node fills up, contention starts, and the request becomes what it always was: the pod's **fair share**. To make the arithmetic concrete, assume this pod's relative weight works out to about 2 CPUs' worth of service in this particular contention group. That is an illustrative share, not a Kubernetes guarantee:

---

**WHAT IT SHOWS:** an illustrative fair-share calculation when 64 runnable CPU tasks compete for a group receiving 2 CPU-equivalents

```text
assumed group share = 2 CPU-equivalents = 200ms CPU-time per 100ms window
runnable tasks      = 64, all wanting CPU
average service     = 200ms / 64 ≈ 3.125ms CPU-time per task per window

T1   ▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░   ~3ms CPU service on average
T2   ░░░▓░░░░░░░░░░░░░░░░░░░░░░░░░
T3   ░░░░░▓░░░░░░░░░░░░░░░░░░░░░░░
...                                   × 64 runnable tasks
nr_throttled: 0   <-- important! This is NOT the sec-2 freeze.
There is no CFS quota here, so `nr_throttled` need not increase. The contention is from relative CPU weights and runnable demand: tasks receive less CPU service and wait longer. This is not a claim that each task runs for exactly 3ms or that every context switch evicts its cache.
```

Same total CPU as 2 clean threads, radically worse latency — and it's invisible to throttle metrics because no limit exists. The counter that *does* see it is PSI (§8.3): the pod's tasks spend ~97% of their time waiting, and PSI is literally the measurement of time-spent-waiting. This scenario is also why "just remove limits everywhere" without step 2 of the routine (§4.7) trades one failure mode for a quieter one.

---

### Warn — with no limit, every runtime sees NODE cores

Scenario two is the default, not the exception, because when there is no limit there is nothing in the cgroup for a runtime to read except the request — **and a CPU request is not a CPU quota.** A runtime cannot infer a hard CPU ceiling from the request unless the platform explicitly passes that value to it. Go 1.25 and later can use a Linux cgroup CPU quota when selecting the default GOMAXPROCS, but when there is no quota they do not derive GOMAXPROCS from the Kubernetes request. Other runtimes have their own container-awareness and version-specific behaviour; do not assume they all detect the node's CPU count in the same way. The JVM's container-awareness also changed across JDK releases; check the exact JDK version and container support rather than relying on a historical rule. If you've seen a Go pod whose GOMAXPROCS matched its request with no limit set, open the manifest — there's a Downward API line doing it explicitly. Which is exactly right, and it's the very next section.

---

## 4. Runtime by runtime: tuning the second ceiling

This section is the practical core: how each runtime sets its parallelism, what that number secretly controls beyond your workers, the two fractional tricks, and the routine that makes it all stick. Plain language throughout — but real detail, because the differences between runtimes are exactly where pods go wrong.

---

### 4.1 - The behaviour you actually want: parallelism follows the request

Think about what the sane default *should* be for a normal service with no limit: the runtime parallelism should be chosen with the **request** as an input. The request is the honest statement of what the pod needs. It is a relative scheduling weight under contention, not a guaranteed share. Choosing parallelism from it means the pod runs more predictably under contention and can still lean a little into idle capacity. No runtime does this by itself — but one block of YAML makes it true, permanently, on every version of everything:

---

**WHO READS IT:** the kubelet fills the env var at pod start; the runtime reads the env var · **WHEN:** pod creation · **WHERE:** the deployment manifest. Works for any runtime's env var — swap the name

```text
env:
  - name: GOMAXPROCS               # Go. For others, same pattern:
    valueFrom:                     #   JVM   -> feed -XX:ActiveProcessorCount
      resourceFieldRef:            #   Python-> name it WEB_WORKERS
        resource: requests.cpu     #   Rust  -> TOKIO_WORKER_THREADS
        divisor: "1"               #   .NET  -> DOTNET_PROCESSOR_COUNT
        # divisor "1" = whole cores, ROUNDED UP: 500m -> 1, 2500m -> 3
```



Now the request is the single source of truth for this chosen runtime setting. Raise the request in a capacity review, and the configured parallelism follows in the same deploy — no second place to forget. Want one core of burst headroom on idle nodes instead? Set the env var to a plain number, request + 1. Either way: **the number lives in the manifest, next to the resources block it must agree with**, where a reviewer sees both in one diff.

---

### So what number do I actually set?

**OK — the default that's right ~90% of the time**

**N = the CPU request, rounded up.** Add +1 only if you deliberately want burst on idle nodes (§3.1). That's the whole decision for most services. The table below is the per-runtime spelling of the same rule, plus the two honest exceptions.

![Diagram accompanying So what number do I actually set?](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-006.webp)

The shape of the exceptions is worth understanding: the rule "threads ≤ budget" is really about threads that *burn CPU*. Threads that mostly *wait* (IO workers, the libuv pool) barely spend budget, so you can run more of them. If in doubt, start at ceil(request), watch latency and PSI, and raise deliberately.

---

### 4.2 - The fractional game: what a ".1" or ".2" buys you

When a limit exists and a runtime detects it, the detected value is usually a fraction — 2200m is 2.2 — but thread counts are whole numbers. So every detector must round, and the two rounding directions turn the fraction above the integer into **two different tools**:

---

### Trick 1 — round-UP detectors: the fraction buys an extra thread

Detectors that round up: Go 1.25's built-in logic, the JVM, .NET. For Go 1.25, a 1.1-CPU quota produces **2 Ps** because the fractional quota is rounded up. Note that Go 1.25 also has a minimum default of 2 when at least 2 logical CPUs are available to the process, so a 1-CPU quota does not necessarily mean GOMAXPROCS=1. You bought a whole extra thread for 100m of budget.

Why you'd want it: a single-threaded process is fragile in ways that have nothing to do with throughput. One slow task blocks everything queued behind it. GC and request handling can't overlap. If the one thread parks in a syscall, the whole process is momentarily dead — nothing else can be picked up. Two threads means two things can genuinely happen at once. The honest cost: if *both* threads go fully busy, that's 2 cores of burn on a 1.1-core budget — running 55% of the time, frozen up to ~45ms per window (§2's math). So this trick suits bursty work — "mostly one core's worth, but never single-threaded" — and is wrong for sustained-hot work. Telling detail: Go 1.25's default GOMAXPROCS has a minimum of 2 when at least two logical CPUs are available to the process, even when a fractional or one-CPU cgroup quota would otherwise round lower. This is a runtime default, not a guarantee that two CPUs' worth of quota exists. An explicitly set GOMAXPROCS can override the default.

---

**WHAT IT SHOWS:** limits.cpu: 1100m under a round-up detector → 2 threads on a 110ms budget

```text
Typical case (bursty -- one thread busy, one helping occasionally):
T1 ████████████████████████████  100ms
T2 ██·····██·······██··········   ~8ms
   spend ~108ms <= 110ms budget  ->  no freeze, and you were
                                     never single-threaded

Worst case (both threads fully hot):
      0ms                55ms                 100ms
T1    ███████████████████|
T2    ███████████████████|  [---- FROZEN 45ms ----]
      spend 2ms per 1ms -> 110ms budget gone at t=55ms
That worst case is the price. Fine for bursty work, wrong for
work that is hot all the time.
```



### Trick 2 — round-DOWN detectors: the fraction buys headroom

Detectors that round down: the popular automaxprocs Go library. Here limits.cpu: 2200m gives floor(2.2) = **2 threads, with 0.2 cores of budget spare**. The two busy workers can only ever burn 2.0. The spare 0.2 absorbs the background nibble — GC assist, the network poller, timer goroutines, exec probes — the small stuff that would otherwise drain an exactly-2.0 budget and freeze your workers mid-request. Result: the §2 freeze becomes structurally impossible. This is the anti-freeze trick.

---

**WHAT IT SHOWS:** limits.cpu: 2200m under a round-down detector → 2 threads on a 220ms budget

```text
T1 ████████████████████████████  100ms   (worker, fully hot)
T2 ████████████████████████████  100ms   (worker, fully hot)
BG ▒▒·····▒·····▒▒··············  ~10ms   (GC assist, poller, probes)

   spend ~210ms  <=  220ms budget  ->  never freezes,
                                       ~10ms of margin left over
Without the fraction (limit exactly 2), the BG nibble alone would
tip the pod over the budget and freeze the two workers mid-request.
```



---

### The same pod spec, three outcomes

Watch what one manifest does under three toolchains — this is the trap in slow motion:

**WHAT IT SHOWS:** one pod spec, limits.cpu: 2200m, three Go configurations · **WHY IT'S NASTY:** the failure appears after a routine toolchain bump, with zero YAML changes

```text
# Config 1: Go 1.24 + automaxprocs, no env var   [trick 2, working]
#   GOMAXPROCS = floor(2.2) = 2
#   max burn 2.0 + background nibble <= 2.2 budget  ->  never freezes.

# Config 2: same code, image rebuilt on Go 1.25   [the silent flip]
#   GOMAXPROCS = ceil(2.2) = 3
#   3 hot threads on a 2.2 budget -> running 73% of the time,
#   frozen up to ~27ms per window -> p99 regression, no YAML change,
#   no code change. Just a compiler bump.

# Config 3: env GOMAXPROCS=2, same limit          [version-proof]
#   Identical behaviour on every toolchain, and the intent is readable
#   in the manifest instead of hidden in a rounding direction.
```



---

**Warn — the moral**

The fraction is a real tool, but only when *you* apply it: pick the runtime parallelism N first, then set the limit to N plus a deliberate margin (§5.3). Relying on a detector's rounding to produce the trick means your latency profile is decided by whichever direction your toolchain rounds this quarter.

---

### 4.3 - Go

![Diagram accompanying 4.3 - Go](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-007.webp)

**Terminology matters:** `GOMAXPROCS` is the maximum number of Go Ps that may execute Go code simultaneously. It is not a count of OS threads. The Go runtime may create more OS threads for scheduling, syscalls and other runtime work.

One consequence worth spelling out: **GOMAXPROCS doesn't just size your workers — it sizes the garbage collector.** The GC's background workers target about a quarter of GOMAXPROCS, and GC "assist" work scales with allocation pressure per thread. An oversized GOMAXPROCS therefore inflates the GC's own claim on your CPU budget — and it does so hardest when you're allocating heavily, which is exactly when you can least afford surprise freezes. A wrong thread count is wrong twice.

Make every Go service print its decision at startup — this one log line ends every "what did it detect?" debate:

---

**WHO CALLS IT:** main(), first thing · **WHEN:** once per process start · **WHERE:** inside the container, reading its own cgroup files

```text
func logWhatTheRuntimeDetected() {
	// 1. The number that matters. GOMAXPROCS(0) = "read, don't change".
	fmt.Printf("GOMAXPROCS: %d\n", runtime.GOMAXPROCS(0))

	// 2. What the machine has. If these two are EQUAL inside a small pod
	//    on a big node, detection did NOT happen -- you're on node cores.
	//    That is the bug this line exists to catch.
	fmt.Printf("NumCPU (node cores): %d\n", runtime.NumCPU())

	// 3. The kernel's side of the story.
	quotaFileContent, err := os.ReadFile("/sys/fs/cgroup/cpu.max")
	if err != nil {
		fmt.Printf("could not read cpu.max: %v\n", err)
		return
	}
	// "220000 100000" -> 2.2 cores of budget.
	// "max 100000"    -> no limit; only ceiling 2 applies to this pod.
	fmt.Printf("cpu.max: %s", quotaFileContent)
}
```



---

```go
func logWhatTheRuntimeDetected() {
    // 1. The number that matters. GOMAXPROCS(0) = "read, don't change".
    fmt.Printf("GOMAXPROCS: %d\\n", runtime.GOMAXPROCS(0))

    // 2. Logical CPUs available to this process at startup. This is affected
    //    by the process's CPU affinity mask; it is NOT a reliable count of
    //    physical cores or all CPUs in the Kubernetes node.
    fmt.Printf("NumCPU (logical CPUs available): %d\\n", runtime.NumCPU())

    // 3. The kernel's side of the story.
    quotaFileContent, err := os.ReadFile("/sys/fs/cgroup/cpu.max")
    if err != nil {
        fmt.Printf("could not read cpu.max: %v\\n", err)
        return
    }
    // "220000 100000" -> 2.2 cores of budget.
    // "max 100000"    -> no limit; only ceiling 2 applies to this pod.
    fmt.Printf("cpu.max: %s", quotaFileContent)
}
```

### 4.4 - JVM

The JVM deserves extra care because its processor count is the most *load-bearing* number of any runtime. availableProcessors() is read by everything:

![Diagram accompanying 4.4 - JVM](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-008.webp)

**WHO READS IT:** the JVM at start, via env — no image rebuild needed · **WHEN:** process start; the JVM reads it once and never re-checks · **WHERE:** pod spec env

```yaml
env:
  - name: JAVA_TOOL_OPTIONS
    value: "-XX:ActiveProcessorCount=2"
# That one flag fixes GC threads, JIT threads, and commonPool in one move,
# identically on every JDK version. If a stubborn library still misbehaves,
# the belt-and-braces additions:
#   -XX:ParallelGCThreads=2 -XX:CICompilerCount=2
#   -Djava.util.concurrent.ForkJoinPool.common.parallelism=2
# And log Runtime.getRuntime().availableProcessors() at startup,
# same reason as the Go logger.
```



### 

---


### 4.5 - Python

Python looks safe ("the GIL means no parallelism anyway, right?") and is dangerous in both directions because parallelism hides in two separate layers:

![Diagram accompanying 4.5 - Python](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-009.webp)

The classic meltdown is the two layers multiplied: the standard gunicorn formula workers = cpu\_count() \* 2 + 1 reads *node* cores — 129 workers on a 64-core node, in a pod that requested 2. Add unpinned BLAS and each of those workers starts up to 64 math threads: **thousands of threads sharing 2 cores' worth of weight.** Both layers must be pinned, separately.

The three lookups devs mix up, each answering a different question — plus the two Python won't give you, built by hand:

---

**WHO CALLS IT:** service startup (log it), or a kubectl exec debug session · **WHEN:** startup / while diagnosing · **WHERE:** inside the container

```text
import os
from pathlib import Path

def read_cpu_budget_in_cores():
    """Answers: 'how much CPU TIME may I burn per second?' -- the budget.
    Returns cores as a float, or None when there is no limit."""
    parts = Path("/sys/fs/cgroup/cpu.max").read_text().split()
    if parts[0] == "max":
        return None                  # no limit: only ceiling 2 applies
    quota_microseconds = int(parts[0])
    period_microseconds = int(parts[1])
    return quota_microseconds / period_microseconds   # 220000/100000 -> 2.2

def read_throttle_count():
    """Answers: 'am I being frozen RIGHT NOW?' -- sec 2's freeze counter.
    Call twice a few seconds apart: if the number grew between calls,
    you are living the sec 2 timeline at this very moment."""
    for line in Path("/sys/fs/cgroup/cpu.stat").read_text().splitlines():
        if line.startswith("nr_throttled"):
            return int(line.split()[1])

def log_what_python_can_see():
    # Answers: "how many cores does the NODE have?"
    # Never the right number to size anything from, inside a pod.
    print("os.cpu_count():", os.cpu_count())

    # Answers: "which cores am I ALLOWED TO TOUCH?" (pinning, sec 5.2)
    # Still says nothing about the budget.
    print("affinity cores:", len(os.sched_getaffinity(0)))

    # Answers: the budget question -- the one this doc is about.
    print("cgroup budget :", read_cpu_budget_in_cores())
```



```python
import os
from pathlib import Path

def read_cpu_budget_in_cores():
    """Answers: 'how much CPU TIME may I burn per second?' -- the budget.
    Returns cores as a float, or None when there is no limit."""
    parts = Path("/sys/fs/cgroup/cpu.max").read_text().split()
    if parts[0] == "max":
        return None                  # no limit: only ceiling 2 applies
    quota_microseconds = int(parts[0])
    period_microseconds = int(parts[1])
    return quota_microseconds / period_microseconds   # 220000/100000 -> 2.2

def read_throttle_count():
    """Answers: 'am I being frozen RIGHT NOW?' -- sec 2's freeze counter.
    Call twice a few seconds apart: if the number grew between calls,
    you are living the sec 2 timeline at this very moment."""
    for line in Path("/sys/fs/cgroup/cpu.stat").read_text().splitlines():
        if line.startswith("nr_throttled"):
            return int(line.split()[1])

def log_what_python_can_see():
    print("os.cpu_count():", os.cpu_count())
    print("affinity cores:", len(os.sched_getaffinity(0)))
    print("cgroup budget :", read_cpu_budget_in_cores())
```

Sizing the web tier — the worker count comes from an env var the manifest controls, never a formula over cpu\_count():

**WHO READS IT:** the gunicorn master at startup · **WHEN:** process start · **WHERE:** gunicorn.conf.py; the env value comes from the pod spec, plain or via §4.1

```text
# gunicorn.conf.py
import os
# The pod spec decides. The fallback is a small FIXED number --
# never cpu_count(), which silently means "node cores".
workers = int(os.environ.get("WEB_WORKERS", "2"))
```



```python
# gunicorn.conf.py
import os
# The pod spec decides. The fallback is a small FIXED number --
# never `os.cpu_count()`, which usually reports system logical CPUs rather than this container's CPU request.
workers = int(os.environ.get("WEB_WORKERS", "2"))
```

And layer 2, pinned in every multi-process web tier — raise these only in dedicated numeric workers, on purpose:

```yaml
env:
  - name: OMP_NUM_THREADS
    value: "1"
  - name: OPENBLAS_NUM_THREADS
    value: "1"
  - name: MKL_NUM_THREADS
    value: "1"
```



---


### 4.6 - Rust, Node.js, .NET

### Rust / tokio

![Diagram accompanying Rust / tokio](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-013.webp)

---

### Node.js

![Diagram accompanying Node.js](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-014.webp)

### .NET

![Diagram accompanying .NET](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-015.webp)

---

### 4.7 - Best practices — the routine

![Diagram accompanying 4.7 - Best practices — the routine](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-016.webp)

**WHO RUNS IT:** you, after the first deploy of a new or changed service · **WHEN:** once, then trust the startup log · **WHERE:** your terminal

```bash
# The three numbers must tell one story: what you ASKED, what the
# KERNEL enforces, what the RUNTIME decided.

$ kubectl exec my-pod -- env | grep -iE 'GOMAXPROCS|WORKERS|THREADS|PROCESSOR'
GOMAXPROCS=2                            # 1. asked

$ kubectl exec my-pod -- cat /sys/fs/cgroup/cpu.max
max 100000                              # 2. kernel: no limit, as intended

$ kubectl logs my-pod | head -3
GOMAXPROCS: 2                           # 3. runtime: matches. Done.
NumCPU (logical CPUs available): 64

# If the log says 64 instead of 2: the env var never reached the process.
# Wrong container name, manifest typo, or an entrypoint script scrubbing
# the environment. Fix that before touching anything else.
```



---


### Warn — the four habits that undo all of this

- Sizing anything from cpu\_count() and friends.
- Relying on rounding direction (§4.2's trap — a toolchain bump flips it silently).
- Setting a CPU quota too close to sustained parallel CPU demand — that can trigger §2's throttling.
- Forgetting the sidecar: it shares the pod's fate (§6.1), and if it runs a runtime, it needs its own env var and honest requests.

---

## 5. Three setups that work

There are only three internally-consistent ways to configure CPU for a pod. Each one keeps the two ceilings in agreement. The trouble always comes from mixing them — a limit from one setup with autodetection from another.

![Diagram accompanying 5. Three setups that work](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-017.webp)

Pick one lane per workload and stay in it.

### 5.1 - Setup A — no CPU limit, runtime parallelism follows workload sizing (the default)

Right for most services: workers, APIs, queue consumers. The argument in three lines: the request influences relative CPU weight under contention (§1.2); the limit's only extra contribution is §2's freeze; so drop the limit and let idle capacity be used — *provided* you set ceiling 2 yourself, because with no limit the runtime may size itself from the logical CPUs visible through the host and the process's affinity mask (§3).

**WHO WRITES IT:** you, in the deployment manifest · **WHEN:** deploy time · **WHERE:** read by the kubelet (resources) and the process (env)

```text
resources:
  requests:
    cpu: "2"              # honest: steady-state need. This is the contention
                          # guarantee AND the scheduler's packing input.
    memory: 4Gi
  limits:
    memory: 4Gi           # memory limit always (sec 1.2). CPU limit: absent.
env:
  - name: GOMAXPROCS      # ceiling 2, explicit. Or use the Downward API
    value: "3"            # block from sec 4.1. Here: request + 1 burst.
```



```yaml
resources:
  requests:
    cpu: "2"              # scheduler placement input and relative CPU weight;
                          # not a hard guarantee of 2 CPUs at runtime.
    memory: 4Gi
  limits:
    memory: 4Gi           # memory limit always (sec 1.2). CPU limit: absent.
env:
  - name: GOMAXPROCS      # ceiling 2, explicit. Or use the Downward API
    value: "3"            # request + 1 burst.
```

Choosing the number: runtime parallelism near the request is a predictable starting point — behaviour under contention equals behaviour on an idle node, so load tests never lie. parallelism = request + 1 or 2 buys additional burst concurrency on quiet nodes, at the price of slightly diluted per-thread share when the node is busy. Beyond that, benchmark carefully; additional parallelism can increase contention and scheduling overhead. Pick predictability for latency-sensitive tiers, modest burst for batch-ish ones.

---

### Warn — the two honest objections to Setup A

- **Quiet-cluster load tests lie.** A no-limit pod on an idle staging node may be quietly enjoying extra cores; production contention snaps it back to its request, and you discover true capacity during an incident. Mitigation: capacity-test with threads = request and no burst, or on a deliberately busy node.
- **Policy may not let you.** Namespace LimitRanges/ResourceQuotas often mandate limits (a quota covering limits.cpu makes the field compulsory). If you can't win that argument, use Setup C properly.

---

### 5.2 - Setup B — pinned whole cores for the latency-critical tier

```yaml
resources:
  requests: { cpu: "4", memory: 16Gi }   # INTEGER cpu, and equal to limits --
  limits:   { cpu: "4", memory: 16Gi }   # both conditions required for pinning
env:
  - name: GOMAXPROCS
    value: "4"        # exactly the pinned cores. Cleanest config k8s can express.
```



For workloads where the enemy isn't the freeze but *sharing*: cache-sensitive inner loops, model serving. With the kubelet running `--cpu-manager-policy=static`, a pod that is **Guaranteed** (requests == limits for CPU and memory, for every container) and requests a **whole number** of CPUs can receive exclusive CPUs through the cpuset controller. Those CPUs are removed from the shared pool for other Pods. **This is not isolation from host services**: the kubelet and container runtime may still run on those CPUs unless the node's system CPUs are separately reserved.


The price: pinned cores sit idle when the pod is idle and nobody can borrow them, plus you need node-level buy-in (kubelet flag, usually a dedicated node pool). Reserve it for the tier that measurably needs it.

---

### Info - where the full setup lives

The clean, step-by-step node setup for this — kubelet flags, dedicated node pools, NUMA/topology alignment, and how to verify a pod really got exclusive cores — was covered in detail in the earlier CPU resource-management reference shared with the team. This section only covers *when* to choose pinning and what it costs; go there for the *how*.

---

### 5.3 - Setup C — limits are mandated: do the fraction on purpose

```yaml
# Version-proof: identical on every toolchain, intent visible in the manifest.
resources:
  limits:
    cpu: 2200m          # = N + 200m margin
env:
  - name: GOMAXPROCS
    value: "2"          # = N, chosen first
```



---

### The rule

**Pick the runtime parallelism first. Derive the limit from it. Never the reverse.** Choose N. Set the runtime parallelism to N (env var, §4). Set limits.cpu = N + 200m..500m. That margin isn't for your workers - they can only burn N - it's for the background nibble (GC assist, runtime threads, exec probes) that would otherwise drain an exactly-N budget and freeze the workers. This is §4.2's trick 2, done deliberately instead of via rounding luck.


**How big should the margin be?** Start at 200m. It isn't derived from a formula — it's an allowance for the background nibble (§4.2's diagram), and workloads differ: allocation-heavy Go services have more GC assist, pods with exec probes carry that extra cost. The acceptance test is simple and objective: **the throttle ratio (§8.3) should sit at zero for that pod for a week of normal traffic**. If it doesn't, either raise the margin toward 500m or drop one thread — both restore the invariant. And after any change, re-run §4.7's three-number check.

**Two extra levers when you live in limits-land:**

- **Shrink the window.** The 100ms window is a kubelet default, not physics. With cpuCFSQuotaPeriod: 10ms (behind the CustomCPUCFSQuotaPeriod feature gate — a node-level change, check your distro's stance), the budget refills ten times as often in slices a tenth the size. Total budget is unchanged, but any freeze that does happen lasts at most ~9ms instead of ~90ms. Pure p99 medicine for pods that must keep limits; the cost is a little extra scheduler bookkeeping.
- **Know that budget-banking exists.** The kernel (5.14+) has cpu.max.burst: a pod can save unspent budget from quiet windows and spend it in a spike. Kubernetes has no API field for it today, so using it means node-level tooling you'd build yourself — mentioned so you know the option exists, not as a recommendation.

---

## 6. When memory runs out: QoS classes and eviction

CPU shortage makes pods wait. Memory shortage makes pods *die* — the kernel can't take allocated RAM back, so something has to be killed to free it. Kubernetes has **two separate killers**. In one line each:

**Path 1 — kubelet eviction:** the *node* is running out of memory. The kubelet (a normal program, checking about every 10 seconds) picks the pod that most "deserves" it and removes it from the node; a replacement starts somewhere else. It's an administrative decision, made in userspace, by a ranking we'll walk through in §6.2.

**Path 2 — kernel OOM kill:** a hard stop. Either a container blows past *its own* memory limit, or the whole node runs out faster than the kubelet's 10-second heartbeat could react. The kernel shoots a process instantly — SIGKILL, no grace, no rescheduling; the container just restarts in place. It's a reflex, not a decision.

![Diagram accompanying 6. When memory runs out: QoS classes and eviction](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-018.webp)

---

### 6.1 - The three QoS classes — and BestEffort's secret 2 millicpu

- **Guaranteed:** every container has requests == limits for both CPU and memory.
- **Burstable:** at least one request or limit somewhere, but not Guaranteed.
- **BestEffort:** no requests, no limits, anywhere in the pod.

---

### Info — BestEffort is not zero CPU: the 2-millicpu floor

The kernel won't accept a CPU share of zero, so the kubelet writes the minimum legal value into a BestEffort pod: cpu.shares = 2 (v1) / cpu.weight = 1 (v2) — run §1.1's conversion backwards and that's the minimum legal CPU weight. This is not a real 2m CPU request or a guaranteed 2m share. In practice: on an idle node a BestEffort pod bursts happily (weight only matters under contention). On a busy node it receives the minimum legal weight — last and least, but not a literal 2m CPU reservation. This is why BestEffort feels fine in staging and collapses in production: the class didn't change, the contention did.

---

### Warn — Setup A makes your pod Burstable, always

No CPU limit means CPU requests ≠ limits, so the pod cannot be Guaranteed — even with memory request == limit. You give up static pinning eligibility (§5.2) and the -997 OOM protection (§6.4). Fair price for worker tiers; not for the pinned serving tier — that's why §5.2 is its own setup. And one sloppy sidecar without proper requests/limits drags the whole pod down a class.

![Diagram accompanying 6.2 - Path 1: how the kubelet picks who to evict](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-019.webp)

---

### 6.2 - Path 1: how the kubelet picks who to evict

The whole algorithm. Notice what's missing: there is no box that reads the QoS class.

QoS only enters through a side effect: a BestEffort pod's request is 0, so *everything* it uses is overage — it's always in the candidate group. A Guaranteed pod's usage can never exceed its request, because its limit (equal to the request) OOM-kills it first via Path 2 — so it's never in the group at all. The correlation with class is real; the mechanism is the numbers. And the rule to remember: **when the candidates share a priority, the whole decision collapses to step 3 — the pod with the absolute maximum bytes above its request dies first.**

![Diagram accompanying 6.3 - Worked example: four pods, same priority, node runs low](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-020.webp)

---

### 6.3 - Worked example: four pods, same priority, node runs low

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

```text
# The adjuster's scale runs from -1000 to +1000:
#   -1000  = "never kill this, ever" (reserved for true untouchables)
#   +1000  = "kill this first"

Guaranteed:   oom_score_adj = -997
BestEffort:   oom_score_adj = 1000
Burstable:    oom_score_adj =
    min( max(2, 1000 - round(1000 * memRequestBytes / nodeCapacityBytes)), 999 )

    # Plain reading of the Burstable formula: the bigger your memory
    # request relative to the node, the lower your score -- honest
    # requests protect you here too.
    #   e.g. request 8Gi on a 64Gi node -> 1000 - 125 = 875
    # Clamped to 2..999: always above Guaranteed, below BestEffort.

# Why -997 and not -1000? The pecking order near the bottom:
#   -1000  the truly unkillable (would rather panic than kill these)
#    -999  the kubelet and container runtime protect THEMSELVES here
#    -997  Guaranteed pods and system-node-critical pods
# Guaranteed pods must outlive every ordinary workload -- but NOT the
# node's own brainstem. If memory truly runs out and only Guaranteed
# pods are left, the kernel must be able to kill ONE of them. If they
# sat at -1000, the next candidate would be the kubelet itself -- and
# killing the kubelet takes every pod on the node down with it.
# -997 = "last workload standing, but not immortal."
```




The far more common kernel path is the local one: a container hits *its own* memory limit. Plain OOMKilled, exit 137, restart in place — no eviction, no rescheduling. One detail for our Python tiers: modern kubelets on cgroup v2 set memory.oom.group=1, so the kill takes the whole container at once. Before that, the kernel would snipe a single process — kill one gunicorn worker and leave the master reporting healthy with a hole in its pool.

---

### Info — reading the postmortem from the reason field

Evicted → Path 1: the *node* was under pressure and this pod ranked worst on §6.2's sort. Fix is about requests and packing. OOMKilled, exit 137 → Path 2: the container hit *its own* limit. Fix is about sizing or a leak. Different reports; the status field tells you which to write.

![Diagram accompanying Info — reading the postmortem from the reason field](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-021.webp)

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

```yaml
resources:
  requests:
    cpu: 200m             # honest steady-state + a little storm margin
    memory: 256Mi
  limits:
    cpu: 200m             # == request  ->  Guaranteed
    memory: 256Mi         # == request  ->  never enters the eviction sort's
                          #                 first group (sec 6.3, pod D)
priorityClassName: node-observability-critical   # your own high PriorityClass.
                                                  # Reserve system-node-critical for actual system pods.
```




What this buys, one line each: -997 OOM score, so the collector survives the spike and records it. No eviction, ever. And a hard CPU ceiling, so the agent can never hurt the workloads it watches.

---

### Info — yes, the opposite of the app-pod advice, on purpose

For app pods we argued *against* CPU limits (§5.1): a frozen request handler is user-visible pain. For a daemon the trade flips. In a log storm, which do you prefer: fluent-bit throttled for a while, buffering and retrying — or fluent-bit eating two cores that belonged to your workers? Collectors are *built* for backpressure. The honest statement: **a CPU limit on a daemon protects the workloads from the agent, at the price of possibly delayed telemetry during storms.** Decide the storm policy (delay vs. drop) inside the collector's buffer config — not by giving it unlimited CPU.

---

### 7.3 - Which signals still mean anything for daemons

State the rule cleanly first: **Only cgroups subject to an effective CPU bandwidth quota can be throttled by the CFS bandwidth controller.** A Kubernetes container with no CPU limit normally has no container-level quota, so its own `nr_throttled` counter will not report quota throttling. But inspect the cgroup hierarchy too: an ancestor cgroup can impose a quota. A zero counter means no throttling was recorded at that cgroup; it does not prove that the workload was never CPU-starved.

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

![Diagram accompanying 8.1 - The noise hall of shame](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-022.webp)

---

### 8.2 - The high-fidelity set

For each alert: **what to measure** (the exact metric), **when to fire** (threshold and how long it must hold), and **the action**. Split by urgency: **pages** fire on damage happening now; **tickets** fire on things that will hurt soon.

![Diagram accompanying Pages — damage is happening now](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-023.webp)

![Diagram accompanying Tickets — will hurt soon](/images/articles/cpu-requests-limits-and-runtime-parallelism/image-024.webp)

---

### Pages — damage is happening now

---

### Tickets — will hurt soon

---

### 8.3 - The two CPU lookups behind those alerts

---

**Lookup 1 — the throttle ratio.** What fraction of 100ms windows did the pod spend frozen (§2)? Only meaningful where a limit exists:


**WHO EXPORTS IT:** cAdvisor (inside the kubelet), scraped by the SigNoz k8s-infra collector · **WHEN:** continuously · **WHERE:** sourced from each container's cpu.stat (§1.1)

```promql
# Fraction of enforcement windows in which the pod was frozen:
sum(rate(container_cpu_cfs_throttled_periods_total{namespace="claw"}[5m])) by (pod)
  /
sum(rate(container_cpu_cfs_periods_total{namespace="claw"}[5m])) by (pod)
```



When it fires, **pair it with utilisation before touching anything** — same symptom, opposite fixes. Throttling while using only 40% of the limit = the burst outruns the budget in short spikes → a thread-count or margin problem, fix ceiling 2 (§4). Throttling while pinned at 100% of the limit = the pod genuinely needs more than it's allowed → raise the limit or add replicas. The utilisation number is the disambiguator, not the alert.

---

**Lookup 2 — PSI, for the pods where the throttle ratio is blind.** PSI stands for **Pressure Stall Information**, a standard Linux feature (kernel 4.20+). The kernel continuously answers one question, per pod and for the whole node: **"out of the recent past, what percentage of the time did tasks here want a resource and have to wait for it?"** There's a PSI file for CPU, one for memory, one for IO. The CPU one is our concern:

**WHO RUNS IT:** you directly, or your collector if your kubelet/cAdvisor version exports PSI (support is recent — verify what the SigNoz pipeline picks up; the file itself is always readable) · **WHEN:** a no-limit pod feels slow but shows zero throttling · **WHERE:** the pod's cgroup

```bash
$ kubectl exec my-pod -- cat /sys/fs/cgroup/cpu.pressure
some avg10=12.40 avg60=8.11 avg300=3.02 total=812331445
full avg10=0.00 ...

# How to read it:
# "some avg10=12.40" -> over the last 10 seconds, at least one task
#                      in this pod was stalled -- runnable, wanting
#                      CPU, not getting any -- for 12.4% of the time.
# "full"             -> the % of time when ALL tasks were stalled
#                      at once (rarer, worse).
# avg10 / avg60 / avg300 are the same measure over 10s, 1m, 5m.
#
# Feel: low single digits = fine. Double digits sustained = the pod
# is visibly losing the contention fight.
```




Why it's the right substitute: the throttle counter answers "was I frozen *by my own budget*?" — a question that has no meaning without a budget. PSI answers "did my tasks wait, *for any reason*?" — budget freezes, losing the fair-share fight of §3.2, a saturated node, all of it. Waiting is the thing that actually hurts latency, and PSI measures waiting directly.

---

### 8.4 - The HPA puzzle: autoscaling is built on requests

One more place the request quietly runs everything: the Horizontal Pod Autoscaler. With an `autoscaling/v2` HPA, when you set `metrics[].resource.target.averageUtilization: 80`, the HPA computes, per pod: **actual usage ÷ the pod's CPU *request*** — not the limit, not the node. Request 2, target 80% → the HPA tries to keep each pod around 1.6 cores, adding replicas above that, removing below.

Now combine that with this doc's own advice and two puzzles appear:

- **Puzzle 1 — Setup A pods scale out for free lunches.** A no-limit pod on a quiet node bursts to 3 cores because the cores were *there* (§5.1). The HPA sees 3.0 ÷ 2 = 150% and adds replicas — even though no user was waiting and the burst cost nothing. The burst was free; the extra replicas aren't. Worse, the new replicas take the burst away (same work ÷ more pods), usage falls, the HPA scales back in, and you get a slow flapping cycle driven entirely by idle-capacity generosity.
- **Puzzle 2 — BestEffort pods can't be CPU-autoscaled at all.** Usage ÷ request with a request of zero is undefined. The HPA cannot calculate CPU utilization for that pod from a zero request; it reports a missing or invalid resource metric rather than producing a meaningful utilization target. CPU-utilization scaling is therefore not a usable signal for a BestEffort pod. Yet another way BestEffort is a dead end for anything real (§6.1, §7.1).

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

1. **CPU is shareable, memory is not.** Skipping the CPU limit is a strategy (§5.1); skipping the memory limit is an outage. Keep requests honest: CPU requests inform scheduler placement and relative CPU weight; memory requests inform eviction ranking. Neither should be mistaken for a hard CPU-time reservation.
2. **Two ceilings, and the lower one wins.** Removing the limit lifts only the kernel's ceiling. Set the runtime's ceiling explicitly — one env var per runtime, N = ceil(request) as the default (§4.1) — or the idle capacity you unlocked stays untouched (§3.1).
3. **Never trust rounding.** The fraction above an integer is a real tool — an extra thread under round-up detectors, a safety margin under round-down ones (§4.2) — but only when *you* apply it. Explicit beats detected, on every version.
4. **If a limit exists, threads come first:** pick N, pin the runtime to N, set limit = N + 200–500m, and validate with a week of zero throttle ratio (§5.3). Do not set a quota below the workload's sustained CPU demand.
5. **Daemons are the exception:** small, Guaranteed, high priority, limit on purpose (§7). Never BestEffort.
6. **No action, no alert.** Page on damage (burn rate, OOMKill loops, telemetry loss, eviction bursts), ticket on trends (throttle ratio, PSI, memory slope, Pending, CrashLoop), dashboard the rest (§8). "CPU above request" is a description of the system working.
7. **Autoscale on the user signal, not the burst.** HPA divides usage by the *request*, so no-limit pods scale out on free bursts and BestEffort pods can't scale at all. Prefer latency or queue depth — for consumers, the backlog itself (§8.4).
