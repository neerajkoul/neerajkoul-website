---
title: It's probably not a leak.
description: A field guide to Python memory — from the four layers that hold your
  process's bytes, to why the GC almost never runs, to why your C extensions are the
  reason the runtime can't help, to the one production lever that…
pubDate: '2026-05-23'
category: The Physics of Computing
readingTime: 25 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/its-probably-not-a-leak.svg
sourceUrl: null
sourceImages:
- https://media.licdn.com/dms/image/v2/D5612AQExV_fAkjVSbQ/article-inline_image-shrink_1500_2232/B56Z5U7hn7HsAQ-/0/1779541359380?e=1797465600&v=beta&t=EZPW2I5TvFscs7-Ab7XwWAF1SU3LqmOc3n_XH7v7B8Y
- https://media.licdn.com/dms/image/v2/D5612AQHQB5WebjD1bQ/article-inline_image-shrink_1500_2232/B56Z5U77aTJwAQ-/0/1779541465337?e=1797465600&v=beta&t=4ewMnSwD8ph9bKQOWeu0JsnwLLI1FpEDSibSu7pZd7Y
- https://media.licdn.com/dms/image/v2/D5612AQHej8Whzk1Lig/article-inline_image-shrink_1500_2232/B56Z5U8xpkJIAQ-/0/1779541686467?e=1797465600&v=beta&t=MC1hxIkEOUktQGcgqhHAqY7cVa13lVmXCRca7KX6UEo
- https://media.licdn.com/dms/image/v2/D5612AQFL0k1ncuRe_Q/article-inline_image-shrink_1500_2232/B56Z5U8.NNIQAQ-/0/1779541737042?e=1797465600&v=beta&t=ke18BxB1KJ7-nQPLHJqY__t5qEAJLZwIs5I3cATDFrY
- https://media.licdn.com/dms/image/v2/D5612AQHx7midrh0Rcw/article-inline_image-shrink_1500_2232/B56Z5U9q2mHkAQ-/0/1779541924660?e=1797465600&v=beta&t=yRIYqEobIIB4yXMWldDuEIUcxi3OD3P9PfAjaDi1KUw
---

*A field guide to Python memory — from the four layers that hold your process's bytes, to why the GC almost never runs, to why your C extensions are the reason the runtime can't help, to the one production lever that actually moves the graph.*

Author · **Neeraj + Claude**

In the Python world, this conversation happens on repeat. A graph climbs. A developer points at it. The word *“leak”* enters the room. Sometimes the diagnosis is right. Most of the time it isn't. The cost of being wrong is real: hours spent debugging the wrong thing, the actual fix missed entirely, over-engineered recycling strategies built where a one-line config change would have done.

This document is meant as a single reference any Python team can point to when that conversation starts. The goal is to make sure that before anyone reaches for the word “leak,” they have thought through what that word actually means in a garbage-collected runtime, what Python's allocator does that makes memory look like it's leaking when nothing is, and what the production levers actually are.

It is opinionated, it skips academic detail in places, and it ends with a checklist. If you read nothing else, jump to the playbook at the end.

---

## What a leak actually is in a GC language

In C, a memory leak is mechanical and unambiguous: you , you forget to , the memory is gone until the process ends. The runtime has no opinion.

In a garbage-collected language — Python, Java, Go, JavaScript, C# — the runtime *will* reclaim memory, but only for objects it can prove are unreachable. So a leak in a GC language is always the same thing, dressed up in different costumes:

**Definition**

> **A leak in a GC language is an object that should be dead, but is still reachable from some root, so the collector refuses to free it.**

That's the whole game. Everything else is variations on the theme. The classic patterns:

