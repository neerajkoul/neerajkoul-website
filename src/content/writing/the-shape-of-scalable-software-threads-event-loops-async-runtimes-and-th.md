---
title: The Shape of Scalable Software - Threads, Event Loops, Async Runtimes, and
  the Physics of Waiting
description: A first-principles exploration of waiting, threads, I/O multiplexing, event loops, async runtimes, kernel scheduling and hardware constraints.
pubDate: '2026-03-11'
category: "Systems & Performance"
readingTime: 52 min read
featured: false
status: published
tags:
- the-physics-of-computing
cover: /images/writing/the-shape-of-scalable-software-threads-event-loops-async-runtimes-and-th.svg
sourceImages: []
---

# The Shape of Scalable Software - Threads, Event Loops, Async Runtimes, and the Physics of Waiting

### Introduction

Modern software systems handle millions of requests, thousands of connections, and massive amounts of data flowing through distributed infrastructures. Yet beneath the complexity of microservices, orchestration systems, and cloud platforms lies a much simpler question: ***how do we handle waiting efficiently?***

Computers today are extraordinarily fast, but most real-world software spends far more time waiting for external systems than performing computation. Waiting for network responses, disk operations, database queries, and remote services dominates the lifecycle of nearly every request that enters a server.

Over the past several decades, the way engineers represent and manage this waiting has evolved dramatically.

- Early systems relied heavily on threads,
- later systems embraced event-driven architectures,
- and modern runtimes now employ lightweight tasks and sophisticated schedulers that operate largely in user space.

This essay explores that evolution.

Rather than focusing on frameworks or APIs, it attempts to build an understanding of the **fundamental mechanics of scalable software systems**.

- The goal is to understand why certain concurrency models emerged, what physical constraints they respond to, and how modern systems align their abstractions with the behavior of the underlying machine.

---

### A Short Disclaimer

This is a **long-form essay**.

It intentionally takes a slow and foundational approach to the subject. Many concepts are explained from first principles and revisited from multiple perspectives so that the underlying mechanics become intuitive rather than memorized.

***If you are looking for quick recipes or framework-specific guidance, this may not be the right article.***

However, if you are interested in understanding **why scalable systems behave the way they do**, and how concurrency models evolved in response to real machine constraints, the material here should provide a useful reference.

***The goal is not brevity, but clarity.***

---

### How This Essay Is Structured

This article is written as an **evolutionary narrative**.

Rather than presenting isolated topics, the discussion follows the historical and conceptual progression through which engineers gradually discovered the limitations of early concurrency models and developed better ones.

Each section builds on ideas introduced in earlier sections. The intent is to develop intuition layer by layer, much like peeling back the layers of a system until its underlying mechanics become visible.

The journey begins with the physics of waiting in modern computer systems and gradually moves through the following stages:

- the early thread-based concurrency model
- the limitations of thread-per-request architectures
- the emergence of I/O multiplexing
- the rise of event-driven systems
- asynchronous programming and state machines
- runtime schedulers and lightweight tasks
- the deeper hardware realities that influence system behaviour

By the end, we will follow the complete life of a request as it travels through the machine -from network card to kernel to runtime to application code.

---

### Table of Contents

### Part I – The Physics of Waiting

- **1.1** The Latency Ladder of Computers
- **1.2** Why Servers Spend Most of Their Time Waiting
- **1.3** The First Concurrency Model: Threads
- **1.4** The Illusion of Simplicity

### Part II – The Hidden Cost of Threads

- **2.1** What a Thread Actually Is
- **2.2** Thread Stack Memory and the Scalability Problem
- **2.3** Context Switching: The Invisible CPU Tax
- **2.4** The Growing Burden on the Kernel Scheduler
- **2.5** The C10K Problem
- **2.6** The Turning Point

### Part III – Waiting Should Not Require a Thread

- **3.1** Blocking I/O and Sleeping Threads
- **3.2** I/O Multiplexing: select() and poll()
- **3.3** epoll and Event Notification
- **3.4** The Emergence of a New Architecture

### Part IV – The Event Loop

- **4.1** The Birth of the Event Loop - Architecture
- **4.2** Event-Driven Servers in Practice
- **4.3** When Control Flow Becomes Fragmented
- **4.4** The Callback Problem — Callback Hell
- **4.5** The Search for a Better Abstraction

### Part V – Asynchronous Programming

- **5.1** The Desire for Sequential Thinking
- **5.2** Futures and Promises
- **5.3** The Arrival of async and await
- **5.4** Async Functions Are State Machines
- **5.5** Tasks Instead of Threads
- **5.6** Why This Matters

### Part VI – Runtime Scheduling

- **6.1** Kernel Threads vs. Runtime Tasks
- **6.2** Cooperative Scheduling
- **6.3** Lightweight Concurrency
- **6.4** The Go Scheduler and Work Stealing
- **6.5** Handling I/O in Runtime Schedulers
- **6.6** The Emergence of Modern Concurrency

### Part VII – Hardware Realities

- **7.1** Interrupts and Network Interfaces
- **7.2** The Kernel Network Stack
- **7.3** The Full Life of a Request
- **7.4** CPU Pipelines and Stall Cycles
- **7.5** NUMA and Memory Locality
- **7.6** Cache Coherence and Shared State
- **7.7** Aligning Software with Hardware

### Part VIII – Threads in Modern Systems

- **8.1** Threads Never Really Disappeared
- **8.2** Thread Pools
- **8.3** Blocking Boundaries in Async Systems
- **8.4** Thread Explosion in Microservices
- **8.5** Circuit Breakers and Thread Isolation
- **8.6** Hybrid Architectures
- **8.7** Circuit Breakers, Executors, and Thread Explosion

### Part IX – Cognitive Models and Tradeoffs

- **9.1** Why Developers Still Prefer Threads
- **9.2** The Cognitive Cost of Async Systems

### Part X – The Future of Concurrency

- **10.1** The Continuing Evolution of I/O
- **10.2** Kernel Bypass Networking
- **10.3** io\_uring and the Evolution of Linux I/O
- **10.4** From C10K to C10M
- **10.5** Hardware Trends and Their Impact
- **10.6** The Next Layer of Abstractions
- **10.7** The Enduring Principle

### Part XI - Closing Reflections

- **11.1** The Long Arc of Concurrency
- **11.2** Waiting Is the Real Problem
- **11.3** The Shape of Scalable Systems
- **11.4** Closing Reflection

### Part XII - Master Diagrams

- **12.1** The Evolution of Scalable Concurrency
- **12.2** The Life of a Request
- **12.3** Concurrency Models Compared

---

## Part I – The Physics of Waiting

### 1.1. The Latency Ladder of Computers

At first glance, computers appear unbelievably fast.

Modern processors operate at several gigahertz, meaning they can execute billions of cycles every second. Arithmetic operations often complete in a single cycle. Even moderately complex instructions execute in just a handful of cycles.

From this perspective, computation itself is rarely the bottleneck in modern systems.

The real bottleneck lies elsewhere.

- It lies in **latency**.

To understand this, it helps to examine the rough latency of different operations inside a computer system.

```text
CPU register access        ~1 cycle
L1 cache                   ~4 cycles
L2 cache                   ~12 cycles
L3 cache                   ~40 cycles
Main memory                ~200 cycles
SSD access                 ~100,000 cycles
Network round trip         ~1,000,000+ cycles
```



These numbers are not exact, but they illustrate an important hierarchy.

- As we move away from the CPU core, latency increases dramatically.
- Accessing a value already stored in a CPU register is nearly instantaneous. Accessing data from L1 cache is only slightly slower.
- But by the time we reach main memory, the delay has increased by two orders of magnitude.
- And once a request leaves the machine entirely and travels across a network, the latency becomes millions of cycles.

From the CPU’s perspective, the outside world moves in slow motion.

---

### The Three Common Concurrency Models

The evolution of concurrency is easier to understand when we separate the application-level request from the operating-system thread that executes it. These models do not change the physical latency of a database or network operation. They change what the program keeps occupied while that operation is pending.

![A conceptual comparison of thread-per-request, event-loop and asynchronous-runtime concurrency models](/images/diagrams/concurrency-models.svg)

In a thread-per-request design, a request commonly owns a thread while it blocks. An event-loop design centralises readiness notification and runs callbacks or handlers for work that can make progress. An asynchronous runtime adds a task abstraction and schedules runnable tasks over a smaller pool of operating-system threads. The details vary by runtime, but the underlying question remains the same: how much execution state must remain resident while a request waits?

### Visualizing the Latency Pyramid


It is often helpful to visualize these latencies as a pyramid.

```text
                 CPU Registers
                  (1 cycle)
                     ▲
                   L1 Cache
                  (~4 cycles)
                     ▲
                   L2 Cache
                 (~10-15 cycles)
                     ▲
                   L3 Cache
                  (~40 cycles)
                     ▲
                     RAM
                  (~200 cycles)
                     ▲
                    Disk
               (~100,000 cycles)
                     ▲
                   Network
              (~1,000,000+ cycles)
```



*Each layer represents a dramatic increase in latency.*

- The further an operation travels away from the CPU, the longer the processor must wait before it can continue executing the program.
- This hierarchy has a profound impact on how scalable systems must be designed.

> Because while CPUs are incredibly fast, **most useful work requires interacting with systems that are far slower**.

---

### 1.2. Why Servers Spend Most of Their Time Waiting

Let us consider a typical request handled by a modern backend service.

A client sends an HTTP request.

The server processes the request and may perform several operations:

- validate the request
- query a database
- call a downstream service
- fetch data from a cache
- write logs
- send a response

At a conceptual level, this sequence appears simple.

```text
receive request
query database
call service
send response
```



But each of these steps introduces latency.

- The database query may take a few milliseconds.
- The downstream service may require another network round trip.
- The cache lookup may require memory access or disk access.
- Even if each individual operation seems fast in human terms, the CPU perceives them differently.

Suppose a database query takes 3 milliseconds.

- A CPU running at 3 GHz executes roughly three billion cycles per second.
- Three milliseconds therefore correspond to approximately **nine million CPU cycles**.
- During those nine million cycles the CPU could have executed an enormous amount of work.
- ***Instead, it waits.***

