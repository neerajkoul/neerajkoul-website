---
title: 'It''s Probably Not a Leak: A Field Guide to Python Memory'
description: 'A first-principles guide to CPython reference counting, cyclic GC, allocators, RSS and worker recycling.'
pubDate: '2026-05-23'
category: "Systems & Performance"
readingTime: 19 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/its-probably-not-a-leak-a-field-guide-to-python-memory.svg
sourceImages: []
---

# It's Probably Not a Leak: A Field Guide to Python Memory

*A field guide to CPython memory — from reference counting and cyclic GC to allocator arenas, RSS, native extensions and the production practice of worker recycling.*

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
5. **Reference cycles involving C extensions.** Extension types that own references to other Python objects must participate correctly in CPython's cyclic-GC protocol (`tp_traverse`, and where needed `tp_clear`). If they do not expose those references to the collector, cycles involving them can remain uncollectable.
6. **Globals that grow.** A list at module top level. A logging handler that buffers. A connection pool with no eviction.

Notice what's not on this list: *"the heap is getting bigger."* A growing heap is not a leak. It is a symptom that, on its own, tells you almost nothing. That's the bit we keep forgetting, and the next sections are about why.

---

### 2. What It Looks Like, in Code

Concrete examples of each pattern. If your service has one of these, you have a real leak. If it doesn't, keep reading — the next section is probably what's happening.

**The unbounded cache:**

```python
# module-level — lives for the lifetime of the process
_RESULTS = {}

def expensive(user_id, query):
    key = (user_id, query)
    if key not in _RESULTS:
        _RESULTS[key] = compute(user_id, query)
    return _RESULTS[key]
```




Looks innocent. It is not. There is no eviction, no size cap, no TTL. Every distinct (user\_id, query) permanently retains its result. Swap for functools.lru\_cache(maxsize=...) or cachetools.TTLCache and the leak disappears.

**The forgotten listener:**

```python
class RequestHandler:
    def __init__(self, bus):
        self.bus = bus
        bus.subscribe("shutdown", self.on_shutdown)  # bus now holds a ref to self

    def on_shutdown(self, evt):
        ...
```




Each RequestHandler hands a bound method to the bus. A bound method holds a strong reference to its self. The handler outlives the request because the bus keeps it alive. Fix: unsubscribe in a finally, or use weakref.WeakMethod.

**The closure that ate a megabyte:**

```text
def build_response(huge_payload):
    summary = summarize(huge_payload)

    def later():
        log.info("served %d bytes", len(summary))
        # 'later' captures the entire enclosing frame — including huge_payload

    background_queue.put(later)
    return summary
```



```python
def build_response(huge_payload):
    summary = summarize(huge_payload)

    def later():
        # Both names are referenced by the closure, so both are retained.
        log.info("served %d bytes from payload %d", len(summary), len(huge_payload))

    background_queue.put(later)
    return summary
```

A Python closure does **not** retain the entire enclosing frame. It retains the free variables that the nested function actually references. In this example, both `summary` and `huge_payload` are captured, so the large payload remains reachable. If `later()` referenced only `summary`, the unused `huge_payload` local would not be kept alive merely because it belongs to the same outer function. Multiply retained payloads by request rate and the memory growth becomes obvious.

If your symptom doesn't match any of the patterns above, it almost certainly isn't a leak. So what is it?

---

### 3. Day One of a Python Process

Before we get into allocators and arenas, picture what actually happens when a Python service boots. This is the mental movie every engineer running Python in production should be able to play in their head. If you can play it, the rest of this article becomes obvious. If you can't, every memory graph will keep looking like a leak.

**T+0ms.** The kernel forks your process, maps the Python interpreter binary into memory, sets up a stack and an address space. You're at maybe 3–4 MB RSS. Nothing of yours has run yet. The process is a freshly painted, empty house.