1. **Unbounded caches.** A module-level that grows on every request. The cache *is* reachable, every entry *is* reachable, the GC has nothing to do.
2. **Listeners and callbacks.** You register a handler, the object holding the handler outlives what you thought owned it. Common with event buses, signal frameworks, observer patterns.
3. **Closures capturing too much.** A nested function captures or a giant local, and that closure ends up parked on a queue or a future.
4. **Thread-locals and contextvars.** They live as long as the thread or the context, which in a worker pool is forever.
5. **Reference cycles touching C objects.** Pure-Python cycles are fine — the cyclic collector handles them. But cycles that route through C extensions with manual refcounting can be invisible to .
6. **Globals that grow.** A list at module top level. A logging handler that buffers. A connection pool with no eviction.

Notice what's not on this list: *“the heap is getting bigger.”* A growing heap is not a leak. It is a symptom that, on its own, tells you almost nothing. That's the bit we keep forgetting, and the next three sections are about why.

---

## Python Specifcs - What it looks like, in code

Concrete examples of each pattern. If your service has one of these, you have a real leak. If it doesn't, keep reading — the next section is probably what's happening.

### The unbounded cache

Looks innocent. It is not. There is no eviction, no size cap, no TTL. Every distinct permanently retains its result. Swap for or and the leak disappears.

### The forgotten listener

Each hands a bound method to . A bound method holds a strong reference to its . The handler outlives the request because the bus keeps it alive. Fix: unsubscribe in a , or use .

### The closure that ate a megabyte

The closure keeps the whole enclosing scope alive — not just , but too. Multiply by a request rate. Fix: explicitly capture only what you need: , or refactor to a small dataclass.

### The cycle through C

Pure-Python cycles are detected and collected. But this one:

Depending on how the C extension implements its traversal hooks (), the cyclic collector may or may not see this. If it can't, the cycle is invisible and the memory is gone. Most well-written extensions implement these hooks correctly; some do not. This is rare in modern code but worth knowing.

If your symptom doesn't match any of the patterns above, it almost certainly isn't a leak. So what is it?

---

## The Story - Day one of a Python process

Before we get into allocators and arenas, picture what actually happens when a Python service boots. This is the mental movie every engineer running Python in production should be able to play in their head. If you can play it, the rest of the document becomes obvious. If you can't, every memory graph will keep looking like a leak.

**T+0ms.** The kernel forks your process, maps the Python interpreter binary into memory, sets up a stack and an address space. You're at maybe *3–4 MB RSS*. Nothing of yours has run yet. The process is a freshly painted, empty house.

**T+10ms.** Python begins importing. , , then the chain of your application: a web framework, an ORM, a JSON library, an HTTP client, a cryptography stack, an observability SDK. Each import does roughly the same thing — read the from disk, materialize *module objects*, *class objects*, *function objects*, *constants*, *docstrings*. Every one of those is a living in Python's heap. They are *permanent*. They will not be freed until the process dies.

**T+800ms.** Imports are done. Your service has loaded numpy (which mapped its own and allocated a few hundred KB of internal state outside Python's view), pandas (much more), and your framework's view registry. You're at *80–150 MB RSS*. The graph already looks alarming on a dashboard set up by someone who hasn't seen this movie before. **This is normal.** You haven't served a request. Nothing is wrong.

**T+1s.** First request arrives. Your handler runs. It parses a JSON body (transient dicts, lists, strings), instantiates ORM rows (small objects, lots of them), builds a response (another dict, another string), serializes it, returns it. Behind the scenes, Python's small-object allocator (, which we'll cover next) reached out to the kernel and grabbed a fresh 256 KB arena. Most of that arena is being used for blocks of size 32, 48, 64 bytes — the sizes that match your dicts and tuples.

The request finishes. Refcounts drop. Most of those objects are *immediately* freed. The blocks they occupied are now available within their pools. *But the arena stays.* Python doesn't return the arena to the OS — it keeps it around to serve the next request without another syscall.

**T+1 minute, 10,000 requests in.** Different requests touch different code paths. A search endpoint returns large result sets. A health check allocates almost nothing. An export endpoint materializes a 4 MB JSON blob. Each one shapes the heap a little differently. Most arenas end up partially used — some 90% full, some 5% full, almost none completely empty.