If the architecture dedicates an entire thread to that request during the waiting period, the system consumes resources while performing no computation.

Multiply this pattern across thousands of concurrent requests and something important becomes clear.

> Most servers are not limited by computation. They are limited by **how efficiently they handle waiting**.

---

### 1.3. The First Concurrency Model: Threads

In early server architectures, the most natural solution to waiting was the **thread**.

- The idea was simple and intuitive.
- Each incoming request would be handled by its own thread of execution.
- If one thread blocked while waiting for I/O, another thread could run.

Conceptually, the architecture looked like this:

```text
Request 1 → Thread 1
Request 2 → Thread 2
Request 3 → Thread 3
Request 4 → Thread 4
```



Each thread executed a sequential flow of operations.

```text
read request
process request
query database
write response
```



This model had several advantages.

- First, it matched the mental model of most programmers. Each thread behaved as if it owned the CPU. Code could be written in a straightforward sequential style.
- Second, operating systems already provided thread scheduling mechanisms. The kernel scheduler ensured that multiple threads could share CPU cores efficiently.
- Third, blocking operations became simple to reason about. If a thread blocked while waiting for a database response, the operating system could simply run another thread.

For small systems and modest workloads, this model worked remarkably well.

Many early web servers and application frameworks relied heavily on threads.

> However, as systems began to handle larger numbers of concurrent connections, the limitations of this model gradually became apparent.

---

### 1.4. The Illusion of Simplicity

Threads provide a convenient illusion.

- They allow programmers to write code as though each request is the only thing happening in the system.
- But beneath this illusion lies a complex set of mechanisms inside the operating system.
- Each thread requires memory.
- Each thread must be tracked by the kernel scheduler.
- Each blocked thread consumes resources even when it is idle.

*For small numbers of threads, these costs remain manageable.*

But as concurrency increases into the thousands or tens of thousands, the illusion begins to break.

- The operating system must manage a growing number of sleeping and waking threads.
- Context switches become frequent.
- Memory consumption grows.
- And eventually, the system begins to spend more time managing threads than performing useful work.

---

### The Next Question

At this point in the story, we arrive at an important turning point.

- Threads solved the first concurrency problem: allowing multiple operations to proceed while others waited.
- But threads introduced their own costs.

The next part of our journey explores those costs in detail.

- To understand why modern systems evolved toward event-driven architectures and asynchronous runtimes, we must first examine the hidden mechanics of threads themselves.
- What exactly is a thread?
- Why does it consume so much memory?
- And why do thousands of threads eventually overwhelm the operating system scheduler?

These questions lead us into the next section of the essay.

---

## Part II – The Hidden Cost of Threads

### 2.1 What a Thread Actually Is

At the level of programming languages, a thread appears deceptively simple.

- A thread is often described as "**an independent flow of execution**".

From the programmer’s perspective it behaves like this:

```text
thread A → handles request A
thread B → handles request B
thread C → handles request C
```



- Each thread runs its own code.
- If one thread blocks, the operating system schedules another.

This mental model is convenient, but it hides the reality of what a thread actually represents inside the system.

- *A thread is not merely a logical construct. It is a* ***kernel-managed execution context****.*

Each thread contains several pieces of state that the operating system must maintain. Stack reservation and commit behaviour are OS-, runtime- and configuration-dependent; the common 1-8 MiB range is not a universal per-thread physical-memory cost.

These include:

- CPU register state
- stack memory
- instruction pointer
- scheduler metadata
- thread-local storage
- kernel bookkeeping structures

The thread essentially represents a **complete snapshot of a running computation**.

- Whenever the operating system pauses one thread and runs another, it must preserve and restore this state.
- This process is known as a **context switch**, which we will examine shortly.

But before we reach that point, we must examine the most significant resource associated with each thread - ***The stack.***

---

### 2.2. Thread Stack Memory and the Scalability Problem

Every thread has a stack. The stack stores the execution frames of function calls.

It contains:

- local variables
- return addresses
- function arguments
- temporary values

Each time a function is called, *a new stack frame is pushed onto the stack*. When the function returns, *the frame is popped*.

To ensure the program never runs out of stack space during deep call chains, operating systems allocate **a fixed amount of stack memory per thread**.

Typical defaults look like this.

```text
Linux pthread thread     ~8 MB stack
Java thread              ~1 MB stack
Rust thread              ~2 MB stack
Windows thread           ~1 MB stack
```



These numbers are surprisingly large.

- The reason is safety.
- The operating system must reserve enough stack space to ensure that deep call stacks do not overflow unexpectedly.
- But this reservation introduces a hidden scalability constraint.

Let us examine a simple example.

- Suppose a Java server handles ten thousand concurrent requests using a thread-per-request model.
- Each thread reserves roughly one megabyte of stack space.

The total memory requirement becomes:

```text
10,000 threads × 1 MB = 10 GB
```



*This memory is reserved even if most of the stack remains unused.*

If the system uses Linux pthreads with the default eight megabyte stack, the requirement becomes:

```text
10,000 threads × 8 MB = 80 GB
```



At this point the concurrency model itself becomes the limiting factor.

- The server may run out of memory before it runs out of CPU capacity.
- This is the first major crack in the thread abstraction.
- Threads consume significant memory even when idle.

---

### Visualizing Stack Allocation

```text
Thread 1   → [ 1 MB stack reservation ]
Thread 2   → [ 1 MB stack reservation ]
Thread 3   → [ 1 MB stack reservation ]
Thread 4   → [ 1 MB stack reservation ]
...
Thread N   → [ 1 MB stack reservation ]
```

The difference becomes clearer when visualized.

```text
Thread 1   → [ 1 MB stack ]
Thread 2   → [ 1 MB stack ]
Thread 3   → [ 1 MB stack ]
Thread 4   → [ 1 MB stack ]
...
Thread N   → [ 1 MB stack ]
```



- Each thread carries its own stack regardless of whether it is actively executing or simply waiting for I/O.
- This design made sense in an era where servers handled hundreds of connections.
- But once servers began handling tens of thousands of connections, the memory cost became difficult to ignore.

---

### 2.3. Context Switching: The Invisible CPU Tax

Memory is only one part of the cost of threads.

- ***The second cost lies in the scheduler.***

When multiple threads share a CPU core, the operating system must repeatedly decide which thread runs next.

- Switching between threads requires saving and restoring execution state.

The process looks roughly like this:

1. Save registers of the currently running thread
2. Save instruction pointer and stack pointer
3. Update scheduler data structures
4. Load registers of the next thread
5. Restore its instruction pointer
6. Resume execution

This process is known as a **context switch**.

- Context switches are not free.
- A context switch has costs beyond saving registers: scheduler work, cache and TLB effects, and lost locality. The cost varies widely with hardware, kernel, address-space changes and workload; there is no single cycle count that applies to every switch.
- That may not seem large in isolation.
- But consider a server handling thousands of threads that frequently block and wake.
- Each time a thread blocks on I/O, the scheduler must run another thread.
- Each time the I/O completes, the scheduler must wake the blocked thread.

Under sufficiently high concurrency and wake-up rates, a system can perform very large numbers of context switches. The actual rate depends on workload, blocking behaviour, scheduler policy and hardware; millions per second is not a default consequence of having many threads.

At that point the CPU begins to spend a measurable fraction of its time doing nothing but switching contexts.

> Instead of executing useful work, the system repeatedly performs bookkeeping.

---

### A Simplified Timeline

```text
Thread A running
      │
      ▼
Thread A blocks on I/O
      │
      ▼
Scheduler switches
      │
      ▼
Thread B running
      │
      ▼
Thread B blocks
      │
      ▼
Scheduler switches
      │
      ▼
Thread C running
```




As the number of threads increases, this pattern becomes more frequent.

> Eventually the scheduler itself becomes a bottleneck.

---

### 2.4. The Growing Burden on the Kernel Scheduler

The operating system scheduler is responsible for deciding which thread runs on which CPU core.

This decision involves several considerations:

- fairness between threads
- thread priorities
- CPU utilization
- load balancing across cores

For a small number of threads, these decisions are inexpensive.

- But as the number of threads grows, the scheduler must maintain and update increasingly complex data structures.
- Each thread must be tracked.
- Each sleeping thread must be woken when its I/O completes.
- Each runnable thread must be inserted into the scheduler’s run queue.

At large scales, the scheduler begins to spend significant time managing these structures.

The system enters a state sometimes called ***scheduler thrashing****.*

> The CPU spends more time deciding what should run than actually running useful code.

---

### 2.5. The C10K Problem

By the late 1990s, these limitations had become difficult to ignore.

- Servers were beginning to handle increasing numbers of concurrent network connections.

Engineers posed a challenge:

- Could a single server handle **ten thousand simultaneous connections**?

At the time, this was considered ambitious.

- The problem became known as the **C10K problem**.
- Many early server architectures struggled to achieve this goal.
- The primary obstacle was the thread-per-connection model.

Thousands of threads introduced:

- massive memory usage
- heavy scheduler overhead
- constant context switching

The system became overwhelmed by the mechanics of concurrency itself.

> Ironically, the hardware was capable of handling the workload. But the software abstractions were not.

---

### 2.6. The Turning Point

The C10K problem forced engineers to rethink a fundamental assumption.

For years, concurrency had been represented using threads.

- But threads were designed primarily for **parallel computation**, not for **massive numbers of waiting I/O operations**.

When engineers examined real server workloads, they discovered something striking:

- ***Most threads were not doing work. They were waiting.***
- Waiting for network packets.
- Waiting for database responses.
- Waiting for disk operations.

Yet each waiting operation consumed a thread.

- This realization led to a profound shift in thinking.
- Perhaps waiting did not need a thread at all.
- Perhaps a small number of threads could monitor many I/O operations simultaneously.

This idea led to the next stage in the evolution of scalable server design.

- The concept of **I/O multiplexing**.

And with it, the birth of *event-driven architectures.*

In the next section we will explore how operating systems began providing mechanisms that allow a single thread to monitor thousands of sockets efficiently.

This development marked one of the most important turning points in the design of scalable network systems.

---

## Part III – Waiting Should Not Require a Thread

### 3.1. Blocking I/O and Sleeping Threads

To understand how scalable systems evolved beyond threads, we must first look closely at the behavior of blocking I/O.

