---
title: Stop Burning Tokens You Don't Need - Your LLM Is Not Expensive, Your Prompts
  Are.
description: Stop Burning Tokens You Don't Need - Your LLM Is Not Expensive, Your
  Prompts…
pubDate: '2026-03-22'
category: AI Infrastructure
readingTime: 22 min read
featured: false
status: published
tags:
- ai-infrastructure
cover: /images/writing/stop-burning-tokens-you-dont-need-your-llm-is-not-expensive-your-prompts.svg
sourceUrl: https://www.linkedin.com/pulse/stop-burning-tokens-you-dont-need-your-llm-expensive-neeraj-koul-lpd9c
sourceImages:
- https://media.licdn.com/mediaD5612AQFI6BVLZNLl-A
---

![](https://media.licdn.com/mediaD5612AQFI6BVLZNLl-A)

# [Stop Burning Tokens You Don't Need - Your LLM Is Not Expensive, Your Prompts Are.](https://www.linkedin.com/pulse/stop-burning-tokens-you-dont-need-your-llm-expensive-neeraj-koul-lpd9c)

In the previous piece, I spent time building a first-principles mental model of how LLMs actually work - what a token is, how prompts are processed, and why everything ultimately reduces to token movement and transformation. I won't rehash that here, but if you want the foundation, it’s covered in detail in *"*[*How LLM Actually Works - A First Principles Walkthrough*](https://www.linkedin.com/pulse/how-llm-actually-works-first-principles-walkthrough-neeraj-koul-icj7c)*"*.

This piece is a continuation of that line of thinking.

*If tokens are the unit of compute, then token efficiency is the unit of engineering discipline.*

- And yet, most systems treat tokens casually.
- Prompts grow unchecked.
- Context is stuffed blindly.
- History is replayed without thought.

The result is predictable:

- rising cost,
- increasing latency,
- and systems that feel “heavy” long before they deliver proportional value.

And, something that I personally hate :

- ***It is often wasted compute.***

We walk through ***10 concrete techniques*** to reduce token burn.

- Not as tricks, but as patterns you can reason about and implement.
- These are not theoretical optimisations.
- These are the difference between a system that scales cleanly and one that starts hurting long before it becomes useful.

*This is not prompt engineering. This is resource management.*

---

## Token Basics ( Revisited )

The concepts are tackled in depth in the article I alluded to above ( *"*[***How LLM Actually Works - A First Principles Walkthrough***](https://www.linkedin.com/pulse/how-llm-actually-works-first-principles-walkthrough-neeraj-koul-icj7c)*"*)

---

### What Is a Token, Really?

Before you can reduce token burn, you need to understand what you are actually burning.

- A token is not a word.
- It is not a character.
- It is a chunk - *a fragment* - that a tokenizer has learned to carve language into based on frequency patterns in its training corpus.

The most widely used tokenizer family is **Byte Pair Encoding (BPE)**. The intuition is simple:

- start with individual characters,
- then repeatedly merge the most frequent adjacent pair into a single token,
- until you have a vocabulary of the target size (typically 50,000 to 100,000 tokens).

What falls out of this process is messy and counter-intuitive.

The core insight:

- **English common words are cheap. Rare words, proper nouns, non-English text, code identifiers, and whitespace are expensive.**

As a rough rule of thumb,

- 1 token ≈ 4 characters ≈ 0.75 words for clean English prose.
- ***But this breaks down hard for code, JSON, multilingual content, and anything with unusual formatting.***

---

### The Token Budget: What You Are Actually Paying For

Every API call has two token dimensions. Most engineers only think about one of them.

### Input Tokens

Everything you send:

- the system prompt,
- conversation history,
- documents you paste in, tool definitions, examples.

This is *what you write before the model responds*.

Input tokens are typically priced at a fraction of output tokens, but they scale brutally with context length because they are processed on every single call.

### Output Tokens

Everything the model generates in response.

- Typically 3-5x more expensive per token than input.
- Output length is the most direct dial you have - the model stops when it ***finishes*** or hits ***max\_tokens*** .

---

### Context Window

The hard ceiling.

- Input + output must fit within this window.
- GPT-4 Turbo offers 128k tokens. Claude offers 200k. Gemini Pro 1.5 hit 1M.
- These are theoretical maxima - performance degrades well before the ceiling, and cost accumulates with every token in window.

- The user asked a 40-token question.
- You billed 5,040 tokens to answer it.
- **The question was 0.8% of the cost.** *This is where the money goes.*

---

## The Ten Techniques

1. **Defat the System Prompt**
2. **Compress Conversation History**
3. **Shrink Few-Shot Examples**
4. **Prune Tool Definitions**
5. **RAG Instead of Stuffing**
6. **Output Length Control**
7. **Strip Code Before Sending**
8. **Prompt Caching Architecture**
9. **Model Routing by Complexity**
10. **Structured Output Discipline**

---

### ////////////////////////////////////////////////////////////////////

## 1. Defat the System Prompt ( System Prompt Engineering )

*Typical savings: 40–70% of system prompt size · paid on every single API call*

The **system prompt is the most over-engineered part of most LLM applications**.

- It is written once, it works, and then it quietly accumulates instructions forever - because adding feels safe and removing feels risky.
- Six months later it reads like a legal disclaimer written by committee.

The brutal truth:

- most of what lives in a typical system prompt is redundant.
- It instructs the model to be helpful, polite, thorough, and accurate - things the model already is by default.
- You are paying tokens to tell the model to be itself.

And this is not a one-time cost.

- Every token in your system prompt is paid on *every single API call, forever.*
- A 500-token system prompt at 10 million calls per month is 5 billion tokens of overhead.
- *For instructions that changed nothing.*

---

### Real Example: Customer Support Bot

Here is a realistic system prompt that has grown organically over several months in a production system. Read it, then count how many sentences would actually change observable model behaviour if removed:

---

***BEFORE:***

- Typical production system prompt, customer support bot → ~265 tokens

---

### Let's now audit every sentence for actual behavioural impact.

Go through it line by line and ask: if I delete this sentence, does anything measurably change?

- "Always be polite and respectful" - *the model is polite by default.* Deleting this changes nothing. **Remove** it.
- "Make sure you provide accurate and complete answers" - *this is the model's default mode.* **Remove** it.
- "If you are not sure, say so" - *also default behaviour*. **Remove** it.
- "Never fabricate features, pricing, or roadmap commitments" - **this is specific grounding**. **Keep** it.
- "Always greet the user warmly" - **real style instruction, changes output**. **Keep** it.
- "Try to understand the user's problem fully" - *default reasoning behaviour*. **Remove** it.
- "Ask clarifying questions if needed" - *default*. **Remove** it.
- "Format with bullets where appropriate" - *vague enough to do nothing specific*. **Remove** it.
- "Use simple language" - *default for a support context*. **Remove** it.
- "For billing specifics, direct to sales team" - **real routing instruction**. **Keep** it.
- "For cancellations, acknowledge and explore alternatives" - **real behavioural instruction**. **Keep** it.
- "Do not discuss competitors" - **real constraint**. **Keep** it.
- "Do not provide legal advice" - *default model guardrail*. **Remove** it.
- "Always end with: is there anything else" - **real style constraint**. **Keep** it.

---

***AFTER:***

- *Pruned to actual instructions only ~78 tokens*

---

### Savings at Scale

- *Original system prompt* → 265 tokens
- *Pruned system prompt* → 80 tokens
- Saved per call → **185 tokens**
- At 1M calls/month · GPT-4o input pricing→ **~$465/month saved**
- At 10M calls/month → ~$4,650/month - pure fat removed

---

### The Pruning Principle

- The system prompt exists to override defaults, not describe them.
- Anything the model already does without instruction is overhead.
- If you cannot write a test that catches the difference between "*prompt with this sentence*" and "*prompt without it*," the sentence should not exist.

---

### ////////////////////////////////////////////////////////////////////

## 2. Compress Conversation History (Context Management)

*Typical savings: 60–80% of history token cost in sessions >10 turns*

This is the most expensive and least understood problem in production chatbot architectures.

Let's do the math explicitly, because the scale is worse than most people assume.

- LLMs are stateless.
- Every API call is a blank slate.
- *To maintain conversational continuity you must send the full history*.

This means:

- turn 1 is paid once,
- turn 1+2 are paid on turn 3,
- turns 1+2+3 are paid on turn 4, and so on.
- The cost accumulates ***quadratically*** with session length.

---

### The compounding cost, visualised

Assume each turn (user + assistant combined) averages 200 tokens. Here is the input token cost at each turn:

- Turn 1 -- input cost → ~200 tokens
- ....
- Turn 3 -- carrying 2 prior turns → ~600 tokens
- ...
- Turn 10 -- carrying 9 prior turns → ~2,000 tokens
- ....
- Turn 20 -- carrying 19 prior turns → ~4,000 tokens

Total tokens billed across a 20-turn conversation with naive full-history replay: **42,000 tokens**. ( 200 + 400 + .... + 4000)

- The actual content of the conversation is only 4,000 tokens.
- You paid ***10.5x overhead***.
- Every session.
- Every user.

---

## Fix 1: Sliding Window

Keep only the ***last N turns***.

- Most conversational intent is recency-dominated -  *the last 3–5 turns carry 90% of what the model needs to respond well*.
- Earlier turns can be dropped without meaningful quality loss for most chat use cases.

---

***NAIVE***:

- Full history replay→ ~*4,200 tokens at turn 20*. Assuming SystemPrompt is also *200 tokens*

---

***SLIDING WINDOW:***

- Last 5 turns only~1,200 tokens at turn 20

---

## Fix 2: Rolling Summary (better for context-sensitive sessions)

- After every 5 turns, *ask the model to produce a* ***compact summary*** of what has been established.
- Replace those 5 turns with the summary.

**The key insight:**

- 5 turns of raw dialogue (1,000 tokens) can be compressed into a structured summary of 60–80 tokens without losing the meaning - only the verbatim wording.

---

***BEFORE SUMMARIZATION:***

- 5 turns raw, customer support session → ~289 tokens

---

***AFTER SUMMARIZATION:***

- compressed to structured state →~80 tokens

---

### Savings

- 5 turns verbatim → ~289 tokens
- Structured summary →~80 tokens
- Compression ratio →~3.7x - **all meaning preserved**

---

## Fix 3: Explicit State Object (best for task agents)

For task-oriented agents - not freeform chat, but goal-directed workflows - the best approach:

- is to maintain an explicit state object and send only that.
- You don't need the conversational history at all.
- You need the *current state of the task.*

---

***STATE OBJECT PATTERN***:

- replaces full history entirely → ~120 tokens for arbitrary session depth

---

### The Core Insight

- Raw conversation history is the least efficient representation of context.
- It is optimised for humans to read, not for models to act on.
- A structured state or a compressed summary carries the same semantic payload at 5–15x lower token cost.
- Pick the representation that fits the model, not the one that would make sense to a human skimming a chat log.

---

### ////////////////////////////////////////////////////////////////////

## 3. Shrink Few-Shot Examples ( Prompt Design )

*Typical savings: 60–85% of example tokens · zero quality loss in most cases*

Few-shot examples are one of the most powerful prompting techniques available.

- They are also one of the most systematically over-built.
- Engineers write long, narrative examples because they feel more "complete" or "clear."
- But the model is not reading your examples for comprehension - it is pattern-matching the structure.

The model already knows how to write well.

- It knows grammar, coherence, tone.
- What it needs from examples is the *shape* of your expected output: the format, the fields, the level of detail, the style.
- You do not need to demonstrate all of this with a 300-word essay.

---

### Real Example: Sentiment Analysis with Action

This is a common production pattern:

- classify a support ticket's sentiment and determine urgency.

Here is what an engineer typically writes versus what is actually needed:

---

***BLOATED FEW-SHOT EXAMPLE:***

- a story the model doesn't need → ~314 tokens for 2 examples

The model read the narrative paragraphs.

- It didn't need them.
- It needed the ticket and the classification. That's it.

---

***COMPRESSED FEW-SHOT EXAMPLES***:

- format-only, no narrative → ~94 tokens for 2 examples

---

### Token Comparison

- Bloated examples (2) → 314 tokens
- Compressed examples (2) → 92 tokens
- Reduction per call → 212 tokens · 71% cut → **identical output quality**

---

### Real Example: Code Review Comments

Another common case.

- An engineer building a code review bot writes long example comments because they want the model to "understand the depth expected."
- But the model understands code review.
- What it needs is the *output format*.

---

***VERBOSE:***

- example comment (~102 tokens)

---

***COMPRESSED:***

- example comment (~51 tokens)

Same format signal.

- Same severity/category structure.
- 50% fewer tokens.
- The model fills in the explanation depth based on the pattern, not the verbosity of your example.

---

### When to use more examples vs. bigger examples

- There is a real trade-off here.
- If your output has many distinct shapes (10 different output formats depending on input type), you may need more examples, not bigger ones.

The rule:

- **use more concise examples rather than fewer verbose ones.**
- Six 40-token examples beat two 120-token examples on both cost and coverage.

---

### When to fine-tune instead

- If you are running a high-volume task where few-shot examples are a fixed cost on every call, that is the exact signal that fine-tuning pays off.
- Fine-tuning burns the examples into the model weights permanently.
- Zero tokens per call.
- The breakeven is typically around 100,000–500,000 calls, depending on example size and model pricing.

---

### ////////////////////////////////////////////////////////////////////

## 4. Prune Tool Definitions ( Tooling Architecture )

*Typical savings: 300–800 tokens per call in tool-heavy agents*

Function calling (tool use) is one of the most powerful LLM patterns for production systems.

- But every tool you register - *its name, description, parameters, and parameter descriptions* - enters the context window on every call.
- This is a cost that almost nobody audits, because it feels like infrastructure rather than content.

A well-documented tool definition with 3–4 parameters easily runs 150–250 tokens.

- Register 8 tools and you have committed 1,200–2,000 tokens as a fixed overhead before the user even types a word.

---

### What a tool definition actually costs

***ONE TOOL DEFINITION:***

- as sent to the API → ~280 tokens

- Now multiply that by 8 tools in a typical agent.
- That's 2,240 tokens of tool definitions on every call - regardless of whether the user's query needs any of those tools.

---

## Fix 1: Minimal descriptions

The descriptions exist to help the model choose the right tool and construct valid calls.

- They do not need to be tutorial-length.
- Trim them to the minimum needed for unambiguous tool selection:

---

***VERBOSE:***

- tool description (~71 tokens)

---

***CONCISE:***

- tool description (~19 tokens)

- The model now knows when to call it and what it does.
- That is all the description needs to accomplish.

---

## Fix 2: Intent-based tool injection

*The deeper fix is architectural*.

- Don't register all tools on all calls.
- Route the request first using a cheap, fast classification step, then inject only the tools relevant to the detected intent.

---

***NAIVE:***

- all 8 tools registered on every call → ~1,600 tokens tool overhead per call

---

***SMART:***

- classify intent first, inject only relevant tools → ~200–400 tokens tool overhead per call

### Savings

- All 8 tools, every call~1,600 tokens
- Intent-routed: avg 3 tools~600 tokens
- Saved per call~1,000 tokens · 62% reduction

---

### Side Benefit

- Fewer registered tools also means less cognitive load for the model during tool selection.
- When you present 8 similar-sounding tools, the model can and does make wrong choices.
- Constraining to 2–3 relevant tools improves accuracy, not just cost.

---

### ////////////////////////////////////////////////////////////////////

## 5. RAG Instead of Stuffing ( Retrieval Architecture )

*Typical savings: 10x–50x on document-heavy workloads.*

Context stuffing is the practice of pasting large documents into the prompt so the model can "find the relevant part."

- It is intuitive, it is simple to implement, and it is extraordinarily expensive at scale.
- You are paying full price for every token of every document, including the 95% that is irrelevant to the question being asked.

Let's make this viscerally concrete with a real example before talking about the fix.

---

### The stuffing problem, with numbers

Imagine a legal assistant that answers questions about a company's master services agreement.

- The MSA is 12,000 words - about 16,000 tokens.
- A user asks: "Does the contract allow sublicensing?"

---

***CONTEXT STUFFING:***

- the naive approach → ~16,800 tokens per question

- The answer to "does the contract allow sublicensing" lives in about 3 sentences of that document.
- You paid for 16,000 tokens to access 60 tokens.

---

### The RAG fix

**Retrieval-Augmented Generation** solves this by splitting the document into chunks, indexing them semantically, and retrieving only the chunks relevant to the specific question.

- You pay for the question plus 3–5 chunks - not the whole document.

---

***RAG ARCHITECTURE:***

- retrieve then generate → ~1,200 tokens per question

---

### Per-Query Comparison

- Context stuffing (full MSA) → ~16,800 tokens/query
- RAG (4 chunks + question) → ~1,800 tokens/query
- Cost reduction per query → **9.3x cheaper**
- At 50,000 queries/month · GPT-4o pricing~$1,875 saved per month

---

### Chunking quality is everything

- RAG lives and dies on chunk quality.
- Bad chunking destroys relevance.

Here is what bad vs. good chunking looks like:

---

### ////////////////////////////////////////////////////////////////////

## 6. Output Length Control ( Output Engineering )

*Typical savings: 50–90% of output tokens · highest-cost token type*

- Output tokens cost 3–5x more than input tokens across most providers.
- And the model has a strong prior: verbose, thorough responses are "helpful."
- It was trained on human feedback where longer answers were often rated higher.
- Left unconstrained, it will write an essay when you needed a sentence.

*Output length control is the highest-ROI intervention available for most applications*.

- It requires no architecture change - just different wording in the prompt.

---

### How prompt phrasing drives output length

The same underlying question, phrased differently, produces dramatically different output lengths.

- This is not a random effect - the model is taking genuine cues from your phrasing about the expected depth of response.

---

***SAME QUESTION:***

- different phrasing, different output costactual measured outputs

---

### The "return only" pattern

- For extraction, classification, and structured data tasks, the most powerful length control technique is instructing the model to return *only the answer*, with no explanation, reasoning, or preamble.
- This pattern alone can cut output tokens by 70–90% for these use cases.

---

***WITHOUT:***

- return-only instruction (~79 tokens)

---

***WITH***:

- return-only instruction (~3 tokens)

---

### Output Token Savings

- Verbose classification output → ~79 tokens
- Constrained classification output → ~3 tokens
- Reduction →~97% - **and output tokens are the expensive ones**

---

### The max\_tokens parameter as a hard ceiling

- Prompt instructions guide the model, but they are not guaranteed.
- The model may generate longer output than instructed, especially for complex queries.
- Always back your length instructions with ***max\_tokens*** as a hard ceiling in the API call.

---

***LAYERED LENGTH CONTROL:***

- soft instruction + hard ceilingbelt + suspenders approach

---

### The Cost Asymmetry

- On Claude Sonnet 4, output tokens cost $15 per million and input tokens cost $3 per million - a **5x** difference.
- On GPT-4o, it's $10 output vs $2.50 input - a **4x** difference.
- Every output token you eliminate is worth **4–5x** what an input token is worth.
- If you can do only one thing on this list, control your outputs.

---

### ////////////////////////////////////////////////////////////////////

## 7. Strip Code Before Sending ( Code Preprocessing )

*Typical savings: 25–55% of code token cost*

Code is significantly more expensive to tokenize than prose. Long identifiers, indentation whitespace, and structure characters all add up. But the biggest avoidable cost is content you do not need the model to process: comments, docstrings, type annotations (sometimes), and blank lines.

For code analysis tasks — "find the bug," "explain this function," "review this PR" — comments are often redundant. They describe what the code does. You are asking the model to analyse what the code does. You are sending the answer inside the question.

---

### Real Example: Python function analysis

***BEFORE STRIPPING:***

- real-world Python function with docs → ~195 tokens

---

***AFTER STRIPPING***:

- comments and docstring removed → ~90 tokens

---

### Savings

- With docstring + comments + type hints → ~195 tokens
- Logic only → ~90 tokens
- Reduction → 54% -  **model still sees all the actual logic**

---

### Automating it

For Python, ast + asttokens can strip docstrings and comments programmatically. For JavaScript, terser with minimal minification removes comments without obfuscating structure. You don't need minification — just comment removal and blank-line collapsing.

---

**PYTHON**: Strip docstrings and comments before sending to LLMutility function

---

### When NOT to strip

- Don't strip when the task IS the comments - e.g. "Is this docstring accurate?" or "Translate these comments to Spanish."
- And don't strip when type annotations are what the model needs to reason about.
- Stripping is a preprocessing step, not a default mode.
- Build a flag into your code-submission pipeline.

---

### ////////////////////////////////////////////////////////////////////

## 8. Prompt Caching Architecture ( API Architecture )

*Typical savings: 80–95% of stable prompt token cost · Anthropic: 10x cheaper. OpenAI: automatic*

- Anthropic's prompt caching and OpenAI's automatic caching allow a large, stable prefix of your prompt to be cached server-side and reused across calls at dramatically reduced cost.
- Anthropic charges **10x less** for cached input tokens ($0.30/M cached vs $3/M uncached).
- OpenAI provides automatic caching with a **50% discount** on prompts over 1,024 tokens.

The catch:

- **caching only works if the cacheable prefix is identical across calls.**
- If anything changes in the system prompt or the early part of your context, the cache is invalidated and you pay full price.

---

### What caching requires: structural discipline

Most production prompts are structured incorrectly for caching - they mix static and dynamic content in ways that prevent any caching from occurring.

Here is the wrong and right way:

---

***WRONG STRUCTURE:***

- dynamic content early, defeats caching entirely → 0% cache hit rate

---

***RIGHT STRUCTURE:***

- stable prefix first, dynamic context last → ~85% of tokens cached after first call

---

### What belongs in the cached prefix vs. dynamic section

---

### Caching Economics (Anthropic Claude, 500-token system prompt)

- At 5M calls/month → $6,750/month - saved on system prompt alone

---

### The Caching Mindset Shift

Think of your prompt as two layers:

- the library (static, cached, paid once)
- and the request (dynamic, uncached, paid per call).

Design every prompt with this separation explicitly in mind.

- Any stable content that ends up in the dynamic layer is money left on the table.

---

### ////////////////////////////////////////////////////////////////////

## 9. Model Routing by Complexity ( Routing Architecture )

*Typical savings: 70–90% cost reduction on routed-to-small-model traffic*

- Not every query needs your most capable, most expensive model.
- A question like *"what is your refund policy?"* does not require the reasoning depth of GPT-4o or Claude Sonnet.
- Routing it to a smaller model cuts cost by 10–50x while delivering identical quality for that task.

The error most teams make is treating model selection as a deployment-time decision:

- they pick one model and use it for everything.

The ***better architecture is routing***:

- classify each request at runtime and dispatch to the appropriate tier.

---

### The cost tiers (approximate, 2025 pricing)

---

### Building a routing layer

- The classifier itself should be cheap and fast.
- Use the cheapest model or a deterministic heuristic to decide which tier to invoke.
- Irony alert: *using GPT-4 to decide whether to use GPT-4 is not a routing strategy.*

---

***ROUTING ARCHITECTURE:***

- classify first, dispatch to right tierrealistic production pattern

---

### A real routing scenario with cost impact

Imagine a support chatbot receiving 100,000 queries per month. A typical distribution:

**Monthly Cost:** Flat GPT-4o vs. Routed

Routed total vs flat → **$475/month vs $750/month → 37% saved**

- And this is conservative.
- Real distributions often have 60–70% simple queries.
- In those cases, routing can cut costs by 60% or more with no quality regression on any query type.

---

### ////////////////////////////////////////////////////////////////////

## 10. Structured Output Discipline ( Output Engineering )

*Typical savings: 60–85% of output tokens for data extraction tasks*

- When you ask a model to extract, classify, or summarize data, the default behaviour is to produce a narrative response.
- It preambles, contextualizes, elaborates, and closes.
- You wanted five field values.
- You got three paragraphs and a conclusion.

Structured output prompting - *combined with JSON mode or structured output APIs where available* - forces the model to produce exactly the data you need and nothing else.

- This is one of the most impactful patterns for data-pipeline and extraction use cases.

---

### Real example: extracting entities from a support ticket

***UNSTRUCTURED PROMPT:*** open-ended extraction → ~130 tokens of output

- You needed 6 field values.
- You got 100 words of commentary.
- The commentary cost more than the values.

---

***STRUCTURED PROMPT:*** schema-defined extraction → ~45 tokens of output

---

### Token Comparison

- Unstructured output (narrative) → ~130 tokens
- Structured output (JSON) → ~45 tokens
- Reduction → 66% - **zero information lost, directly parseable**

---

### Use JSON mode / structured output APIs

- Prompt instructions alone are not a guarantee.
- The model may still add a preamble or wrap the JSON in explanation.
- Use provider-level enforcement where available:

---

***PROMPT-ONLY*** (soft enforcement)

---

***JSON MODE*** (hard enforcement)

---

### The tight schema principle

- When defining JSON schemas for structured output, define only the fields you will actually use.
- Every extra field you define is an invitation for the model to populate it, costing output tokens.
- And extra fields in the schema definition itself cost input tokens.

---

### The Pipeline Mindset

- If your LLM output feeds another system - *a database, a downstream API, a UI component* - it should produce structured data from the start.
- Natural language output that you then parse with regex or another LLM call is a two-step inefficiency.
- Design the output format for the consumer, not for a human reader.

---

## Gist (Code Companion)

To make this a bit more concrete, I've also put together a small Python helper module implementing many of these techniques:

[**https://gist.github.com/neerajkoul/fb8ab7b1524b5b2c47b6c1fec1602301**](https://gist.github.com/neerajkoul/fb8ab7b1524b5b2c47b6c1fec1602301)

- It's not meant to be production-grade.
- Think of it more as a way to internalise patterns and see how these ideas translate into actual code paths.

Also worth calling out - I used LLMs to generate a good part of this module, which is slightly meta.

---

## Closing Thought

The model has no concept of your budget. It will happily consume every token you make accessible.

*That’s the first mental shift.*

It is the same mindset we apply everywhere else in systems:

- Don’t move data you don’t need
- Don’t compute what you can cache
- Don’t generalize when you can specialize

Token efficiency is not some late-stage cost optimisation.

- It is systems design.
- The same way we think about memory, network, disk - this is just another resource.
- Except here, most people are leaking it everywhere without even realizing.

Every token you remove is doing three things at once:

- reducing latency
- freeing up context for actual signal
- cutting cost that multiplies with scale

***This is not marginal gain. This is compounding.***

And the uncomfortable truth:

- most systems are expensive not because models are costly, but because prompts are sloppy.

The techniques we discussed are not tricks.

- They are hygiene.
- The difference between a system that scales cleanly and one that starts bleeding money before it finds product-market fit.

Start simple.

- Measure token usage per call.
- Break it down - system prompt, history, tools, output.
- Find the top 2-3 offenders.
- Cut those first.

You don’t need sophistication to see results. The wins show up almost immediately.

---
