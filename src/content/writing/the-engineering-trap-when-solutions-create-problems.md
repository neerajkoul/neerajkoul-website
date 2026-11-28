---
title: 'The Engineering Trap: When Solutions Create Problems'
description: 'The Engineering Trap: When Solutions Create…'
pubDate: '2026-10-14'
category: Engineering Judgement
readingTime: 16 min read
featured: false
status: published
tags:
- engineering-judgement
cover: /images/writing/the-engineering-trap-when-solutions-create-problems.svg
sourceUrl: https://www.linkedin.com/pulse/component-you-chose-add-neeraj-koul-iazmc
sourceImages:
- https://media.licdn.com/mediaD5612AQHyjcikpR7Rjg
- https://media.licdn.com/dms/image/v2/D5612AQE6O6iDMjGHAQ/article-inline_image-shrink_1500_2232/B56aE4ilcuGcAQ-/0/1791949953289?e=1797465600&v=beta&t=ORoPmB0uiQ0HD3d0Vnzc-g3LSibrg5koSLYUtwOYZi8
- https://media.licdn.com/dms/image/v2/D5612AQEV1NVpvlXOEQ/article-inline_image-shrink_1500_2232/B56aE4ilrFKgAQ-/0/1791949954024?e=1797465600&v=beta&t=v0Yw5bMNrCmDgXo6OtXvm-tjrf9r5yNd8bTkphwlpFo
- https://media.licdn.com/dms/image/v2/D5612AQHpUjp1jvwAtQ/article-inline_image-shrink_1500_2232/B56aE4ilZ5KEAU-/0/1791949952972?e=1797465600&v=beta&t=62lFd76wGJU-waudS8UM3NqMtqxPNFuv9Dp2HnbvuDg
- https://media.licdn.com/dms/image/v2/D5612AQE5v-ydDq7jLg/article-inline_image-shrink_1500_2232/B56aE4ilhXKYAQ-/0/1791949953524?e=1797465600&v=beta&t=czSgIBezt6UcDXT-TWjkRiiZfWMsoRyxu1CePQ2kwa4
- https://media.licdn.com/dms/image/v2/D5612AQHelKj0oZJubw/article-inline_image-shrink_1500_2232/B56aE4imGcIsAU-/0/1791949955939?e=1797465600&v=beta&t=JZH3NQxjFGDwS6V7Q0D4dVmhRY8rxt_zmVeqbRVgHnM
---