In the traditional programming model, reading data from a network socket is done using a system call such as:

```text
read(socket)
```



If data is already available in the socket buffer, the kernel copies the data into the application's memory and returns immediately.

- But if the socket buffer is empty, the kernel has nothing to return.
- In a blocking I/O model, the kernel simply **puts the calling thread to sleep**.

This behavior is convenient for programmers. The code appears simple and sequential.

```text
request = read(socket)
process(request)
write(response)
```



But beneath this simplicity lies an important mechanism inside the operating system.

When the thread callsread() and no data is available, the kernel performs several actions:

1. The thread is removed from the scheduler's runnable queue.
2. The thread is placed into a waiting state associated with the socket.
3. The scheduler selects another thread to run.

At this point the thread becomes dormant.

- It consumes no CPU time, but it still occupies memory and scheduler state.
- Eventually, when a packet arrives for that socket, the kernel wakes the sleeping thread and places it back into the scheduler's runnable queue.
- The scheduler eventually runs the thread again, and the read() call returns with the newly available data.

*This design works well for small numbers of threads. But as concurrency increases, the inefficiency becomes obvious.*

If a server handles ten thousand connections using blocking I/O, it may end up with ten thousand threads sleeping simultaneously.

> Even though the system is mostly waiting, the kernel must still maintain state for every one of those threads.

---

### 3.2. I/O Multiplexing: select() and poll()

The inefficiency of sleeping threads led engineers to ask a fundamental question.

- Instead of dedicating one thread to each connection, what if a single thread could wait for **many I/O events simultaneously**?

Consider a server managing thousands of sockets.

- Most of the time, only a small fraction of those sockets have incoming data.
- The majority are idle.
- In the thread-per-connection model, each idle socket still consumes a thread.

But if the system could monitor all sockets from a single thread, it would only need to wake that thread when **any socket becomes active**.

- This idea gave rise to **I/O multiplexing**.

I/O multiplexing allows a program to monitor many file descriptors at once and wait until one or more of them becomes ready.

- Instead of blocking on a single socket, the program blocks on a **set of sockets**.

The operating system provides mechanisms for waiting on readiness or completion events. `select`, `poll`, `epoll`, kqueue and IOCP differ in API and scaling characteristics; they are not interchangeable implementations of one mechanism.

- The earliest mechanisms were the select() and poll() system calls.

---

### select() – The First Multiplexer

The select() system call was one of the earliest mechanisms for monitoring multiple file descriptors.

Conceptually, select() works like this:

```text
select(read_set, write_set, timeout)
```



- The application provides a set of sockets it wants to monitor.
- The kernel examines those sockets and blocks until one or more becomes ready.
- When data arrives on any socket, the call returns and indicates which sockets are ready for reading or writing.
- This allows a single thread to manage many connections.

A simplified server loop might look like this:

```text
while true:
    ready_sockets = select(sockets)

    for socket in ready_sockets:
        handle(socket)
```



At first glance this appears to solve the thread explosion problem.

- Instead of one thread per connection, a single thread can handle thousands of sockets.
- But select() has a significant limitation.
- Each time the function is called, the kernel must examine **every socket in the list**.
- If a server monitors ten thousand sockets, the kernel must scan all ten thousand every time select() runs.
- This means the cost of the operation grows linearly with the number of connections.

This complexity is often described as:

```text
O(n)
```



where nis the number of monitored sockets.

> As servers began handling tens of thousands of connections, this scanning overhead became expensive.

---

### poll() – A Small Improvement

The poll() system call was introduced as a more flexible alternative to select().

- Its interface avoids some limitations of select(), such as the fixed size of file descriptor sets.
- However, the fundamental behaviour remains similar.
- Each call to poll() still requires the kernel to scan all monitored descriptors.
- The complexity remains proportional to the total number of sockets.

For moderately sized systems this was acceptable. But for very large systems, engineers began searching for something more scalable.

The solution arrived in the early 2000s.

---

### 3.3. epoll and Event Notification

Linux introduced a mechanism called **epoll** designed specifically to handle large numbers of concurrent connections efficiently.

- The key idea behind epoll is simple but powerful.
- Instead of asking the kernel repeatedly which sockets are ready, the application registers its interest in certain sockets once.
- The kernel then tracks those sockets internally.
- When an event occurs, such as data arriving on a socket, the kernel records the event and notifies the application when it calls epoll\_wait().

Internally, epoll maintains two important data structures.

```text
Registered sockets   → Red-black tree
Ready events         → Ready list
```



- When the application registers a socket with epoll, the kernel inserts it into a red-black tree that tracks all monitored descriptors.
- When activity occurs on a socket, the kernel places that socket into a **ready list**.

Later, when the application calls:

```text
epoll_wait()
```



- the kernel returns the sockets that are currently in the ready list.

The critical difference between epoll and earlier mechanisms is that the kernel does **not need to scan all sockets each time**.

- Instead, it simply returns the sockets that have become active.
- This changes the complexity dramatically.
- Instead of work proportional to the total number of connections, the work becomes proportional to the number of **active events**.
- This distinction is crucial for scalability.

> In real systems, only a small fraction of connections are active at any given moment.

---

### Visualizing epoll

```text
Registered sockets

socket1
socket2
socket3
socket4
socket5
socket6
socket7

       │
       │ activity
       ▼

Ready list

socket3
socket7
```



```text
Registered sockets: socket1 socket2 socket3 socket4 socket5 socket6 socket7
                                  │
                                  │ activity
                                  ▼
Ready list:                    socket3 socket7

epoll_wait() returns ready events rather than asking the application
to process every registered socket on each wake-up.
```

When epoll\_wait() is called, only socket3 and socket7 are returned. The other sockets require no processing.

---

### 3.4. The Emergence of a New Architecture

Once epoll and similar mechanisms became available, a new architecture began to emerge.

- Instead of creating thousands of threads, servers could run a small number of threads that monitored many sockets simultaneously.

The core structure of such a server looked like this:

```text
while true:

    events = epoll_wait()

    for event in events:
        handle(event)
```



- This pattern became known as the **event loop**.
- The server sleeps until something interesting happens.
- When events arrive, it processes them.
- Then it returns to sleep.

> This simple loop proved to be extraordinarily powerful. It allowed servers to handle tens of thousands of connections using only a handful of threads.

---

### The Next Evolution

The event-driven model solved one of the largest scalability problems of thread-per-request architectures.

- But it introduced a new challenge.
- Programs structured around event loops often required developers to break logic into many small callbacks.
- Instead of writing sequential code, developers had to express control flow through event handlers.
- For complex systems, this became difficult to manage.

The industry began searching for a way to preserve the efficiency of event-driven architectures while restoring the readability of sequential code.

- This search led to the development of **asynchronous programming models**.

And that is where the story continues.

In the next section we will explore how constructs such as futures, promises, and async/await allow developers to write code that looks synchronous while actually executing on top of event-driven runtimes.

---

## Part IV – The Event Loop

### 4.1. The Birth of the Event Loop - Architecture

Once mechanisms like epoll became available, a new style of server architecture began to appear.

- *Instead of creating a thread for every connection, a server could run a small number of threads that monitored many sockets simultaneously.*

The core of this architecture is extremely simple.

```text
while true:

    events = epoll_wait()

    for event in events:
        handle(event)
```



- This loop waits for activity on any monitored socket.
- When an event occurs, such as data arriving on a connection, the loop wakes up and processes the event.
- After handling the event, the loop returns to waiting.
- This structure is known as the **event loop**.
- It forms the foundation of many high-performance servers.

---

### Visualizing the Event Loop

```text
                 Event Loop
                     │
                 epoll_wait()
                     │
             ┌───────┼─────────┐
             │       │         │
          socket1  socket2   socket3
             │       │         │
          clientA  clientB   clientC
```




- A single event-loop thread can monitor many sockets, provided callbacks do not block and the work per event remains bounded.
- Most of the time the thread is asleep inside epoll\_wait().
- When events occur, the loop wakes and processes them.

This model can dramatically reduce the number of threads required for workloads dominated by many mostly-idle connections. It does not eliminate the need for threads to run CPU work or isolate blocking operations.

- Instead of thousands of threads, a server may run only a handful.

---

### 4.2. Event-Driven Servers in Practice

The event loop architecture became the foundation of several widely used systems.

Notable examples include:

- **Nginx**
- **Redis**
- **Node.js**
- **HAProxy**

Although these systems differ in purpose, they share a similar structural pattern.

A simplified event-driven server might look like this:

```text
while true:

    events = epoll_wait()

    for event in events:

        if event.type == READ:
            data = read(event.socket)
            process(data)

        if event.type == WRITE:
            write(event.socket)
```



- Each iteration of the loop processes whatever events have occurred.
- Connections remain open and idle until activity appears.

This model works particularly well for network servers where thousands of clients may be connected simultaneously but only a small subset are actively sending requests at any moment.

- By avoiding thousands of sleeping threads, event-driven systems can achieve far greater scalability.

But this architecture introduces a new kind of complexity.

---

### 4.3. When Control Flow Becomes Fragmented

In a traditional thread-based program, the flow of execution is straightforward.

A request handler might look like this:

```text
request = read(socket)
data = query_database(request)
write(socket, data)
```



- The program reads like a story.
- First read the request.
- Then query the database.
- Then send the response.

In an event-driven system, the same logic must be broken into pieces.

- Instead of blocking operations, the program registers callbacks that execute when events occur.

The flow now looks something like this:

```text
on_socket_read():
    parse_request()
    query_database_async()

on_database_response():
    prepare_response()
    send_response_async()

on_socket_write_ready():
    write_response()
```



- The sequential story has been fragmented into multiple event handlers.
- Understanding the full flow requires mentally connecting these pieces.
- As systems grew more complex, this fragmentation became increasingly difficult to manage.
- Developers began referring to this phenomenon as **callback hell**.

---

### 4.4. The Callback Problem - Callback Hell

*Callback hell arises when asynchronous logic becomes deeply nested.*

Consider an example involving multiple asynchronous operations.

```text
read_request(socket, function(request):

    query_database(request, function(data):

        call_remote_service(data, function(result):

            write_response(socket, result)
        )
    )
)
```



