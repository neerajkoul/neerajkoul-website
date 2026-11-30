---
title: Distributed Systems Don't Fail - They Become Untrustworthy
description: Why distributed systems become unpredictable before they go down - and how to design for partial failure, controlled degradation, staleness, retries and admission control.
pubDate: '2026-03-25'
category: "Distributed Systems & Architecture"
readingTime: 26 min read
featured: false
status: published
tags:
- distributed-systems
cover: /images/writing/distributed-systems-dont-fail-they-become-untrustworthy.svg
sourceImages: []
---


# Distributed Systems Don't Fail - They Become Untrustworthy

---

## The Lie We Tell Ourselves

We taught an entire generation of engineers to think in two states:

- System is up. System is down.
- Request succeeded. Request failed.
- Green. Red.

*This binary thinking fits perfectly on a dashboard.*

- It fits neatly into an SLA contract.
- It matches the way we learned to write if statements. It does not fit reality.

But the ***uncomfortable truth*** is that most production systems that hurt users are **not down**.

- They are up.
- They are responding to requests.
- They are returning HTTP 200 and passing health checks.
- At the same time, they are quietly, systematically delivering wrong, incomplete, or inconsistent results.
- They are technically available and functionally untrustworthy.

***We have no good word for that state, which is probably why we ignore it.***

---

### Examples:

Imagine an e-commerce site.

- You search for "wireless headphones."
- The page loads instantly (`HTTP 200`).
- It shows five products.
- But three of them are actually out of stock, and the "add to cart" button for one of them is missing because a microservice timed out.
- The system is "up."
- But for you, the user, it's useless and frustrating.
- The site didn't crash, but it failed its job.

---

Think about a hospital.

When you ask, "Is the hospital working?" the answer is almost always yes.

- The lights are on.
- Doctors are present. Patients are being seen.

But now ask a different question: "Is the hospital working ***correctly***?"

- Are the right patients getting the right medication at the right dose?
- Are test results being routed to the right doctor?
- Are triage decisions being made with accurate information?
- A hospital can be open and operational while being deeply, dangerously broken in ways that no fire alarm will tell you about.

Your distributed system is that hospital. *And most of your monitoring is just checking whether the lights are on.*

---

## Failure is Not an Event. It is a Drift.

**Failure is Not an Event. It is a Drift.**

We think of failure the way we think of a light bulb burning out.

- One moment it works.
- The next, it does not.
- The transition is instantaneous, obvious, and impossible to miss.

*Real systems fail more like human bodies age.*

- Nobody wakes up one morning and has suddenly aged twenty years.
- It happens continuously, invisibly, across thousands of small changes - a little less elasticity in the skin, a little more time to recover from effort, a slightly longer delay between intention and execution.
- Each individual change is imperceptible.
- The cumulative drift over a decade is undeniable.
- And there is never a clean threshold where "young" becomes "old."
- There is only the gradual, continuous slide.

*Distributed systems degrade exactly this way.*

---

- A GC pause adds 30ms to your database response time. Imperceptible.
- A client-side timeout is configured at 2 seconds, so this is nowhere near the threshold.
- A week later, that same GC pause is 60ms. Still imperceptible on its own.
- But now p99 latency has crept from 200ms to 380ms.
- Some clients are starting to wait noticeably longer.
- Two weeks later, the pause is intermittently hitting 200ms. p99 is at 800ms.
- Some requests are timing out.
- Clients retry. Load increases.
- The database, now receiving more queries than before, starts pausing more frequently.

Nothing broke.

- Nothing was deployed.
- Nobody made a mistake last Friday that caused this.
- The system drifted.
- And the monitoring, designed to catch the light bulb burning out, saw nothing worth alerting on the entire time.

*This is the slide we do not design for.*

- The gradual, quiet transition from *predictable* to *unpredictable* to *untrustworthy*.
- Not the cliff edge of outage. The long slope that leads to it.

---

## What Actually Happens In Production

Let's be concrete. Let's walk through a real degradation, step by step, the way it actually unfolds - not as a postmortem reconstruction, but as it feels while it is happening.

---

### Step 1: Something small slows down.

