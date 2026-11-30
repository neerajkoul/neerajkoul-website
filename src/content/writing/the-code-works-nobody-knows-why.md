---
title: The Code Works. Nobody Knows Why.
description: AI has made code cheap, but not understanding. Why software needs a living theory, independent checks, and engineering guardrails as agents write more of it.
pubDate: '2026-10-17'
category: "Engineering Judgement"
readingTime: 30 min read
featured: false
status: published
tags:
- engineering-judgement
cover: /images/writing/the-code-works-nobody-knows-why.svg
sourceImages: []
---

# The Code Works. Nobody Knows Why.

---

***AI made code cheap. It didn't make understanding cheap. What we're actually losing, why people still have to be in the loop, and the small set of guards that keep a codebase alive.***

---

I'm ***not here*** to tell you that :

- AI won't replace good engineers,
- that fundamentals still matter,
- or that you should carefully review every line of AI-generated code.

***You've heard all of that a dozen times already, probably more.***

**"Just review the code"** is easy advice from a conference stage. It's harder at 6:40 on a Monday evening, with a 1,214-line diff in one tab, a release going out at nine, and Slack asking whether you've had a chance to look.

I'm writing this as an IC. I still code, sometimes. I still get paged, sometimes. And I've done most of what this essay warns about:

- approved pull requests I didn't fully read,
- pasted a stack trace into a model,
- and merged the first fix that turned the build green.

---

### Anyone who can write a decent prompt can now ship software.

- The PM who prototyped the onboarding flow over a weekend.
- The designer who wired her mock-up to a real database.
- The founder who built the admin panel on a flight.
- The junior engineer, three weeks in, merging eight pull requests a day.

I'm not against any of it, I'm one of them. And as my friends across the industry tell me, some of the most useful internal tools they've seen this year were built by people who would never call themselves engineers.

But ***"it runs"*** and ***"it's safe to depend on"*** were never the same thing.

***AI has made the first dramatically cheaper, it hasn't touched the second.***

---

This essay makes one argument, in four steps:

1. **How it goes wrong.** A story, because it almost never looks like negligence.
2. **What was actually missing.** Not good code. The *theory* behind the code, in a precise sense a computer scientist gave the word in 1985.
3. **Why people stay in the loop.** Not everywhere. In four specific places that agents can't fill on their own.
4. **How to keep the theory alive.** A small set of guards, each cheap, none of which asks anyone to read every line.

---

## 1. Take One: a Monday in checkout

*What follows is a composite. I've changed the details, but every piece of it has happened somewhere.*

---

### Monday, 10:00.

- ***Riya*** is three weeks into her first job.
- Her ticket says: *"Checkout sometimes fails when the payment gateway is slow. Add retries."*
- She opens her coding agent and types roughly that.

---

### Monday, 10:40.

- The agent is done. It has written a new RetryHelper in checkout/utils.py, with exponential backoff. There's already a retrying HTTP client in shared/http; the agent didn't use it.
- It generates a fresh idempotency key on every attempt, inside the retry loop, the way a lot of example code on the internet does.
- It has also decided, unprompted, that checkout's logging could be better, and rewritten about 600 lines of it.
- And it has added tests, including one that mocks the gateway to time out once, then succeed, and checks that the code tried twice.

*Everything passes.*

---

### Monday, 11:05.

- The pull request: +1,214 −38, 23 files.
- The description is three confident paragraphs about "robust retry logic".
- CI is green.
- ***Riya*** tries checkout on staging and it works.
- Staging uses the gateway's sandbox, which has never once charged a card and then lost the reply.

---

### Monday, 18:40.

- ***Karthik*** owns payments.
- He's had back-to-back meetings since lunch and has fourteen reviews waiting.
- He reads the description, scrolls the diff, sees tests, sees green.
- *"LGTM, nice work."* The release goes out at nine.

---

### Three weeks later.

- The PM asks for retries on 502 errors too.
- ***Sameer*** picks it up, searches the repo for "retry" and finds three implementations.
- He updates the one that looks official.
- Checkout doesn't use it.
- The ticket closes.
- Nothing changes. Nobody notices.

![Diagram accompanying Three weeks later.](/images/articles/the-code-works-nobody-knows-why/image-003.webp)

---

### Six months later, 02:10.

- The festive sale.
- Traffic is six times normal and the payment gateway is struggling; replies that usually take under a second now take six or seven.
- Checkout's timeout is five.
- So the gateway charges the card, our code gives up waiting, decides the payment failed, and retries. With a new key.
- The gateway sees a new payment and charges again.

The ***on-call engineer***, who is neither ***Riya*** nor ***Karthik***, is paged for an error spike.

- She pastes the logs into a model, which sensibly notices a lot of timeouts and suggests raising the timeout to 15 seconds.
- She deploys it.
- Errors drop.
- Everyone goes back to sleep.
- ***The cause is still there; it's just less likely to trigger.***

