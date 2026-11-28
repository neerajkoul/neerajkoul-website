---
title: 'The ORM Tax: What You Pay for the Privilege of Not Writing SQL'
description: 'The ORM Tax: What You Pay for the Privilege of Not Writing…'
pubDate: '2026-03-06'
category: The Economics of Software
readingTime: 7 min read
featured: false
status: published
tags:
- the-economics-of-software
cover: /images/writing/the-orm-tax-what-you-pay-for-the-privilege-of-not-writing-sql.svg
sourceUrl: https://www.linkedin.com/pulse/orm-tax-what-you-pay-privilege-writing-sql-neeraj-koul-mmmlc
sourceImages:
- https://media.licdn.com/mediaD5612AQFFoFWQ4_Vrmg
---

![](https://media.licdn.com/mediaD5612AQFFoFWQ4_Vrmg)

# [The ORM Tax: What You Pay for the Privilege of Not Writing SQL](https://www.linkedin.com/pulse/orm-tax-what-you-pay-privilege-writing-sql-neeraj-koul-mmmlc)

One of the most important tradeoffs in engineering is **generality vs optimality**.

- Push too far toward optimality and your solution becomes narrow and specialized.
- Push too far toward generality and your system quietly begins paying overhead everywhere.
- Good engineering lives in that balance.

*ORMs are a fascinating example of what happens when we lean too heavily toward generality.*

- They attempt to reconcile two worlds that were never designed to align perfectly.

Databases think in:

- sets
- joins
- projections
- aggregations

Applications think in:

- objects
- identity
- navigation

To bridge these models, ORMs introduce a surprising amount of machinery:

- query builders
- metadata resolution
- object hydration
- identity maps
- lazy loading
- change tracking

***All powerful features.***

But most applications are doing something far simpler:

- Run a query.
- Read a few fields.
- Perform a computation.

Instead,

- The runtime constructs objects
- Tracks entity state
- Manages identity maps
- And performs lifecycle bookkeeping the problem never asked for.

***That is the cost of generality.***

Somewhere along the way the industry convinced itself that ***ORMs are clean architecture, but they are not.***

They are an abstraction that quietly taxes:

- performance
- clarity
- operational understanding

Not because ORMs are poorly implemented, but because **generality and optimality rarely coexist**.

---

## The Generality vs Optimality Trade

Every abstraction designed to work everywhere must give up the ability to be optimal anywhere.

ORMs must generate SQL that works across:

- PostgreSQL
- MySQL
- Oracle
- SQLite
- and whatever database someone decides to plug in next

To achieve that portability, they generate **generic SQL**.

- Generic SQL is correct.
- But it is rarely optimal.

Your production system, however, is not generic. It has:

- specific data distributions
- specific access patterns
- specific hot queries
- specific indexes

Some queries in your system run **millions of times per day**.

- ORMs cannot optimize for those patterns because their job is to remain database-agnostic.

So every request quietly pays the difference between:

- generic SQL and the SQL you would actually write for your system.

> That difference is the **ORM tax**.

---

## The Mental Model Shift Nobody Talks About

The deeper problem is not performance, it is the **mental model shift** ORMs encourage.

Relational databases operate on:

- sets
- joins
- projections
- aggregation

ORMs encourage developers to think in terms of:

- objects
- navigation
- relationships
- identity graphs

The database stops being a **query engine** and begins to be treated like a **remote object store**.

*This shift sounds harmless, but it is not.*

Once developers think of the database as a place where objects live, they stop reasoning about:

- join cardinality
- index selection
- scan cost
- query plans

> And the system slowly accumulates invisible inefficiencies.

---

## The Reality: You Already Think in SQL

Despite all the abstraction rhetoric, most engineers working with ORMs still think like this:

- Write SQL mentally.
- Translate it into ORM syntax.
- Run the query.
- Something behaves strangely.
- Open the database console.
- Debug using **actual SQL**
- You inspect the execution plan.
- You find the problem.
- Then you return to the application and translate that SQL into ORM syntax.

The workflow ends up looking like this:

- think in SQL
- translate to ORM
- debug in SQL
- translate back to ORM

> The ORM did not remove SQL, it simply forced you to **express it twice**.

---

## What the ORM Actually Does

*Developers often think ORMs merely map rows to objects, but the actual work is much larger.*

A typical ORM query execution involves:

- query builder layers
- metadata resolution
- reflection-based mapping
- type conversions
- entity identity tracking
- session bookkeeping
- lazy loading proxies
- change tracking

All of this machinery exists even when the application simply wants something like:

If that query executes thousands of times per second, the ORM has inserted an entire **runtime subsystem** between the application and the database.

---

## The Hydration Problem

One of the most expensive hidden operations in ORM systems is **object hydration**.

Consider a query returning:

The ORM path becomes:

Many high-performance systems do something far simpler:

- read tuples
- map minimal fields
- process immediately
- discard rows

The difference is not theoretical.

Once, I replaced ORM hydration with manual result parsing.

- The improvement was **~60%**.
- Same query.
- Same database.
- Same network.

*Just less machinery.*

---

## The Famous ORM Failure Modes

These issues appear repeatedly across systems that rely heavily on ORMs.

### N+1 Queries

The most famous pathology.

A seemingly innocent loop becomes:

- 1 query to load users
- N queries to load related objects

Production databases have been melted this way countless times.

*Entire engineering talks exist around detecting and fixing this.*

Which should raise a simple question:

***If an abstraction repeatedly produces the same failure mode across the industry, perhaps the abstraction itself deserves scrutiny.***

---

### Over-fetching

ORMs frequently hydrate full entities when only a few columns are required.

Fetching entire rows to read two fields is common, particularly when entities contain dozens of attributes.

This increases:

- network transfer
- memory usage
- CPU spent on hydration

---

### Query Opacity

- Generated SQL is often hidden unless explicitly logged.
- Developers interact with high-level constructs and only discover the actual query when something slows down in production.
- By that point, the query has already been abstracted away from the place where the code was written.

---

### Memory Amplification

- Rows in a database are compact.
- Objects in memory are not.
- Hydrating large result sets into object graphs can inflate memory consumption significantly, particularly when relationships are eagerly loaded.
- A simple query can easily become a large in-memory structure the application never really needed.

---

### Hidden Transactions and Flushes

- Hibernate provides one of the most famous examples.
- A session accumulates entity mutations during a request.
- At commit time the ORM flushes the session.
- Suddenly thousands of SQL statements execute.
- In development datasets this never appears.
- In production it becomes catastrophic.

---

## The Security Argument (And Why It Is Misplaced)

The strongest defense for ORMs is:

*"They prevent SQL injection".*

Historically, that argument is valid.

But the protection is not magical.

What ORMs really enforce is **parameterized queries**.

For example:

Bad:

Good:

This safety does not require an ORM.

It is already available through:

- prepared statements
- parameterized queries
- query builder libraries
- database driver APIs

These exist directly in drivers such as:

- JDBC
- psycopg2
- node-postgres
- Go's database/sql

The vulnerability was never SQL.

- The vulnerability was **string concatenation**.
- Stop interpolating user input into SQL strings and the problem disappears.

Security justifies **parameterization**, it does not justify **ORMs**.

---

## Industry Has Seen This Before

These issues are not theoretical.

Large systems repeatedly converge on the same pattern.

**Stack Overflow**

- One of the highest-traffic sites in the world began with LINQ to SQL and Entity Framework.
- Eventually performance bottlenecks forced them toward **Dapper** for critical paths.
- Untangling the ORM from the architecture turned out to be the expensive part.

---

**Django ORM**

- Loved by developers. Frequently cursed by DBAs.
- Complex QuerySet chains often produce SQL with redundant joins and nested subqueries that a competent DBA would rewrite quickly.
- The Django documentation itself recommends inspecting generated SQL for complex queries.
- By the time that advice becomes relevant, the generated SQL is often far from what you would write yourself.

---

**Hibernate**

- The Java ecosystem has perhaps the longest history of ORM performance disasters.
- A classic failure mode involves sessions accumulating thousands of dirty entities.
- At commit time the ORM flushes them all.
- Thousands of SQL statements execute under load.
- The abstraction hid the behavior until the worst possible moment.

---

## The Cultural Cost

*The deepest cost of ORMs is not technical, it is cultural.*

ORM-heavy environments normalize a dangerous configuration:

Developers who understand the application layer deeply but understand the data layer not at all.

- ORMs make this comfortable.
- It should not be.
- Databases are not magic boxes.
- The query planner is not omniscient.
- The schema is not self-optimizing.

> Every developer who writes an ORM query without understanding the SQL it produces is taking a loan that will eventually be repaid during a production incident.

---

## A More Honest Approach

ORMs are not useless, they are simply **overused**.

They are genuinely valuable for:

- migrations
- schema lifecycle
- connection management
- simple CRUD
- internal tooling

But for anything your system executes at **scale**:

- Write the query.
- Use parameterized SQL or a thin query builder.
- Map results into simple structures.

The database speaks SQL.

Every ORM is a translation layer sitting between your application and the system that actually executes your queries. ***That layer is not free.***

***Sometimes removing it yields immense performance gains immediately.***

In one case I worked on, the gain was **~60%**. Not through brilliance, just by **stopping unnecessary work**.
