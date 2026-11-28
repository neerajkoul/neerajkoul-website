---
title: '"Client can''t access your site, but can access other sites" - The Complaint
  Most Teams Ignore (Until It''s Real)'
description: '"Client can''t access your site, but can access other sites" - The Complaint
  Most Teams Ignore (Until It''s…'
pubDate: '2026-02-17'
category: Engineering Judgement
readingTime: 6 min read
featured: false
status: published
tags:
- engineering-judgement
cover: /images/writing/client-cant-access-your-site-but-can-access-other-sites-the-complaint-mo.svg
sourceUrl: https://www.linkedin.com/pulse/your-site-down-client-can-access-other-sites-complaint-neeraj-koul-z1igc
sourceImages:
- https://media.licdn.com/mediaD5612AQG85uBKhEs2Pw
---

![](https://media.licdn.com/mediaD5612AQG85uBKhEs2Pw)

# ["Client can't access your site, but can access other sites" - The Complaint Most Teams Ignore (Until It's Real)](https://www.linkedin.com/pulse/your-site-down-client-can-access-other-sites-complaint-neeraj-koul-z1igc)

Every production team has heard this.

A user writes:

> "Your site is not opening."

You check immediately.

- Dashboards → Green
- Load balancer → Healthy
- Application metrics → Normal
- Synthetic checks → Passing
- dnschecker.org → All green

From your network, it works perfectly.

And because they can access:

- google.com
- facebook.com
- youtube.com

The instinctive reaction is:

> It must be their issue.

Here is the uncomfortable truth:

> This pattern is common. And sometimes, it is absolutely real.

*We lived through one of those incidents. And it reinforced how misunderstood DNS still is - even among seasoned engineers.*

---

## The Incident - How It Unfolded

Users complained that they are unable to access our site, but can access other sites.

First complaint came in. *We checked. Everything healthy.*

Second complaint. *Still working fine for us.*

Third complaint.

Now it was statistically uncomfortable.

> Independent users, different networks, same symptom.

We decided to investigate properly.

---

## Step 1 - Eliminate Client-Side Causes

We took remote access to one affected machine.

Checked:

- hosts file
- Firewall
- VPN routing
- Browser cache
- Local DNS cache

Nothing obvious. So we moved deeper.

---

## Step 2 - Compare DNS Resolution

We ran:

On our machine:

On the client machine:

***That divergence mattered.***

Then we ran this on the client machine:

**Important difference:**

- *Normal dig* **→ uses the configured recursive resolver (usually ISP DNS)**
- *dig +trace* **→ walks the authoritative DNS chain directly, bypassing caches**

+trace returned:

Authoritative DNS no longer contained IP1.

*But the client’s recursive resolver did. That was the smoking gun.*

---

## Quick DNS Refresher - The Layers Most People Forget

When someone types:

Resolution path is:

> **DNS is not a centralized database. It is a distributed cache hierarchy.** Every recursive resolver holds its own snapshot. And those snapshots are governed by TTL.

---

## DNS TTL - What It Actually Means

TTL (Time To Live) is a caching directive.

If **TTL = 300 seconds**:

*If a resolver fetches at 12:00:30 It can cache until 12:05:30*

Another client hitting that resolver at 12:04:50 gets the cached record with 40 seconds remaining.

Resolvers decrement TTL. They do not reset it per client.

**Common TTL value is 300 seconds.**

---

### Why 300 Seconds Is So Common

5 minutes is a compromise.

### If TTL is too short (e.g., 10 seconds):

- Recursive resolvers hammer authoritative servers
- More latency
- Higher DNS infra cost
- Increased query volume
- Possible rate limits

### If TTL is too long (e.g., 1 hour):

- Changes propagate slowly
- Failover becomes painful
- Rotated IPs linger
- Incidents last longer

So 300 seconds is the operational sweet spot:

- Fast enough propagation
- Not too chatty
- Infra cost remains manageable

***AWS ELBs typically use 60 seconds TTL internally, but many domains sit at 300.***

---

## What Actually Happened

*Our domain was a CNAME to an AWS Load Balancer.*

AWS confirmed:

> IP1 previously belonged to one of your LB nodes. It has been rotated out.

Load balancers periodically rotate front-end nodes for:

- Infrastructure maintenance
- Capacity balancing
- Lifecycle refresh

*So A records evolve over time.*

**Example**:

Earlier:

Later:

That is normal. The issue was that some ISP recursive resolvers were still returning:

Even though authoritative DNS had moved on. Users behind those ISPs attempted:

From our network:

***Two DNS realities coexisted.***

---

## Why Some ISP Resolvers Misbehave

This is where most teams stop thinking.

> Not all recursive resolvers behave perfectly.

Some ISPs:

### 1. Enforce TTL Floors

If TTL = 60 seconds, they may enforce:

Why?

- Reduce upstream DNS query volume
- Lower operational cost
- Reduce load on recursive fleets

**More caching = fewer lookups.**

Economically rational. Technically risky.

---

### 2. Serve Stale Records Under Load

Under stress, some recursive systems:

- Prefer serving stale cache over refreshing
- Delay authoritative re-queries
- Retain expired entries briefly

**Operational shortcuts happen.**

---

### 3. Introduce Layered Caching

Path may look like:

Multiple layers = multiple cache behaviors.

TTL semantics degrade across layers.

***DNS is eventually consistent. But some resolvers stretch that definition further than others.***

---

## A Subtle but Important Clarification - Two Very Different Scenarios

When discussing DNS TTL and load balancer IP changes, it’s easy to oversimplify and assume:

> “If TTL is 300 seconds, clients may be down for 300 seconds.”

That is not automatically true.

There are two very different scenarios.

---

### Case 1 - Normal Load Balancer Rotation (Usually Harmless)

AWS does not rotate load balancer IPs violently.

When replacing a load balancer node:

- A new node (say IP3) is introduced first.
- DNS may temporarily return IP1, IP2, IP3.
- Traffic gradually shifts.
- The older node (IP1) is removed from DNS responses later.
- The old node is typically drained gracefully before full decommissioning.

AWS designs this process assuming DNS is cached globally and eventually consistent.

So during normal rotation:

- A resolver may continue returning IP1 until TTL expires.
- But IP1 is usually still reachable during the drain period.
- Short-lived DNS divergence does not typically cause downtime.

In healthy systems, TTL alone should not translate into visible outages.

---

### Case 2 - TTL Violation or Stale Cache (The Real Problem)

Things break when:

- A recursive resolver holds an IP significantly beyond the published TTL.
- And AWS has already drained and fully decommissioned that node.

Now the client flow becomes:

If the problem persists beyond the TTL window, it strongly suggests a caching layer is not respecting TTL semantics.

That layer is often:

- An ISP recursive resolver But it could also be:
- A corporate firewall DNS proxy
- A router-level DNS forwarder
- An OS-level DNS cache
- An application runtime caching DNS longer than intended

TTL defines the maximum time a resolver should cache a record. It does not define the maximum duration of an outage.

Outage duration depends on resolver behavior - and on whether your client logic tolerates stale IPs.

***And more often than not, it is the ISP Resolver that is the culprit.***

---

## The Fix - But Not Pristine

We configured our application to use:

This bypassed the ISP resolver.

Google Public DNS respected TTL strictly.

***Resolution returned the current IP set.***

***But this was a tactical move. Not the correct long-term engineering solution.***

---

## Why Public DNS Often "Works Better"

Resolvers like Google and Cloudflare:

- Strict TTL adherence
- Massive distributed infrastructure
- Strong operational discipline
- Global anycast footprint

They are less likely to serve stale records. That’s why switching often fixes such incidents instantly.

---

## Why Is Public DNS Free?

***DNS queries reveal intent.***

Even with HTTPS:

Resolving:

- financial-site.com
- healthcare-site.com
- travel-site.com

Reveals:

- What domains you access
- When
- From where
- How frequently

This metadata fuels:

- Traffic intelligence
- Threat modeling
- Behavioral analytics
- Ad ecosystem refinement

> Free DNS is strategic infrastructure. Not charity.

---

## The Proper Engineering Solution

Hardcoding 8.8.8.8 shifts dependency from:

To:

That relocates risk.

> The robust solution is to design clients tolerant to stale IPs.

Instead of:

Design:

Because:

- Load balancers return multiple A records
- One stale IP should not cause outage
- DNS is eventually consistent
- Some resolvers will misbehave

**After stabilizing production, we reverted the hardcoded DNS and implemented proper retry and re-resolution logic.**

That is kind of a real fix.

---

## The Lesson

When users say:

> "Your site is down"

And dashboards are green - ***Don’t dismiss it.***

DNS failures often don’t show up in your monitoring.

They live in recursive resolvers you don’t control.

The internet is not synchronized. It is a federation of caches, timers, and rotating infrastructure.

> Design assuming imperfection. Because DNS eventually teaches every team humility.