![](https://media.licdn.com/mediaD5612AQHyjcikpR7Rjg)

# [The Engineering Trap: When Solutions Create Problems](https://www.linkedin.com/pulse/component-you-chose-add-neeraj-koul-iazmc)

## On solving problems you don't have, and the five questions that stop you

*One of the most expensive mistakes in software engineering is solving a problem you don't have.*

- We choose databases before understanding access patterns.
- We introduce Kafka when a database-backed queue would do.
- We adopt Kubernetes for workloads that could run on a couple of VMs.
- We add frameworks to standardise development before asking whether the standardisation is worth the machinery it brings.

Then comes the dangerous part: ***we start inventing problems to justify the solutions we've already chosen.***

This is why I keep coming back to first principles.

- Start with the workload, the access patterns, the failure semantics and the actual customer promise.
- Work outward from there.
- An architecture diagram is not a strategy, and the number of boxes on it is not a measure of engineering quality.

---

I wanted to go beyond making that point in a [short post](https://lnkd.in/p/gQS62c26) that I posted on LinkedIn sometime back.

- So let's follow one ordinary requirement from day one to month eighteen, number every decision, and then build it again the boring way.
- We can compare the two systems step by step instead of arguing from taste.
- Each step is numbered in square brackets, like [4].
- When I say [8] exists only because of [1] and [4], you can go back to the diagram and trace the dependency.

The point is not that any one technology is bad. The point is to make the cost of each decision visible.

---

## The requirement

Here is the entire problem.

***[0] When a customer places an order, email them an invoice.***

Some context, because context is what most architecture discussions skip:

- About 2,000 orders a day. That is roughly 1.4 orders per minute on average. Even if the peak hour is twenty times the average, that is about one order every two seconds.
- One product team owns both the ordering code and the invoicing code.
- Finance occasionally wants a report: revenue by customer region, by month.
- An invoice that arrives 30 seconds late is fine. An invoice that never arrives is a support ticket.

*Keep [0] in your head. Everything below is measured against it.*

---

## Eighteen months later

Here is where the team ended up eighteen months later.

- None of these decisions is obviously stupid in isolation.
- Competent engineers made them, and each sounded reasonable in the meeting.
- That's precisely why this pattern is worth examining: complexity usually arrives one defensible decision at a time.

![](https://media.licdn.com/dms/image/v2/D5612AQE6O6iDMjGHAQ/article-inline_image-shrink_1500_2232/B56aE4ilcuGcAQ-/0/1791949953289?e=1797465600&v=beta&t=ORoPmB0uiQ0HD3d0Vnzc-g3LSibrg5koSLYUtwOYZi8)

Let me walk through it in three chains, because the steps cluster.

### The database chain: [1] → [2] → [3], and later [10] → [11]

**[1] "The schema will evolve, so let's use MongoDB."** This is the classic opening move. We don't yet know what an order will look like in a year, so a schemaless store feels like the safe choice.

**[2] Finance asks for revenue by region.** In a relational database this is a join between orders and customers plus a GROUP BY. In a document store designed around reading one document at a time, the usual advice is to denormalise: copy the customer's region into every order document. So we do.

**[3] A customer moves from Pune to Bengaluru.** Now their region exists in one customer document and in hundreds of order documents, and they disagree. So we write a nightly sync job to fix the copies. That job needs monitoring. It occasionally fails halfway.

**Notice the chain.** [3] is now a real consistency problem and deserves serious engineering effort. But it wasn't part of the original requirement. It exists because of [2], which exists because of [1]. We have created work, and then quite correctly worked hard to solve it.

Skip ahead to **[10]**: the finance dashboard is slow, because aggregating across denormalised documents is not what the store is good at. So we add Redis in front of it.

Then **[11]**: a refund changes an order total, the cache still shows the old total, and finance emails a screenshot of a wrong number to the CFO. Now we need cache invalidation logic, TTL tuning, and a postmortem.

### The messaging chain: [4] → [9]

**[4] "We should decouple ordering from email. Let's put Kafka between them."** Decoupling is a good word. It is worth asking what, exactly, is being decoupled. One team owns both sides. There is one producer and one consumer. They deploy together.

**[5]** **Kafka is a serious distributed system**. We now have brokers, partitions, consumer groups, offset commits, retention settings, and consumer-lag alerts. Someone has to know what to do when a broker's disk fills up at 2 a.m.

**[6]** **The email consumer reads an event, sends the email, and then crashes before it commits its offset**. On restart it reads the same event again and sends a second invoice. Kafka's default delivery guarantee for this pattern is "at least once", and "at least once" means "sometimes twice".

**[7]** **So we add an idempotency store**: before sending, check whether we've already sent the email for this order id.

I've coloured [6] and [7] differently in the diagram, and I'll come back to why. Hold that thought.

**[8]** Here is the subtle one. The order API does two things: it saves the order to MongoDB, and then it publishes an event to Kafka. Those are two different systems. There is no transaction that spans both.

![](https://media.licdn.com/dms/image/v2/D5612AQEV1NVpvlXOEQ/article-inline_image-shrink_1500_2232/B56aE4ilrFKgAQ-/0/1791949954024?e=1797465600&v=beta&t=v0Yw5bMNrCmDgXo6OtXvm-tjrf9r5yNd8bTkphwlpFo)

If the process dies between the two writes, the order exists and the event doesn't. The customer never gets their invoice. Swap the order of the writes and the bug flips: an email goes out for an order that was never saved.

**[9]** The standard fix is called the transactional outbox. Instead of publishing to Kafka directly, you write the event into an "outbox" collection in the same database, in the same transaction as the order. A separate relay process polls the outbox, publishes each event to Kafka, and marks it done.

Read [9] again. Strip away the terminology for a moment.

***It's a table of pending jobs, written in the same transaction as the business data, and drained by a worker.***

That is the core of the simple design. The irony is that the reliable fix for this distributed-systems problem is to first make the operation atomic inside one database, then add Kafka at the edge if and when there is a reason to.

### The platform chain: [12] → [13]

**[12]** Count the things we now deploy: the order API, the outbox relay, the email consumer, the region sync job, and a cache warmer for the dashboard. Five deployables, each with its own config, health checks and scaling story. Managing that by hand is painful, so we adopt Kubernetes.

**[13]** Kubernetes brings Helm charts, ingress controllers, autoscaling policies, cluster version upgrades, and an on-call rotation that now covers Kafka and Kubernetes as well as the application.

Look at the chart. The green band - work on the original requirement [0] - stays the same. Everything above it is work introduced by our own choices.

![](https://media.licdn.com/dms/image/v2/D5612AQHpUjp1jvwAtQ/article-inline_image-shrink_1500_2232/B56aE4ilZ5KEAU-/0/1791949952972?e=1797465600&v=beta&t=62lFd76wGJU-waudS8UM3NqMtqxPNFuv9Dp2HnbvuDg)

This chart is an illustration of the shape, not measured data. But if you have lived through a system like this, you will recognise the shape

To be clear, the problems from [2] through [13] are real once we've created them.

- Sync jobs fail.
- Cache invalidation is hard.
- Outbox relays have edge cases.
- The engineers solving these problems may be doing excellent work.
- But good execution doesn't make the original decision necessary.

***We just created those problems ourselves.***

---

## The same requirement, rebuilt the boring way

Let's go back to [0] and solve it with one relational database and one well-written application. I'll number these [S1] to [S6] so we can compare them against the original.

![](https://media.licdn.com/dms/image/v2/D5612AQE5v-ydDq7jLg/article-inline_image-shrink_1500_2232/B56aE4ilhXKYAQ-/0/1791949953524?e=1797465600&v=beta&t=czSgIBezt6UcDXT-TWjkRiiZfWMsoRyxu1CePQ2kwa4)

**[S1] One Postgres database with** customers and orders tables. Revenue by region is a query:

Region lives in exactly one row. When a customer moves, you update that row. There is nothing to drift, so there is no sync job. [2] and [3] never happen.

**[S2] When an order is placed, insert the order and an email job in one transaction.**

Either both rows exist or neither does. There is no window where the order is saved and the job is lost. [8] cannot happen, because there is no second system to write to.

**[S3] A worker process picks up pending jobs.**

FOR UPDATE locks the rows it selects. SKIP LOCKED (available in Postgres since 9.5) tells other workers to skip rows that are already locked rather than wait for them. So you can run one worker, or three, and no two will grab the same job. The worker sends the email, marks the job sent, and commits.

That is a durable queue. It's the same shape as the outbox at [9], minus the relay and minus Kafka. [4], [5] and [9] collapse into roughly forty lines of code.

**[S4] Duplicates can still happen.** I want to be honest here, because this is where articles like this usually cheat. If the worker sends the email and then crashes before it commits status = 'sent', the lock is released, the job is still pending, and another worker will send it again.

This is [6] again. It did not go away.

That is why [6] and [7] are coloured differently in the first diagram. They are not caused by Kafka. They are caused by doing work asynchronously against an external system (the email provider) that you can't include in your transaction. Any design that sends email from a background worker has this problem, including the simple one.

What changes is the size of the fix. You pass the order id to the email provider as an idempotency key if it supports one, or you check the job status and accept that a crash in a sub-second window will very occasionally produce a duplicate invoice email. For an invoice, a rare duplicate is an acceptable cost. That's a business decision you can make explicitly.

**[S5] The dashboard is an index.** At 2,000 orders a day, you accumulate about 730,000 orders a year. An index on orders(created\_at) and the query in [S1] handles that comfortably on a modest Postgres instance. If it ever gets slow, a materialised view refreshed every few minutes is still one database. [10] and [11] never happen.

**[S6] Deploy two processes.** The web app and the worker, on a couple of VMs or any managed app platform, against a managed Postgres. No cluster to upgrade. [12] and [13] never happen.

---

### The honest accounting

Let's line them up.

- **Gone entirely:** [1], [2], [3], [4], [5], [8], [10], [11], [12], [13]. Ten of the thirteen steps simply do not exist in the simple design.
- **Absorbed into something smaller:** [9]. The outbox is still there. It's just called email\_jobs, and it's the whole queue instead of a staging area for a different queue.
- **Still present, because it's inherent to the problem:** [6] and [7], now as [S4]. The simple design does not make duplicates impossible. It makes them the only hard problem left, which means you actually have time to think about it.

***This is the cost people miss. Unnecessary complexity doesn't merely add maintenance; it consumes the attention you needed for the problems that were unavoidable.***

---

## Taking "the schema will evolve" seriously

I don't want to strawman [1]. *Schema evolution is a legitimate concern.* So let's ask what it actually costs in each world.

In Postgres, *adding a column is ALTER TABLE orders ADD COLUMN gift\_message text*;. Since Postgres 11, adding a column even with a constant default is a metadata-only change that doesn't rewrite the table. If you genuinely don't know the shape of some attributes, a **jsonb** column gives you a schemaless corner inside a relational database, with indexing.

In the document store, a new field is free to write. But every reader now has to handle documents that have it and documents that don't, forever, unless you backfill. ***The schema didn't disappear. It moved out of the database and into every piece of code that reads the data.***

So the real question at [1] was never "***will the schema evolve?***". It almost always will. The question is: ***have we established that schema evolution is expensive enough in a relational database to justify giving up joins, constraints and transactions across tables?*** For [0], the answer is no. We paid the operational and architectural costs of accommodating change that a single ALTER TABLE would have handled.

---

## Why we keep doing this?

If the simple design is so clearly better here, why does the complex one get built so often?

- Part of the answer is genuine uncertainty.
- On day one, nobody knows whether 2,000 orders a day will become 2 million.
- But uncertainty is not evidence that every possible future needs to be built for today.

There is also a less comfortable explanation: ***complexity can become engineering theatre.***

I've seen the same pattern while looking at infrastructure bills.

- A system can be paying for provisioned IOPS that are barely being used, or running an over-replicated Kafka cluster, while the team is busy discussing the next layer of architecture.
- The useful question is rarely 'what technology should we add?'. It is often 'what is the system actually doing, and what are we paying for?'. Measure first. Then decide.

A diagram with Kafka, Redis, MongoDB and Kubernetes on it looks impressive on a whiteboard.

- Distributed systems give us interesting problems to solve.
- New frameworks offer exciting possibilities, and they look good on a CV.

And our incentives quietly reward it.

- Look at the effort chart again.
- The engineer who builds the outbox relay at [9] and fixes the cache bug at [11] has visible, heroic work to point to in their performance review.
- The engineer who writes [S2] and [S3] in an afternoon and then has nothing to fix for eighteen months has… nothing to point to.

***We rarely get rewarded for the complexity we prevent. We get rewarded for the complexity we successfully manage.***

That is a dangerous incentive, and the only defence I know is to name it.

---

## Awareness versus judgement

There are two different skills here, and we often confuse them.

- **Technology awareness** is knowing what Kafka, Redis, MySQL, MongoDB and Kubernetes can do.
- **Engineering judgement** is knowing when their capabilities justify their costs.

**Awareness** is easy to demonstrate and easy to interview for.

**Judgement** mostly shows up as things that *didn't* happen:

- the cluster nobody had to upgrade,
- the sync job nobody had to write,
- the 2 a.m. page that never came.

---

## Five questions before adding a component

Here is the checklist I now try to run before introducing anything new. Let's run it against the most consequential decision in the example, Kafka at [4].

![](https://media.licdn.com/dms/image/v2/D5612AQHelKj0oZJubw/article-inline_image-shrink_1500_2232/B56aE4imGcIsAU-/0/1791949955939?e=1797465600&v=beta&t=JZH3NQxjFGDwS6V7Q0D4dVmhRY8rxt_zmVeqbRVgHnM)

**Q1. Does the problem exist?** The stated problem at [4] was "coupling". What concrete harm was the coupling causing? Same team, same deploy, one producer, one consumer. There was no harm yet. The problem was hypothetical.

**Q2. What evidence says the current approach is insufficient?** Evidence means a number. "Our job table polling adds load" is a feeling. "Our job table polling is X% of database CPU at Y jobs per second" is evidence. At 1.4 orders per minute, nobody had a number, because there was no current approach to measure yet.

**Q3. What's the simplest solution that meets the requirements?** [S2] plus [S3]. It meets every line of [0], including "an invoice that never arrives is a support ticket", because the job is written atomically with the order.

**Q4. What failure modes and operational costs does this introduce?** For Kafka at [4], the honest list is [5] (a cluster to operate), [8] (a dual-write gap that requires [9] to close), and a share of [12] and [13]. Writing this list down before adopting it is usually enough to change the conversation.

**Q5. What would convince us this technology isn't necessary?** This is the revealing one.

If we cannot explain when our preferred technology is unnecessary, we are not making an engineering decision. We are defending a preference.

So try it. For Kafka in this system, I'd write something like: "*We don't need Kafka as long as there is a single consumer of order events, we don't need to replay history, and the job table stays comfortably within our database's capacity at our measured peak.*" Every one of those conditions held for [0]. If you can write that sentence and the conditions hold, you have your answer. If you can't write the sentence at all, that tells you something too.

---

## When complexity earns its place

Simplicity is not a religion, and complexity is not a sin. Scale, availability, durability, concurrency and real business constraints can absolutely justify sophisticated systems. The point is simpler: every component should earn its place with a requirement or evidence.

The most useful habit I've found is to write down, at decision time, the *trigger* that would change your mind. Here's what that looks like for each component in the example:

- **Kafka earns its place** when several independent teams need to consume the same stream of events, when replaying history is a real requirement, or when you have measured that a database-backed queue has become a bottleneck at your actual throughput. Suppose a year later, fraud, analytics and loyalty all want order events, each at their own pace, and analytics wants to reprocess last month. That's a log with multiple consumers. That's what Kafka is for.
- **A document store earns its place** when your data really is a set of self-contained documents with genuinely varied shapes, read and written as whole units, with little need to aggregate across them. Product catalogues with wildly different attributes per category can fit this. Orders that need to be joined to customers for a finance report do not.
- **A cache earns its place** when you have a measured read latency or load problem that remains after you've fixed your queries and indexes, and when the data can tolerate being slightly stale. A revenue figure that finance screenshots for the CFO is a poor candidate.
- **Kubernetes earns its place** when you have many services and many teams, need to pack workloads efficiently onto shared machines, and ideally have people whose job is to run the platform. Two processes owned by one team are not that.

Notice that every trigger is something you can observe. None of them is "we might need it someday".

---

## The simple design is on the path, not a dead end

There's a final point that I think removes most of the fear behind premature complexity.

Look at what happens if the Kafka trigger does fire a year from now. You already have email\_jobs, a table of events written atomically with the business data. Generalise it to an order\_events table, add a relay that publishes those rows to Kafka, and you have exactly the transactional outbox from [9]. Except now you're building it because three teams need it, with a year of production traffic telling you what the events should look like.

The simple design did not block the complex one; it gave us the first half of it. Starting simple is not betting against growth. It is deferring the expensive part until production gives us evidence that we need it.

---

## The component you chose not to add

Go back to the first diagram one last time. Thirteen steps. Ten of them didn't need to exist. Each was a sensible response to the step before it, and none of them was a response to [0].

The goal is not to build the most sophisticated system we can justify. It is to solve the problem without manufacturing five more.

Sometimes the best architectural decision is the component you choose not to introduce.

The underrated engineering skill is not just knowing how to build complex systems. It is knowing when not to build them.

---

*If you've seen your own version of the [0] → [13] cascade, think about which step started it. My guess is that it's usually [1] or [4]: the first component chosen before the access patterns were understood.*

---