**T+10ms.** Python begins importing. import sys, import os, then the chain of your application: a web framework, an ORM, a JSON library, an HTTP client, a cryptography stack, an observability SDK. Each import does roughly the same thing — read the .pyc from disk and materialize module objects, class objects, function objects, constants and docstrings. Many remain reachable through module and global references for the life of the process; temporary objects created during import can still be reclaimed.

**T+800ms.** Imports are done. Your service has loaded numpy (which mapped its own .so and allocated a few hundred KB of internal state outside Python's view), pandas (much more), and your framework's view registry. You're at 80–150 MB RSS. The graph already looks alarming on a dashboard set up by someone who hasn't seen this movie before. **This is normal.** You haven't served a request. Nothing is wrong.

**T+1s.** First request arrives. Your handler runs. It parses a JSON body, instantiates ORM rows, builds a response, serializes it, returns it. Behind the scenes, CPython's small-object allocator (pymalloc/obmalloc, which we'll cover next) may request another arena from the system allocator when its existing pools cannot satisfy the allocation. On a conventional 64-bit CPython build, a pymalloc arena is 1 MiB; on 32-bit builds it is 256 KiB.

The request finishes. Refcounts drop. Most of those objects are *immediately* freed. The blocks they occupied become available within their pools. A partially occupied arena cannot be returned yet; a completely empty arena can be released to the underlying allocator.

**T+1 minute, 10,000 requests in.** Different requests touch different code paths. A search endpoint returns large result sets. A health check allocates almost nothing. An export endpoint materializes a 4 MB JSON blob. Each one shapes the heap a little differently. Most arenas end up partially used — some 90% full, some 5% full, almost none completely empty.

The RSS graph climbs. Steeply at first, then with a knee, then almost flat. *Not because memory is leaking*, but because Python is building out a working set of arenas large enough to absorb the variation in request sizes without re-allocating from the kernel on every burst.

**T+1 hour, idle.** Traffic dies down. All those objects have been freed. The pools inside arenas are mostly empty. But each arena has one or two long-lived objects scattered across it — a cached compiled regex, a logger handler, an entry in a connection pool. Each of those can keep its containing pool non-empty and therefore prevent that arena from being returned to the OS.

> **The graph is high and flat. Nothing leaked. Python is doing exactly what it was designed to do.**

This is the movie. Every long-running Python service plays it. The shape of the curve — fast climb, knee, plateau — is the signature of an allocator doing its job, not a leak.

---

### 4. How Python Actually Manages Memory

To diagnose anything, you need a working mental model. Python's memory is not one thing — it's a stack of four layers, each with its own job, its own failure modes, and its own diagnostic tools.

![Diagram accompanying 4. How Python Actually Manages Memory](/images/articles/its-probably-not-a-leak-a-field-guide-to-python-memory/image-003.webp)

### Layer 1: Reference Counting, the Engine That Almost Never Stops

```python
def handler(req):
    body = parse(req)        # body refcount: 1
    rows = query(body)       # rows refcount: 1
    response = render(rows)  # response refcount: 1
    return response
    # function exits. local scope dies.
    # body refcount → 0 → destroyed instantly
    # rows refcount → 0 → destroyed instantly
    # response: still refcount 1 (caller has it)
```



Here is a thing about Python that most engineers underweight: **most ordinary object reclamation in CPython happens through reference counting, not cyclic garbage collection.** Each object carries a reference count (typically a pointer-sized field in a conventional 64-bit build). Every assignment, every function argument pass, every container append nudges that count up. Every del, every scope exit, every container pop nudges it down. When it hits zero, *the object is destroyed immediately, deterministically, in the very instruction that decremented it*.


This is fundamentally different from Java or Go. There is no tracing collector that routinely scans the entire Python heap like a moving JVM collector. CPython's cyclic collector does run periodically and can pause execution while it examines tracked containers; that is separate from the immediate reclamation performed by reference counting. **When the last reference goes away, the object's storage can be reclaimed immediately by the allocator. That does not mean the corresponding pages are immediately returned to the OS.**

