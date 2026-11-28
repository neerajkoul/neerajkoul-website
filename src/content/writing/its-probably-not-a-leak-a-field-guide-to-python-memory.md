---
title: 'It''s Probably Not a Leak: A Field Guide to Python Memory'
description: 'It''s Probably Not a Leak: A Field Guide to Python…'
pubDate: '2026-05-23'
category: The Physics of Computing
readingTime: 19 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/its-probably-not-a-leak-a-field-guide-to-python-memory.svg
sourceUrl: https://www.linkedin.com/pulse/its-probably-leak-field-guide-python-memory-neeraj-koul-ldylc
sourceImages:
- https://media.licdn.com/mediaD5612AQEyJUAPWbzzIA
- https://media.licdn.com/dms/image/v2/D5612AQEmHxAOBLu4TQ/article-inline_image-shrink_1500_2232/B56Z5VEtw2GkAQ-/0/1779543768450?e=1796860800&v=beta&t=RpAH8RJx_0sha9iIxx0CQ2xNUxmRJnMMbbz6pJ2yL_8
- https://media.licdn.com/dms/image/v2/D5612AQFpssqF7jdnAg/article-inline_image-shrink_1500_2232/B56Z5U.g5eGsAQ-/0/1779542143054?e=1796860800&v=beta&t=EgxVu7yTCibv5J_pvIZY8NvDoawCEybFfZ6Hc0Jgc88
- https://media.licdn.com/dms/image/v2/D5612AQFB21DEJrWi8w/article-inline_image-shrink_1500_2232/B56Z5U.mJWIYAQ-/0/1779542163597?e=1796860800&v=beta&t=CxKooOv7bvtL6GZGrkFVM_BneFP2o7Wz19cPgv_s-1c
- https://media.licdn.com/dms/image/v2/D5612AQGdyvUaLc01UQ/article-inline_image-shrink_1500_2232/B56Z5U.MzNJwAQ-/0/1779542058941?e=1796860800&v=beta&t=2QBlLlSZPpEemUCmQ541nLIupjTYCjoT670_FwXRqvg
- https://media.licdn.com/dms/image/v2/D5612AQFHPNrstcF_vg/article-inline_image-shrink_1500_2232/B56Z5U.F4vHwAQ-/0/1779542035514?e=1796860800&v=beta&t=o3TuGCySfLVNmkIxj4i7DzBpkHrehcaVNcS-svLCx-E
---

