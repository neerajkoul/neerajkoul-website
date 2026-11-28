---
title: What Prevents Big Companies from Getting Efficiency Gains from AI Tools
description: '- Copilots enabled. - Internal LLM platforms launched. - “AI transformation”
  townhalls…'
pubDate: '2026-03-03'
category: Engineering Judgement
readingTime: 7 min read
featured: false
status: published
tags:
- engineering-judgement
cover: /images/writing/what-prevents-big-companies-from-getting-efficiency-gains-from-ai-tools.svg
sourceUrl: null
sourceImages: []
---

Every large enterprise claims AI adoption.

- Copilots enabled.
- Internal LLM platforms launched.
- “AI transformation” townhalls delivered.

Yet:

- Lead time barely moves
- Margins barely move
- Headcount doesn’t shrink
- Bureaucracy doesn’t shrink

The conclusion many executives arrive at is: “AI impact is incremental.”

That conclusion is wrong.

AI impact is not incremental.

It is misapplied.

And the reason is uncomfortable.

> AI optimizes tasks. Enterprises are constrained by systems.

***And systems obey physics.***

---

*I will start with something that I know better.*

### 1. The First Illusion: Coding Was the Bottleneck

Let’s remove the myth cleanly.

Large enterprises were never failing because engineers could not write code fast enough.

- Teams have always been able to produce working software.
- Not elegant, not always efficient, but functional.

The constraint was rarely typing speed.

- There were IDEs.
- There were stackoverflows.
- There were intelligent agents assisting with coding way back.

It was:

- Integration latency
- Environment instability
- Release coordination
- Approval chains
- Regression cycles
- Dependency queues

To understand this, we need to decompose delivery time.

Total delivery time is:

In most large organizations, coding is perhaps ***20–30 percent*** of the total cycle.

If AI improves coding speed by 30 percent, the theoretical maximum improvement to total cycle time is:

- 0.30 × 0.25 ≈ 7.5 percent.

That is the ceiling.

> And that assumes the rest of the system does not react, it always reacts.

---

### Throughput Is a System Property, Not an Individual Property

When one stage in a pipeline accelerates while others remain constant, queues grow.

- This is not metaphorical, it is mathematical.
- Throughput is not determined by how fast the first stage operates.
- Throughput is determined by the slowest stable stage in the system.

If service\_time is dominated by integration and deployment latency, increasing coding speed increases arrival rate at the bottleneck.

- Work-in-progress increases.
- Queues lengthen.
- Context switching rises.
- Developers feel busier.
- Throughput remains flat.

> AI did not fail. The system absorbed the gain.

---

### The Real Bottleneck: Change Absorption

The true constraint in large enterprises is not producing change, ***it is absorbing change safely***.

Ask honest questions:

- Do lower environments behave like production?
- Are integration tests deterministic?
- Can a team deploy independently without coordinating with three others?
- Is test data realistic and automated? Can deployments happen continuously rather than in windows?

In many organizations, the answers are hesitant.

- Environments are shared.
- Tests are flaky.
- Deployments are batched.
- Integration is fragile.

Now introduce AI.

- Developers generate code twice as fast.
- But validation cycles remain hours or days long.
- Staging environments are still unstable.
- Release windows still exist.

***The total system latency barely moves.***

- Because coding was never the dominant term.
- Validation and coordination were.

Until feedback loops are short, deterministic, and isolated, accelerating code generation only increases change pressure on a fragile system.

> Acceleration without absorption increases instability, not throughput.

---

### The CI/CD Myth

Almost every enterprise claims CI/CD maturity.

But automation does not equal flow.

- If your CI runs for four hours, that is not continuous integration.
- If deployments require coordination meetings, that is not continuous delivery.
- If environments are shared and unpredictable, that is not isolation.

It is automated batching.

AI improves the front of the pipe.

But if your feedback loop is long, non-deterministic, and dependent on human synchronization, the system is fundamentally queue-bound.

> And queue-bound systems do not respond to local acceleration, they respond to bottleneck removal.

---

### AI Optimizes Tasks. Enterprises Are Structured Around Ownership.

AI tools reduce task effort.

But large organizations are not costed or structured at the task level.

They are structured around:

- Teams
- Headcount
- Budget lines
- Ownership domains
- Career ladders

If AI reduces 30% effort in a team, what happens?

Nothing.

Because:

- Headcount is not reduced
- Scope is not shrunk
- SLAs are not tightened
- Budgets are not reallocated

So the gain is absorbed.

In small companies, 30% efficiency means:

- 30% faster shipping
- Or 30% fewer hires

In big companies, it means:

- Same output
- Same cost
- Slightly nicer workdays

> Efficiency that doesn’t change structure becomes comfort, and comfort doesn’t show up in financials.

---

### AI Gains Are Marginal. Bureaucracy Is Multiplicative.

We calculated prior that we get ~7.5% efficieny gains in coding using AI.