- Each asynchronous step introduces another level of callbacks.
- The resulting code becomes harder to read, harder to maintain, and harder to reason about.
- Error handling becomes particularly messy.
- Simple control flow constructs like loops and conditionals become difficult to express across asynchronous boundaries.
- The event-driven architecture had solved the scalability problem.
- But it had introduced a **cognitive problem**.

---

### 4.5. The Search for a Better Abstraction

*Developers wanted the efficiency of event-driven systems, but they also wanted the clarity of sequential code.*

Ideally, a program would look like this:

```text
request = await read(socket)
data = await query_database(request)
response = await call_service(data)
await write(socket, response)
```



- The code reads sequentially.
- But the underlying operations remain asynchronous.
- The thread does not block while waiting for I/O.
- Achieving this illusion required a new abstraction.
- That abstraction eventually arrived in the form of **asynchronous programming models** built on top of event loops.

These models introduced concepts such as:

- futures
- promises
- tasks
- suspension points

Most importantly, they introduced the async and await keywords that allow asynchronous code to be written in a style that resembles synchronous code.

- But behind the scenes, the system is still driven by events.
- The compiler transforms asynchronous functions into **state machines** that resume execution when events occur.

*This development marked the next major step in the evolution of scalable software systems.*

---

### The Next Layer of the Story

At this point in the narrative, we have reached a fascinating stage in the evolution of concurrency.

- Threads solved the problem of blocking operations but introduced heavy resource costs.
- Event-driven architectures eliminated thousands of threads but introduced fragmented control flow.

The next evolution sought to combine the best of both worlds.

- Programs would appear sequential to the developer.
- But under the hood, they would execute asynchronously on top of event loops.

Understanding how this works requires examining the mechanics of asynchronous programming itself.

In the next section we will explore how constructs such as futures, promises, and async/await transform sequential code into event-driven state machines.

---

## Part V – Asynchronous Programming and State Machines

### 5.1. The Desire for Sequential Thinking

By the time event-driven servers became common, a new tension had emerged in software design.

- Event-driven systems were efficient.
- They could handle thousands or even millions of concurrent connections with relatively few threads.
- But writing programs in this style was difficult.
- Control flow became fragmented across many callbacks.

A simple request flow that once looked like this:

```text
request = read(socket)
data = query_database(request)
response = call_service(data)
write(socket, response)
```



now had to be expressed through a series of asynchronous callbacks.

```text
read(socket, function(request):

    query_database(request, function(data):

        call_service(data, function(response):

            write(socket, response)
        )
    )
)
```



This style of programming quickly became difficult to maintain.

As more asynchronous steps were added, the code grew deeper and harder to follow.

- Developers began referring to this pattern as **callback hell**.
- The problem was not performance.
- Event-driven systems scaled extremely well.
- The problem was **human comprehension**.
- Programs had become difficult to reason about.

---

### 5.2. Futures and Promises

The first attempt to solve this problem introduced abstractions called **futures** and **promises**.

- A future represents a value that will become available later.
- Instead of blocking until the result arrives, a function returns immediately with a future object representing the eventual result.

Conceptually, it looks like this:

```text
future = query_database_async(request)
```



- The program can continue executing while the database query runs in the background.
- When the result becomes available, the future is fulfilled.

Callbacks can be attached to the future:

```text
future.then(function(result):
    process(result)
)
```



- Promises are closely related.
- A promise represents the mechanism used to fulfill a future.
- Together, futures and promises allow asynchronous results to propagate through a program without blocking threads.
- This abstraction improved the structure of asynchronous code.
- But it did not fully solve the readability problem.
- Programs still relied heavily on chained callbacks.

The next step was to allow asynchronous code to look almost identical to synchronous code.

---

### 5.3. The Arrival of async and await

Modern languages introduced two keywords that fundamentally changed asynchronous programming.

- async
- await

These constructs allow developers to write code that appears sequential while executing asynchronously.

```text
async function handle_request(socket):

    request = await read(socket)
    data = await query_database(request)
    response = await call_service(data)

    await write(socket, response)
```



For example:

- The code reads exactly like a traditional blocking program.
- But the behavior is very different.
- When the program encounters an await, the function **suspends execution** instead of blocking a thread.
- Control returns to the event loop.
- When the awaited operation completes, the function resumes execution.
- This allows many tasks to share a small number of threads.

---

### Visualizing Suspension

```text
Task begins
   │
   ▼
read(socket)
   │
   ▼
await
   │
Task suspended
   │
Event loop continues
   │
   ▼
socket ready
   │
Task resumes
```



```text
Task begins
    │
    ▼
read(socket)
    │
    ▼
  await
    │
    ▼
Task suspended ───────► Event loop runs other tasks
    │
    ▼
socket becomes ready
    │
    ▼
Task resumes
```

- During the suspension period, the thread is free to execute other tasks.
- This dramatically improves resource utilization.

But how does the language implement this illusion?

---

### 5.4. Async Functions Are State Machines

Behind the scenes, asynchronous functions are transformed into **state machines** by the compiler.

- Each await introduces a suspension point.
- The compiler rewrites the function so that it can pause and resume execution.

Consider a simple asynchronous function.

```text
async function example():

    a = await step1()
    b = await step2(a)

    return b
```



The compiler transforms this function into something conceptually similar to the following:

```text
state = 0

function resume():

    if state == 0:
        start step1()
        state = 1
        return

    if state == 1:
        a = step1_result
        start step2(a)
        state = 2
        return

    if state == 2:
        b = step2_result
        return b
```



- Each stage of the function becomes a state.
- When an awaited operation completes, the runtime resumes the function at the appropriate state.
- This transformation allows asynchronous code to appear sequential while actually executing as an event-driven state machine.

---

### 5.5. Tasks Instead of Threads

Async runtimes introduce another important abstraction.

- Instead of creating a thread for each request, the runtime creates **tasks**.
- Tasks represent units of asynchronous work.
- Unlike threads, tasks are extremely lightweight.
- They do not require large stacks or kernel scheduling.

Instead, the runtime stores minimal state for each task, including:

- the current state of the async function
- references to pending futures
- scheduling metadata

Because tasks are so lightweight, a runtime can manage **millions of tasks** concurrently.

- These tasks are scheduled cooperatively on a small pool of operating system threads.
- When a task reaches an await, it yields control to the runtime.
- The runtime then schedules another task.

---

### Tasks vs Threads

```text
Traditional model

Request → Thread
Request → Thread
Request → Thread


Async runtime model

Requests → Tasks → Runtime Scheduler → Few OS Threads
```



***This shift from kernel-managed threads to runtime-managed tasks represents one of the most important developments in modern software systems.***

---

### 5.6. Why This Matters

Async runtimes fundamentally change how concurrency is expressed in software.

- Instead of relying entirely on the operating system scheduler, the runtime takes responsibility for managing large numbers of tasks.
- This allows the runtime to implement scheduling strategies optimized for I/O-bound workloads.
- Task switching can avoid some kernel-thread overhead, and task stacks/metadata can be smaller than one OS thread per connection. Actual memory use depends on runtime stack growth, task state and workload.
- Concurrency scales far beyond what thread-per-request architectures could achieve.

But this shift introduces another important layer in the system.

- The runtime scheduler.
- Modern runtimes must now decide which tasks run, when they run, and on which threads.

Understanding how these schedulers operate reveals another fascinating chapter in the evolution of scalable systems.

---

### The Next Step

Async programming allowed developers to write scalable event-driven code without sacrificing readability.

But the story does not end there.

- Once runtimes began managing large numbers of lightweight tasks, a new question emerged.

How should those tasks be scheduled efficiently across CPU cores?

- Different languages and runtimes adopted different strategies.
- Some used cooperative scheduling.
- Others implemented work-stealing algorithms.

Understanding these runtime schedulers provides deeper insight into how modern systems achieve massive concurrency.

This leads us to the next stage in the evolution of scalable software.

---

## Part VI – Runtime Scheduling and Lightweight Concurrency

### 6.1. Kernel Threads vs Runtime Tasks

For most of computing history, the operating system scheduler was responsible for managing concurrency.

- Threads were the unit of scheduling.
- If a program needed to perform many operations concurrently, it created many threads, and the operating system decided when each thread ran.
- This model worked well for CPU-bound workloads.

But as we have seen, it breaks down when programs involve large numbers of waiting operations.

The key problem is that kernel threads are expensive. They require:

- large stack allocations
- kernel-managed scheduling structures
- ***costly context switches***

Async runtimes take a different approach.

- Instead of creating one kernel thread per task, they create **many lightweight tasks** that are scheduled in **user space**.

The operating system sees only a small number of threads.

- But the runtime manages a far larger number of tasks internally.

This architecture looks roughly like this:

```text
Requests
   │
   ▼
Async Tasks (thousands or millions)
   │
   ▼
Runtime Scheduler
   │
   ▼
Small Thread Pool
   │
   ▼
CPU cores
```



The runtime scheduler decides which tasks run on which threads.

This dramatically reduces the overhead associated with kernel scheduling.

---

### 6.2. Cooperative Scheduling

Many async runtimes rely on a scheduling model known as **cooperative scheduling**.

- In cooperative scheduling, tasks voluntarily yield control when they reach suspension points such as await.
- When a task encounters an await, it pauses and returns control to the runtime scheduler.
- The runtime then selects another runnable task.
- This model differs from traditional preemptive scheduling used by operating systems.
- ***In preemptive scheduling, the kernel can interrupt a thread at any time***.
- ***In cooperative scheduling, tasks run until they explicitly yield.***

This approach has several advantages.

- First, context switching is much cheaper because the runtime does not need to perform a full kernel context switch.
- Second, the runtime has more control over task scheduling, allowing it to optimize for specific workloads such as network servers.

However, cooperative scheduling requires that tasks behave responsibly.

- ***If a task performs long-running CPU work without yielding, it can block the entire runtime thread.***

Many runtimes therefore combine cooperative scheduling with occasional preemption to maintain fairness.

---

### 6.3. Lightweight Concurrency

The move from kernel threads to runtime tasks enables what is often called **lightweight concurrency**.

- Tasks require far less memory than threads.
- Instead of allocating megabytes of stack space, tasks often start with very small stacks that grow dynamically when needed.