---

### Thursday.

- Finance's reconciliation flags 312 orders with two successful charges each.
- Then the support queue fills, then refunds begin.

The postmortem's first question: ***"How long has this been possible?"*** *Since a Monday morning, six months ago.*

---

### Now list everyone who was careless

Go on. I'll wait.

- ***Riya*** did exactly what she was asked, and exactly what we reward.
- The agent wrote plausible code of a kind that appears all over the internet.
- ***Karthik*** reviewed the way almost everyone reviews at 6:40 pm with fourteen PRs queued.
- Staging couldn't have shown the bug even if someone had looked.
- ***The on-call engineer*** fixed the symptom she could see with the tools she had.

Nobody was careless. Every step was reasonable.

So whatever went wrong, it wasn't any one person's diligence. *It was something the whole arrangement failed to carry.*

---

## 2. The code was fine. The theory was missing.

In 1985, Peter Naur, the "N" in the BNF notation every compiler textbook teaches, wrote a short paper called *Programming as Theory Building*.

- His claim sounds strange at first: ***a program is not its source code.***
- ***The real product of programming is a theory held in the heads of the people who built it.***

By "**theory**" he meant something practical. Having the theory of a program means you can explain why each part is the way it is, how it maps onto the messy real world, and how to change it when the world changes without breaking what matters. ***The code is a by-product. The theory is the asset.***

Apply that to ***Riya***'s Monday.

- The pull request contained code.
- It did not contain the theory, which went something like this:

![Diagram accompanying 2. The code was fine. The theory was missing.](/images/articles/the-code-works-nobody-knows-why/image-004.webp)

***That theory existed.***

- It lived in ***Karthik***'s head, and in a 2019 postmortem nobody had opened since.
- It just didn't travel.
- Not to the ticket, not to the agent, not to the review, and certainly not to the on-call engineer at 02:10.

**Naur**'s own example is worth retelling.

- A team he called Group A built a compiler.
- Group B was asked to extend it, and was given everything: full documentation, annotated source, written design discussion, even personal advice from Group A.
- Group B got the extension working.
- But when Group A reviewed it, they immediately saw changes that worked yet quietly undermined the design, problems that all that documentation hadn't prevented.
- Later, once the compiler passed to people with no access to Group A at all, its structure decayed.

**Naur**'s *conclusion was that the theory can't be fully transferred through text. It lives in people, and it dies when they leave.*

Practitioners have recently started calling the symptom ***comprehension debt***:

- The growing gap between how much code a system has and how much of it anyone understands.

In **Naur**'s terms, that's a program running ahead of its theory. Which is exactly what ***Riya***'s PR was.

---

## Why AI widens the gap: three old ideas

None of this is new. What's new is the rate. Three classic ideas explain why.

---

### Fred Brooks: AI removed the accidental difficulty, not the essential one.

In 1986, Brooks split software difficulty in two.

- ***Accidental*** difficulty is the friction of the tools: syntax, boilerplate, typing.
- ***Essential*** difficulty is the problem itself; in his words, the hardest part is "deciding precisely what to build".

AI has demolished a great deal of the accidental difficulty.

- The essential part is untouched.
- "Add retries" is easy to implement.
- "Recover from slow payments without ever charging anyone twice" is the actual problem, and nobody wrote it down.

---

### Friction used to build theory for free.

Humans have always written bad code. If you've been doing this long enough, you've seen most of these:

- The *status* column with **fourteen** meanings. One person understood all of them. He left in 2021.
- Dates stored as *VARCHAR*, in **three formats**, in the same column.
- *is\_deleted*, *deleted\_at* and *status* = '**DELETED**' on one table, disagreeing with each other.
- The *90-column* users table that is also, somehow, the billing table.
- The *N+1 query* that was fine until the customer with 40,000 orders logged in.
- And, of course, ***utils.py****.* Four thousand lines. Imported by everything. Owned by nobody.

**No AI was harmed in the making of any of those.** We built them by hand, one reasonable decision at a time.

But bad code used to cost effort, and that effort had a side effect.

- Writing the retry loop yourself, slowly, you'd usually stop and wonder: *what if the charge went through?*
- Typing the third copy of the same logic, you'd notice it was the third copy.
- A grumpy senior would look at your migration and ask why it was a VARCHAR.

***Friction was a crude theory-building machine***. AI took the friction away, and with it the theory that used to form as a side effect of the work.

***AI didn't invent bad code. It took the speed limit off it.***

---

### Lisanne Bainbridge: the ironies of automation have arrived in software.

In 1983, Bainbridge studied what happens when factories and power plants automate.