- Your primary database host develops slightly elevated GC pauses.
- Not alarming - 40ms on top of normal response times.
- Your p50 query latency is 90ms. It used to be 55ms.
- The dashboard threshold for alerting is 200ms. You are well within it.

The on-call engineer checks the dashboard at 2am during a spike, sees nothing actionable, and goes back to sleep.

- Reasonable call.
- It looks fine. It is not fine.

---

### Step 2: Tail latency begins expanding silently.

- p50 moves slowly because it represents the median request - the typical case. The typical case is still okay.
- But p99 - your worst 1 in 100 requests - has moved from 400ms to 1.1 seconds.
- For a service handling 2000 requests per second, that is roughly 20 requests per second in the slowest one percent. It is not necessarily 20 distinct users; one user may generate multiple requests.
- Not broken enough to file a ticket.
- Broken enough to quietly lose confidence in your product.
- They don't complain. They just remember.

Your dashboard still shows mostly green because the ***average*** is fine.

- ***Averages are the great lie of system observability.***
- They are mathematically designed to hide the extremes.
- Your system is defined by its worst-case behavior under load, not its best-case behavior under ideal conditions.
- ***p50 is comfort. p99 is truth.***

---

### Step 3: Retries begin, and nobody notices they've become an accelerant.

- Your mobile application has a built-in retry policy.
- Any request that times out or returns a 5xx is retried up to three times, with a short backoff.
- This was a deliberate engineering decision made eighteen months ago, and it was the right call at the time.
- *Transient failures happen. Retries handle them gracefully.*

*Except now, the failures are not transient.*

- They are caused by an overloaded database.
- And every retry is an additional query to that database.
- A request that fails once becomes two requests.
- A request that fails twice becomes three.
- Your traffic has not grown.
- Your load can grow substantially without any increase in user traffic. The exact amplification factor depends on the probability of failure at each attempt and the retry policy; 2.4 is an illustrative scenario, not a consequence of the preceding two bullets alone.

This is the thing engineers consistently underestimate about retries:

- they are load multipliers.
- Under *normal conditions*, they are *invisible* - failures are rare, retries are rare, the amplification is negligible.
- Under *stress*, they transform from a *resilience mechanism into a distributed self-inflicted attack*.
- You wired every layer of your stack - mobile client, API gateway, service mesh, individual microservices - to retry on failure.

*Congratulations. You have built a system that, under failure conditions, generates several times its normal load. Each layer amplifies the layer below it.*

---

### Step 4: The feedback loop closes and the system enters a new, unstable equilibrium.

- More latency causes more timeouts.
- More timeouts trigger more retries.
- More retries increase load.
- More load causes more latency.
- The loop is now closed.

*This is not a metaphor.*

- This is a real, physical feedback loop.
- Each iteration makes the next iteration worse.
- There is no external cause sustaining it - the system is sustaining itself in a degraded state.
- And unlike a component failure that can be fixed by restarting a process or failing over to a replica, a feedback loop cannot be fixed by any single action.

*You need to break the loop - which usually means shedding load, which usually means dropping requests, which is the one thing most systems are not designed to do gracefully.*

---

### Step 5: Correctness begins drifting in ways that don't show up in any metric.

*Under sustained pressure, guarantees that seemed solid start bending at the edges.*

- Your payment service deduplicates requests based on an idempotency key - the same key in, the same result out, no duplicate charge.
- This works because deduplication lookups are fast when the database is healthy.
- Under load, the deduplication lookup itself starts timing out.
- The code, written to be resilient, falls back to processing the request rather than failing it - because an incorrectly rejected payment feels worse than a slight risk of duplication. Reasonable decision in isolation.
- Except now, under load, a user's payment request times out on the client side, the client retries, and both the original and the retry complete - because the deduplication check failed for the second one while the database was struggling.
- ***One user. Two charges.***
- Your inventory service reads stock counts from a read replica that is now 8 seconds behind the primary due to replication lag caused by the increased write load.
- Eight seconds is nothing under normal conditions.
- Under flash sale conditions, where 400 units sell every 6 seconds, an 8-second lag means the replica is permanently showing stock counts that are one full cycle behind reality.
- *The system oversells. Orders are confirmed for items that do not exist.*