The RSS graph climbs. Steeply at first, then with a knee, then almost flat. *Not because memory is leaking*, but because Python is building out a working set of arenas large enough to absorb the variation in request sizes without re-allocating from the kernel on every burst.

**T+1 hour, idle.** Traffic dies down. All those objects have been freed. The pools inside arenas are mostly empty. But each arena has one or two long-lived objects scattered across it — a cached compiled regex, a logger handler, an entry in a connection pool. Each of those pins its entire 256 KB arena in place.

> ***The graph is high and flat. Nothing leaked. Python is doing exactly what it was designed to do.***

This is the movie. Every long-running Python service plays it. The shape of the curve — fast climb, knee, plateau — is the signature of an allocator doing its job, not a leak. Engineers who haven't internalized this movie will look at the plateau and start hunting for a bug that doesn't exist. Engineers who *have* internalized it will check whether the plateau is bounded, set , and go back to product work.

The rest of this document is a closer look at the machinery that produces this graph — and the constraints that make it the right design for Python specifically.

---

## The machinery - How Python actually manages memory

To diagnose anything, you need a working mental model. Python's memory is not one thing — it's a stack of four layers, each with its own job, its own failure modes, and its own diagnostic tools. Get this picture right and every other section in this document falls into place.

### The four layers

![](https://media.licdn.com/dms/image/v2/D5612AQExV_fAkjVSbQ/article-inline_image-shrink_1500_2232/B56Z5U7hn7HsAQ-/0/1779541359380?e=1797465600&v=beta&t=EZPW2I5TvFscs7-Ab7XwWAF1SU3LqmOc3n_XH7v7B8Y)

### Layer 1: reference counting, the engine that almost never stops

Here is a thing about Python that most engineers underweight: **the garbage collector almost never runs.** Python's primary memory-reclaim mechanism is not GC — it is *reference counting*. Every carries a 64-bit refcount field. Every assignment, every function argument pass, every container append nudges that count up. Every , every scope exit, every container pop nudges it down. When it hits zero, *the object is destroyed immediately, deterministically, in the very instruction that decremented it*.

This is fundamentally different from Java or Go. There is no "GC pause". There is no "stop-the-world". There is no thread that wakes up every few seconds to sweep the heap. **The moment your last reference goes away, the memory is back.** Layer 2's blocks are marked free in the same CPU instruction.

### Insight

*In a well-written Python program, the vast majority of memory reclaim happens without the cycle collector ever firing. Python is, in practice, a reference-counted runtime with a small auxiliary collector for the rare case of cycles. If your service has no cycles, you could (and some teams do) call gc.disable() and lose almost nothing. The "GC pause" anxieties of Java do not apply here.*

Then what is **gc** for? Exactly one thing: ***cycles***. If and , neither's refcount will ever hit zero, even when nothing outside the cycle points to either. The cyclic collector periodically walks the heap, finds these stranded islands, and breaks them. It runs in three generations (young, middle, old) and only sweeps when allocation counts cross thresholds. For most services, it fires a few hundred times a minute and reclaims a tiny fraction of memory. Reference counting does the actual work.

### Layer 2: obmalloc, the bookkeeper of small objects

Now the bit most people skip and then misdiagnose for years. When refcounting frees an object, it doesn't go back to the OS — it goes back to , CPython's small-object allocator. handles every allocation under 512 bytes, which is essentially every Python object you ever create: dicts, lists, strings, tuples, instances. Above 512 bytes, allocations skip entirely and go to Layer 3.

The structure is hierarchical, and the geometry is the entire point:

![](https://media.licdn.com/dms/image/v2/D5612AQHQB5WebjD1bQ/article-inline_image-shrink_1500_2232/B56Z5U77aTJwAQ-/0/1779541465337?e=1797465600&v=beta&t=4ewMnSwD8ph9bKQOWeu0JsnwLLI1FpEDSibSu7pZd7Y)

Three things to remember about this structure:

1. An **arena** is a 256 KB chunk Python takes from the OS in one call. This is the unit at which Python can give memory *back* to the kernel.
2. A **pool** is 4 KB. Every block in a pool is the same size. Different size classes (8 bytes, 16, 24, … up to 512) live in different pools.
3. A **block** is what your actually sits in. When refcounting destroys a Python object, its block becomes available *for reuse by other objects of the same size class* — but only that size class.

Now the punchline. For Python to give an arena back to the OS, *every single block in every single pool in that arena* must be free. One stubborn live object in one pool, and the whole 256 KB stays. In a long-running service touching many size classes, this almost never happens cleanly.

### The parking garage

Think of an arena as a multi-storey parking garage. Each floor (pool) only accepts a specific vehicle size — motorbikes on floor 1, sedans on floor 2, SUVs on floor 3. When a car leaves, its slot becomes available for the next car of the same type. The garage stays open as long as *anyone* is parked anywhere in it.

Now imagine end of day. Almost everyone has gone home. But one motorbike is parked on floor 1, and one sedan is parked on floor 7. The garage cannot close. It cannot even consolidate the two remaining vehicles onto one floor — the motorbike won't fit in the sedan slot and vice versa. The whole building stays lit and staffed for two vehicles.

> *A 256 KB arena, pinned by a 28-byte object, retained for hours. That's the geometry.*

Multiply this across a long-running service touching every size class and you understand why the RSS graph plateaus high and stays there. Python is not leaking — it is running a parking garage, and the garage has rules.

### Layer 3: the system allocator (and why allocations > 512 bytes are different)

Above 512 bytes, steps aside and the request goes to the system allocator — typically glibc's on Linux, or whatever you've ed. This is where every large numpy buffer, every Pandas DataFrame, every file read, every C extension allocation goes.

The system allocator has its *own* arenas (typically much larger — 64 MB on glibc with default settings), its *own* bookkeeping, and its *own* fragmentation problems. Worse, glibc malloc by default creates one arena *per thread* up to a multiple of the CPU count, which is how a 4-core Python service with 16 threads can end up holding 64 system arenas it barely uses. Setting on glibc is one of those one-line config changes that can shrink a fleet's RSS by 30%.

And here's the kicker: **jemalloc** and **mimalloc** — both drop-in replacements — outperform glibc malloc on most Python workloads by a meaningful margin. Not because they're cleverer about cycles or fragmentation, but because they aggressively call on pages within their arenas, releasing *physical* memory back to the kernel even while keeping the *virtual* mapping. does not do this. glibc malloc rarely does. jemalloc does it constantly.

This is why can sometimes drop RSS by 40% with no code changes. The Python objects are the same. The arenas are the same. But the kernel's view of physical memory is dramatically different.

### Layer 4: the OS, which is the only one that matters for your dashboard

None of the above is what shows. shows RSS — resident set size — which is the kernel's count of how many physical pages your process currently has resident in RAM. Every from Layer 2 or Layer 3 adds to your virtual size. Every actual memory access faults a page in and adds to RSS. Every drops RSS without changing virtual size.

This is why your tracemalloc says 50 MB while your dashboard says 600 MB. Tracemalloc sees Layer 1 (objects you allocated). Your dashboard sees Layer 4 (pages the kernel has resident). The gap is everything in Layers 2 and 3 — arenas Python and the system allocator are holding but not currently using.

That gap is not a bug. It is the design. The next two sections explain why this design is the way it is, and why no amount of cleverness from inside the process will change it.

---

## The C-extension trap - Why Python can't compact

You've just seen why a long-running Python process plateaus high. The obvious follow-up: *why can't Python just move those pinned objects together and free the empty arenas?* Java does it. Go does it. .NET does it. The answer is the constraint that defines CPython's entire design.

Java has a moving collector. When it runs, it physically relocates live objects to new, densely packed regions and frees the old ones back to the OS. Go does similar work for parts of its heap. .NET's CLR compacts most generations. The trick that makes this safe is a layer of indirection: managed code holds *handles* or *references*, not raw pointers. The runtime updates them all when it moves things.

Python made a different choice, three decades ago, that we live with today: **C extensions hold raw**  pointers. The entire C API is built on this. NumPy holds them. Pandas holds them. holds them. The Python interpreter itself holds them in places the language can't see.

![](https://media.licdn.com/dms/image/v2/D5612AQHej8Whzk1Lig/article-inline_image-shrink_1500_2232/B56Z5U8xpkJIAQ-/0/1779541686467?e=1797465600&v=beta&t=MC1hxIkEOUktQGcgqhHAqY7cVa13lVmXCRca7KX6UEo)

If Python tried to move a to compact an arena, every C extension still holding a pointer to it would now be holding a pointer to garbage. There is no way to fix this without breaking the entire ecosystem. Every package on PyPI that compiled against the CPython ABI assumes objects don't move. They never have. They never will, not in CPython.

This is the GIL of memory management. It's a constraint we trade away for the most valuable thing CPython has: the ability to call into C, Fortran, Rust, and CUDA with near-zero overhead and a stable, decades-old ABI. The price is that we cannot compact.

(There is ongoing work — **PEP 683** immortal objects, the no-GIL build, HPy as a movement-friendly ABI — but none of it lets us compact existing extension code today. Plan for the world as it is.)

### How other runtimes do it

For the team to have the comparison in their head:

- **Java (HotSpot G1, ZGC, Shenandoah):** generational moving collector, compacts regions, returns memory to the OS. JNI handles wrap object references precisely so native code keeps working when the GC moves things.
- **Go:** non-moving for most objects in modern Go, but the runtime *does* release unused spans back to the OS via / aggressively. Cgo pins objects for the duration of a call.
- **.NET CLR:** generational moving GC. Pinning is explicit and discouraged ( blocks, ) precisely because it disables compaction for that object.
- **CPython:** reference counting + cycle collector. Never moves anything. Every C extension is effectively a permanent pin.

So when our memory graph plateaus high, we should be reaching for "this is the allocator working as designed" before "we have a leak."

---

### Seeing it happen - The graph that fools everyone

Here is a script that produces the canonical "looks like a leak, isn't a leak" pattern. Run it; watch the RSS climb and stay.

Output on a typical machine, give or take:

If you ask or what Python thinks it's using, you'll get a number close to 15 MB — because Python *does* know the dicts are freed. The 300 MB is real arenas owned by Python that the OS counts toward RSS but Python isn't currently using for live objects.

![](https://media.licdn.com/dms/image/v2/D5612AQFL0k1ncuRe_Q/article-inline_image-shrink_1500_2232/B56Z5U8.NNIQAQ-/0/1779541737042?e=1797465600&v=beta&t=ke18BxB1KJ7-nQPLHJqY__t5qEAJLZwIs5I3cATDFrY)

If your graph looks like this — climbed once, plateaued, didn't keep climbing — you do not have a leak. You have an allocator. Stop hunting. Start tuning.

The question to ask is not *"why is memory not going down?"* The question is *"is it bounded?"* If after warmup the line is flat, you are fine. If it keeps drifting up across days of identical load, then it's worth investigating.

---

## The pragmatic fix - Recycle the worker

Here is the dirty secret of high-traffic Python in production: nobody really solves the fragmentation problem from inside the process. They sidestep it. They run a process supervisor that periodically kills and respawns workers before fragmentation becomes a problem. This is not a workaround — it is the standard, blessed, first-class-supported answer, and both major Python WSGI/ASGI servers ship the knobs for it.

### uWSGI

### gunicorn

Why this works: a fresh process starts with a clean heap. No fragmentation, no pinned objects scattered across arenas, no decade of allocation history. By the time the next worker accumulates that history, this one has already retired. Total memory across the fleet stays bounded.

**Important**

> *Recycling is not an admission of failure. It is the design. The Python community settled on it because the alternative — making CPython's allocator compacting — would break the entire C extension ecosystem. Treat*  *and*  *as standard operational hygiene, the same way you'd treat log rotation. You set them once, you forget about them, and your memory graphs become boring.*

---

### Field example - Goibibo, ~2014: 4 boxes, 32 vCPUs, all of it

To make this concrete, a war story from production at scale. At Goibibo, around the Python 2.4 era, our entire user-facing traffic — search, results, booking funnel, the whole consumer surface — was served from **four machines, eight vCPUs each, gevent on uWSGI**. Thirty-two cores, total, for what was at the time one of India's larger travel sites.

It worked. It kept working for years. The relevant choices, in retrospect:

1. **gevent gave us concurrency without fork bombs.** One greenlet per request, thousands per worker, all multiplexed onto one OS thread per process. Memory per "connection" was a stack frame and a coroutine state, not a thread stack. This let one worker hold tens of thousands of in-flight requests without blowing past the per-process arena budget.
2. **We used** ***reload-on-rss*** with jitter on ***max-requests***. Workers recycled both ways: an RSS ceiling that hard-stopped any worker climbing too high, and a request-count threshold with random delta so that workers across the fleet didn't all recycle at the same instant. The RSS graph for the fleet was a gentle sawtooth: each worker climbed for a few minutes, got SIGTERM'd, came back fresh. The aggregate was flat. No alarms.
3. **We never tried to fix fragmentation from inside Python.** We tried, briefly, in the early days. We swapped allocators, tweaked GC thresholds, called ***gc.collect()*** aggressively. None of it mattered, because none of it was the real problem. The real fix was always upstream: recycle the worker.
4. **The expensive things were kept out of Python.** Caches lived in a dedicated cache tier — not in process. Session state lived in a dedicated store — not in process. Large result sets streamed from the backend, not materialized as Python lists. The exact products we used evolved over the years; the principle didn't. The process kept a small, hot working set and let the data tier handle the rest.

The story is unremarkable, and that is the point. The mental model — "Python's memory will climb, the workers will recycle, the fleet will be flat" — let us spend our time on actual product work instead of debugging memory graphs.

> *If your memory graph requires explanation, your workers aren't recycling often enough.*

---

### Hygiene - Patterns that actually keep memory small

Recycling is the safety net. The habits below are the floor — they keep individual workers honest so the recycling has less to do.

### Stream instead of materialize

The single biggest source of "why is this worker at 2 GB?" is code that pulls a whole result set into a list before processing it.

Generators, iterators, and chunked I/O are not stylistic preferences. They are the difference between a worker that fits in 200 MB and one that swings to 2 GB and never comes back to 200.

### Reuse buffers for binary work

If you're doing image processing, audio, or anything that involves repeatedly allocating large byte buffers, allocate once and reuse:

This matters because large allocations (>512 bytes) bypass and go to the system allocator directly. Repeatedly allocating and freeing megabyte buffers fragments the system heap, which Python cannot help with at all.

### Use \_\_slots\_\_ for objects you create by the million

For a million instances, the difference is roughly 60 MB. Slots also make attribute access faster. Use them on anything you create in tight loops or hold in long-lived collections. (Don't bother for top-level service objects you have ten of.)

### Be careful with module-level state

Anything at module top level lives until the process dies. This is fine for constants and small registries. It is not fine for anything that grows with traffic. Audit these regularly:

- Module-level dicts and lists that any request handler mutates.
- Loggers configured with in-memory buffers.
- Singleton clients that maintain internal caches with no eviction.
- (unbounded) on functions that take request-shaped arguments. Use instead, always with a cap.

### Drop strong references when the work is done

This isn't paranoia. Python's reference counting reclaims memory as soon as the refcount drops to zero, but only if you actually drop the reference. Holding onto until the end of the function means it lives through the entire call, doubling peak memory unnecessarily.

### Prefer processes for CPU work, threads/greenlets for I/O

Threads share an address space — they share fragmentation, share arenas, share the cost of any one of them going bad. Processes don't. If your work is genuinely CPU-bound, or a process pool isolates the memory blast radius of each task. If your work is I/O-bound, threads or gevent are fine (one fragmented address space is cheaper than the IPC and pickling overhead of multiprocessing).

### Things not worth doing

- **Calling**  manually in request paths. It's expensive, it rarely returns memory to the OS, and the cyclic collector runs on its own schedule anyway. Maybe useful once at startup after loading large fixtures. Otherwise leave it alone.
- **Tuning** . The defaults are fine for ~99% of services. If you're in the 1%, you already know.
- **Swapping in jemalloc/tcmalloc as a first response.** Sometimes worth doing for very large data-heavy services with lots of large allocations bypassing obmalloc. Almost never the right first move. Measure first.
- **Trying to "force" the OS to take memory back.** on glibc can sometimes help with the system heap; it does nothing for arenas Python is holding. Worth knowing exists, not worth reaching for early.

---

### Diagnosis - Before you say "leak"

If after all of the above you still think there's a real leak — the line is climbing across days under steady load, recycling isn't holding it, and the pattern can't be explained by warmup fragmentation — here is the way to investigate. Not a checklist. A flow. Follow it from the top.

![](https://media.licdn.com/dms/image/v2/D5612AQHx7midrh0Rcw/article-inline_image-shrink_1500_2232/B56Z5U9q2mHkAQ-/0/1779541924660?e=1797465600&v=beta&t=yRIYqEobIIB4yXMWldDuEIUcxi3OD3P9PfAjaDi1KUw)

### Tools, by layer

Once the flow tells you which layer to investigate, the tools are different at each one. Here's the cheat sheet:

Layer

What you're looking at

Tools that actually help

**1** app objects

Which Python objects your code is accumulating. Counts, sizes, where they were allocated.

— stdlib, snapshot + diff by file:line — types that grew between calls — what's keeping an object alive + — deep size of objects — every tracked object, raw — shallow size of one object — modern flame-graph profiler, the gold standard

**2** obmalloc

What CPython's small-object allocator is holding. Arenas in use, pool fill ratios, free-list sizes.

— internal arena/pool counts — generation stats, collection counts — log uncollectable objects — bypass obmalloc to isolate — env var to enable tracemalloc from boot / — old but still works for heap snapshots

**3** system malloc

What the system allocator (glibc / jemalloc / mimalloc) is holding. Its own arena fragmentation, large-block leaks from C extensions.

— glibc dump to stderr — XML dump of malloc state — limit glibc arenas (often the fix) + — mimalloc startup stats — heap profiling, slow but precise — lighter alternative to massif, better UI

**4** OS / kernel

What the kernel says your process actually has resident. mmap regions, page cache attribution, NUMA effects.

— RSS and virtual size — VmRSS, VmPeak, VmData, VmSwap — per-mmap breakdown (the gold standard) — readable mmap region list — proportional set size (PSS) — page fault profile — kernel-level allocation tracing

A useful starting set for any new service: for Layer 1, dumped every 5 minutes for Layer 2, in your healthcheck endpoint for Layer 4. The first one finds 80% of real leaks. The third one catches every dashboard surprise. The middle two are for when you already know something is wrong.

### The snapshot pattern

For the Layer 1 case specifically — actual Python leak — the snapshot-diff pattern from is what you want:

The output points directly at the file and line where the leaking allocations are happening. From there, tells you what's keeping those objects alive. Together they answer "what type is growing" and "what's holding it" — which is everything you need to fix it.

### §11 / ChecklistThe five-minute version

Before saying the word "leak" in a meeting, run this list:

1. Is the RSS graph *climbing*, or *plateaued at a high number*? Plateau = fragmentation, not a leak.
2. Is (gunicorn) or (uWSGI) configured? If not, configure it. Re-evaluate in 24 hours.
3. Does the service have a module-level dict, list, or cache that grows with traffic? Cap it.
4. Are large objects being materialized when they could be streamed? Generators, iterators, cursors.
5. Is 's view of the heap also growing? If yes, it's Python code. If no, it's allocator-level — recycle workers and move on.
6. Have you actually compared snapshots, or are you eyeballing a Grafana graph? Compare snapshots before claiming there's a leak.

Most of the time, items 1 and 2 settle the conversation. The remaining 5% deserve real debugging — but going through the list first ensures we spend that debugging time on actual problems.

Bottom line

Python doesn't leak the way C leaks. It accumulates the way a long-running shared workspace accumulates: most of the mess gets cleaned up, but the floor plan stays the same. The arenas are the floor plan.

If the floor plan is bounded, you're fine. If it's not, you have a real leak — and now you know how to find it. If you're not sure, recycle the worker and stop staring at the graph.

### §12 / ClosingIn defense of Python

It would be easy to read this document and conclude that Python is broken. It is not. Everything in here — the arenas, the refusal to compact, the high plateau, the worker recycling — is the *price* Python pays for something we should be careful not to take for granted: **the richest ecosystem of any language for real engineering work**.

Because CPython exposes as a stable, decades-old C ABI, we get NumPy with single-digit-nanosecond array ops. We get Pandas, PyTorch, JAX, TensorFlow, scikit-learn, OpenCV, cryptography, lxml, asyncpg, uvloop, Pillow — every one of which is a thin Python skin over a serious C, C++, Rust, Fortran, or CUDA core. The Python you write is glue. The actual compute lives in the same kind of code your operating system is made of. When you write , the bytes never enter the interpreter. That is an extraordinary engineering achievement, and it would not be possible if CPython could move objects around.

This is the trade: we accept that the small-object allocator can't compact, in exchange for the ability to plug the language directly into the world's best numerical, cryptographic, and systems libraries with near-zero overhead. There is no version of Python without this trade. Every "we should rewrite this in XYZ." conversation eventually runs into the same wall: the rewrite doesn't get to keep the ecosystem.

*Python's memory model is the receipt for the ecosystem. Don't ask for one without the other.*

And the high plateau? That is what computers do. A long-running C++ service with a manual allocator will fragment its heap in similar ways and end up with a similar-looking RSS curve. A JVM with the G1 collector will hold a large reserved heap proportional to , whether or not it's using it. A Go service with will keep ~2× live heap as headroom. *All long-running runtimes look like this.* Python's particular shape comes from its particular allocator. The shape is not unique to Python.

### The real lesson isn't "switch languages"

The thing to take away is not *"Python is bad at memory, use something else"*. The thing to take away is *"every runtime has rules — and engineering excellence is knowing your runtime's rules well enough to work with them, not against them."*

The team that scales Python successfully does not do anything magical. They:

- Set and with jitter, and stop arguing about it.
- Stream instead of materialize, by default, everywhere.
- Cap every cache. No exceptions for "we'll add a TTL later."
- Keep state in the right tier — caches in a cache, sessions in a session store, large blobs in object storage — not in the Python process.
- Use on hot classes. Use generators on hot loops. Use on hot buffers.
- Reach for jemalloc when the system allocator is the issue, and not before.
- Profile with before guessing.

None of that is novel. None of it is hard. It is, however, the difference between a Python service that runs for years on four boxes and a Python service that gets blamed for "leaks" every other week. The technology isn't the bottleneck — the constructs are. **The right constructs in any language beat the wrong constructs in a "better" language, every time.**

So when the next memory graph climbs and the next ticket is filed and the next voice in the room says "we should rewrite this in XYZ" — point them at this document, set , and ship the feature instead.
