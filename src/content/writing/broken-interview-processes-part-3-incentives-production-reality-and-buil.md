---
title: 'Broken Interview Processes - Part 3: Incentives, Production Reality, and Building
  a Parallel Hiring Norm'
description: 'Broken Interview Processes - Part 3: Incentives, Production Reality,
  and Building a Parallel Hiring…'
pubDate: '2026-02-16'
category: Engineering Organisations
readingTime: 7 min read
featured: false
status: published
tags:
- engineering-organisations
cover: /images/writing/broken-interview-processes-part-3-incentives-production-reality-and-buil.svg
sourceUrl: https://www.linkedin.com/pulse/broken-interview-processes-part-3-incentives-production-neeraj-koul-5lf1c
sourceImages:
- https://media.licdn.com/mediaD5612AQHmKBF-C_KBUA
---

![](https://media.licdn.com/mediaD5612AQHmKBF-C_KBUA)

# [Broken Interview Processes - Part 3: Incentives, Production Reality, and Building a Parallel Hiring Norm](https://www.linkedin.com/pulse/broken-interview-processes-part-3-incentives-production-neeraj-koul-5lf1c)

A fair counter like this came up:

> "If you change how you interview, what do you really gain? Candidates will still prepare for big tech. The pool of people who reason deeply about systems will remain small. Won’t you just shrink your hiring funnel?"

This is a serious question. It deserves a serious answer.

Let me state clearly - I am not arguing for rejecting rigor. I am not arguing for removing structure. I am not arguing for romantic, unstructured conversations that depend on gut feel.

What I am proposing is something else.

I am proposing a ***parallel interview format*** that reflects the actual nature of work in startups and product companies - especially those building web-scale systems.

And to explain why this matters, we need to start from first principles.

---

[In Part 1, we set the context](https://www.linkedin.com/pulse/broken-interview-processes-smaller-companies-need-stop-neeraj-koul-soete/)

[In Part 2, we explained incentives + physics](https://www.linkedin.com/pulse/broken-interview-processes-part-2-contd-engineering-neeraj-koul-ubfic/)

---

### The Uncomfortable Premise

The web is largely an I/O problem, not a CPU problem. *Can find elaboration* [*here.*](https://www.linkedin.com/pulse/web-mostly-io-problem-thats-why-os-networking-matter-neeraj-koul-not7c/?trackingId=1qd%2F0CzXSWGA9MhSSkpgnw%3D%3D)

Most systems today do not fail because we could not invent a better sorting algorithm. They fail because we did not understand:

- How requests traverse networks
- How TCP behaves under packet loss
- How connection pools saturate
- How databases lock rows under contention
- How GC pauses amplify tail latency
- How memory allocations create pressure
- How kernel limits quietly throttle us

> We pretend the dominant complexity is algorithmic. In reality, the dominant complexity is physical.

> Latency is physics. Throughput is physics. Backpressure is physics.

If we misdiagnose the nature of the problem domain, we will keep measuring the wrong skills.

---

### What Engineers Actually Do

Let us drop the illusion for a moment.

Entry-level and mid-level engineers - whether in startups or big tech - mostly work on CRUD flows.

- Define schema
- Design APIs
- Serialize and deserialize payloads
- Manage state transitions
- Handle request lifecycle
- Tune queries
- Add caching
- Handle retries
- Manage concurrency

> Yes, occasionally someone writes a clever algorithm. But 90 percent of day-to-day engineering work is manipulating I/O boundaries.

The critical decisions are not:

"Can you reverse a binary tree in 15 minutes?"

They are:

- Should this be synchronous or asynchronous?
- Should this run on a thread-per-request model or coroutine-based?
- How many file descriptors are we consuming?
- What is the cost of context switching here?
- What happens to tail latency when GC kicks in?
- What is the schema evolution strategy?
- What does this do to replication lag?
- How much data are we pushing over the wire?

> These decisions shape production behavior. Not whiteboard puzzles.

---

## An Example

### Thread vs Coroutine - A Small Choice With Massive Consequences

Take a simple design choice.

Thread-per-request:

- Kernel scheduling overhead
- Context switches
- Memory overhead per stack
- Lock contention risks
- Debuggable but expensive

Coroutine or async event loop:

- Cooperative scheduling
- Lower per-connection overhead
- Different starvation risks
- Harder debugging in some cases
- Failure modes that are subtle

This is not stylistic preference.

It affects:

- p99 latency
- Memory footprint
- Horizontal scaling cost
- Incident probability

> But do we test whether someone understands this trade-off deeply? Rarely.

---

### Where Production Actually Breaks

Production outages do not happen because someone could not implement Dijkstra’s algorithm.

They happen because:

- A blocking call was introduced inside an async flow
- A connection pool was sized incorrectly
- A schema caused lock escalation
- A GC pause cascaded into timeouts
- TCP retransmits under packet loss amplified latency
- Ephemeral ports got exhausted
- File descriptor limits were hit
- Cache freshness assumptions were violated

And then the firefighting begins.

> This firefighting is brutal. It burns engineers out. Some learn enormously from it. Many move on to greener fields. The cycle repeats.

> We keep hiring for abstract pattern recall while the real battlefield is in I/O behavior.

---

### Big Tech Can Afford Mismatch

Let us be honest about big tech. They know interviews are not reflective of day-to-day work.

But they are optimizing for:

- Scalability of evaluation
- Consistency across interviewers
- Objectivity
- Brand signaling
- Reducing legal risk
- Filtering at extreme scale

> They can afford false positives.

If someone underperforms:

- There are review layers
- There are safety rails
- There are guard systems
- There are mature processes

***One weak engineer, or even dozens of them, does not collapse the company.***

Startups do not have that luxury.

> In startups, hiring is leverage - and mis-hiring is compounded risk. Two wrong hires slow execution. Five start distorting standards. Ten can quietly derail product-market fit. And once a diluted culture hardens, the damage becomes structural. I've seen startups burn runway not because the pivot wasn't visible, but because the wrong team made course-correction too slow and too expensive.

***Imitating big tech without their structural cushion is not maturity, it is mimicry.***

---

### Incentives Decide What Engineers Optimise For

Engineers are rational actors.

> If the market rewards DSA grinding, they will grind DSA. ***If the market rewards systems depth, they will build systems depth.***

Right now, we have built a massive preparation ecosystem around abstract interviews. Coaching. Leetcode streaks. Mock interviews. Paid bootcamps.

Imagine if even 25 percent of that effort went into:

- Understanding Linux internals
- Reading TCP traces
- Analyzing GC logs
- Studying storage engines
- Modeling latency distributions
- Understanding database isolation levels

***The average production maturity of the industry would change.***

> But incentives must change first.

---

### A Different Philosophy - Depth In What You Have Touched

In conversations with senior ICs from Chinese tech ecosystems, one thing stood out. ***They do not necessarily ask you to solve abstract puzzles. They drill into what you have already built.***

If you say you worked on a database-heavy system, they quiz you on:

- How does your storage engine manage compaction?
- What happens during write amplification?
- How does your runtime GC behave under allocation bursts?
- What isolation level did you use and why?
- What broke at scale?

> You cannot fake depth easily. You cannot cram this in two months. This rewards lived experience, not rehearsed patterns.

---

### A Compressed Learning Model

There is a Southeast Asian company, influenced by Chinese engineering leadership ( mostly Chinese tech talent), that runs an interesting onboarding exercise.

Engineers are given:

- A fixed infrastructure environment
- A baseline service
- Target QPS
- Strict p95 and p99 latency goals

They must hit those targets.

To do so, they must:

- Optimize schema
- Tune indexes
- Adjust kernel parameters
- Choose async vs blocking wisely
- Manage connection pools
- Reduce memory allocations
- Respect cache freshness SLAs
- Understand replication impact

You cannot scale horizontally. You cannot brute-force hardware. You must reason from constraints.

> In one exercise, engineers experience years of systems learning. This is closer to what real systems demand.

---

### What I Am Proposing

> I am proposing that startups consciously build a parallel interview norm.

One that:

- Still has structure
- Still has fairness
- Still reduces subjectivity
- But evaluates production reasoning

For example:

- Give a flawed service and ask candidates to diagnose bottlenecks
- Present GC logs and ask them to reason
- Provide a simple schema and ask how it behaves under load
- Discuss a thread vs coroutine trade-off in a realistic scenario
- Evaluate how they reason about tail latency, not just average

> This does not eliminate rigor. It shifts the locus of rigor. From abstraction to application. From puzzles to physics. From recall to reasoning.

---

### The Pool May Be Small Initially

Yes, the pool might initially be smaller. But incentives reshape markets.

> If enough startups value systems depth, preparation will shift. Engineers respond to signal.

Right now, we complain about shallow production understanding - while perpetuating interview formats that do not reward depth.

That contradiction must be addressed.

---

### Final Thought

This is not anti–big tech rhetoric. It is not romantic anti-structure rebellion.

It is a call for alignment.

*Align interviews with actual work. Align incentives with production reality. Align evaluation with the physics of systems.*

> Startups cannot afford ornamental rigor. They need operational rigor.

*Seniors like you and me have a choice. We can inherit the equilibrium. Or we can help create a parallel one.*

Easier said than done.

But necessary, if we want to build engineers who understand the systems they run - not just the puzzles they solved.