Then multiply that by:

- Change management latency
- Coordination cost
- Organizational queues

The gain vanishes inside process gravity.

- AI attacks micro-efficiency.
- Big companies suffer from macro-friction.

> You cannot locally optimize a globally misdesigned system.

---

### No One Is Incentivized to Destroy Headcount

This is the uncomfortable one.

In most large enterprises:

- Managers are evaluated on team size.
- Budget reflects importance.
- Influence scales with span.

If AI reduces the need for engineers:

- Who volunteers to shrink?
- Almost nobody.
- So AI becomes augmentation, not consolidation.

> Without structural shrinkage, efficiency gains are accounting illusions.

---

### 4. AI Is Plugged Into Bad Systems

*We discussed this in length at the start.*

AI tools are often layered on top of:

- Poorly modular codebases
- High coupling
- Tribal knowledge architectures
- Weak documentation
- Fragile release systems

So what happens?

- AI generates code faster.
- But integration, testing, and deployment remain the bottleneck.

*It’s like increasing CPU frequency when your system is disk-bound.*

> Optimizing the wrong layer does nothing.

---

### 5. Efficiency Requires Measurement. Most Enterprises Don’t Measure Real Work.

Ask a large org:

- What is your true lead time from idea to production?
- What is run-queue length per service?
- What is concurrency pressure per instance?
- What percentage of engineering time is pure execution vs coordination?

Most do not know.

Without a systems view, AI cannot be evaluated as a systems optimization tool.

It becomes a feature.

Not a leverage mechanism.

---

### 6. Risk Aversion Eats Gains

AI introduces:

- Uncertainty
- Non-determinism
- Legal risk
- Data exposure risk

Large enterprises are structurally risk-averse.

So they add:

- Governance committees
- Security reviews
- Procurement layers
- Approved-vendor processes

> Every control layer eats the time AI saved, the net effect can even become negative.

---

### 7. AI Helps Individuals. Enterprises Need Throughput.

An engineer using AI can:

- Code faster
- Summarize faster
- Debug faster

But enterprise performance depends on:

Throughput ≈ concurrency / service\_time

If the system’s service\_time is dominated by:

- Queues
- Approvals
- Dependencies
- Integration friction

Individual speed doesn't move throughput.

This is the same mistake people make when they look at CPU utilization and conclude “system is fine”.

Local metrics are not system pressure.

AI is a local accelerator.

Big companies are constrained by system-level bottlenecks.

---

### 8. Efficiency Is a Cultural Decision, Not a Tool Outcome

The uncomfortable truth:

- AI does not create efficiency.
- Leadership decisions create efficiency.
- The models are good enough to move the needle.
- The constraint is not capability.
- It is organizational physics.

If leadership does not:

- Reduce scope
- Collapse layers
- Remove management bandwidth
- Redesign workflows
- Reallocate capital

> Then AI becomes a productivity accessory, not a structural force.

AI will amplify arrival rate at the bottleneck.

- Queues grow.
- Throughput flattens.
- Frustration rises.

> Leadership concludes: "AI impact is marginal". It is not marginal, your bottleneck is structural.

---

### So Who Actually Benefits?

AI produces visible gains in:

- *Small teams*
- Startups
- High-ownership environments
- Organizations willing to shrink to grow

Because they can convert time savings into:

- Fewer hires
- Faster cycles
- Real margin expansion

Big enterprises rarely do that.

---

## What Would Actually Unlock AI Efficiency?

Now the proactive part.

AI can deliver step-function gains - but only if the system is redesigned to absorb them.

### 1. Fix CI/CD Before Buying Copilots

- Stable ephemeral environments
- Deterministic integration tests
- Production-like staging
- Automated realistic test data
- Continuous deploy capability

If your feedback loop is slow, AI cannot help.

Shorten feedback loops first.

### 2. Measure System Throughput

Track:

- Idea-to-production lead time
- Deployment frequency
- Queue length per team
- Integration failure rate
- Concurrency per service

If you don’t know your bottleneck, AI investment is blind.

### 3. Align Incentives With Output, Not Headcount

Reward:

- Reduced team size with same output
- Simplified architectures
- Collapsed dependencies

Without incentive realignment, productivity gains will be absorbed.

### 4. Simplify Architecture Before Accelerating Change

AI amplifies change rate.

If your system cannot safely absorb change, you are amplifying chaos.

Modularity and strong contracts matter more than copilots.

### 5. Reduce Governance Proportionally to Automation

If automation increases confidence, manual approval layers should shrink.

Otherwise, you are automating effort but preserving latency.

---

### Final Thought

AI is not revealing technological weakness.

It is revealing that many large organizations were never optimized for efficiency in the first place.

They were optimized for control. For risk minimization. For organizational stability.

AI does not reward stability.

It rewards flow.

And until enterprises are willing to redesign themselves around flow, AI will remain what it currently is in many places:

A powerful amplifier Inside a slow machine