> **Insight:** In a well-written Python program, the vast majority of memory reclaim happens *without the cycle collector ever firing*. Python is, in practice, a reference-counted runtime with a small auxiliary collector for the rare case of cycles. If your service does not create relevant reference cycles, disabling cyclic GC may have little effect on ordinary reference-counted reclamation - but measure first, and remember that extension types must participate in the GC protocol for their references to be visible to cycle collection. The "GC pause" anxieties of Java do not apply here.

Then what is the cyclic collector for? Its central job is to find unreachable reference cycles. If `a.ref = b` and `b.ref = a`, neither object's reference count reaches zero just because the program drops its external references. The cyclic collector detects and reclaims such unreachable cycles among objects that participate in the GC protocol.

### Layer 2: obmalloc, the Bookkeeper of Small Objects

**Scope note:** this arena-and-pool description is for the conventional GIL-enabled CPython build that uses pymalloc. Free-threaded CPython builds use mimalloc by default, so their allocation path differs.

In the conventional GIL-enabled CPython build, when refcounting frees an object allocated by pymalloc, its block becomes reusable inside obmalloc, CPython's small-object allocator. It does not necessarily go back to the OS. In conventional GIL-enabled CPython builds, pymalloc services small allocations (up to 512 bytes) in the relevant Python memory-allocation domains. It does not mean every allocation made by every extension or native library necessarily passes through obmalloc. Larger requests in those domains use the underlying raw allocator.

![Diagram accompanying Layer 2: obmalloc, the Bookkeeper of Small Objects](/images/articles/its-probably-not-a-leak-a-field-guide-to-python-memory/image-004.webp)

Three things to remember:

1. An **arena** is a memory region obtained from the system allocator. In conventional GIL-enabled CPython builds it is 1 MiB on 64-bit platforms and 256 KiB on 32-bit platforms. It is the unit pymalloc can return to the underlying allocator.
2. A **pool** is a subdivision of an arena. Its size is an implementation detail that varies with the CPython build; every block in a pool belongs to the same size class. Different size classes (8 bytes, 16, 24, … up to 512) use different pools.
3. A **block** is what your PyObject actually sits in.

For Python to give an arena back to the OS, *every single block in every single pool in that arena* must be free. One stubborn live object can keep its pool non-empty; if that prevents all pools in its arena from becoming empty, the arena cannot be returned.

### The Parking Garage Analogy

Think of an arena as a multi-storey parking garage. Each floor (pool) only accepts a specific vehicle size — motorbikes on floor 1, sedans on floor 2, SUVs on floor 3. When a car leaves, its slot becomes available for the next car of the same type. The garage stays open as long as *anyone* is parked anywhere in it.

Now imagine end of day. Almost everyone has gone home. But one motorbike is parked on floor 1, and one sedan is parked on floor 7. The garage cannot close. It cannot even consolidate the two remaining vehicles onto one floor — the motorbike won't fit in the sedan slot and vice versa. The whole building stays lit and staffed for two vehicles.

> **A 1 MiB arena on a conventional 64-bit GIL-enabled build, retained because a small live object prevents its pools from emptying. That's the geometry.**

### Layer 3: The System Allocator

Above 512 bytes, obmalloc steps aside and the request goes to the system allocator — typically glibc's malloc on Linux. This is where every large numpy buffer, every Pandas DataFrame, every file read, every C extension allocation goes.

The system allocator has its *own* arenas, bookkeeping and fragmentation. glibc can create multiple malloc arenas to reduce allocator lock contention; the default arena limit is tied to the online CPU count and is not simply one arena per thread. `MALLOC_ARENA_MAX=2` can reduce retained memory in some multithreaded workloads, but it can also increase allocator contention. Measure the actual process before changing it.

Alternative allocators such as jemalloc and mimalloc can change allocation throughput, fragmentation and resident memory, but neither is universally faster or smaller than glibc for every Python workload. Their page-purging policies differ, and the result depends on allocation sizes, thread count, lifetime patterns and allocator configuration. Treat allocator replacement as a benchmark-driven experiment, not a default fix.