*Nothing is down.*

- Every service is responding.
- Every health check is passing.
- And you are creating real financial and operational problems for real users at a rate your dashboards cannot see.

---

### Step 6: The system begins lying to its operators.

*This is the phase that turns incidents into disasters.*

- Health check endpoints respond with 200 OK - they always will, because they only prove the process can receive and respond to HTTP.
- Error rates are elevated but within the threshold someone set two years ago based on a different scale of traffic.
- Alerts are firing, but several of them have been firing intermittently for weeks, and the team has learned to treat them as noise.
- *The p99 latency alert goes to a Slack channel that seventeen people are in and nobody feels directly responsible for.*

*The system is telling its operators it is fine.*

- The operators, rationally, believe it.
- Users are experiencing double charges, out-of-stock confirmations, failed checkouts with no explanation, and order status pages that show different states on refresh.

And here is the part that should make you genuinely uncomfortable:

- by the time the incident is declared and the war room is assembled, the damage has already been done.
- The recovery is not just technical anymore. It is reputational.
- You can fix the database in an hour.
- *You cannot fix the user who will tell five colleagues not to use your platform because it charged them twice and took a week to refund.*

***Trust, once lost at scale, does not come back when the dashboards turn green.***

---

## Where Our Mental Models Actively Betray Us

---

### We worship averages and they lie to us constantly.

Imagine a toll booth on a highway.

- On most days, it processes cars in 20 seconds each.
- But on Fridays, every third car takes 4 minutes because they are paying in exact change and arguing about the toll rate.
- The average toll time is still pretty good - maybe 45 seconds.
- *But every Friday, a 3-kilometer backup builds up, people miss flights, and someone eventually drives the wrong way out of frustration.*

*The average is not the experience. The average is a single summary statistic; by itself, it says nothing about the shape of the tail or how widely response times vary*.

- And in distributed systems, it is the extremes that cause cascading failures, user complaints, and data corruption.
- A single p99 request that takes 8 seconds can hold a database connection open, block a thread, and cause a downstream service to time out - creating p99 failures downstream, which create p99 failures further downstream.
- ***One bad request, rippling outward.***

*Your system's user experience is not captured by its average alone; examine the distribution and the tail, alongside throughput and correctness.*

*Build your understanding of your system around p99 and p99.9. Everything else is* ***comfortable noise.***

---

### We treat retries as a free lunch and then act surprised when the bill arrives.

Every layer of a modern service stack adds retries.

- The mobile client retries on timeout.
- The load balancer retries on connection failure.
- The service mesh retries on 5xx. Individual microservices retry their downstream calls.
- This is usually documented nowhere comprehensively.
- It just accumulates, layer by layer, as individual engineers make locally reasonable decisions.

The result can be a system where a single user action, under failure conditions, generates many requests to the bottom-most service. The source's *3 × 2 × 3 × 2 = 36* example is valid only if those four numbers represent the maximum total attempts at each successive layer, and each attempt fans out to the next layer.

The actual amplification depends on whether each configured number means retries or total attempts, which failures trigger retries, and whether retries at each layer overlap. Count total attempts consistently; do not multiply retry counts as if they were attempts.

***Retries need to be designed as a system-wide concern, not a per-layer convenience***.

- You need to know the total amplification factor across your entire stack.
- You need retry budgets.
- You need circuit breakers that actually open.
- *And you need to accept that under some failure conditions, the right answer is to fail fast and honestly rather than retry your way into a collapse.*

---

### We trust health checks the way we trust a car's fuel gauge - which is to say, more than we should.

A basic liveness check answers a narrow question: is the process alive and able to respond? A readiness check answers a different question: should this instance receive traffic? Neither automatically proves end-to-end correctness.

A 200 OK from a simple liveness endpoint does not tell you:

- whether the database connection pool is saturated and new queries are queuing.
- It does not tell you whether the downstream service this process depends on is responding correctly.
- It does not tell you whether the message queue this process consumes from has backed up to 500,000 unprocessed messages.
- It does not tell you whether the cache this process reads from has a 15% hit rate instead of the expected 95%, meaning every cache miss is hammering the database.