```text
Java thread       ~1 MB stack
Linux pthread     ~8 MB stack
Go goroutine      ~2 KB initial stack
```



For example:

- This difference is dramatic.
- A system that could support only a few thousand threads might support millions of goroutines or async tasks.
- Lightweight tasks also reduce scheduling overhead.
- Switching between tasks does not require entering the kernel.
- Instead, the runtime simply updates its internal data structures and resumes another task.

This is often called a user-space task switch. It can avoid some kernel scheduling work, but its cost depends on the runtime, task state, stack strategy, synchronization and whether the task actually blocks in the kernel.

---

### 6.4. The Go Scheduler and Work Stealing

> ***We used Go heavily at Goibibo, so :-)***

One of the clearest examples of runtime scheduling is the Go runtime.

- Go was designed from the beginning around the idea of lightweight concurrency.
- Instead of threads, Go programs create **goroutines**.
- Goroutines are lightweight execution units managed by the Go runtime and multiplexed over OS threads.
- Internally, the Go scheduler uses a model known as **G-M-P scheduling**.

The components are:

```text
G = Goroutine
M = Machine (OS thread)
P = Processor (scheduler context)
```



- This naming may appear unusual, but the structure is elegant.
- Each processor (P) maintains a queue of runnable goroutines.
- An OS thread (M) must hold a processor in order to execute goroutines.

The relationship looks roughly like this:

```text
                 CPU Core
                     │
                     M
                 (OS thread)
                     │
                     P
              (scheduler context)
                     │
              ┌──────┼──────┐
              │      │      │
             G1     G2     G3
                  G = goroutine
```




When a goroutine performs supported network I/O, the runtime can park it and schedule another goroutine. Blocking system calls and cgo can involve different runtime paths and may require another OS thread.

---

### Work Stealing

```text
P1 → G1 G2 G3
P2 → G4 G5
P3 → G6
P4 → (empty)

P4 has no local work, so it may steal G3 from P1.
```

To efficiently utilize multiple CPU cores, many runtimes implement a scheduling strategy called **work stealing**.

- In a work-stealing scheduler, each processor maintains its own queue of tasks.

```text
P1 → G1 G2 G3
P2 → G4 G5
P3 → G6
P4 → (empty)
```



For example:

If a processor runs out of tasks, it steals work from another processor's queue.

```text
P4 steals G3 from P1
```



This approach has two important benefits.

- First, it keeps all CPU cores busy.
- Second, it minimizes contention because each processor typically operates on its own queue.
- Instead of many threads fighting over a single global queue, the runtime distributes work across multiple queues.

> This design scales well on machines with many cores.

---

### 6.5. Handling I/O in Runtime Schedulers

Runtime schedulers must also integrate with operating system I/O mechanisms such as epoll.

- When a goroutine performs a network read, the runtime registers the socket with the kernel's event notification system.
- The goroutine is suspended.
- When the kernel reports that the socket is ready, the runtime marks the goroutine as runnable and places it back into a scheduling queue.

Conceptually the process looks like this:

```text
goroutine calls read
        │
        ▼
runtime registers socket with epoll
        │
        ▼
goroutine suspended
        │
        ▼
event loop detects readiness
        │
        ▼
goroutine scheduled again
```



This allows thousands or millions of goroutines to wait for I/O without consuming threads.

---

### 6.6. The Emergence of Modern Concurrency

By combining lightweight tasks, cooperative scheduling, and efficient I/O multiplexing, modern runtimes achieve remarkable levels of concurrency.

Servers can handle:

- hundreds of thousands of connections
- millions of asynchronous tasks
- high throughput with minimal thread counts

What once required thousands of threads can now be achieved with only a handful of OS threads.

- This shift represents a profound change in how concurrency is expressed in software systems.
- Instead of relying entirely on the operating system scheduler, modern applications use **runtime-managed concurrency**.

But to fully understand why these models work so well, we must go one layer deeper.

- We must examine the **hardware realities** that influence system performance.
- How packets arrive from the network.
- How interrupts wake the CPU.
- How memory latency affects execution.
- And how a single request travels through the entire machine.

Those topics form the next part of our journey.

---

## Part VII – Hardware Realities and the Life of a Request

### 7.1. Interrupts and the Network Interface

To understand how scalable systems behave, we must first examine how data actually enters a machine.

- When a client sends a request to a server, the request arrives as a packet on the network interface card, or **NIC**.
- The NIC is specialized hardware responsible for receiving and transmitting network packets.
- Instead of copying packet data byte by byte through the CPU, modern NICs use a technique called **Direct Memory Access (DMA)**.
- With DMA, the NIC transfers packet data to memory buffers prepared by the driver, without the CPU copying every byte. The exact path depends on the NIC, driver, IOMMU and receive architecture.

```text
Network
   │
   ▼
NIC receives packet
   │
   ▼
DMA transfers packet to RAM
```



- This approach avoids wasting CPU cycles on copying network data.
- Once the packet has been written into memory, the NIC must notify the CPU that new data has arrived.
- It can notify the CPU using interrupts (often MSI-X); under load, Linux drivers commonly use interrupt mitigation and NAPI polling to process batches of packets.
- An interrupt causes the CPU to enter an interrupt-handling path in the kernel. It does not necessarily mean the entire current task is simply paused and later resumed with no other scheduling or batching effects.
- The CPU stops what it is doing and begins executing the kernel’s interrupt handler.

---

### 7.2. The Kernel Network Stack

Once the interrupt handler runs, the operating system begins processing the packet.

```text
NIC
 │
 ▼
DMA → memory
 │
 ▼
Interrupt / driver receive processing
 │
 ▼
Kernel networking stack
 │
 ▼
Socket receive buffer
 │
 ▼
Application notified of readiness
```

- The packet travels through several layers of the kernel networking stack.

This typically includes:

- validating packet headers
- handling IP protocol processing
- processing TCP sequence numbers
- reassembling fragmented packets
- updating connection state

Eventually, the payload of the packet is placed into the **socket receive buffer** associated with the application.

```text
NIC
 │
 ▼
DMA → Memory
 │
 ▼
Interrupt
 │
 ▼
Kernel networking stack
 │
 ▼
Socket receive buffer
```



At this point the application can finally read the data.

- But the kernel still needs to notify the application that the socket is ready.
- If the application uses blocking I/O, the kernel wakes the thread that was sleeping on that socket.
- If the application uses epoll, the kernel simply marks the socket as ready in the epoll ready list.
- Either way, the application eventually becomes aware that data is available.

---

### 7.3. The Full Life of a Request

Now we can follow the complete journey of a request through the system.

```text
Client
   │
   ▼
Internet
   │
   ▼
Network Interface Card (NIC)
   │
   ▼
DMA transfer to memory
   │
   ▼
Hardware interrupt
   │
   ▼
Kernel networking stack
   │
   ▼
Socket receive buffer
   │
   ▼
epoll notification
   │
   ▼
Runtime scheduler
   │
   ▼
Application code
   │
   ▼
Response generated
   │
   ▼
Kernel transmit path
   │
   ▼
NIC sends packet
   │
   ▼
Client receives response
```



This entire process may take only a few milliseconds.

But during those milliseconds, many different subsystems interact:

- hardware devices
- kernel networking code
- scheduler mechanisms
- runtime task schedulers
- application logic

***Understanding this path reveals why scalable software architectures must carefully manage waiting.***

> Most of the time in this pipeline is spent waiting for network communication, not executing instructions.

---

### 7.4. CPU Pipelines and Stall Cycles

Even inside the CPU itself, latency plays an important role.

- Modern processors use **instruction pipelines** to execute multiple instructions simultaneously.

An instruction may pass through several stages:

```text
fetch → decode → execute → memory access → write back
```



- These pipelines allow the CPU to keep many instructions in flight at once.
- But pipelines can stall.
- If an instruction depends on data that has not yet arrived from memory, the CPU must pause until the data becomes available.
- This is known as a **pipeline stall**.
- Memory latency is therefore extremely important.

Consider the approximate latency differences again:

```text
L1 cache      ~4 cycles
L2 cache      ~12 cycles
L3 cache      ~40 cycles
RAM           ~200 cycles
Network       millions of cycles
```



- When software waits on network operations, the CPU cannot simply sit idle.
- Instead, scalable systems attempt to hide this latency by allowing other tasks to run while one task waits.
- This is precisely what event loops and async runtimes enable.

---

### 7.5. NUMA and Memory Locality

Modern servers often contain multiple CPU sockets.

```text
CPU A ─────► Local memory (lower access latency)
  │
  └────────► Remote memory (higher access latency)
```

- Each socket has its own memory controller and local memory region.
- This architecture is known as **NUMA**, or Non-Uniform Memory Access.
- In NUMA systems, accessing memory attached to the local CPU is faster than accessing memory attached to another CPU.

```text
CPU A → local memory (fast)
CPU A → remote memory (slower)
```



- As systems scale to many cores and multiple sockets, memory locality becomes increasingly important.
- High-performance runtimes often attempt to keep tasks running on the same CPU where their data resides.
- This reduces the latency associated with remote memory access.
- Techniques such as **per-core run queues** help maintain locality while still allowing work stealing when necessary.

---

### 7.6. Cache Coherence and Shared State

Another important hardware constraint arises from CPU caches.

```text
Core 1 writes shared cache line
          │
          ▼
Cache line ownership / invalidation
on Core 2
          │
          ▼
Core 2 requests and reads the line
          │
          ▼
Cache line ownership moves
```

- Each CPU core maintains its own caches.
- When multiple cores modify the same memory location, the cache coherence protocol must ensure that all cores see consistent data.

This can cause **cache line bouncing**.

```text
Core 1 modifies memory
   │
Cache line invalidated on Core 2
   │
Core 2 reads memory
   │
Cache line moves to Core 2
```



Frequent cache line movement between cores can dramatically slow down performance.

- This is one reason many high-performance systems attempt to minimize shared mutable state.
- For example, ***Redis processes commands sequentially in a single thread to avoid synchronization overhead and cache contention.***
- By eliminating shared state between threads, the system avoids many costly synchronization mechanisms.

---

### 7.7. Aligning Software with Hardware