This is why LD\_PRELOAD=libjemalloc.so python service.py can sometimes drop RSS by 40% with no code changes.

### Layer 4: The OS

None of the above is what ps shows. ps shows RSS — resident set size — which is the kernel's count of how many physical pages your process currently has resident in RAM.

This is why a tracemalloc snapshot can report 50 MB while the process RSS is 600 MB. Tracemalloc reports live allocations made through the traced Python memory allocators; RSS includes resident pages retained by allocators, native allocations not tracked by tracemalloc, mapped libraries and other resident memory. The difference is not a single allocator layer, so inspect it rather than assuming every missing byte belongs to obmalloc.

---

### 5. Why Python Can't Compact

You've just seen why a long-running Python process plateaus high. The obvious follow-up: *why can't Python just move those pinned objects together and free the empty arenas?* Java does it. Go does it. .NET does it.

Java has a moving collector. When it runs, it physically relocates live objects to new, densely packed regions and frees the old ones back to the OS. The trick that makes this safe is a layer of indirection: managed code holds *handles* or *references*, not raw pointers. The runtime updates them all when it moves things.

Python made a different choice, three decades ago, that we live with today: **C extensions hold raw** PyObject\* pointers. Native extensions can hold these pointers, as can the interpreter itself. Many extensions rely on an object's address remaining stable for that object's lifetime.

If Python tried to move a PyObject to compact an arena, every C extension still holding a pointer to it would now be holding a pointer to garbage. There is no way to fix this without breaking the entire ecosystem. A large part of the extension ecosystem relies on CPython's non-moving object model. Changing that would require a different contract for extensions that retain raw object pointers.

This is a constraint of CPython's object model and extension ecosystem. C extensions commonly hold `PyObject *` references, and CPython does not move live objects during compaction. The full CPython C API and the Limited API / Stable ABI are distinct; the Stable ABI does not mean every extension uses an opaque, version-independent object interface. The practical cost remains: CPython cannot simply relocate live objects to compact arenas without changing the assumptions made by extensions.

---

### 6. The Graph That Fools Everyone

Here is a script that produces the canonical "looks like a leak, isn't a leak" pattern. It reads **current RSS** from Linux `/proc/self/status`:

```text
import resource

def rss_mb():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024

def burst():
    big = [{"i": i, "x": "a" * 40} for i in range(500_000)]
    return len(big)

print(f"start:    {rss_mb():.1f} MB")
n = burst()
print(f"after:    {rss_mb():.1f} MB")
import gc; gc.collect()
print(f"post-gc:  {rss_mb():.1f} MB")
_ = sum(range(100_000))
print(f"idle:     {rss_mb():.1f} MB")
```



```python
from pathlib import Path
import gc

def rss_mb():
    for line in Path("/proc/self/status").read_text().splitlines():
        if line.startswith("VmRSS:"):
            return int(line.split()[1]) / 1024
    raise RuntimeError("VmRSS not found")

def burst():
    big = [{"i": i, "x": "a" * 40} for i in range(500_000)]
    return len(big)

print(f"start:    {rss_mb():.1f} MB")
n = burst()
print(f"after:    {rss_mb():.1f} MB")
gc.collect()
print(f"post-gc:  {rss_mb():.1f} MB")
_ = sum(range(100_000))
print(f"idle:     {rss_mb():.1f} MB")
```

**What to observe:** RSS rises during the burst. After `burst()` returns, current RSS may fall substantially, or it may remain elevated if allocator arenas or native allocations are retained. That result depends on the CPython build, allocator, allocation pattern and machine; this small script is a measurement harness, not a promise that every run will plateau.

Calling `gc.collect()` does not force pymalloc or the system allocator to return every unused page to the operating system. It only runs cyclic collection; ordinary reference-counted objects have already been reclaimed when their last references disappear.