*A process can return 200 OK from its health endpoint while being completely incapable of performing its actual function.* We know this. It is not a secret.

And yet we wire health checks to load balancers, auto-scaling policies, and on-call alerts, and treat the green dot as a statement of correctness. *It is not. It is a statement of existence.*

---

*Real health is not "can I respond?"*

- Real health is "*am I responding correctly, within expected latency bounds, with the correctness guarantees I have committed to?*"
- Build health checks that actually measure that.
- *They are harder to write. They are worth every minute.*

---

### We overestimate eventual consistency because we test it when things are calm.

*Eventual consistency is an elegant tradeoff.*

- You give up the guarantee that all replicas agree at every instant, and in return you get availability, partition tolerance, and the ability to scale reads horizontally.
- Under normal conditions - low contention, modest write rates, predictable timing - it works beautifully.
- Data converges quickly. Conflicts are rare.
- The system behaves correctly in practice even without strong consistency guarantees.

*Under stress, the "eventually" in "eventual consistency" starts to stretch.*

- Replication lag grows because the primary is handling more writes than normal.
- The window during which replicas disagree expands from milliseconds to seconds.
- During that window, users reading from different replicas see different states.
- A user checks their order status on one device - it shows "confirmed."
- They check on another device - it shows "pending."
- *Neither is wrong. The system is eventually consistent.*
- ***But the user does not know that. To the user, your system is lying about the state of their order.***

Add retries to this picture.

- A write times out - did it commit or not? *The client retries.*
- If the original write committed before the timeout, you now have a duplicate event being processed.
- Your "at-least-once delivery" guarantee, which sounded reasonable in a design review, now means "at-least-once, and under load, frequently more than once, and you need to make sure every consumer is idempotent, and you tested that, right?"
- *Usually the answer is: not thoroughly enough.*

---

### We accept all traffic at full capacity and then act surprised when we collapse.

Most services are built with a simple contract:

- if a request arrives, process it.
- There is no concept of "I am currently at capacity and cannot do this well."
- There is just the queue, filling silently, and the threads trying to drain it, and the latency climbing, and the timeouts multiplying, and eventually the collapse.

This is not how any other capacity-constrained system operates.

- Airlines overbook, but they have a process for what happens when the flight is full.
- Restaurants have wait lists.
- Emergency rooms have triage.
- Every physical system that regularly operates near capacity has a mechanism for managing excess demand, because the alternative is worse outcomes for everyone.

Your service needs the same.

- Not just "*reject if completely overwhelmed*" but "*understand my current capacity, understand the cost of each request type, and make an active decision about whether to accept new work before accepting it*".
- That decision might result in a fast 429 or 503. That is fine.

***A fast rejection is information the client can act on. A slow timeout after 30 seconds of processing is not. For operations that may have committed before a timeout, callers still need idempotency or a way to reconcile the outcome before retrying.***

*"We treat '****accepting all traffic****' as a badge of honor until it becomes a suicide pact. Then we act surprised when the system collapses under its own weight. I’ve stopped arguing this with purists; some would rather see a system crash than see it say 'No.'*

---

## What We Should Actually Be Designing For

- Not perfection. Not zero failures. Not infinite capacity.
- But **controlled, legible, honest degradation**.

A system that, under stress,

- fails in predictable ways,
- fails in limited ways,
- and is honest about how it is failing - both to its operators and to its users.

*That is the actual engineering goal. Everything else is either a prerequisite or a proxy for it.*

---

### Design for partial responses, not all-or-nothing.

Most requests in a complex system touch multiple dependencies.

- A product detail page might call five separate services - core product data, pricing, inventory status, user reviews, and personalized recommendations.
- Under normal conditions, all five respond in under 100ms and the page assembles in 150ms total.
- Beautiful.

Now imagine the recommendations service is struggling.

- Response times have climbed to 4 seconds. What does your system do?

Most systems, as built, do one of two things.

- They wait - holding the entire response hostage to the slowest dependency, delivering a 4-second page load to every user visiting any product page.
- Or they time out - failing the entire request, serving an error page, losing the sale entirely.
- Both outcomes are dramatically worse than the obvious alternative: *render the page without recommendations, in 150ms, with a placeholder where recommendations would appear.*