At this point in our exploration, the deeper reason behind modern concurrency models becomes clearer.

- Threads were originally designed to provide parallel computation.
- But most server workloads are not dominated by computation.
- They are dominated by I/O latency.
- Event loops, async runtimes, and lightweight tasks emerged as ways to align software abstractions with the actual behavior of the machine.
- These abstractions allow programs to represent waiting efficiently.
- Instead of dedicating a thread to each waiting operation, they suspend tasks and resume them only when events occur.
- This allows a small number of threads to keep the CPU busy while thousands or millions of tasks wait for external events.

---

## Part VIII – Threads in Modern Systems

### 8.1. Threads Never Really Disappeared

By the time asynchronous runtimes and event-driven servers became widely adopted, many people began to assume that threads were becoming obsolete.

- In reality, threads never disappeared.
- They simply moved to a different role.

Modern systems rarely use the **thread-per-request model** anymore, but threads remain essential in several places:

- runtime worker pools
- blocking I/O boundaries
- CPU-heavy workloads
- legacy libraries
- database drivers

Instead of creating thousands of threads dynamically, modern architectures usually operate with **small, controlled pools of threads**.

These threads serve as execution engines for tasks managed by runtimes or event loops.

In other words, threads became the **execution substrate**, while higher-level abstractions manage concurrency.

---

### 8.2. Thread Pools

One of the most common ways threads appear in modern systems is through **thread pools**.

```text
Incoming tasks
      │
      ▼
  Task queue
      │
  ┌───┼───┐
  ▼   ▼   ▼
 T1  T2  T3
(worker threads)
```

- A thread pool is simply a fixed set of worker threads that execute tasks submitted by the application.
- Instead of creating new threads for each request, tasks are placed into a queue.
- Worker threads repeatedly take tasks from the queue and execute them.

Conceptually, it looks like this:

```text
Incoming Tasks
      │
      ▼
Task Queue
      │
 ┌────┼────┐
 │    │    │
 ▼    ▼    ▼
Thread Thread Thread
  1      2      3
```



This approach avoids the overhead of constantly creating and destroying threads.

- It also places an upper bound on the number of threads running simultaneously.
- Thread pools became common in many application servers and frameworks.

However, even thread pools have limitations when dealing with large numbers of waiting operations.

- If a task blocks while waiting for I/O, the worker thread remains occupied.
- Eventually, the thread pool becomes exhausted.

This problem reintroduces the scalability issues that event-driven systems were designed to avoid.

---

### 8.3. Blocking Boundaries in Async Systems

Even systems built around async runtimes occasionally need to perform blocking operations.

For example:

- interacting with legacy libraries
- performing filesystem operations
- calling blocking database drivers
- executing CPU-intensive computations

In these cases, async runtimes often offload the work to **dedicated thread pools**.

The pattern typically looks like this:

```text
Async Task
    │
    ▼
Blocking Operation
    │
    ▼
Thread Pool
    │
    ▼
Result returned to async runtime
```



The runtime temporarily delegates the blocking work to a background thread pool.

Once the operation completes, the task is resumed.

This hybrid approach allows async systems to interact with blocking APIs without stalling the event loop.

---

### 8.4. Thread Explosion in Microservices

Despite the availability of async runtimes, many modern systems still accumulate large numbers of threads.


This often happens unintentionally.

Consider a typical microservice handling HTTP requests.

A single request might involve several components:

- HTTP request handling
- database queries
- remote service calls
- retries and backoff logic
- circuit breakers
- logging and metrics

Each subsystem may introduce its own thread pools.

The architecture may evolve into something like this:

```text
Request thread
      │
      ▼
Database thread pool
      │
      ▼
Retry executor
      │
      ▼
Circuit-breaker monitoring thread
      │
      ▼
Logging thread
```



- Individually, each of these components appears reasonable.
- But when combined, they can lead to an explosion of threads inside a single service.
- A system handling a few thousand requests can accumulate a much larger number of threads if several independent pools and blocking boundaries are sized without a shared concurrency budget.
- This situation reintroduces the same problems that early thread-based architectures faced.
- Memory consumption increases.
- Scheduler overhead grows.
- Tail latency becomes unpredictable.

---

### 8.5. Circuit Breakers and Thread Isolation

Circuit breakers are another example of how threads appear in modern architectures.

```text
Incoming request
      │
      ▼
Circuit breaker
      │
      ▼
Isolated thread pool
      │
      ▼
Remote dependency
```

- Circuit breakers protect systems from cascading failures by monitoring downstream service behaviour.
- When a dependency begins failing, the circuit breaker prevents additional requests from reaching that dependency.
- Some implementations isolate calls using dedicated thread pools.

```text
Incoming Request
      │
      ▼
Circuit Breaker
      │
      ▼
Thread Pool for Downstream Service
      │
      ▼
Remote Call
```



For example:

- The idea is to prevent slow downstream calls from blocking critical threads.
- While this isolation can improve resilience, it also increases thread counts if not carefully managed.
- Modern async frameworks often implement circuit breakers using non-blocking mechanisms to avoid this problem.

---

### 8.6. Hybrid Architectures

In practice, most modern systems are **hybrid architectures**.

```text
                 Network requests
                        │
                        ▼
                   Async runtime
                     /      \
                    ▼        ▼
             Blocking work  CPU-heavy work
                    │        │
                    ▼        ▼
               Thread pool  CPU workers
```

They combine several concurrency models:

- async runtimes for I/O-bound work
- thread pools for blocking operations
- worker threads for CPU-bound tasks

A simplified architecture might look like this:

```text
Network Requests
       │
       ▼
Async Runtime
       │
 ┌─────┼─────┐
 │           │
 ▼           ▼
Thread Pool  CPU Workers
(blocking)   (heavy compute)
```



- This design allows each type of workload to be handled by the most appropriate mechanism.
- I/O-bound tasks remain asynchronous.
- CPU-heavy work runs on dedicated worker threads.
- Blocking operations are isolated in thread pools.
- When implemented carefully, this hybrid model provides both scalability and flexibility.

---

## Part IX - Cognitive Models and Tradeoffs

Scalable software constructs are not only technical decisions. They are **human decisions**.

- The machine might scale perfectly with async I/O, event loops, and cooperative schedulers. But the **human brain does not necessarily scale the same way**.
- Many of the debates between threads, async frameworks, actors, or coroutines are not purely about performance. They are also about **how developers think about systems**.
- To understand why threads remain dominant in many ecosystems, we must examine the **cognitive model each concurrency construct imposes on developers**.

---

## 9.1. Why Developers Still Prefer Threads

Despite the efficiency advantages of event loops and async runtimes, a large portion of the industry still gravitates toward **thread-per-request models**.

- This preference is not accidental.
- It is rooted in **how humans naturally reason about problems**.
- Threads map closely to the **sequential mental model** that most developers are comfortable with.

When a developer writes thread-based code, they can think about execution like a story.

```text
Receive request
Validate input
Call service
Query database
Return response
```



- This flow is **linear and continuous**.
- Even if the thread is blocked during I/O, the mental model remains intact. The developer does not need to think about scheduling, resumption points, or event loops.
- The operating system handles all of that.
- In a thread-based system, **the developer writes the narrative**. The **kernel manages the logistics**.
- This separation of responsibility simplifies reasoning.

A thread effectively becomes **a private execution universe**.

It has:

- its own stack
- its own program counter
- its own local variables
- its own execution timeline

This isolation aligns well with how humans understand tasks.

- If ten requests arrive, developers instinctively imagine **ten workers processing them independently**.
- That mental picture is exactly what thread-per-request models implement.
- This alignment between **human intuition and system structure** is a powerful advantage.

---

### Debuggability

Another reason threads remain attractive is **debuggability**.

- Thread-based code preserves a straightforward call stack.

When something fails, the stack trace directly reflects the execution path.

```text
handleRequest()
  -> validateUser()
  -> fetchOrders()
  -> executeQuery()
```



- The stack itself becomes a **timeline of the request**.
- Async systems, in contrast, often fragment this timeline across callbacks, futures, or await points.
- The stack becomes discontinuous.
- Tracing execution requires reconstructing context that was previously implicit.
- This makes reasoning about failures more difficult.

---

### Tooling Advantage

There is also a **tooling advantage**.

Most debugging tools, profilers, and performance diagnostics were historically built around thread-based execution.

Developers have decades of intuition for:

- thread dumps
- blocking detection
- stack traces
- lock contention

These tools align naturally with thread-per-request systems.

Async runtimes often require **specialized tooling and mental models** that teams must learn.

---

### Local Reasoning

Threads also encourage **local reasoning**.

A developer working inside a function can reason about the program without constantly considering the broader scheduling environment.

- The code reads like a **single-threaded program**, even if many threads are running in parallel.
- This illusion of sequential execution is extremely powerful.
- It dramatically lowers the cognitive overhead of writing concurrent systems.

---

However, the advantages of threads come with **a cost**.

The operating system scheduler must manage thousands of threads.

Each thread requires:

- memory for stacks
- kernel bookkeeping
- context switching overhead

At large scale, this model begins to break down.

This is where async systems emerged.

But while async systems reduce **machine cost**, they often increase **human cost**.

---

## 9.2. The Cognitive Cost of Async Systems

Async programming changes the fundamental contract between the developer and the runtime.

In a thread-based system, the developer writes code assuming:

```text
The program executes sequentially.
```



- In an async system, that assumption is no longer fully true.
- Execution becomes **fragmented**.
- The runtime may suspend execution at any await point and resume it later.
- Control flow is no longer a continuous path through the stack.
- Instead, it becomes **a series of resumable segments**.
- This difference significantly alters how developers must reason about code.

---

### Non-Linear Execution

The first cognitive challenge is **non-linear execution**.

Consider a simple async workflow.

```text
request -> database -> external API -> response
```



In a synchronous program, this is straightforward.

But in an async runtime, each step may suspend execution.

The runtime may switch to another task, run hundreds of other operations, and eventually resume the original task.

From the developer's perspective, execution appears sequential.

From the runtime's perspective, it is highly interleaved.

This creates a subtle cognitive burden.

Developers must constantly remember that **the code is not truly executing in isolation**.

---

### State management

The second challenge is **state management**.

When execution suspends, the runtime must preserve the state required to resume later.