Do not substitute `resource.getrusage(...).ru_maxrss` here. `ru_maxrss` is the **maximum** resident set size - a high-water mark, not a live RSS reading. It cannot show current RSS falling after a burst. `VmRSS` is the current resident-set measurement exposed by Linux procfs.

A `tracemalloc` snapshot can show far less live traced memory than RSS because it does not count free space retained inside allocator arenas, and it does not automatically trace arbitrary native allocations made directly by external libraries. `sys.getsizeof()` is different again: it reports the shallow size of an individual object, not total process memory.

![Diagram accompanying 6. The Graph That Fools Everyone](/images/articles/its-probably-not-a-leak-a-field-guide-to-python-memory/image-009.webp)

```text
start:    14.2 MB
after:   312.7 MB
post-gc: 308.1 MB     # gc didn't shrink anything visible
idle:    307.9 MB     # still high. no leak. all dicts are gone.
```



> **Released objects don't necessarily shrink the process. They make space inside allocator arenas the process already owns.**

If your graph climbs during warm-up and then plateaus under a steady workload, allocator retention is one plausible explanation - not proof that no leak exists. A leak can also plateau under a bounded workload or cache. Compare live traced allocations, current RSS and the trend under a repeatable steady load before deciding.

---

### 7. The Pragmatic Fix: Recycle the Worker

Here is the dirty secret of high-traffic Python in production: nobody really solves the fragmentation problem from inside the process. They sidestep it. They run a process supervisor that periodically kills and respawns workers before fragmentation becomes a problem. This is not a workaround — it is the standard, blessed, first-class-supported answer.

```ini
[uwsgi]
processes = 8
threads = 1

max-requests = 2000
max-requests-delta = 500

reload-on-rss = 512        # MB; kills worker if RSS exceeds this
evil-reload-on-rss = 768   # MB; SIGKILL if it doesn't go willingly

lazy-apps = true
```



**uWSGI:**

**gunicorn:**



Why this works: a fresh process starts with a new address space and allocator state. Recycling can bound the lifetime of retained allocator state and limit the impact of some leaks, but it does not fix a leak; the replacement worker can repeat the same growth. Set thresholds and jitter based on measured memory and traffic.

> **Recycling is an operational safety valve, not a substitute for diagnosis.** `max-requests` and RSS thresholds can limit worker lifetime and contain memory growth, but their values should be measured and revisited as workload and runtime versions change.

---



```python
# gunicorn configuration
workers = 8
worker_class = "uvicorn.workers.UvicornWorker"

max_requests = 2000
max_requests_jitter = 500   # avoids all workers recycling at once
```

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

```python
# BAD: peak memory = entire result set
rows = cursor.fetchall()
for r in rows:
    process(r)

# GOOD: peak memory = one row
for r in cursor:
    process(r)
```




**Use** \_\_slots\_\_ for objects you create by the million. Every regular instance carries a \_\_dict\_\_ with ~56 bytes of overhead. Slots eliminate it. For a million instances, the difference is roughly 60 MB.

**Be careful with module-level state.** Anything at module top level lives until the process dies. Audit these regularly: module-level dicts, in-memory log buffers, singleton clients with internal caches, @functools.cache (unbounded) on functions taking request-shaped arguments.

**Drop strong references when the work is done.** Reference counting reclaims memory the instant the refcount hits zero — but only if you actually drop the reference.

**Prefer processes for CPU work, threads/greenlets for I/O.** Threads share an address space — they share fragmentation. Processes don't. If your work is genuinely CPU-bound, multiprocessing isolates the memory blast radius of each task.

**Things not worth doing:** Calling gc.collect() manually in request paths. Tuning gc.set\_threshold(). Swapping jemalloc as a first response without measuring.

---

### 10. Before You Say "Leak"

If you still think there's a real leak — the line is climbing across days under steady load, recycling isn't holding it, and the pattern can't be explained by warmup fragmentation — here is the way to investigate. Not a checklist. A flow.