The user gets a complete, usable product page.

- They see the product, the price, the reviews, the stock status.
- They can buy.
- *The recommendations are missing, but they did not know they were supposed to be there, and they do not care. They got what they came for.*

---

This requires deliberate design.

- It requires identifying, for every request, which dependencies are *required* (without this, we cannot serve anything useful) and which are *enhancing* (without this, we serve something slightly less good).
- Required dependencies failing causes the request to fail.
- Enhancing dependencies failing causes the response to degrade gracefully.
- This distinction must be explicit in the code and tested in isolation.

The mental shift required:

- stop thinking of your API response as a single atomic unit.
- Think of it as an assembly of components, each independently failable, each independently degradable, with a clear specification of what the minimum viable response looks like.

---

Users tolerate incompleteness.

- They experience it daily - a slow image that hasn't loaded yet, a feature that says "try again later."
- ***What they do not tolerate is unpredictability.***
- "This feature is temporarily unavailable" is understandable.
- "The page failed with a 500 error" is a trust-destroying event.

---

### Design for explicit staleness decisions, not implicit freshness assumptions.

- Every piece of data your system serves sits somewhere on a spectrum between "*must be real-time*" and "*perfectly fine to be stale*".
- Most systems pretend this spectrum does not exist.
- They treat all data as if it has the freshness requirements of a stock ticker, serve it all from the live database, and pay enormous latency and fragility costs for no real user benefit.

Let's be concrete about the spectrum.

At one end:

- the final confirmation and commit of a payment. "Your order total is ₹4,299. Confirm?" The amount must be validated against the authoritative pricing and order state when the transaction is committed.

- Showing a stale price at confirmation can be a correctness failure with real financial consequences. A cached value may still be used for display, but it must not be trusted as the authority for the final charge.

Slightly further along:

- the available inventory count on a product page. "Only 3 left in stock."
- This probably needs to be within a few seconds of accurate during a flash sale.
- It can be 30 seconds stale on a normal afternoon.
- **Context matters.**

Further still:

- the list of categories on the homepage.
- "Electronics, Clothing, Books, Home..."
- This changes maybe once a month.
- Serving it from a cache that is 1 hour stale costs you nothing measurable.
- Serving it from the live database on every page load costs you a database read on every single visit to your site, which for a large platform is millions of reads per hour for data that has not changed.

At the far end:

- aggregated metrics, analytics dashboards, recommendation models.
- These are perfectly fine being hours old.
- Nobody is making a time-sensitive decision based on yesterday's recommendation model.

---

The engineering discipline here is to make these staleness decisions *explicit* and *intentional*, not accidental consequences of whether something happens to be cached.

- Write down the acceptable staleness window for every piece of data in your system. Enforce it.
- And then, under load, when you need to shed work, you know exactly which data sources you can serve stale and for how long, without creating user-visible correctness failures.

***Stale data served fast is often better than fresh data served slow.***

- This is not a compromise.
- It is the right engineering tradeoff for the context, made deliberately rather than stumbled into accidentally.

---

### Prioritize ruthlessly, and be honest about the fact that you are doing it.

Here is a thought experiment.

- Your system is under severe load - more traffic than it can handle at full quality.
- Something has to give.
- In the absence of explicit prioritization, what gives?

The honest answer is:

- whatever happens to be at the back of the queue.
- Whatever request arrived 50ms later than the others.
- There is no intelligence to it.

A user completing a ₹50,000 enterprise purchase might be behind a bot scraping your product catalog for price comparisons.

- They wait the same amount of time.
- They get the same quality of service.
- When the system starts dropping requests, it drops them indiscriminately.

---

This is not a neutral choice.

- It is a choice to let randomness decide which users get good service under stress.
- And it is the choice most systems make by default, because explicit prioritization requires upfront thought about what actually matters.

---

The right approach starts with a simple, honest question: *if you could only guarantee correct, fast service to one tier of traffic during a crisis, what would it be?*

For most systems the answer is obvious:

- completed purchases and payment processing, authentication and session management, order status and fulfillment tracking for existing orders.
- These are the flows where a failure has immediate, concrete consequences - financial, operational, reputational.

The next tier is important but more tolerant of degradation:

- browsing, search, discovery.
- A slow search result is frustrating.
- A failed payment is a lost customer.

The lowest tier is high-volume but low-criticality:

- analytics event collection, recommendation refreshes, search index updates, audit log writes.
- These can be deferred, batched, or dropped during stress without any user-visible impact.

---

Implement these tiers explicitly.

- Separate thread pools.
- Separate queues.
- Separate rate limits applied to the lowest tier first when capacity is constrained.
- Circuit breakers that protect high-priority paths from being starved by low-priority volume.
- And critically - make this prioritization visible in your observability.
- You should be able to look at a dashboard during an incident and see, by tier, what percentage of requests are being served at full quality, degraded quality, and rejected.

*If everything is high priority, nothing is. You have just made prioritization impossible to enforce.*

---

### Build admission control, and treat it as the respectful option.

The most counterintuitive principle in this list, and the one engineers most consistently resist: *sometimes the right answer to an incoming request is to refuse it before you start working on it.*

- This feels wrong.
- The whole point of a service is to handle requests.
- Refusing them feels like failure.
- It feels like giving up.

*It is actually the most user-respectful engineering decision you can make under capacity pressure.*

---

Here is the analogy.

- You are at a busy urgent care clinic.
- The waiting room has 40 people.
- The average wait time is 3 hours. You walk in.

The receptionist has two choices.

- The first choice: say nothing, hand you a number, let you sit down, and let you discover 3 hours later that the wait is 3 hours - after you have already called off your afternoon plans and sent your work messages.
- The second choice: tell you immediately - "We are currently at full capacity. The wait is approximately 3 hours. There is another clinic 15 minutes away with a 45-minute wait, or you can leave your number and we will call you when capacity opens up."

*The second clinic is not worse at medicine. It is better at respecting your time and your ability to make informed decisions.*

*Admission control is that second clinic.*

- Before accepting a request, check whether you have capacity to serve it within your committed latency and correctness bounds.
- If you do not, say so immediately.
- Return a 429 with a `Retry-After` header when the caller is being rate-limited.
- Return a 503 with an actionable message when the service is temporarily unable to accept work; a `Retry-After` header may also be appropriate.
- Return something fast, honest, and actionable.

What you should not do is accept the request,

- queue it behind 50,000 other requests,
- let it sit for 30 seconds,
- and then fail it with a timeout and no explanation - leaving the client uncertain whether the operation completed or not, and the user staring at a spinner that eventually resolves into a cryptic error.

***Fast, honest rejection is a feature***.

- It is a contract with your callers: "I will not pretend to accept work I cannot do."

*Slow, ambiguous failure is a broken contract. It wastes the caller's time, exhausts your resources on work that will not complete, and leaves the system state uncertain.*

---

Implementing admission control properly means measuring your current capacity in real time, ***not just CPU percentage***, but:

- queue depth,
- thread pool utilization,
- active connection count,
- response latency trend.

It means establishing thresholds below which you accept all work and above which you start shedding.

- And it means shedding in the right order - lowest priority first, highest priority last, with the goal of maintaining full-quality service for the things that matter most even as everything else degrades.

---

### Design explicitly for the degraded middle state - because that is where the real battle happens.

This is the principle that most engineering teams, most runbooks, most monitoring systems, and most incident response processes completely ignore.

- And it is the one that will cost you the most.

---

Systems are designed for two states.

- Normal operation: everything healthy, traffic within expected bounds, all dependencies responding.
- Total outage: service is down, alerts are firing, incident is declared, war room is assembled.
- The runbooks cover both.
- The monitoring covers both.
- The on-call rotation is organized around both.

---

The *state nobody designs for* is the one that occurs most often, causes the most damage, and lasts the longest: ***partial degradation***.

- One of three database replicas is slow.
- The cache hit rate has dropped from 94% to 71%.
- Event processing is keeping up but with a 40-second lag instead of the normal 2 seconds.
- p99 latency is 3x elevated but the error rate is only 0.8%, below the alerting threshold.
- The system is clearly not healthy, but it is clearly not down, and nobody is sure whether to declare an incident or wait and see.

*That middle state is where systems spend the most time before a major incident.*