This state includes:

- local variables
- partial computations
- continuation points

Languages implement this through constructs such as:

- futures
- promises
- state machines
- coroutines

While these abstractions are powerful, they make execution harder to visualize.

- The call stack is no longer the primary representation of program state.
- Instead, the runtime constructs **implicit state machines behind the scenes**.
- This makes the system harder to mentally simulate.

---

### Context Propagation

The third challenge is **context propagation**.

In thread-based systems, contextual information flows naturally through the stack.

For example:

- request IDs
- user sessions
- transaction contexts
- logging metadata

Because the stack is continuous, context automatically travels through function calls.

- Async systems break this continuity.
- Execution may resume on different threads or at different times.
- Context must therefore be explicitly preserved and propagated.
- This introduces additional complexity into system design.

Frameworks often build elaborate mechanisms for context propagation to compensate for this limitation.

---

### Error Handling

Another difficulty appears in **error handling**.

- In synchronous code, error propagation is straightforward.
- Exceptions bubble up the call stack.
- Async systems complicate this process.
- Errors may surface in callbacks, futures, or separate execution contexts.
- Handling them requires careful design to avoid lost exceptions or silent failures.
- This can make debugging far more difficult.

---

### Implicit Scheduling Behaviour

Finally, async systems often create **implicit scheduling behaviour** that developers must learn to anticipate.

For example:

- starvation scenarios
- event loop blocking
- priority inversion
- cooperative scheduling pitfalls

These problems rarely appear in thread-per-request systems, where the kernel scheduler manages fairness.

Async runtimes shift some of that responsibility back to developers.

---

None of this means async systems are inferior.

- In fact, they are often **the only practical way to scale to millions of concurrent connections**.
- But they impose a different tradeoff.
- Threads optimize for **developer cognition**.
- Async systems optimize for **machine efficiency**.
- The challenge of modern system design is balancing these two forces.
- The most successful platforms do not simply choose one model over the other.
- Instead, they attempt to **combine machine efficiency with human-friendly abstractions**.

This is why modern languages increasingly offer constructs such as:

- goroutines
- structured concurrency
- async/await syntax
- lightweight fibers

These constructs attempt to give developers the **illusion of sequential programming**, while the runtime implements efficient scheduling underneath.

- In other words, the goal is to **reduce the cognitive cost of scalability**.
- Because ultimately, the most scalable system is not the one that only the machine can run.
- It is the one that **humans can still reason about**.

---

## Part X – The Future of Concurrency

### 10.1. The Continuing Evolution of I/O

If one looks at the history of scalable software systems, a clear pattern emerges.

- Each major shift in concurrency models has been driven by changes in how systems interact with slow resources.
- Threads emerged to hide blocking operations.
- Event loops emerged to avoid thread explosion.
- Async runtimes emerged to make event-driven systems easier to write.

But the underlying cause has always been the same:

- **I/O latency dominates system behavior.**

As long as systems depend on networks, disks, and remote services, the challenge of efficiently representing waiting will continue to shape software architecture.

Even today, engineers continue searching for ways to reduce the overhead associated with kernel interactions and system calls.

Several technologies are beginning to reshape this landscape.

---

### 10.2. Kernel Bypass Networking

Traditional networking stacks require packets to pass through multiple layers inside the operating system kernel.

The typical path looks like this:

```text
NIC
 │
 ▼
Kernel networking stack
 │
 ▼
Socket buffers
 │
 ▼
Application
```



```text
Traditional path:
NIC → Kernel networking stack → Socket buffers → Application

Kernel-bypass path:
NIC → User-space packet-processing application
```

- Each transition between user space and kernel space involves system calls, memory copies, and context switches.
- For extremely high-performance systems, these overheads can become significant.
- To address this problem, engineers began exploring **kernel bypass networking**.
- Technologies such as **DPDK (Data Plane Development Kit)** allow applications to interact directly with network hardware from user space.
- In this model, the application itself manages packet buffers and network queues.

The packet path becomes shorter:

```text
NIC
 │
 ▼
User space application
```



- This eliminates many kernel overheads and can dramatically increase throughput.

Kernel bypass techniques are commonly used in:

- high-frequency trading systems
- network appliances
- high-performance packet processing platforms

However, these techniques require careful engineering and are not always necessary for general-purpose server applications.

---

### 10.3. io\_uring and the Evolution of Linux I/O

Another important development is **io\_uring**, a modern Linux interface designed to reduce the overhead of system calls.

- Traditional I/O operations involve frequent transitions between user space and kernel space.
- Each read or write typically requires a system call.

***io\_uring*** introduces a different model.

- Instead of issuing individual system calls, applications submit I/O requests through a shared memory queue.
- The kernel processes these requests asynchronously and places completion events into another queue.

```text
Application submits request
      │
      ▼
Submission Queue
      │
      ▼
Kernel processes I/O
      │
      ▼
Completion Queue
      │
      ▼
Application reads result
```



Conceptually:

- This model reduces the number of system calls required and allows applications to batch operations efficiently.
- io\_uring also integrates well with event-driven systems, making it a natural successor to mechanisms like epoll.
- Many modern networking frameworks are beginning to incorporate io\_uring to further improve performance.

---

### 10.4. From C10K to C10M

In the late 1990s, the C10K problem challenged engineers to build servers capable of handling ten thousand concurrent connections.

- Today that number seems modest.
- Modern systems regularly handle **hundreds of thousands or even millions of concurrent connections**.
- Messaging systems, streaming platforms, and real-time collaboration services often operate at this scale.
- This new challenge is sometimes referred to as the **C10M problem**.
- Handling millions of concurrent connections requires extremely efficient concurrency models.
- Thread-per-request architectures are simply not viable at this scale.

Instead, systems rely on combinations of:

- event-driven I/O
- async runtimes
- lightweight tasks
- efficient kernel interfaces

The evolutionary path we have explored in this essay makes such systems possible.

---

### 10.5. Hardware Trends and Their Impact

- Hardware evolution continues to influence concurrency design.
- Modern servers contain dozens or even hundreds of CPU cores.
- Network interfaces can process millions of packets per second.
- Memory bandwidth continues to increase.
- But the fundamental challenge remains.
- Network latency and remote communication still dominate request lifetimes.
- Even the fastest hardware cannot eliminate the fact that distributed systems involve waiting.
- Concurrency models must therefore continue to focus on efficiently representing that waiting.

---

### 10.6. The Next Layer of Abstractions

Looking ahead, future systems may introduce even higher-level abstractions for concurrency.

Several trends are already visible:

- structured concurrency models
- actor-based systems
- reactive programming frameworks
- distributed runtimes

These models attempt to make large-scale concurrency easier to reason about while preserving the efficiency of asynchronous execution.

For example, actor systems such as Erlang and Akka treat concurrency as message passing between isolated components.

- This eliminates shared state and simplifies reasoning about concurrent behavior.
- Structured concurrency aims to ensure that asynchronous tasks are organized in predictable hierarchies rather than arbitrary callback chains.
- These developments represent the next layer of abstraction in the evolution of scalable systems.

---

### 10.7. The Enduring Principle

Despite the many technological changes we have discussed, one principle remains constant.

- Scalable systems succeed when their abstractions align with the physical realities of the machine.
- Threads were a useful abstraction for parallel computation.
- Event loops aligned software with the behavior of network servers.
- Async runtimes aligned programming models with event-driven execution.
- Runtime schedulers aligned concurrency with modern multi-core processors.
- Each step in the evolution of scalable software brought abstractions closer to the underlying hardware.

Understanding this alignment is the key to designing efficient systems.

---

## Part XI - Closing Reflections

### 11.1. The Long Arc of Concurrency

Looking back at the evolution of scalable systems, the progression can appear complicated.

- We moved from threads to event loops. From blocking calls to asynchronous programming. From kernel schedulers to runtime-managed tasks.

But beneath these changes lies a simple pattern.

- Each generation of abstractions emerged when the previous one failed to align with the **physical behavior of the machine**.
- Threads originally modeled independent flows of computation. For CPU-bound workloads, this worked well.
- But modern servers are rarely CPU-bound.
- They are dominated by **I/O latency**.

Once systems began handling thousands of concurrent network connections, the limitations of threads became clear.

- Memory consumption grew.
- Scheduler overhead increased.
- Context switching multiplied.
- The machine spent more time managing threads than doing useful work.

Engineers responded by moving closer to the underlying mechanics of the system.

- Event loops allowed a single thread to monitor many sockets.
- Async programming allowed event-driven systems to be written in a readable style.
- Runtime schedulers allowed millions of lightweight tasks to run on a small number of threads.

Each step brought software abstractions **closer to the physical behavior of the machine**.

---

### 11.2. Waiting Is the Real Problem

One of the most important lessons from this journey is that scalable software is rarely limited by computation.

- It is limited by **waiting**.

Most requests in modern systems spend their lifetime waiting for something else to happen.

- Waiting for a database query.
- Waiting for a remote service.
- Waiting for disk.
- Waiting for the network.
- The CPU is often idle during these periods.
- The real challenge is ensuring that waiting does not waste resources.
- The thread-per-request model handles waiting by blocking threads.
- This works well at small scale, but becomes expensive when thousands of requests are simultaneously waiting on I/O.
- Event-driven architectures and async runtimes approach the problem differently.
- Instead of dedicating a thread to each waiting operation, the system **suspends tasks** and resumes them only when the relevant event occurs.
- This simple shift dramatically increases the number of concurrent operations a system can handle.

---

### 11.3. The Shape of Scalable Systems

Across different languages, frameworks, and architectures, scalable systems tend to converge on similar design principles.

- They minimize blocking operations.
- They represent waiting explicitly.
- They separate I/O concurrency from CPU parallelism.
- They avoid excessive thread creation.
- They reduce shared mutable state.
- They align scheduling decisions with hardware behavior.

These choices are not stylistic preferences.

- They arise directly from the constraints of modern hardware and networked systems.
- Once those constraints are understood, many architectural decisions become straightforward.

---

### 11.4. Closing Reflection

The evolution of concurrency is often described as a sequence of technical innovations.

- Threads.
- Event loops.
- Async runtimes.

But the deeper story is one of rediscovery.