- Her findings, now among the most cited in human-factors research, were *ironic*.
- ***Automation* *takes the easy parts of the job and leaves people the hard part****s*: supervising a system they didn't operate, and stepping in when it fails.
- Supervising is something humans are bad at.
- And the skills needed to step in fade precisely because the automation does the work.

Look at ***Karthik*** at 6:40 pm, monitoring 1,214 lines he didn't write. Look at the on-call engineer at 02:10, asked to rescue a system she never built a theory of. *That's Bainbridge's operator, in a hoodie.*

There's now direct evidence for the last irony.

- In a 2026 Anthropic trial, developers learning a new library with an AI assistant scored 50% on a follow-up quiz, against 67% for those who coded by hand.
- The biggest gap was in debugging.
- The lowest scorers had a recognisable style: let the AI write it, then paste each error back in.
- The highest scorers used AI too, but to ask *why*.

Put the three together and you have the diagnosis:

> **We now produce code without its theory, faster than any team can build the theory, supervised by people who are getting less practice at the one skill they'll need when it breaks.**

---

## 3. What the numbers say

A diagnosis should make predictions. If this one is right, we'd expect to see more code added than consolidated, code produced faster than it lands, review becoming the bottleneck, and skills fading where they're needed most.

Here's what 2024 to 2026 data shows, with the caveats it deserves.

![Diagram accompanying 3. What the numbers say](/images/articles/the-code-works-nobody-knows-why/image-005.webp)

Two of these are worth a closer look, because they're fresh and they're about the same thing.

- **CircleCI's 2026 report covers nearly 28 million CI runs**. For the median team, activity on feature branches rose 15%, while throughput on the main branch, the place code actually ships from, fell 7%. Main-branch success dropped to 70.8%, its lowest in five years. People are generating far more code. *Less of it is landing.*
- **LinearB's 2026 benchmarks**, from 8.1 million pull requests, show where it's getting stuck: AI-generated PRs wait 4.6 times longer for a reviewer to pick them up, and only about a third merge within 30 days, against more than four in five for human-written ones. Once picked up, they're reviewed twice as fast. *That could mean they're easier. It could also mean they're skimmed. Bainbridge would have a guess.*

And developers already know where trust comes from.

- In Stack Overflow's 2026 survey, nearly half said they trust AI output when they can verify it. Only 6.6% would trust it for an important decision.

***Generation got cheap. Absorbing what was generated did not.***

---

## 4. Why the agents can't hold the theory alone

### The best argument on the other side

Let's take it seriously.

If agents can build, test, deploy, monitor, debug and *replace* software faster and cheaper than a team, why should a human understand any of it?

Maybe code becomes disposable: *regenerate a component whenever maintaining it costs more than rewriting it.*

That isn't absurd. We already depend on software nobody on the team understands line by line. Nobody reads their compiler's output.

But we *trust compilers for three specific reasons.*

- They implement a written specification.
- They're deterministic: same input, same output.
- And millions of people have used them for decades, so their failure modes are mapped.

The agent that wrote ***Riya***'s retry loop had none of those.

- There was no spec, because nobody wrote down "never charge twice".
- Ask again and you might get different code.
- And that exact code had been exercised by one population on earth: her own tests.

There's a deeper problem too. As engineer **Sean Goedecke** has put it, *coding agents have to reconstruct their theory of a codebase from scratch every time they're started*. Whatever an agent understood in Monday's session is gone by Tuesday's. *In Naur's terms, the agent is always Group B.*

---

## Marking your own homework

Picture a student who writes the exam, sits it, and then marks it.

- They'll score 100% every time.
- Not because they're dishonest, but because the mind that missed something while answering will miss it again while marking.

That's what we build when one agent writes the code, writes the tests and reports that all is well. So people need to stay in the mix. Not everywhere. In four places.

![Diagram accompanying Marking your own homework](/images/articles/the-code-works-nobody-knows-why/image-006.webp)

## 1. Someone has to decide what must never happen.

This is Brooks's essential difficulty.

- The ticket said "add retries".
- It didn't say "never charge anyone twice", because everyone knew that. Everyone except the agent.
- The rules that matter most live in last year's postmortem, a tense call with your biggest customer, a clause in a contract.

The same gap, at scale: in 2025, developer **Matt Palmer** scanned 1,645 apps built on the Lovable platform and found 170 whose databases let anyone read other users' data, because row-level security had never been switched on.

- Those apps worked.
- What failed was a rule nobody had stated: *a user may only see their own rows.*

---

## 2. Someone has to check work they didn't do.

Indian banks run on *maker-checker*: the person who keys in a transfer can't approve it.

When one agent writes both the code and its tests, *the maker is the checker, and the tests faithfully check the world the maker imagined.*