- It is where the slow accumulation of correctness errors happens - the duplicates, the stale reads, the failed idempotency checks.
- It is where user trust erodes, silently, before any alarm fires.

**Design for it explicitly.**

---

For every major component in your system:

- define what partial health looks like. Not just "healthy" and "unhealthy" but "healthy," "degraded-minor," "degraded-major," and "critical."
- Define the specific observability signals that indicate each state - not just error rate and latency, but queue depth, cache hit rate, replication lag, connection pool utilization, thread saturation.
- Build alerts that fire at "degraded-minor" with low urgency - not a page, but a notification that something is drifting.
- Build runbooks for the degraded states, not just for the outage.

---

Most importantly: test those states deliberately.

Chaos engineering is usually thought of as:

- "what happens when a service goes down?"
- Extend it to "what happens when a service is slow?" and "what happens when our cache hit rate drops to 60%?"
- Run those experiments in production during low-traffic periods.
- Find out what your system actually does in the degraded middle state before a real incident forces you to find out the hard way.

*The engineers who sleep through incidents are not the ones with the best monitoring of healthy and unhealthy states. They are the ones who have designed and tested their system's behavior in every state in between.*

---

### What This Means for How You Build Systems

The industry has optimized for two things:

- adding features faster and keeping uptime high.
- Both are measurable.
- Both look good on roadmaps and engineering blogs.

*Neither one addresses the actual failure mode of distributed systems at scale.*

- You cannot monitor your way out of this.
- Better dashboards do not fix a system that has no design for partial failure.
- They just give you a more detailed view of the collapse.

*You cannot retry your way out of this.*

- More aggressive retry policies under failure conditions actively make it worse.
- Retries are not resilience.
- They are amplification.

*You cannot autoscale your way out of this.*

- Autoscaling helps with capacity pressure from traffic growth.
- It does not help with feedback loops, correctness drift, or the slow accumulation of unreliability that comes from a system with no design for degradation.
- You just get more instances of a broken system.

---

***The real solution is design-time***. It requires asking, for every component and every interaction, a set of questions that most engineering teams do not ask:

- What is the minimum viable response I can serve if one of my dependencies is unavailable?
- What is the acceptable staleness window for each piece of data I serve?
- What is my total retry amplification factor across all layers of my stack?
- What does this component do when it is at 80% capacity? At 95%? At 105%?
- What are the observability signals that indicate I am in the degraded middle state, and what triggers a response?
- Have I tested partial failure, not just total failure?

These questions are harder than ***"is it up?"***

- They produce answers that do not fit cleanly on a dashboard.
- They require coordination across teams and layers.
- They require accepting that some requests will be rejected or degraded by design, which feels uncomfortable.

*They are also the only questions that actually prepare you for how production systems behave.*

---

## Closing

*We do not lose systems when they go down. We lose them when they* ***stop being predictable****.*

- When latency becomes random - the same operation takes 200ms on some requests and 4 seconds on others, for no reason the user can identify or predict.
- When results become inconsistent - the same query returns different answers depending on which replica answered it, and refreshing the page changes the state.
- When correctness becomes probabilistic - the payment might have gone through, or it might not, and the only way to know is to wait and see if the charge appears.

---

Users can tolerate:

- slowness, if it is consistent.
- They know a cold-start takes 10 seconds and they budget for it.
- They can tolerate explicit failure - a clear error message that says "this didn't work, please try again" is actionable.

What they cannot tolerate,

- and what erodes trust permanently and quietly, is randomness.
- Not knowing what will happen when they click a button.
- Not knowing whether to wait or try again or call customer support.

---

*That randomness is not caused by downtime.*

- Downtime is visible.
- Downtime gets fixed.

*The randomness is caused by a system that has drifted into the unpredictable middle state, has no design for that state, has no observability into that state, and is quietly misreporting itself as healthy to everyone responsible for it.*

---

The real failure mode of distributed systems is not the outage you declare at 2am and resolve by sunrise.

- It is the slow, invisible accumulation of unreliability that makes users stop trusting you, long before any alert fires, long before any runbook is opened.

***Design for that. Build observability into that. Test that. Before it designs your incident history for you.***

---