![](https://media.licdn.com/mediaD5612AQEyJUAPWbzzIA)

# [It's Probably Not a Leak: A Field Guide to Python Memory](https://www.linkedin.com/pulse/its-probably-leak-field-guide-python-memory-neeraj-koul-ldylc)

*A field guide to Python memory — from the four layers that hold your process's bytes, to why the GC almost never runs, to why your C extensions are the reason the runtime can't help, to the one production lever that actually moves the graph.*

---

In the Python world, this conversation happens on repeat. A graph climbs. A developer points at it. The word "leak" enters the room. Sometimes the diagnosis is right. Most of the time it isn't. The cost of being wrong is real: hours spent debugging the wrong thing, the actual fix missed entirely, over-engineered recycling strategies built where a one-line config change would have done.

This article is meant as a single reference any Python team can point to when that conversation starts. The goal is to make sure that before anyone reaches for the word "leak," they have thought through what that word actually means in a garbage-collected runtime, what Python's allocator does that makes memory look like it's leaking when nothing is, and what the production levers actually are.

It is opinionated, it skips academic detail in places, and it ends with a checklist.

> ***And yes, it was written with Claude's help.***

---

### 1. What a Leak Actually Is in a GC Language

In C, a memory leak is mechanical and unambiguous: you malloc, you forget to free, the memory is gone until the process ends. The runtime has no opinion.

In a garbage-collected language — Python, Java, Go, JavaScript, C# — the runtime *will* reclaim memory, but only for objects it can prove are unreachable. So a leak in a GC language is always the same thing, dressed up in different costumes:

> **A leak in a GC language is an object that should be dead, but is still reachable from some root, so the collector refuses to free it.**

That's the whole game. Everything else is variations on the theme. The classic patterns:

1. **Unbounded caches.** A module-level dict that grows on every request. The cache *is* reachable, every entry *is* reachable, the GC has nothing to do.
2. **Listeners and callbacks.** You register a handler, the object holding the handler outlives what you thought owned it. Common with event buses, signal frameworks, observer patterns.
3. **Closures capturing too much.** A nested function captures self or a giant local, and that closure ends up parked on a queue or a future.
4. **Thread-locals and contextvars.** They live as long as the thread or the context, which in a worker pool is forever.
5. **Reference cycles touching C objects.** Pure-Python cycles are fine — the cyclic collector handles them. But cycles that route through C extensions with manual refcounting can be invisible to the gc module.
6. **Globals that grow.** A list at module top level. A logging handler that buffers. A connection pool with no eviction.

Notice what's not on this list: *"the heap is getting bigger."* A growing heap is not a leak. It is a symptom that, on its own, tells you almost nothing. That's the bit we keep forgetting, and the next sections are about why.

---

### 2. What It Looks Like, in Code

Concrete examples of each pattern. If your service has one of these, you have a real leak. If it doesn't, keep reading — the next section is probably what's happening.

**The unbounded cache:**

Looks innocent. It is not. There is no eviction, no size cap, no TTL. Every distinct (user\_id, query) permanently retains its result. Swap for functools.lru\_cache(maxsize=...) or cachetools.TTLCache and the leak disappears.

**The forgotten listener:**

Each RequestHandler hands a bound method to the bus. A bound method holds a strong reference to its self. The handler outlives the request because the bus keeps it alive. Fix: unsubscribe in a finally, or use weakref.WeakMethod.

**The closure that ate a megabyte:**

The closure keeps the whole enclosing scope alive — not just summary, but huge\_payload too. Multiply by a request rate. Fix: explicitly capture only what you need: def later(s=summary): ..., or refactor to a small dataclass.

If your symptom doesn't match any of the patterns above, it almost certainly isn't a leak. So what is it?

---

### 3. Day One of a Python Process

Before we get into allocators and arenas, picture what actually happens when a Python service boots. This is the mental movie every engineer running Python in production should be able to play in their head. If you can play it, the rest of this article becomes obvious. If you can't, every memory graph will keep looking like a leak.

**T+0ms.** The kernel forks your process, maps the Python interpreter binary into memory, sets up a stack and an address space. You're at maybe 3–4 MB RSS. Nothing of yours has run yet. The process is a freshly painted, empty house.

**T+10ms.** Python begins importing. import sys, import os, then the chain of your application: a web framework, an ORM, a JSON library, an HTTP client, a cryptography stack, an observability SDK. Each import does roughly the same thing — read the .pyc from disk, materialize *module objects, class objects, function objects, constants, docstrings*. Every one of those is a PyObject living in Python's heap. They are *permanent*. They will not be freed until the process dies.

**T+800ms.** Imports are done. Your service has loaded numpy (which mapped its own .so and allocated a few hundred KB of internal state outside Python's view), pandas (much more), and your framework's view registry. You're at 80–150 MB RSS. The graph already looks alarming on a dashboard set up by someone who hasn't seen this movie before. **This is normal.** You haven't served a request. Nothing is wrong.

**T+1s.** First request arrives. Your handler runs. It parses a JSON body, instantiates ORM rows, builds a response, serializes it, returns it. Behind the scenes, Python's small-object allocator (obmalloc, which we'll cover next) reached out to the kernel and grabbed a fresh 256 KB arena.

The request finishes. Refcounts drop. Most of those objects are *immediately* freed. The blocks they occupied are now available within their pools. *But the arena stays.* Python doesn't return the arena to the OS — it keeps it around to serve the next request without another mmap syscall.

**T+1 minute, 10,000 requests in.** Different requests touch different code paths. A search endpoint returns large result sets. A health check allocates almost nothing. An export endpoint materializes a 4 MB JSON blob. Each one shapes the heap a little differently. Most arenas end up partially used — some 90% full, some 5% full, almost none completely empty.

The RSS graph climbs. Steeply at first, then with a knee, then almost flat. *Not because memory is leaking*, but because Python is building out a working set of arenas large enough to absorb the variation in request sizes without re-allocating from the kernel on every burst.

**T+1 hour, idle.** Traffic dies down. All those objects have been freed. The pools inside arenas are mostly empty. But each arena has one or two long-lived objects scattered across it — a cached compiled regex, a logger handler, an entry in a connection pool. Each of those pins its entire 256 KB arena in place.

> **The graph is high and flat. Nothing leaked. Python is doing exactly what it was designed to do.**

This is the movie. Every long-running Python service plays it. The shape of the curve — fast climb, knee, plateau — is the signature of an allocator doing its job, not a leak.

---

### 4. How Python Actually Manages Memory

To diagnose anything, you need a working mental model. Python's memory is not one thing — it's a stack of four layers, each with its own job, its own failure modes, and its own diagnostic tools.

![](https://media.licdn.com/dms/image/v2/D5612AQEmHxAOBLu4TQ/article-inline_image-shrink_1500_2232/B56Z5VEtw2GkAQ-/0/1779543768450?e=1796860800&v=beta&t=RpAH8RJx_0sha9iIxx0CQ2xNUxmRJnMMbbz6pJ2yL_8)

### Layer 1: Reference Counting, the Engine That Almost Never Stops

Here is a thing about Python that most engineers underweight: **the garbage collector almost never runs.** Python's primary memory-reclaim mechanism is not GC — it is *reference counting*. Every PyObject carries a 64-bit refcount field. Every assignment, every function argument pass, every container append nudges that count up. Every del, every scope exit, every container pop nudges it down. When it hits zero, *the object is destroyed immediately, deterministically, in the very instruction that decremented it*.

This is fundamentally different from Java or Go. There is no "GC pause". There is no "stop-the-world". There is no thread that wakes up every few seconds to sweep the heap. **The moment your last reference goes away, the memory is back.**

> **Insight:** In a well-written Python program, the vast majority of memory reclaim happens *without the cycle collector ever firing*. Python is, in practice, a reference-counted runtime with a small auxiliary collector for the rare case of cycles. If your service has no cycles, you could (and some teams do) call gc.disable() and lose almost nothing. The "GC pause" anxieties of Java do not apply here.

Then what is gc for? Exactly one thing: cycles. If a.ref = b and b.ref = a, neither's refcount will ever hit zero. The cyclic collector periodically walks the heap and breaks them.

### Layer 2: obmalloc, the Bookkeeper of Small Objects

When refcounting frees an object, it doesn't go back to the OS — it goes back to obmalloc, CPython's small-object allocator. obmalloc handles every allocation under 512 bytes, which is essentially every Python object you ever create. Above 512 bytes, allocations skip obmalloc entirely and go to Layer 3.

![](https://media.licdn.com/dms/image/v2/D5612AQFpssqF7jdnAg/article-inline_image-shrink_1500_2232/B56Z5U.g5eGsAQ-/0/1779542143054?e=1796860800&v=beta&t=EgxVu7yTCibv5J_pvIZY8NvDoawCEybFfZ6Hc0Jgc88)

Three things to remember:

1. An **arena** is a 256 KB chunk Python takes from the OS in one mmap call. This is the unit at which Python can give memory *back* to the kernel.
2. A **pool** is 4 KB. Every block in a pool is the same size. Different size classes (8 bytes, 16, 24, … up to 512) live in different pools.
3. A **block** is what your PyObject actually sits in.

For Python to give an arena back to the OS, *every single block in every single pool in that arena* must be free. One stubborn live object in one pool, and the whole 256 KB stays.

### The Parking Garage Analogy

Think of an arena as a multi-storey parking garage. Each floor (pool) only accepts a specific vehicle size — motorbikes on floor 1, sedans on floor 2, SUVs on floor 3. When a car leaves, its slot becomes available for the next car of the same type. The garage stays open as long as *anyone* is parked anywhere in it.

Now imagine end of day. Almost everyone has gone home. But one motorbike is parked on floor 1, and one sedan is parked on floor 7. The garage cannot close. It cannot even consolidate the two remaining vehicles onto one floor — the motorbike won't fit in the sedan slot and vice versa. The whole building stays lit and staffed for two vehicles.

> **A 256 KB arena, pinned by a 28-byte object, retained for hours. That's the geometry.**

### Layer 3: The System Allocator

Above 512 bytes, obmalloc steps aside and the request goes to the system allocator — typically glibc's malloc on Linux. This is where every large numpy buffer, every Pandas DataFrame, every file read, every C extension allocation goes.

The system allocator has its *own* arenas, its *own* bookkeeping, and its *own* fragmentation problems. Worse, glibc malloc by default creates one arena *per thread* up to a multiple of the CPU count, which is how a 4-core Python service with 16 threads can end up holding 64 system arenas it barely uses. Setting MALLOC\_ARENA\_MAX=2 is one of those one-line config changes that can shrink a fleet's RSS by 30%.

And here's the kicker: **jemalloc** and **mimalloc** — both drop-in replacements — outperform glibc malloc on most Python workloads. Not because they're cleverer about cycles or fragmentation, but because they aggressively call madvise(MADV\_DONTNEED) on pages within their arenas, releasing *physical* memory back to the kernel even while keeping the *virtual* mapping. obmalloc does not do this. glibc malloc rarely does. jemalloc does it constantly.

This is why LD\_PRELOAD=libjemalloc.so python service.py can sometimes drop RSS by 40% with no code changes.

### Layer 4: The OS

None of the above is what ps shows. ps shows RSS — resident set size — which is the kernel's count of how many physical pages your process currently has resident in RAM.

This is why your tracemalloc says 50 MB while your dashboard says 600 MB. Tracemalloc sees Layer 1. Your dashboard sees Layer 4. The gap is everything in Layers 2 and 3 — arenas Python and the system allocator are holding but not currently using.

---

### 5. Why Python Can't Compact

You've just seen why a long-running Python process plateaus high. The obvious follow-up: *why can't Python just move those pinned objects together and free the empty arenas?* Java does it. Go does it. .NET does it.

Java has a moving collector. When it runs, it physically relocates live objects to new, densely packed regions and frees the old ones back to the OS. The trick that makes this safe is a layer of indirection: managed code holds *handles* or *references*, not raw pointers. The runtime updates them all when it moves things.

Python made a different choice, three decades ago, that we live with today: **C extensions hold raw** PyObject\* pointers. The entire C API is built on this. NumPy holds them. Pandas holds them. cryptography holds them. The Python interpreter itself holds them in places the language can't see.

![](https://media.licdn.com/dms/image/v2/D5612AQFB21DEJrWi8w/article-inline_image-shrink_1500_2232/B56Z5U.mJWIYAQ-/0/1779542163597?e=1796860800&v=beta&t=CxKooOv7bvtL6GZGrkFVM_BneFP2o7Wz19cPgv_s-1c)

If Python tried to move a PyObject to compact an arena, every C extension still holding a pointer to it would now be holding a pointer to garbage. There is no way to fix this without breaking the entire ecosystem. Every package on PyPI that compiled against the CPython ABI assumes objects don't move. They never have. They never will, not in CPython.

This is the GIL of memory management. It's a constraint we trade away for the most valuable thing CPython has: the ability to call into C, Fortran, Rust, and CUDA with near-zero overhead and a stable, decades-old ABI. The price is that we cannot compact.

---

### 6. The Graph That Fools Everyone

Here is a script that produces the canonical "looks like a leak, isn't a leak" pattern:

Output:

If you ask sys.getsizeof or tracemalloc what Python thinks it's using, you'll get a number close to 15 MB — because Python *does* know the dicts are freed. The 300 MB is real arenas owned by Python that the OS counts toward RSS but Python isn't currently using for live objects.

![](https://media.licdn.com/dms/image/v2/D5612AQGdyvUaLc01UQ/article-inline_image-shrink_1500_2232/B56Z5U.MzNJwAQ-/0/1779542058941?e=1796860800&v=beta&t=2QBlLlSZPpEemUCmQ541nLIupjTYCjoT670_FwXRqvg)

> **Released objects don't shrink the process. They make space inside arenas Python already owns.**

If your graph looks like this — climbed once, plateaued, didn't keep climbing — you do not have a leak. You have an allocator. Stop hunting. Start tuning.

---

### 7. The Pragmatic Fix: Recycle the Worker

Here is the dirty secret of high-traffic Python in production: nobody really solves the fragmentation problem from inside the process. They sidestep it. They run a process supervisor that periodically kills and respawns workers before fragmentation becomes a problem. This is not a workaround — it is the standard, blessed, first-class-supported answer.

**uWSGI:**

**gunicorn:**

Why this works: a fresh process starts with a clean heap. No fragmentation, no pinned objects scattered across arenas, no decade of allocation history. By the time the next worker accumulates that history, this one has already retired. Total memory across the fleet stays bounded.

> **Recycling is not an admission of failure. It is the design.** Treat max-requests and reload-on-rss as standard operational hygiene, the same way you'd treat log rotation. You set them once, you forget about them, and your memory graphs become boring.

---

### 8. A War Story: 4 Boxes, 32 vCPUs, 64GiB, All of It

To make this concrete, a war story from production at scale. At Goibibo, around the Python 2.4 era, our entire user-facing traffic — search, results, booking funnel, the whole consumer surface — was served from **four machines, eight vCPUs each, gevent on uWSGI.** Thirty-two cores, total, for what was at the time one of India's larger travel sites.

It worked. It kept working for years. The relevant choices, in retrospect:

1. **gevent gave us concurrency without fork bombs.** One greenlet per request, thousands per worker, all multiplexed onto one OS thread per process. Memory per "connection" was a stack frame and a coroutine state, not a thread stack. This let one worker hold tens of thousands of in-flight requests without blowing past the per-process arena budget.
2. **We used** reload-on-rss, with jitter on max-requests. Workers recycled both ways: an RSS ceiling that hard-stopped any worker climbing too high, and a request-count threshold with random delta so that workers across the fleet didn't all recycle at the same instant. The RSS graph for the fleet was a gentle sawtooth: each worker climbed for a few minutes, got SIGTERM'd, came back fresh. The aggregate was flat. No alarms.
3. **We never tried to fix fragmentation from inside Python.** We tried, briefly, in the early days. We swapped allocators, tweaked GC thresholds, called gc.collect() aggressively. None of it mattered. The real fix was always upstream: recycle the worker.
4. **The expensive things were kept out of Python.** Caches lived in a dedicated cache tier — not in process. Session state lived in a dedicated store — not in process. Large result sets streamed from the backend, not materialized as Python lists. The process kept a small, hot working set and let the data tier handle the rest.

The story is unremarkable, and that is the point. The mental model — "Python's memory will climb, the workers will recycle, the fleet will be flat" — let us spend our time on actual product work instead of debugging memory graphs.

> **If your memory graph requires explanation, your workers aren't recycling often enough.**

---

### 9. Patterns That Actually Keep Memory Small

Recycling is the safety net. The habits below are the floor — they keep individual workers honest so the recycling has less to do.

**Stream instead of materialize.** The single biggest source of "why is this worker at 2 GB?" is code that pulls a whole result set into a list before processing it. Use generators, iterators, chunked I/O. Not stylistic preferences — the difference between a worker that fits in 200 MB and one that swings to 2 GB.

**Use** \_\_slots\_\_ for objects you create by the million. Every regular instance carries a \_\_dict\_\_ with ~56 bytes of overhead. Slots eliminate it. For a million instances, the difference is roughly 60 MB.

**Be careful with module-level state.** Anything at module top level lives until the process dies. Audit these regularly: module-level dicts, in-memory log buffers, singleton clients with internal caches, @functools.cache (unbounded) on functions taking request-shaped arguments.

**Drop strong references when the work is done.** Reference counting reclaims memory the instant the refcount hits zero — but only if you actually drop the reference.

**Prefer processes for CPU work, threads/greenlets for I/O.** Threads share an address space — they share fragmentation. Processes don't. If your work is genuinely CPU-bound, multiprocessing isolates the memory blast radius of each task.

**Things not worth doing:** Calling gc.collect() manually in request paths. Tuning gc.set\_threshold(). Swapping jemalloc as a first response without measuring.

---

### 10. Before You Say "Leak"

If you still think there's a real leak — the line is climbing across days under steady load, recycling isn't holding it, and the pattern can't be explained by warmup fragmentation — here is the way to investigate. Not a checklist. A flow.

![](https://media.licdn.com/dms/image/v2/D5612AQFHPNrstcF_vg/article-inline_image-shrink_1500_2232/B56Z5U.F4vHwAQ-/0/1779542035514?e=1796860800&v=beta&t=o3TuGCySfLVNmkIxj4i7DzBpkHrehcaVNcS-svLCx-E)

### Tools, by Layer

Once the flow tells you which layer to investigate, the tools are different at each one:

**Layer 1 (app objects):** tracemalloc, objgraph.show\_growth(), objgraph.show\_backrefs(), pympler, memray. *memray* is the modern gold standard — flame-graph profiler that finds 80% of real leaks.

**Layer 2 (obmalloc):** sys.\_debugmallocstats() for internal arena/pool counts, gc.get\_stats(), PYTHONMALLOC=malloc to bypass obmalloc and isolate.

**Layer 3 (system malloc):** MALLOC\_ARENA\_MAX=2 (often the fix), LD\_PRELOAD=libjemalloc.so, valgrind massif for precision, heaptrack for a better UI.

**Layer 4 (OS):** cat /proc/PID/status for VmRSS/VmPeak, cat /proc/PID/smaps for per-mmap breakdown (the gold standard), pmap -x PID, smem -P python for proportional set size.

A useful starting set: memray for Layer 1, sys.\_debugmallocstats() dumped every 5 minutes for Layer 2, cat /proc/$$/status in your healthcheck endpoint for Layer 4.

---

### 11. The Five-Minute Checklist

Before saying the word "leak" in a meeting, run this list:

1. Is the RSS graph *climbing*, or *plateaued at a high number*? Plateau = fragmentation, not a leak.
2. Is max-requests (gunicorn) or reload-on-rss (uWSGI) configured? If not, configure it. Re-evaluate in 24 hours.
3. Does the service have a module-level dict, list, or cache that grows with traffic? Cap it.
4. Are large objects being materialized when they could be streamed? Generators, iterators, cursors.
5. Is tracemalloc's view of the heap also growing? If yes, it's Python code. If no, it's allocator-level — recycle workers and move on.
6. Have you actually compared snapshots, or are you eyeballing a Grafana graph? Compare snapshots before claiming there's a leak.

Most of the time, items 1 and 2 settle the conversation. The remaining 5% deserve real debugging.

> **Bottom line:** Python doesn't leak the way C leaks. It accumulates the way a long-running shared workspace accumulates: most of the mess gets cleaned up, but the floor plan stays the same. The arenas are the floor plan. If the floor plan is bounded, you're fine. If it's not, you have a real leak — and now you know how to find it. If you're not sure, recycle the worker and stop staring at the graph.

---

### 12. In Defense of Python

It would be easy to read this article and conclude that Python is broken. It is not. Everything in here — the arenas, the refusal to compact, the high plateau, the worker recycling — is the *price* Python pays for something we should be careful not to take for granted: **the richest ecosystem of any language for real engineering work.**

Because CPython exposes PyObject\* as a stable, decades-old C ABI, we get NumPy with single-digit-nanosecond array ops. We get Pandas, PyTorch, JAX, TensorFlow, scikit-learn, OpenCV, cryptography, lxml, asyncpg, uvloop, Pillow — every one of which is a thin Python skin over a serious C, C++, Rust, Fortran, or CUDA core. The Python you write is glue. The actual compute lives in the same kind of code your operating system is made of. When you write df.groupby(...).mean(), the bytes never enter the interpreter. That is an extraordinary engineering achievement, and it would not be possible if CPython could move objects around.

This is the trade: we accept that the small-object allocator can't compact, in exchange for the ability to plug the language directly into the world's best numerical, cryptographic, and systems libraries with near-zero overhead. There is no version of Python without this trade.

> **Python's memory model is the receipt for the ecosystem. Don't ask for one without the other.**

And the high plateau? That is what computers do. A long-running C++ service with a manual allocator will fragment its heap in similar ways. A JVM with the G1 collector will hold a large reserved heap proportional to -Xmx, whether or not it's using it. A Go service with GOGC=100 will keep ~2× live heap as headroom. *All long-running runtimes look like this.* Python's particular shape comes from its particular allocator. The shape is not unique to Python.

### The Real Lesson Isn't "Switch Languages"

The thing to take away is not *"Python is bad at memory, use something else"*. The thing to take away is *"every runtime has rules — and engineering excellence is knowing your runtime's rules well enough to work with them, not against them."*

The team that scales Python successfully does not do anything magical. They:

- Set reload-on-rss and max-requests with jitter, and stop arguing about it.
- Stream instead of materialize, by default, everywhere.
- Cap every cache. No exceptions for "we'll add a TTL later."
- Keep state in the right tier — caches in a cache, sessions in a session store, large blobs in object storage — not in the Python process.
- Use \_\_slots\_\_ on hot classes. Use generators on hot loops. Use memoryview on hot buffers.
- Reach for jemalloc when the system allocator is the issue, and not before.
- Profile with memray before guessing.

None of that is novel. None of it is hard. It is, however, the difference between a Python service that runs for years on four boxes and a Python service that gets blamed for "leaks" every other week.

**The technology isn't the bottleneck — the constructs are. The right constructs in any language beat the wrong constructs in a "better" language, every time.**

So when the next memory graph climbs and the next ticket is filed and the next voice in the room says "we should rewrite this in XYZ" — point them at this article, set reload-on-rss, and ship the feature instead.

---

*If this resonated, share it with someone who needs to read it. The next memory graph that climbs in your team — and there will be one — deserves a better conversation than "we have a leak."*