![Diagram accompanying 10. Before You Say "Leak"](/images/articles/its-probably-not-a-leak-a-field-guide-to-python-memory/image-010.webp)

### Tools, by Layer

Once the flow tells you which layer to investigate, the tools are different at each one:

**Layer 1 (app objects):** tracemalloc, objgraph.show\_growth(), objgraph.show\_backrefs(), pympler, memray. *memray* is a useful native-aware allocation profiler that can produce allocation flame graphs; it is not meaningful to assign it a universal percentage of leaks found.

**Layer 2 (obmalloc):** sys.\_debugmallocstats() for internal arena/pool counts, gc.get\_stats(), PYTHONMALLOC=malloc to bypass obmalloc and isolate.

**Layer 3 (system malloc):** MALLOC\_ARENA\_MAX=2 (often the fix), LD\_PRELOAD=libjemalloc.so, valgrind massif for precision, heaptrack for a better UI.

**Layer 4 (OS):** cat /proc/PID/status for VmRSS/VmPeak, cat /proc/PID/smaps for per-mmap breakdown (the gold standard), pmap -x PID, smem -P python for proportional set size.

A useful starting set: memray for Layer 1, sys.\_debugmallocstats() dumped every 5 minutes for Layer 2, cat /proc/$$/status in your healthcheck endpoint for Layer 4.

---

### 11. The Five-Minute Checklist

Before saying the word "leak" in a meeting, run this list:

1. Is RSS still climbing under a repeatable, steady workload, or has it plateaued? A plateau can be allocator retention, a bounded cache, or a leak that has reached a steady state; it is not proof either way.
2. Is max-requests (gunicorn) or reload-on-rss (uWSGI) configured? If not, configure it. Re-evaluate in 24 hours.
3. Does the service have a module-level dict, list, or cache that grows with traffic? Cap it.
4. Are large objects being materialized when they could be streamed? Generators, iterators, cursors.
5. Compare `tracemalloc` snapshots with RSS and native-allocation profiles. Growth in traced Python allocations points toward Python-managed allocations; no growth does not prove the issue is allocator fragmentation, because native libraries and extensions may allocate outside tracemalloc's default domain.
6. Have you actually compared snapshots, or are you eyeballing a Grafana graph? Compare snapshots before claiming there's a leak.

Most of the time, items 1 and 2 settle the conversation. The remaining 5% deserve real debugging.

> **Bottom line:** Python doesn't leak the way C leaks. It accumulates the way a long-running shared workspace accumulates: most of the mess gets cleaned up, but the floor plan stays the same. The arenas are the floor plan. If the floor plan is bounded, you're fine. If it's not, you have a real leak — and now you know how to find it. If you're not sure, recycle the worker and stop staring at the graph.

---

### 12. In Defense of Python

It would be easy to read this article and conclude that Python is broken. It is not. Everything in here — the arenas, the refusal to compact, the high plateau, the worker recycling — is the *price* Python pays for something we should be careful not to take for granted: **the richest ecosystem of any language for real engineering work.**

Because CPython exposes its object model and C API to native extensions, libraries such as NumPy can operate close to native code. The full C API is not the same thing as the Limited API / Stable ABI, and not every extension is built against the latter. We get Pandas, PyTorch, JAX, TensorFlow, scikit-learn, OpenCV, cryptography, lxml, asyncpg, uvloop, Pillow — libraries with substantial C, C++, Rust, Fortran or CUDA implementations beneath their Python interfaces. The Python you write often orchestrates native code. In operations such as `df.groupby(...).mean()`, much of the numerical work is performed in compiled code rather than by Python bytecode, although data and object boundaries still cross the Python/native interface. This integration is an extraordinary engineering achievement, and a moving-object design would require extensions to cooperate with relocation.

This is the trade: we accept that the small-object allocator can't compact, in exchange for the ability to plug the language directly into the world's best numerical, cryptographic, and systems libraries with near-zero overhead. This describes conventional CPython's current object model, not every Python implementation; other implementations can make different memory-management choices.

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
