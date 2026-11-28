---
title: 'Broken Interview Processes - Part 2: Engineering Depth, I/O Reality, and What
  We’re Really Rewarding'
description: 'Broken Interview Processes - Part 2: Engineering Depth, I/O Reality,
  and What We’re Really…'
pubDate: '2026-02-13'
category: Engineering Organisations
readingTime: 7 min read
featured: false
status: published
tags:
- engineering-organisations
cover: /images/writing/broken-interview-processes-part-2-engineering-depth-i-o-reality-and-what.svg
sourceUrl: https://www.linkedin.com/pulse/broken-interview-processes-part-2-contd-engineering-neeraj-koul-ubfic
sourceImages:
- https://media.licdn.com/mediaD5612AQHLIgSbxMaU8Q
---

![](https://media.licdn.com/mediaD5612AQHLIgSbxMaU8Q)

# [Broken Interview Processes - Part 2: Engineering Depth, I/O Reality, and What We’re Really Rewarding](https://www.linkedin.com/pulse/broken-interview-processes-part-2-contd-engineering-neeraj-koul-ubfic)

After I wrote about smaller companies copying Big Tech interview processes, several thoughtful people reached out to me privately.

Their arguments were not shallow. They were reasonable.

So this is a follow-up - addressing those counterpoints directly.

Because this conversation deserves depth.

---

[In Part 1, we set the context](https://www.linkedin.com/pulse/broken-interview-processes-smaller-companies-need-stop-neeraj-koul-soete/)

[In Part 3, we’ll address feasibility + propose alternatives](https://www.linkedin.com/pulse/broken-interview-processes-part-3-incentives-production-neeraj-koul-5lf1c/)

---

### The Counterargument #1

> **"Interviews are short. We need standardized signals. Big Tech has already refined this."**

The logic goes like this:

- Interviews are time-bound.
- Judgment is hard to measure quickly.
- Big companies like Google, Meta, and Amazon have already optimized for signal.
- Why reinvent the wheel?

On the surface, this sounds practical.

But here’s the uncomfortable question:

**If you trust their signal so much, why interview at all?**

*Just hire from FAANG.*

They’ve already cleared the bar.

**What exactly are you evaluating differently?**

> Because if you are still running the same DSA rounds and the same design-the-social-network exercises, then your differentiation is an illusion.

You are outsourcing your filtering philosophy without inheriting their context.

Big Tech optimizes for:

- Scale
- Consistency
- Risk mitigation
- Internal mobility across thousands of teams

Startups optimize for:

- Architectural durability
- Cost efficiency
- Survival

Those are not the same objective functions.

***A standardized test optimized for one objective does not magically optimize for another.***

Short interviews are not the real constraint.

Shallow signal selection is.

---

### The Counterargument #2

> **“The talent pool isn’t deep enough to run the kind of interviews you’re suggesting.”**

This one is honest.

Many companies hire from the same ecosystem that trained them.

If your interviewers themselves were evaluated on:

- DSA puzzles
- Rehearsed system design
- Pattern recall

***Then continuity is natural.*** *You reproduce the same evaluation mechanism.*

But here’s the uncomfortable truth:

> If your internal engineering depth isn’t strong enough to evaluate systems thinking, that's precisely why you should fix it.

Some startups do something very intelligent:

**They bring in external advisors, consultants, or deeply experienced engineers early, not to write code, but to help shape architecture and evaluation standards.**

This is not weakness.

It's strategic humility.

If you don't have the internal bar to detect depth, borrow it.

Build it.

Institutionalize it.

**Because hiring shallow depth repeatedly does not solve the problem - it compounds it.**

---

### The Counterargument #3

> **“Startups need feature velocity. You ship fast. Clean architecture can come later.”**

This one is seductive.

And partially true.

Startups absolutely need velocity.

But velocity and architectural blindness are not the same thing.

There's a difference between:

- Conscious trade-offs
- And accidental debt

**The problem isn't *"dirty code".* The problem is structural decisions that become irreversible under growth.**

### Let's take a concrete example: ( Elaborating on this in a later section too)

***Your initial database schema.***

Early stage:

- It works.
- You ship.
- Everyone is happy.

Then growth happens.

Now:

- Dozens of services depend on that schema.
- Backward compatibility becomes sacred.
- Migrations cut across the entire stack.
- Feature deadlines dominate.
- Nobody has time to refactor.

Suddenly, the architecture is frozen.

Not because it was optimal.

But because it became too expensive to change.

Schema design is not cosmetic.

It shapes:

- Query patterns
- Indexing strategy
- Data locality
- Lock behavior
- Scaling constraints

And undoing it during hyper-growth is rarely feasible without significant pain.

This is not theoretical.

Every startup that scales experiences some version of this.

Velocity compounds.

But so does debt.

**And debt in distributed systems is nonlinear.**

---

## The Deeper Question

> If standardized interview processes are producing the right engineers for startups, why is firefighting the norm in so many of them?

Why does:

- Architectural debt accumulate rapidly?
- Cloud cost grow nonlinearly?
- p99 drift upward over time?
- Reliability remain reactive instead of intentional?

Either:

1. The hiring signal isn't aligned with the real problem.
2. Or the incentives after hiring distort behavior.

Likely both.

---

## Something We Don't Say Out Loud

> Engineers optimize for what the market rewards.

If the market rewards:

- LeetCode mastery
- Pattern recall
- Buzzword fluency

Then engineers will invest months preparing for that.

Far fewer invest the same depth in:

- OS scheduling
- TCP congestion control
- Queueing theory
- Backpressure modeling
- Thread pool mechanics
- Memory locality
- GC behavior under burst load

But when production degrades, those fundamentals determine outcomes.

We have created a preparation ecosystem optimized for interview performance — not production resilience.

And then we act surprised when firefighting becomes normal.

***This one pains me ( for real )***

> Engineers today spend months grinding DSA problem sets, paying for courses, optimizing for timed pattern recall because that's what the market rewards. Yet in most production systems (not all, but most), algorithmic cleverness is rarely the bottleneck; I/O behavior, backpressure, memory pressure, and networking realities are. If even a fraction of that same rigor were invested in mastering OS and networking fundamentals, the quality of systems would improve materially and perhaps firefighting wouldn't feel like the default operating mode of so many tech teams. The burnout is a result of the very system we have incentivized to build.

---

## The Real Cost of Getting This Wrong

It is easy to rewrite a function.

It is extremely hard to rewrite an architecture under growth pressure.

Once:

- Schemas are entrenched
- Services are tightly coupled
- API contracts are proliferated
- Scaling assumptions are baked in

Reversal becomes organizationally expensive.

Technical debt isn't just code.

It's decision momentum.

And interviews are where decision momentum begins.

---

## This Is Not About Elitism

**This is not about being "anti-DSA".**

It's about alignment.

If your core product is a web system that is mostly I/O-bound…

And your primary risks are:

- Latency amplification
- Backpressure collapse
- Cost explosion
- Scaling bottlenecks

Then your hiring signal must correlate with those risks.

***Otherwise, you're optimizing for aesthetics, not survival.***

---

## An Uncomfortable Story ( Tech Startups can relate to, and hence a word of caution to the CTOs / Decision Makers)

In one of the mid-stage companies I’ve consulted with, a single architectural decision specifically around schema design and data modeling of the core database was responsible for upwards **30% of the daily cloud bill**.

> Thirty percent. Not because the business required it. Not because traffic demanded it.

But because early design choices were made without modeling:

- Access patterns
- Index amplification
- Join explosion
- Data locality
- Write amplification
- Hot partitions

With relatively simple data model changes - nothing exotic, no new infrastructure - that cost could have been brought down to ***under 5%****.*

> Thirty percent was structural waste.

But here’s the real problem:

By the time the company noticed, the schema was entrenched.

- Dozens of services depended on it.
- API contracts assumed it.
- Feature velocity was non-negotiable.
- Migration risk was politically expensive.

So the cost persisted.

Not because it was optimal.

Because it was hard to undo.

This is the part that rarely gets discussed.

- Architecture debt doesn’t scream early.
- It compounds quietly.
- And interviews are where that compounding begins.

If your hiring process selects engineers who optimize for:

- Passing standardized puzzles
- Rehearsed system design narratives
- Interview performance

But does not detect:

- Cost modeling instincts
- Systems-level thinking
- Data model foresight
- OS and networking fundamentals

Then don’t be surprised when:

- Firefighting becomes normal.
- Cloud cost grows faster than revenue.
- "Refactor later" becomes permanent.
- Your architecture hardens before your maturity does.

> You cannot refactor your way out of foundational hiring misalignment. And you cannot scale your way out of physics.

> *Founders often obsess over product-market fit. But technical-market fit matters too.*

If your architecture cannot scale linearly in cost and complexity, growth amplifies fragility.

Hiring is not a ritual.

It is your earliest architecture decision.

And it compounds longer than any feature you ship.

That’s the uncomfortable part.

---

## A Final Thought

I'm writing this follow-up because multiple people reached out privately with these arguments.

And they were thoughtful arguments.

But thoughtful objections deserve thoughtful responses.

- Startups do need velocity.
- They do face short interview windows.
- They may not initially have deep evaluators.

All true.

**But none of those constraints justify copying a process optimized for a different problem.**

Hiring is not a ritual.

It's a systems design decision.

***And like all systems decisions - it compounds, longer than any feature you ship.***

---

Contd. in [Part 3](https://www.linkedin.com/pulse/broken-interview-processes-part-3-incentives-production-neeraj-koul-5lf1c/)

---