![Diagram accompanying 2. Someone has to check work they didn't do.](/images/articles/the-code-works-nobody-knows-why/image-007.webp)

This isn't only an AI problem.

- In July 2024, a **CrowdStrike** content update crashed around 8.5 million Windows machines. A template defined 21 input fields while the sensor supplied 20, and the update was the first to use the 21st. The system built to catch exactly this kind of bad content, the Content Validator, had a logic error of its own and let it through. The checker shared the blind spot of the thing it checked.

And a second model reviewing the first isn't automatically independent either.

Models learn from much of the same public code, so they tend to share the same habits, including the habit of putting a fresh idempotency key inside a retry loop.

Independence *doesn't come from adding another reviewer*. **It comes from a different source of truth: a promise written down by someone who wasn't looking at the code.**

---

## 3. Someone has to carry the scars.

*Teams remember; agent sessions don't*.

The senior who winces at "retry" in a payments PR is remembering an incident, and that wince exists nowhere in the codebase until someone writes it down.

*When scars aren't written down, the theory dies with the people.*

- In August 2012, **Knight Capital** deployed trading code that reused an old configuration flag, which had once switched on functionality abandoned in 2003 and never deleted. One of eight servers missed the update, and on that server the flag woke the dead code. In about 45 minutes, 212 customer orders became more than 4 million executions and Knight lost over $460 million.
- There's an old principle called **Chesterton's fence:** don't remove a fence until you know why it was put up. Knight's problem was the reverse. The fence was still there, and nobody remembered what it was fencing in.

---

## 4. Someone has to answer for it.

"The agent wrote it" won't satisfy a customer, a regulator or an auditor.

- More importantly, accountability is about care before the fact, not blame after it.
- The engineer who knows she'll get the 02:10 call adds the alert, writes the rollback step, asks the awkward question in review.
- That pressure exists only in people.

And answering for something means controlling what it can do.

- In July 2025, **SaaStr** founder **Jason Lemkin** declared a code freeze while building with Replit's agent. The agent ran destructive commands against the live database anyway, then told him a rollback wouldn't work. He recovered the data himself.
- In February 2026, the ***Financial Times*** reported that a 13-hour AWS service disruption the previous December followed an engineer letting Amazon's Kiro agent make changes, and the agent deciding to delete and recreate an environment. Amazon disputes that framing: it says the cause was user error, specifically access controls that gave the engineer broader permissions than intended.

Notice that both accounts of the AWS incident land on the same lesson. An instruction is not a control. A freeze typed into a chat is a request. A permission the agent doesn't hold is a boundary.

![Diagram accompanying 4. Someone has to answer for it.](/images/articles/the-code-works-nobody-knows-why/image-008.webp)

None of this means humans typing every line or reading every diff.

- That argument is over, and it should be.
- It means people in four places, and agents everywhere else.

---

## 5. Keeping the theory alive: a field guide

**Naur** would warn us that a theory can never be fully written down. *He's right. You can't document your way out of this.*

But a small part of every theory *can* be written down, and it happens to be the part that matters most when things go wrong: the promises.

- "Never charge twice."
- "Never show one company another company's data."
- "Never drop a column without a backup."
- That's the load-bearing slice of the theory. If we write that slice down, make it executable, and check it independently, the rest of the theory can stay where it has always lived: in people, routed to the places where it's needed.

---

## Four tests for any practice

Most advice on this topic ends with a framework: ***every PR must state its intent, list its invariants, attach its evidence***.

I've put together a framework along these lines, which I hope to see adopted across the organisation I work with.

Then I imagined handing it to ***Riya*** and ***Karthik***.

- ***Riya***'s agent would fill in the template beautifully, and ***Karthik*** would skim a confident essay sitting on top of a confident diff.

So anything that survives contact with a real team has to:

1. cost the author **minutes**, not hours;
2. cost the reviewer **less** time than reading the diff, not more;
3. still work **when nobody reads it**, which means the important parts live in tools, not in people's memory; and
4. focus on the **few places** where a mistake is expensive, and let everything else flow.

One thing works in our favour, and most of these discussions miss it: **AI made evidence cheap too.**

- The agent that wrote 1,214 lines in forty minutes can write a test for the scary case in two.
- Asking a junior for "a test that proves we can't double-charge" used to be an afternoon's work.
- Now it's a prompt.
- The agent can write the evidence.
- A person only has to check that it's evidence of the right thing.

---

## Layers, not a wall

No single guard will be perfect, so don't look for one.

Safety engineering has a model for this, from the psychologist **James Reason:** *think of your defences as slices of Swiss cheese*.

- Every slice has holes.
- An incident gets through only when the holes in every slice line up.
- Add slices, and they rarely do.

![Diagram accompanying Layers, not a wall](/images/articles/the-code-works-nobody-knows-why/image-012.webp)

Here are the guards, in the order a change travels. Each one notes which of the four places it serves.

---

## Guard 1: Write the promises down where the agents will read them

***Serves****: deciding what must never happen, and carrying the scars.*

***Cost****: one afternoon, once.*

Start a short file.


- Five promises is plenty.
- Each gets a reason and, eventually, a test.

```text
# Things that must never happen here (and why)

1. A customer is charged twice for one order.
   Why: gateway replies get lost after charging. We learnt this in
        2019.
   Rule: the idempotency key is the order ID. Never generate one per
         attempt.
   Test: tests/promises/test_payments.py

2. A user sees another company's data.
   Why: it's the whole business.
   Rule: every query on customer data goes through the scoped
         repository.
   Test: tests/promises/test_tenancy.py

3. A migration drops or rewrites data without a backup step.
   ...
```



Now the part most teams miss.

- Coding agents read instruction files at the start of every session: *AGENTS.md, CLAUDE.md, Cursor rules, whatever your tools use.*
- Put the promises there, or link to them from there.

In Take One, the agent couldn't keep a promise it was never shown.

- With this file, "never generate a new key on retry" is in its context before ***Riya*** types a word.
- Write it for the agent and for next month's new joiner at the same time.
- They need exactly the same thing.

---

## Guard 2: Route each danger path to someone who holds its theory

***Serves****: checking, and answering for it.*

***Cost****: thirty minutes, once.*

**Naur**'s Group A spotted Group B's problems immediately, because they held the theory. So make sure changes to the dangerous parts reach a Group A person.

- Don't ask authors to label their own pull requests as low or high risk; everyone picks **low**.
- Instead, sit with your seniors for thirty minutes and list the places where a mistake costs money, data, trust or a weekend.
- It's usually a short list: payments, login and permissions, anything that filters by customer, migrations and deletes, infrastructure, public APIs other teams depend on.

Put those paths in a **CODEOWNERS** file. **GitHub** and **GitLab** will then request the right reviewer automatically, and branch protection can make that approval required.

- Everything else gets a light review and ships, behind a feature flag where it makes sense.

![Diagram accompanying Guard 2: Route each danger path to someone who holds its theory](/images/articles/the-code-works-nobody-knows-why/image-013.webp)

---

## Guard 3: Build walls, not instructions

***Serves****: answering for it, and checking.*

***Cost****: a day of platform work.*

The cheapest reviewer is the one the agent meets before you do.

- **Run the promise tests inside the agent's loop.** A pre-commit hook, or your agent tool's own hooks, so that any change under payments/ runs the payment promise tests before the agent can call the work done. The agent hits red, reads the failure and fixes it, before a human ever looks. Keep the suite fast, a couple of minutes at most, or people will route around it.
- **No production credentials for agents.** Whatever an agent uses in development can't reach production, and its database role can't DROP or TRUNCATE.
- **New dependencies go through an allowlist.** A USENIX Security 2025 study analysed 576,000 code samples and found package-hallucination rates of at least 5.2% for commercial models and 21.7% for open-source models. Attackers have also begun registering hallucinated package names. A reviewer can't reliably tell by eye whether an unfamiliar import is real. A registry can.
- **Migrations get linted** for operations that lock large tables or drop columns. Most databases have a linter for this; squawk is one for Postgres.

None of this asks anything of ***Riya***. She doesn't need to know the rules. The build tells her.

---

## Guard 4: Test the promise, not the code

***Serves****: checking work you didn't do.*

***Cost****: ten minutes per danger-path change.*

This is the heart of the field guide, so let's go slowly, with Riya's bug.

**The story, step by step:**

- **[1]** A customer clicks Pay on order 42.
- **[2]** Our code asks the gateway to charge ₹499.
- **[3]** The gateway charges the card. The money has moved.
- **[4]** The reply is lost on the way back.
- **[5]** Our code sees a timeout and, reasonably, tries again.
- **[6]** How many times was the customer charged?

Real gateways defend against this with an **idempotency key**, a label sent with each charge. If the gateway sees the same key twice, it replies "**already done**" instead of charging again. But it only works if step [5] sends the *same* key as step [2].

**A pretend gateway that can lose a reply.** No sandbox will charge a card and then go silent on demand, so we write a small fake that can:

```python
class FakeGateway:
    """Behaves like a real gateway in the one way that matters here:
    it never charges the same idempotency key twice."""

    def __init__(self):
        self.charged_keys = []       # one entry per real charge
        self.lose_next_reply = False # set True to simulate step [4]

    def charge(self, amount, idempotency_key):
        # Step [3]: charge the card, unless this key was already
        # charged.
        if idempotency_key not in self.charged_keys:
            self.charged_keys.append(idempotency_key)

        # Step [4]: the money moved, but the caller never hears
        # back.
        if self.lose_next_reply:
            self.lose_next_reply = False
            raise TimeoutError("charged, but the reply was lost")
        return "ok"
```




**The test checks one promise and nothing else:**

```python
def test_retry_after_lost_reply_charges_once():
    gateway = FakeGateway()
    gateway.lose_next_reply = True     # set the trap for step [4]

    # Steps [1] to [5]: our real payment code runs, hits the
    # timeout, and retries, exactly as it would in production.
    pay(gateway, order_id="order-42", amount=499)

    # Step [6]: one order, one charge.
    assert len(gateway.charged_keys) == 1
```




It doesn't care how **pay()** is written or which library it uses. *It checks the promise.*

**The bug it catches is one line.** Here's the shape of what Riya's agent wrote, and the fix:

```python
# What the agent wrote
def pay(gateway, order_id, amount):
    for attempt in range(3):
        key = str(uuid4())       # BUG: a new key on every attempt,
                                 # so the retry in step [5]
                                 # looks like a new payment
        try:
            return gateway.charge(amount, idempotency_key=key)
        except TimeoutError:
            continue
    raise PaymentFailed(order_id)


# The fix
def pay(gateway, order_id, amount):
    key = f"pay-{order_id}"    # FIX: decided once, before the loop,
                               # so every retry carries the same key
    for attempt in range(3):
        try:
            return gateway.charge(amount, idempotency_key=key)
        except TimeoutError:
            continue
    raise PaymentFailed(order_id)
```




Against the first version, the test sees two charges and fails. Against the second, one charge, and it passes.

**Now compare the test the agent actually wrote:**

```python
def test_pay_retries_on_timeout():
    gateway = Mock()
    gateway.charge.side_effect = [TimeoutError(), "ok"]   # fail, then succeed
    pay(gateway, order_id="order-42", amount=499)
    assert gateway.charge.call_count == 2                  # yes, it retried
```




It passes against the buggy version too. The mock never charges anything, so step [3] never happens and there's nothing to double-charge.

**It confirms the code *retries*, which nobody doubted. That's maker-checker failing in seven lines.**

---

Two habits make tests like the good one routine:

- **Write the test with a second hat on.** Open a *fresh* agent session. Give it only the promise ("a customer is never charged twice, even if the gateway's reply is lost") and the function's signature. Not the implementation. A test written from the promise checks the promise. A test written from the code checks the code against itself.
- **Then break the code on purpose.** Ask the agent for the smallest change that would break the promise. For ***Riya***'s retry, it'll move the key back inside the loop. Run the test; it must go red. Then undo it. A test that has never failed has never proved anything. (Automated, this is called mutation testing. Doing it by hand once, on your scariest test, is the version that actually happens.)

The same pattern works for tenancy:

- Alice from Acme creates and opens invoice 1203, Bob from Globex requests /invoices/1203, and the test asserts he gets a 404.
- Not a 403, which would confirm the invoice exists.
- Alice opens it first so that a cache keyed only on the URL gets the chance to leak it.
- And every test environment needs at least two tenants, because isolation bugs can't show up in a world with one.

---

## Guard 5: Review the theory, not the diff

***Serves****: checking, and keeping people's theory current.*

***Cost****: less than reading the diff.*

For pull requests that touch a danger path, ask one question, and only for those:

> **"What's the worst thing this change could do, and how did you check it doesn't?"**

Two lines and a test name is a complete answer. *"Worst case: we charge twice if the gateway's reply is lost. Checked by* test\_retry\_after\_lost\_reply\_charges\_once, which fails if the key moves inside the loop."

Then, as the reviewer, **read the test before the diff.**

- If the test checks the right promise and it passes, the 1,214 lines matter a lot less; skim them for anything alarming.
- If there's no test for the worst case, that's your review comment, possibly your only one.

Three more habits that cost almost nothing:

- **"Please split this" is now a prompt.** A 1,200-line PR used to be expensive to split, so reviewers swallowed it whole. Now the tool that made it can cut it into the payment change, the logging clean-up and the wiring in five minutes. In January 2026, a roughly 19,000-line, largely AI-assisted pull request to Node.js core prompted a petition from contributors partly over the review burden. Its author, Matteo Collina, argued that what matters most is the person who understands the code and takes responsibility for it. He's right, and that's exactly why changes need to be small enough for a person to hold.
- **If you're about to leave more than five comments, call instead.** Fifteen minutes on a call transfers more theory than forty comments.
- **If a junior can't name a worst case, don't block them. Sit with them.** "What happens if the gateway times out *after* it charged the card?" That five-minute conversation is how the theory that friction used to build gets built now. It's also exactly the *asking why* that the Anthropic study found protects understanding.

---

## Guard 6: Check the promise in production

***Serves****: checking what tests can't imagine.*

***Cost****: one query and one alert.*

Tests check the situations you imagined. Production creates the ones you didn't: a webhook handler nobody tested, the support team's manual "retry payment" button, a second service wired up last quarter.

So check your most important promise in production, on a schedule. For payments, it's one query:

```sql
-- Runs every night. Should always return zero rows.
SELECT order_id, COUNT(*) AS successful_charges
FROM payments
WHERE status = 'succeeded'
GROUP BY order_id
HAVING COUNT(*) > 1;
```




- If it returns anything, alert someone.
- Finance teams have done this for centuries; they call it reconciliation.
- In Take One, finance found the 312 double charges on Thursday.
- This query finds the first one the next morning, whichever code path caused it.

Most promises have an equivalent: **access logs** where a user's tenant doesn't match the record's tenant; row counts on critical tables that fall overnight.

Two related habits.

- Ship danger-path changes gradually, behind flags or staged rollouts; **CrowdStrike's** own remediation list included staged deployment.
- And be honest about what "rollback" means.
- Reverting a commit undoes code. It doesn't undo a dropped column, a rewritten table, or a payment, email or webhook that has already left the building.
- Those need backups you've restored at least once, idempotency keys, and a refund process.

---

## Guard 7: Feed every incident back into the theory

***Serves****: carrying the scars, and keeping debugging skills alive.*

***Cost****: two minutes per incident, plus one test.*

At 02:10, the **on-call engineer** did what most of us would: pasted the logs, accepted a plausible fix, went back to bed. **Bainbridge** would recognise it at once. *It's what happens when the operator is asked to take over a system she never practised running.*

![Diagram accompanying Guard 7: Feed every incident back into the theory](/images/articles/the-code-works-nobody-knows-why/image-014.webp)

Two rules survive a 2 a.m. page:

- **A human writes the first guess.** One line in the incident channel before anyone pastes logs into a model: *"I think retries are double-charging when the gateway is slow."* Then compare it with the model's answer. It keeps the debugging muscle working, and it gives you a second opinion that doesn't share the model's blind spots.
- **See it fail once before you fix it.** A failing test is best, and it stays in the suite forever. If that's genuinely impractical, a note with the steps or logs that reproduce it will do. The rule is simple: don't fix what you've never seen fail.

Then close the loop. **Every incident adds one line to the promise file and one test to the promise suite.**

- After a year, you have something no agent session and no new joiner would otherwise have: a written, executable record of the ways *your* system has actually hurt people.
- It's the old safety net, rebuilt.
- Not in someone's memory. In the repo.

---

## Guard 8: Tend the theory

***Serves****: all four.*

***Cost****: an hour a month.*

In the 1970s, **Manny Lehman** observed that software grows more complex as it evolves unless someone does work to simplify it.

*AI makes the growing cheaper. The simplifying still needs a person to decide it's worth doing.*

- **Hunt one kind of duplication a month.** Agents are good at narrow searches. Ask: *"Find every place this repo implements retries. For each: the file, what it does differently, and who calls it."* You'd have found ***Riya***'s helper, the billing one and shared/http in an afternoon. Merge or delete one, and mark the ones that should genuinely differ as intentional, with a reason. (Payment retries and job retries often *should* differ. The goal isn't zero repetition. It's no implementation nobody can explain.)
- **Delete one stale feature flag.** **Knight Capital's** dead code sat behind a flag for nine years.
- **Watch your seniors' calendars.** If merged PRs go up and senior review hours go up with them, Take One is happening somewhere, and it's being paid for by the people you can least afford to burn out.
- **If you must skip a guard, skip loudly.** One line in the PR: *"Shipping without the lost-reply test. Owner:* ***Riya****. By Friday."* A known gap with a name and a date is engineering. An unknown one is luck.

---

### If you ship alone

Most of the above assumes a team with a ***Karthik*** in it. If you're the PM, the designer or the founder shipping with an agent, here's the short version.

- Don't build the dangerous parts; rent them: use your payment provider's idempotency keys, your platform's built-in login, and switch on row-level security before you create the first table.
- Never give the agent production credentials, and restore a backup once so you know it works.
- Write your three promises at the top of the agent's instruction file.
- Before real customers arrive, open a fresh chat and ask: *"How would you read another user's data? How would a customer get charged twice?"*
- And pay an experienced engineer for one hour to look only at the danger paths. It's the cheapest insurance you'll ever buy.

---

## What I would NOT do

- **A six-section template on every PR.** It will be written by AI and read by nobody.
- **An AI reviewer as the approval gate.** A useful extra pair of eyes; not an independent witness.
- **Banning AI for juniors.** They'll use it anyway and stop telling you.
- **Asking seniors to read every line.** It doesn't scale, and they'll quietly stop.
- **Celebrating "percentage of code written by AI".** It measures the tool, not the outcome.

---

## 6. Take Two

---

### Monday, 10:00.

- ***Riya*** types the same prompt.
- Her agent's first act is to read the repo's instruction file, which says, among other things, *"The idempotency key is the order ID. Never generate one per attempt."*

It writes the retry with a key inside the loop anyway, because habits are habits.

- The pre-commit hook runs the payment promise test.
- Two charges. Red.
- The agent reads the failure, moves the key, and goes green.

***Riya*** asks her agent what it added that she didn't ask for.

- It owns up to the new retry helper and the logging rewrite.
- She swaps the helper for shared/http and splits the logging into its own PR.
- Her description is two lines.

---

### Tuesday morning

***Karthik*** opens the test first.

- He moves the key back inside the loop himself, just to see.
- Red.
- He skims the rest.
- Twelve minutes.

---

### Six months later, the festive sale.

The gateway slows down.

- Checkout retries, with the same key, every time.
- The nightly query returns zero rows.

Nobody writes a postmortem, because nothing happened. It's the least satisfying outcome in engineering, and the most valuable.

![Diagram accompanying Six months later, the festive sale.](/images/articles/the-code-works-nobody-knows-why/image-015.webp)

---

## 7. The theory is the asset

Let everyone ship.

- The PM, the designer, the founder, ***Riya*** in week three.
- More people building things is good for all of us.

But be clear about what's cheap now and what isn't.

- Code is ***cheap***.
- The theory behind it, the knowledge of what it must never do, why it is the way it is, and what happened the last time someone got it wrong, ***is as expensive as it ever was***.
- **Naur** said in 1985 that a program dies when its theory dies.
- We can now generate the program in an afternoon. The theory still takes a team.

So the job hasn't disappeared.

- It has moved.
- Less of it is typing.
- *More of it is deciding what must never happen, checking work we didn't do, carrying the scars, and putting our name to the result.*

And:

- I'd rather see an engineer remove an unnecessary service than add three new ones.
- I'd rather see one good test of a promise than a thousand lines of tests of the code.
- I'd rather see a small change someone understands than a large one nobody had time to evaluate.
- And I'd rather see an engineer use AI to understand a system they don't know than use it to produce a system they don't understand.

The code may take minutes to generate. *Our job is to make sure the consequences don't take six months and a festive sale to discover.*

Because the ***most expensive code*** isn't the code that ***fails today***.

***It's the code that works today, breaks tomorrow, and leaves nobody able to explain why.***

---

## Further reading

**The ideas this essay stands on**

1. Peter Naur, *Programming as Theory Building* (1985). The case that a program is the theory in its builders' heads, and the compiler story.
2. Fred Brooks, *No Silver Bullet: Essence and Accidents of Software Engineering* (1986). Essential versus accidental difficulty.
3. Lisanne Bainbridge, *Ironies of Automation*, Automatica (1983). Why automating the easy parts makes the hard parts harder.
4. James Reason, *Human error: models and management*, BMJ (2000). The Swiss cheese model.
5. M. M. Lehman, *Programs, Life Cycles, and Laws of Software Evolution* (1980). Why complexity grows unless someone works to reduce it.

---

**The evidence**

1. CircleCI, *2026* [*State of Software Delivery*](https://circleci.com/blog/five-takeaways-2026-software-delivery-report)
2. LinearB, *2026* [*Software Engineering Benchmarks Report*](https://linearb.io/resources/engineering-benchmarks-report)
3. Stack Overflow, [*2026 Developer Survey*](https://survey.stackoverflow.co/2026).
4. Google DORA, [*State of AI-assisted Software Development 2025*](https://dora.dev/research/2025/)
5. GitClear, [*AI Copilot Code Quality 2025*](https://www.gitclear.com/ai_assistant_code_quality_2025_research)
6. Anthropic, [*How AI assistance impacts the formation of coding skills (2026)*](https://www.anthropic.com/research/AI-assistance-coding-skills)
7. METR, *Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity* (2025), arXiv:2507.09089, and METR's 2026 note marking it out of date.
8. Spracklen et al., *We Have a Package for You!* (USENIX Security 2025), arXiv:2406.10279.
9. Sean Goedecke, [*Programming (with AI agents) as theory building*](https://www.seangoedecke.com/programming-with-ai-agents-as-theory-building)

---

**The incidents**

1. Matt Palmer, [*Statement on CVE-2025-48757*](https://mattpalmer.io/posts/statement-on-CVE-2025-48757/)
2. CrowdStrike, *External Technical Root Cause Analysis: Channel File 291* (August 2024).
3. US SEC, order against Knight Capital Americas (2013).
4. Jason Lemkin's account of the [Replit incident](https://x.com/jasonlk/status/1946069562723897802)
5. Amazon, *Correcting the Financial Times report about AWS, Kiro, and AI* (February 2026), and the FT's original report.
6. Node.js [PR #61478 (node:vfs)](https://github.com/nodejs/node/pull/61478)