- Again and again, engineers built abstractions that seemed elegant at first.
- Then scale revealed their limitations.
- Eventually those abstractions were reshaped to better reflect the behavior of hardware, networks, and operating systems.

This process will continue as systems grow larger and more complex.

But the underlying principle will remain the same.

- Scalable systems are not created by adding layers of abstraction.
- They emerge when **abstraction and reality move into alignment**.
- And in that sense, scalable software is not merely the result of clever engineering.
- It is the result of understanding how the machine actually works.

---

## XII - Master Diagrams

## 12.1. The Evolution of Scalable Concurrency

```text
                   The Evolution of Scalable Concurrency


                ┌────────────────────────────────────────┐
                │        Early Server Model           │
                │                                     │
                │      Request → Thread               │
                │      Request → Thread               │
                │      Request → Thread               │
                │                                     │
                │  Problem:                           │
                │  • Large stacks (1MB–8MB each)      │
                │  • Scheduler overhead               │
                │  • Context switching                │
                │  • Memory explosion                 │
                └────────────────────────────────────────┘
                                   │
                                   │
                                   ▼


                ┌────────────────────────────────────────┐
                │        I/O Multiplexing             │
                │                                     │
                │  select() / poll()                  │
                │                                     │
                │      Single thread watches          │
                │      many sockets                   │
                │                                     │
                │  Problem:                           │
                │  O(n) scanning of descriptors       │
                └────────────────────────────────────────┘
                                   │
                                   │
                                   ▼


                ┌────────────────────────────────────────┐
                │            epoll / kqueue           │
                │                                     │
                │     Kernel tracks active events     │
                │                                     │
                │     Application waits in            │
                │     event loop                      │
                │                                     │
                │     while true:                     │
                │         events = epoll_wait()       │
                │         handle(events)              │
                └────────────────────────────────────────┘
                                   │
                                   │
                                   ▼


                ┌────────────────────────────────────────┐
                │        Event Driven Servers         │
                │                                     │
                │        Nginx                        │
                │        Redis                        │
                │        Node.js                      │
                │                                     │
                │  Problem:                           │
                │  Callback Hell                      │
                │  Complex control flow               │
                └────────────────────────────────────────┘
                                   │
                                   │
                                   ▼


                ┌────────────────────────────────────────┐
                │        Async Programming            │
                │                                     │
                │         async / await               │
                │                                     │
                │  Sequential code on top of          │
                │  event-driven state machines        │
                │                                     │
                │  Tasks suspend instead of           │
                │  blocking threads                   │
                └────────────────────────────────────────┘
                                   │
                                   │
                                   ▼


                ┌────────────────────────────────────────┐
                │        Runtime Scheduling           │
                │                                     │
                │      Lightweight Tasks              │
                │                                     │
                │      Go goroutines                  │
                │      Rust async tasks               │
                │      Erlang processes               │
                │                                     │
                │      Work-stealing schedulers       │
                └────────────────────────────────────────┘
                                   │
                                   │
                                   ▼


                ┌────────────────────────────────────────┐
                │        Modern Scalable Systems      │
                │                                     │
                │  Millions of tasks                  │
                │  Small thread pools                 │
                │  Event-driven I/O                   │
                │  Runtime schedulers                 │
                │                                     │
                │  Example systems:                   │
                │  Kafka, Envoy, Redis, Go services   │
                └────────────────────────────────────────┘


                         Core Insight

        Scalable systems succeed when software abstractions
        align with the physics of the machine.


                        WAITING DOMINATES
```



![Diagram accompanying 12.1. The Evolution of Scalable Concurrency](/images/articles/the-shape-of-scalable-software-threads-event-loops-async-runtimes-and-th/image-006.webp)

```text
                    The Evolution of Scalable Concurrency

       ┌────────────────────────────────────────────────────┐
       │ Early Server Model                                 │
       │ Request → Thread                                   │
       │ Request → Thread                                   │
       │ Request → Thread                                   │
       │ Problem: large stacks, scheduler overhead,         │
       │ context switching and memory pressure              │
       └────────────────────────────────────────────────────┘
                              │
                              ▼
       ┌────────────────────────────────────────────────────┐
       │ I/O Multiplexing                                    │
       │ select() / poll()                                   │
       │ One thread watches many sockets                     │
       │ Limitation: O(n) descriptor scanning                │
       └────────────────────────────────────────────────────┘
                              │
                              ▼
       ┌────────────────────────────────────────────────────┐
       │ epoll / kqueue                                      │
       │ Kernel tracks readiness events                      │
       │ Application waits in an event loop                 │
       └────────────────────────────────────────────────────┘
                              │
                              ▼
       ┌────────────────────────────────────────────────────┐
       │ Event-driven servers                                │
       │ Nginx / Redis / Node.js                             │
       │ Trade-off: callbacks and fragmented control flow    │
       └────────────────────────────────────────────────────┘
                              │
                              ▼
       ┌────────────────────────────────────────────────────┐
       │ Async programming                                   │
       │ async / await over resumable state machines         │
       │ Tasks suspend rather than occupy a thread           │
       └────────────────────────────────────────────────────┘
                              │
                              ▼
       ┌────────────────────────────────────────────────────┐
       │ Runtime scheduling                                  │
       │ Go goroutines / Rust async tasks / Erlang processes │
       │ Lightweight tasks and work-stealing schedulers      │
       └────────────────────────────────────────────────────┘
                              │
                              ▼
       ┌────────────────────────────────────────────────────┐
       │ Modern scalable systems                             │
       │ Event-driven I/O, runtime schedulers, bounded pools  │
       │ Examples: Kafka, Envoy, Redis, Go services           │
       └────────────────────────────────────────────────────┘

       Core insight: align software abstractions with the
       physical constraints of the machine.
```

---

## 12.2. The Life of a Request

```text
              The Life of a Request


Client Request
      │
      ▼
┌────────────────────────┐
│      Network         │
│   (Internet / LAN)   │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Network Card (NIC)   │
│                      │
│ Receives packet      │
│ DMA → writes to RAM  │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Hardware Interrupt   │
│                      │
│ NIC notifies CPU     │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│   Kernel Network     │
│        Stack         │
│                      │
│ TCP/IP processing    │
│ connection tracking  │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│   Socket Buffer      │
│                      │
│ packet payload stored│
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│    epoll              │
│                      │
│ socket marked ready  │
│ event added to queue │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Runtime Scheduler    │
│                      │
│ task becomes runnable│
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│   Application Code   │
│                      │
│ request processed    │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│    Response Write    │
│                      │
│ data sent to kernel  │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│     NIC Transmit     │
│                      │
│ packet sent to client│
└────────────────────────┘
      │
      ▼
Client receives response
```



![Diagram accompanying 12.2. The Life of a Request](/images/articles/the-shape-of-scalable-software-threads-event-loops-async-runtimes-and-th/image-007.webp)

```text
Client request
      │
      ▼
┌────────────────────────┐
│ Network (Internet/LAN) │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Network card (NIC)     │
│ Receives packet        │
│ DMA transfers to RAM   │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Hardware notification  │
│ Interrupt / NAPI poll  │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Kernel network stack   │
│ TCP/IP processing      │
│ Connection tracking    │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Socket receive buffer  │
│ Payload becomes ready  │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ epoll readiness event  │
│ Socket marked ready    │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Runtime scheduler      │
│ Task becomes runnable │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Application code       │
│ Request is processed   │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ Response write         │
│ Data sent to kernel    │
└────────────────────────┘
      │
      ▼
┌────────────────────────┐
│ NIC transmit           │
│ Packet sent to client  │
└────────────────────────┘
      │
      ▼
Client receives response
```

---

## 12.3. Concurrency Models Compared

### Thread-per-Request vs Event Loop vs Async Runtime

This diagram illustrates the three major concurrency models that have appeared over the evolution of scalable systems.

```text
                Concurrency Models Compared


1. Thread-per-Request Model
────────────────────────────────────────────

Request 1 ──────► Thread 1 ──────► CPU
Request 2 ──────► Thread 2 ──────► CPU
Request 3 ──────► Thread 3 ──────► CPU
Request 4 ──────► Thread 4 ──────► CPU
Request 5 ──────► Thread 5 ──────► CPU

Problems:
• Large stack memory per thread
• Context switching overhead
• Kernel scheduler contention
• Poor scalability at large concurrency



2. Event Loop Model
────────────────────────────────────────────

           Single Thread
                │
                ▼
         Event Loop
      (epoll / kqueue)
                │
        ┌───────┼─────────┐
        │       │        │
      Socket  Socket   Socket
        1        2        3

Advantages:
• One thread handles many connections
• Minimal context switching
• Efficient I/O waiting

Tradeoff:
• Callback-driven programming
• Fragmented control flow



3. Async Runtime Model
────────────────────────────────────────────

Requests
   │
   ▼
Async Tasks (thousands or millions)
   │
   ▼
Runtime Scheduler
   │
 ┌─┼────────────────────────────┐
 │              │             │
 ▼              ▼             ▼
Thread 1    Thread 2       Thread 3
(OS threads shared by tasks)

Advantages:
• Lightweight tasks
• Efficient I/O waiting
• Scales to massive concurrency
• Sequential-looking code (async/await)
```



![Diagram accompanying Thread-per-Request vs Event Loop vs Async Runtime](/images/articles/the-shape-of-scalable-software-threads-event-loops-async-runtimes-and-th/image-008.webp)

```text
1. Thread-per-request
   Request 1 ──► Thread 1 ──► CPU
   Request 2 ──► Thread 2 ──► CPU
   Request 3 ──► Thread 3 ──► CPU
   Cost: per-thread stack/state and kernel scheduling

2. Event loop
                 One thread
                    │
                    ▼
                 Event loop
              (epoll / kqueue)
                /    |    \
             Socket Socket Socket
   Benefit: many connections can wait without one thread each
   Trade-off: callbacks must not block; control flow can fragment

3. Async runtime
                Requests
                    │
                    ▼
             Async tasks (many)
                    │
                    ▼
             Runtime scheduler
               /     |     \
           OS thread OS thread OS thread
   Benefit: tasks can suspend and resume over a bounded thread pool
   Trade-off: runtime scheduling and task-state complexity
```

---

##
