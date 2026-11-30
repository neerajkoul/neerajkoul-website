---
title: Stop Burning Tokens You Don't Need - Your LLM Is Not Expensive, Your Prompts
  Are.
description: Ten engineering techniques for reducing LLM token usage through prompt pruning, context management, retrieval, tool selection, caching, routing and structured outputs.
pubDate: '2026-03-22'
category: "AI Systems & Infrastructure"
readingTime: 22 min read
featured: false
status: published
tags:
- ai-infrastructure
cover: /images/writing/stop-burning-tokens-you-dont-need-your-llm-is-not-expensive-your-prompts.svg
sourceImages: []
---


# Stop Burning Tokens You Don't Need - Your LLM Is Not Expensive, Your Prompts Are.

In the previous piece, I spent time building a first-principles mental model of how LLMs actually work - what a token is, how prompts are processed, and why everything ultimately reduces to token movement and transformation. I won't rehash that here, but if you want the foundation, it’s covered in detail in *"**How LLM Actually Works - A First Principles Walkthrough**"*.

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

The concepts are tackled in depth in the article I alluded to above ( *"****How LLM Actually Works - A First Principles Walkthrough****"*)

---

### What Is a Token, Really?

Before you can reduce token burn, you need to understand what you are actually burning.

- A token is not a word.
- It is not a character.
- It is a chunk - *a fragment* - that a tokenizer has learned to carve language into based on frequency patterns in its training corpus.

Byte Pair Encoding (BPE) is one widely used tokenizer family, but not every model uses BPE or the same tokenisation rules. The intuition is simple:

- start with individual characters,
- then repeatedly merge the most frequent adjacent pair into a single token,
- until you have a vocabulary of the target size. Vocabulary size and tokenisation behaviour vary by model and tokenizer.

What falls out of this process is messy and counter-intuitive.

```text
Tokenization Examples (OpenAI cl100k / GPT-4 tokenizer)
-------------------------------------------------------
"Hello"                   → 1 token
"Hello world"             → 2 tokens
"Hello, world!"           → 4 tokens (comma and ! split)
"ChatGPT"                 → 3 tokens: Chat | G | PT
"tokenization"            → 3 tokens: token | ization → token|iz|ation

"Neeraj"                  → 3 tokens: Ne | er | aj
"    " (4 spaces)         → 1 token (merged)
```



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

- Output tokens have often been priced above input tokens, but the ratio varies substantially by provider, model and pricing tier. Check current pricing rather than assuming a fixed 3-5x multiplier.
- Output length is the most direct dial you have - the model stops when it ***finishes*** or hits ***max\_tokens*** .

---

### Context Window

The hard ceiling.

- Input + output must fit within this window.
- Context-window sizes are model- and version-specific and change over time. Treat historical model limits as dated examples, not current product specifications.
- These are theoretical maxima - quality and latency can depend on task, model and context composition; a larger context window is a capacity limit, not a guarantee that every position will be used equally well.

```text
Anatomy of a Real API Call
--------------------------

System prompt (role + rules)          → ~400 tokens
Conversation history (5 turns)        → ~1,200 tokens
Pasted document (user context)        → ~2,000 tokens
Tool/function definitions (3 tools)   → ~600 tokens
User's actual question                → ~40 tokens
----------------------------------------------------
Total Input                           → ~4,240 tokens
Model response                        → ~800 tokens
---------------------------------------------------
Total Billed                          → ~5,040 tokens per call
```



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

*Potential savings vary with the starting prompt and task; measure token count and task quality before and after pruning.*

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

```text
You are a helpful, friendly, and professional customer support assistant for Acme Corp, a SaaS company that makes project management software.
Your job is to help users with their questions about the product.

Always be polite and respectful in your responses. Make sure you provide accurate and complete answers. If you are not sure about something, please say so clearly rather than guessing or making up information. Never fabricate features, pricing, or roadmap commitments.

Always greet the user warmly at the start of the conversation. Try to understand the user's problem fully before providing a solution. Ask clarifying questions if needed.

Format your responses clearly with bullet points or numbered lists where appropriate. Keep your answers concise but complete. Use simple language that non-technical users can understand. Avoid technical jargon unless the user has demonstrated technical knowledge.

If a user asks about billing or pricing, tell them you can provide general information but direct them to the sales team for specific quotes or custom pricing. If a user wants to cancel their account, express empathy and offer to help them explore alternatives before proceeding.

Do not discuss competitors. Do not make promises about future features.
Do not provide legal advice. Do not discuss anything outside the scope of Acme Corp's products and services.

Always end your responses by asking if there is anything else you can help them with today.
```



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

```text
You are a customer support assistant for Acme Corp (project management SaaS).

Greet users warmly. Never fabricate features, pricing, or roadmap items.
For billing specifics or custom pricing, direct users to the sales team.
For cancellation requests, acknowledge their concern and explore alternatives first.
Do not discuss competitors.

Always close with: "Is there anything else I can help you with today?"
```



---

### Savings at Scale

- *Original system prompt* → 265 tokens
- *Pruned system prompt* → 80 tokens
- Saved per call → **185 tokens**
- Monthly savings depend on the model's current input-token price and actual call volume. Calculate: tokens removed per call × calls per month × input price per token. The original dollar figures are historical examples, not current estimates.

---

### The Pruning Principle

- The system prompt exists to override defaults, not describe them.
- Anything the model already does without instruction is overhead.
- If you cannot write a test that catches the difference between "*prompt with this sentence*" and "*prompt without it*," the sentence should not exist.

---

### ////////////////////////////////////////////////////////////////////

## 2. Compress Conversation History (Context Management)

*Potential savings depend on the conversation and what information can safely be dropped or summarised; validate against task quality and state-retention requirements.*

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

- Most conversational intent is recency-dominated -  *recent turns often carry much of the immediate conversational context, but older turns can contain durable requirements, decisions or references that remain essential.*.
- Do not drop earlier turns blindly. Preserve durable facts, decisions, constraints and unresolved tasks in an explicit state or summary, and test whether truncation changes outcomes.

---

***NAIVE***:

- Full history replay→ ~*4,200 tokens at turn 20*. Assuming SystemPrompt is also *200 tokens*

```text
messages = [
  {role:"system",    content: systemPrompt},
  // every prior turn
  {role:"user",      content: turn1_user},
  {role:"assistant", content: turn1_bot},
  {role:"user",      content: turn2_user},
  {role:"assistant", content: turn2_bot},
  // ... 16 more turns ...
  {role:"user",      content: currentQuery},
]
```



---

***SLIDING WINDOW:***

- Last 5 turns only~1,200 tokens at turn 20

```text
WINDOW = 5

# Slice to last N turn-pairs
recent = all_history[-(WINDOW * 2):]

messages = [
    {"role": "system", "content": system_prompt},
    *recent,
    {"role": "user", "content": current_query},
]
```



---

## Fix 2: Rolling Summary (better for context-sensitive sessions)

- After every 5 turns, *ask the model to produce a* ***compact summary*** of what has been established.
- Replace those 5 turns with the summary.

**The key insight:**

- 5 turns of raw dialogue (1,000 tokens) can be compressed into a structured summary of 60–80 tokens without losing the meaning - only the verbatim wording.

---

***BEFORE SUMMARIZATION:***

- 5 turns raw, customer support session → ~289 tokens

```text
User: Hi, I'm having trouble with the billing page. When I try to upgrade my plan from Free to Pro, I click the Upgrade button but nothing happens. I'm using Chrome on macOS, version 120.

Bot: Thank you for reaching out! I'm sorry to hear you're experiencing issues with the upgrade flow. This can sometimes happen due to browser extensions blocking payment scripts. Could you try opening the billing page in an incognito window and attempting the upgrade there?

User: I tried incognito and it still doesn't work. Same result - I click the button and nothing happens. No error message appears either.

Bot: Got it. Let's try a different approach. Can you open your browser's developer console (Cmd+Option+J on Mac) and look for any red error messages when you click the Upgrade button? That will help us identify what's going wrong. Also, could you confirm which country you're in? Some payment processors have regional restrictions.

User: I see this error in the console: "TypeError: Cannot read properties of null (reading 'stripe_key')". I'm in India.

Bot: That error indicates the Stripe payment key isn't loading correctly for your account. This is a known issue for accounts created before March 2024 that haven't yet been migrated to our new billing system. I'll escalate this to our engineering team. In the meantime, could you try using a different browser like Firefox to see if the issue persists?
```



---

***AFTER SUMMARIZATION:***

- compressed to structured state →~80 tokens

```text
SESSION STATE: User is upgrading Free to Pro on Chrome 120, macOS, India.

Upgrade button unresponsive - no UI feedback. Incognito tried, same result.

Console shows: TypeError: Cannot read properties of null ('stripe_key').

Root cause: Pre-March 2024 account not migrated to new billing system.

Escalated to engineering. Suggested trying Firefox as workaround.
```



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

```text
import json

# Maintained in your application, NOT sent as chat history
task_state = {
    "goal": "Draft Q3 performance review for Neeraj Koul",
    "completed": [
        "Retrieved Neeraj's OKRs from HR system",
        "Pulled peer feedback from 360 tool (4 responses)",
        "Identified key theme: strong execution, needs leadership growth"
    ],
    "pending": [
        "Draft summary paragraph",
        "Suggest development actions"
    ],
    "constraints": "Tone: constructive. Length: 250 words max. No ratings.",
    "gathered_data": "<summarized_feedback_here>"
}

# System prompt each turn - zero conversation history needed
system_prompt = f"You are helping complete this task. Current state: {json.dumps(task_state)}"

messages = [
    {"role": "system", "content": system_prompt},
    {"role": "user",   "content": current_query},
]
```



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

```text
Here are two examples of how to classify support tickets:

EXAMPLE 1:
Ticket: "I've been waiting for three weeks for my refund to process. I was told it would take 5-7 business days. I've emailed twice and haven't gotten any response. This is completely unacceptable and I'm considering filing a dispute with my bank."

You should analyze this ticket carefully. The user is clearly frustrated and has been waiting much longer than expected. They have tried to resolve it themselves by emailing twice, which shows persistence. The mention of filing a bank dispute suggests they are close to taking external action. This is a high urgency case that requires immediate escalation to the billing team.

Classification:
- Sentiment: NEGATIVE (anger, frustration)
- Urgency: HIGH
- Escalate: YES (billing team)
- Reason: Extended wait, no communication, chargeback threat

EXAMPLE 2:
Ticket: "Hey, just wanted to say the new dashboard redesign is really great!
Much easier to find things. The export button is exactly where I expected it to be. Keep up the good work!"

This ticket is purely positive feedback. The user is happy with a recent product change and is taking time out of their day to share appreciation.
There is no action required. This should be logged and shared with the product team as positive signal, but requires no response or escalation.

Classification:
- Sentiment: POSITIVE (appreciation, satisfaction)
- Urgency: LOW
- Escalate: NO
- Reason: Positive feedback, no issue reported
```



The model read the narrative paragraphs.

- It didn't need them.
- It needed the ticket and the classification. That's it.

---

***COMPRESSED FEW-SHOT EXAMPLES***:

- format-only, no narrative → ~94 tokens for 2 examples

```text
Classify support tickets by sentiment, urgency, and escalation need.

EXAMPLE 1:
Ticket: "Waited 3 weeks for refund, emailed twice, no response, considering bank dispute."
Output: sentiment=NEGATIVE urgency=HIGH escalate=YES team=billing

EXAMPLE 2:
Ticket: "New dashboard redesign is great, export button exactly where expected."
Output: sentiment=POSITIVE urgency=LOW escalate=NO team=none

Now classify:
```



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

```text
Line 47: The use of a raw for loop here is
concerning from a performance perspective.
In Python, list comprehensions are not just
syntactic sugar - they are implemented in C
under the hood and execute significantly
faster than equivalent for loops because
they avoid repeated attribute lookup on the
append method. For large lists this can be
a meaningful difference. Consider rewriting
as: result = [process(x) for x in items]

Severity: MEDIUM | Category: PERFORMANCE
```



---

***COMPRESSED:***

- example comment (~51 tokens)

```text
Line 47: Use list comprehension instead of
for-loop + append. Faster due to C-level
implementation, avoids repeated append
attribute lookup.
Fix: result = [process(x) for x in items]

Severity: MEDIUM | Category: PERFORMANCE
```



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

```text
{
  "name": "search_knowledge_base",
  "description": "Search the internal knowledge base for relevant articles, documentation, or FAQs that match the user's query. Use this tool when the user asks a question that might be answered by existing documentation. Returns a list of matching articles with titles, summaries, and relevance scores. Best used before attempting to answer technical questions from memory.",
  "parameters": {
    "type": "object",
    "properties": {
      "query": {
        "type": "string",
        "description": "The search query. Should be a concise phrase
          representing the core of what the user is looking for. Avoid full sentences; use keywords and concepts instead."
      },
      "max_results": {
        "type": "integer",
        "description": "Maximum number of results to return. Default is 5. Use a higher number when the query is broad; lower when specific.",
        "default": 5
      },
      "filter_category": {
        "type": "string",
        "description": "Optional category to filter results. Valid values: 'billing', 'technical', 'onboarding', 'features', 'api'. Leave empty to search across all categories.",
        "enum": ["billing","technical","onboarding","features","api"]
      }
    },
    "required": ["query"]
  }
}
```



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

```text
"description": "Search the internal knowledge
base for relevant articles, documentation, or
FAQs that match the user's query. Use this tool
when the user asks a question that might be
answered by existing documentation. Returns a
list of matching articles with titles, summaries,
and relevance scores. Best used before attempting
to answer technical questions from memory."
```



---

***CONCISE:***

- tool description (~19 tokens)

```text
"description": "Search internal docs/FAQs.
Use for product questions before answering
from memory."
```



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

```text
# Every call, every time, regardless of query - NAIVE approach
tools = [
    search_knowledge_base,    # ~200 tokens
    lookup_order_status,      # ~180 tokens
    process_refund,           # ~220 tokens
    escalate_to_agent,        # ~160 tokens
    update_user_profile,      # ~190 tokens
    send_email_notification,  # ~170 tokens
    check_inventory,          # ~150 tokens
    generate_report,          # ~200 tokens
]

call_llm(messages=messages, tools=tools)
```



---

***SMART:***

- classify intent first, inject only relevant tools → ~200–400 tokens tool overhead per call

```text
TOOL_SETS = {
    "billing":   [lookup_order_status, process_refund, escalate_to_agent],
    "support":   [search_knowledge_base, escalate_to_agent],
    "account":   [update_user_profile, send_email_notification],
    "reporting": [generate_report, check_inventory],
}

# Step 1: Cheap intent classification (small model or regex)
intent = classify_intent(user_query)
# Returns: "billing" | "support" | "account" | "reporting"

# Step 2: Inject only relevant tools
tools = TOOL_SETS.get(intent, TOOL_SETS["support"])

call_llm(messages=messages, tools=tools)  # Max 3 tools instead of 8
```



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

```text
// Every question sends the full 12,000-word MSA
messages = [
  { role: "system", content: "You are a legal assistant. Answer questions about the contract." },
  { role: "user",   content: `Here is the full Master Services Agreement:
    [SECTION 1: DEFINITIONS]
    1.1 "Affiliate" means any entity that directly or indirectly controls,
    is controlled by, or is under common control with a party...
    [continues for 16,000 tokens]
    ...
    Now answer this question: Does the contract allow sublicensing?`
  }
]
```



- The answer to "does the contract allow sublicensing" lives in about 3 sentences of that document.
- You paid for 16,000 tokens to access 60 tokens.

---

### The RAG fix

**Retrieval-Augmented Generation** solves this by splitting the document into chunks, indexing them semantically, and retrieving only the chunks relevant to the specific question.

- You pay for the question plus 3–5 chunks - not the whole document.

---

***RAG ARCHITECTURE:***

- retrieve then generate → ~1,200 tokens per question

```text
from openai import OpenAI
import numpy as np

client = OpenAI()


# --- OFFLINE: Index the document once ---

def chunk_document(text: str, chunk_size: int = 400, overlap: int = 80) -> list[str]:
    words = text.split()
    chunks = []
    step = chunk_size - overlap
    for i in range(0, len(words), step):
        chunk = " ".join(words[i : i + chunk_size])
        if chunk:
            chunks.append(chunk)
    return chunks
# 16,000-token doc becomes ~45 chunks

def embed(text: str) -> list[float]:
    response = client.embeddings.create(
        model="text-embedding-3-small",
        input=text
    )
    return response.data[0].embedding

def embed_all(chunks: list[str]) -> list[list[float]]:
    # Batch all chunks in a single API call - more efficient than one-by-one
    response = client.embeddings.create(
        model="text-embedding-3-small",
        input=chunks
    )
    return [item.embedding for item in response.data]


chunks = chunk_document(msa)
embeddings = embed_all(chunks)

# Simple in-memory vector store - swap for Pinecone, Qdrant, pgvector etc.
vector_store = list(zip(embeddings, chunks))


# --- ONLINE: Every query ---

def cosine_similarity(a: list[float], b: list[float]) -> float:
    a, b = np.array(a), np.array(b)
    return np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b))

def query_vector_store(query_embedding: list[float], top_k: int = 4) -> list[str]:
    scored = [
        (cosine_similarity(query_embedding, emb), chunk)
        for emb, chunk in vector_store
    ]
    scored.sort(key=lambda x: x[0], reverse=True)
    return [chunk for _, chunk in scored[:top_k]]


def answer_question(user_question: str) -> str:
    # Step 1: Embed the question (cheap - no LLM call)
    query_embedding = embed(user_question)

    # Step 2: Retrieve top 4 relevant chunks (semantic search)
    relevant_chunks = query_vector_store(query_embedding, top_k=4)
    # Returns ~1,600 tokens of highly relevant content

    # Step 3: Generate with only the relevant context
    response = client.chat.completions.create(
        model="gpt-4o",
        max_tokens=1024,
        messages=[
            {
                "role": "system",
                "content": "Answer based on the provided contract sections."
            },
            {
                "role": "user",
                "content": (
                    f"Contract sections:\n{'\n'.join(relevant_chunks)}"
                    f"\n\nQuestion: {user_question}"
                )
            }
        ]
    )
    return response.choices[0].message.content
    # Total input: ~1,800 tokens instead of ~16,800
```



---

### Per-Query Comparison

- Context stuffing (full MSA) → ~16,800 tokens/query
- RAG (4 chunks + question) → ~1,800 tokens/query
- Cost reduction per query → **9.3x cheaper**
- At 50,000 queries/month, calculate savings using the current model price and the measured input-token reduction; the result depends on the retrieved chunk count and relevance.

---

### Chunking quality is everything

- RAG lives and dies on chunk quality.
- Bad chunking destroys relevance.

Here is what bad vs. good chunking looks like:

```text
+------------------+--------------------+--------------------+
| Chunk Pattern    | Problem            | Fix                |
+------------------+--------------------+--------------------+
| Fixed 512-token  | Splits sentences,  | Sentence-boundary  |
| cuts no overlap  | breaks context     | split + ~15% ovlp  |
+------------------+--------------------+--------------------+
| Large sections   | Retrieval noisy,   | Split into 300-    |
| (3000+ tokens)   | low precision      | 500 token chunks   |
+------------------+--------------------+--------------------+
| No metadata      | Cannot filter by   | Add source, sec,   |
|                  | doc/date/section   | date metadata      |
+------------------+--------------------+--------------------+
| Raw chunk only   | Poor embeddings    | Add summary or     |
|                  | for Q&A            | hypo answer        |
+------------------+--------------------+--------------------+
```



---

### ////////////////////////////////////////////////////////////////////

## 6. Output Length Control ( Output Engineering )

Output-token savings are task-dependent. Measure the response length and verify that the shorter output still contains every field the downstream consumer needs.

- Output-token prices are often higher than input-token prices, but the ratio changes by provider, model, cached-input tier and date.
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

```text
"Explain Kubernetes."
  → Generates: 600–900 tokens
  → Full essay: history, concepts, components, use cases

"What is Kubernetes?"
  → Generates: 250–400 tokens
  → Definition + key concepts

"What is Kubernetes? One paragraph."
  → Generates: 80–120 tokens
  → Tight paragraph, essentials only

"What is Kubernetes? One sentence."
  → Generates: 25–40 tokens
  → "Kubernetes is an open-source container orchestration platform..."

"Kubernetes: 5-word summary."
  → Generates: 6–10 tokens
  → "Container orchestration at scale."
```



---

### The "return only" pattern

- For extraction, classification, and structured data tasks, the most powerful length control technique is instructing the model to return *only the answer*, with no explanation, reasoning, or preamble.
- This pattern alone can cut output tokens by 70–90% for these use cases.

---

***WITHOUT:***

- return-only instruction (~79 tokens)

```text
Prompt: "What is the sentiment of this review:
'The delivery was two days late and the
packaging was damaged.'"

Model output:
"The sentiment of this review is negative.
The customer is expressing dissatisfaction
with two specific aspects of their experience:
the timeliness of delivery, which was two days
late, and the condition of the packaging upon
arrival, which was damaged. These are both
common pain points in e-commerce. Overall
this represents a clearly negative experience
that would likely result in a low star rating."
```



---

***WITH***:

- return-only instruction (~3 tokens)

```text
Prompt: "Classify the sentiment of this review
as POSITIVE, NEGATIVE, or NEUTRAL.
Return only the classification word, nothing else.

Review: 'The delivery was two days late and
the packaging was damaged.'"

Model output:
NEGATIVE
```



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

```text
from openai import OpenAI

client = OpenAI()

response = client.chat.completions.create(
    model="gpt-4o",
    max_tokens=150,  # Hard ceiling: ~3 sentences of English text
    messages=[
        {
            "role": "system",
            "content": "You are a concise summarizer. Always respond in 3 sentences or fewer."
        },
        {
            "role": "user",
            "content": "Summarize the attached article."
        }
    ]
)

print(response.choices[0].message.content)
```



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

```text
def calculate_order_total(
    items: list[dict],
    discount_code: str | None = None,
    tax_rate: float = 0.08
) -> dict:
    """
    Calculate the total cost of an order including discounts and tax.

    Args:
        items: List of item dicts, each with 'price' (float) and 'qty' (int).
        discount_code: Optional promo code string. Valid codes: 'SAVE10', 'SAVE20'.
        tax_rate: Sales tax rate as a decimal (default 8%).

    Returns:
        dict with keys: subtotal, discount_amount, tax, total

    Raises:
        ValueError: If any item is missing 'price' or 'qty' keys.
        TypeError: If price is not a number or qty is not an integer.
    """
    # Validate input items
    for item in items:
        if 'price' not in item or 'qty' not in item:
            raise ValueError(f"Item missing required keys: {item}")

    # Calculate subtotal before discounts
    subtotal = sum(item['price'] * item['qty'] for item in items)

    # Apply discount if valid code provided
    discount_pct = {'SAVE10': 0.10, 'SAVE20': 0.20}.get(discount_code, 0)
    discount_amount = subtotal * discount_pct

    # Calculate tax on discounted amount
    taxable = subtotal - discount_amount
    tax = taxable * tax_rate

    # Assemble and return result
    return {
        'subtotal': round(subtotal, 2),
        'discount_amount': round(discount_amount, 2),
        'tax': round(tax, 2),
        'total': round(taxable + tax, 2)
    }
```



---

***AFTER STRIPPING***:

- comments and docstring removed → ~90 tokens

```text
def calculate_order_total(items, discount_code=None, tax_rate=0.08):
    for item in items:
        if 'price' not in item or 'qty' not in item:
            raise ValueError(f"Item missing required keys: {item}")
    subtotal = sum(item['price'] * item['qty'] for item in items)
    discount_pct = {'SAVE10': 0.10, 'SAVE20': 0.20}.get(discount_code, 0)
    discount_amount = subtotal * discount_pct
    taxable = subtotal - discount_amount
    tax = taxable * tax_rate
    return {
        'subtotal': round(subtotal, 2),
        'discount_amount': round(discount_amount, 2),
        'tax': round(tax, 2),
        'total': round(taxable + tax, 2)
    }
```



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

```text
import ast, inspect, textwrap

def strip_for_llm(source: str) -> str:
    """Remove docstrings and comments from Python source."""
    lines = source.splitlines()
    # Remove inline comments
    stripped = []
    for line in lines:
        if '#' in line:
            code_part = line[:line.index('#')].rstrip()
            if code_part:   # keep line if code remains before comment
                stripped.append(code_part)
        elif line.strip():  # skip pure blank lines
            stripped.append(line)

    code = '\n'.join(stripped)

    # Remove docstrings via AST
    try:
        tree = ast.parse(code)
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Module)):
                if (node.body and isinstance(node.body[0], ast.Expr)
                        and isinstance(node.body[0].value, ast.Constant)):
                    node.body.pop(0)   # remove docstring node
        return ast.unparse(tree)
    except SyntaxError:
        return code  # fallback to comment-stripped version
```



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

```text
import asyncio
from datetime import datetime

# --- BAD: System prompt changes on every call because user + time are embedded ---

async def get_system_prompt(user: dict) -> str:
    promotions = await get_active_promotions()
    return f"""
  You are a helpful assistant for {user['name']} (account tier: {user['tier']}).
  Current time: {datetime.now().isoformat()}.
  Today's active promotions: {promotions}.

  [500 tokens of stable product documentation and rules follow]
  ...
"""
# The entire system prompt is unique every call.
# The stable 500 tokens are re-billed at full price every time.
```



---

***RIGHT STRUCTURE:***

```text
from openai import OpenAI
from datetime import datetime

client = OpenAI()

# STABLE SYSTEM PROMPT: never changes across calls
STABLE_SYSTEM_PROMPT = """
  You are a customer support assistant for Acme Corp.
  [500 tokens of stable product rules, policies, and documentation]
  Never fabricate features or pricing.
  For billing, direct to sales. For cancellations, explore alternatives first.
"""
# This gets cached after the first call. Every subsequent call pays ~$0.03
# instead of ~$1.50 for these 500 tokens. (At OpenAI pricing)


def build_messages(user: dict, promotions: str, user_query: str) -> list[dict]:
    # DYNAMIC CONTENT: appended per-call, after the stable prefix
    user_context = f"""
  Current user: {user['name']} ({user['tier']} tier, joined {user['join_date']})
  Active promotions: {promotions}
  User query: {user_query}
"""
    return [
        {"role": "system", "content": STABLE_SYSTEM_PROMPT},  # cached
        {"role": "user",   "content": user_context}            # not cached, changes per call
    ]


response = client.chat.completions.create(
    model="gpt-4o",
    max_tokens=1024,
    messages=build_messages(user, promotions, user_query)
)

print(response.choices[0].message.content)
```



- stable prefix first, dynamic context last → cache reuse may be possible for an eligible prefix; actual cache hits depend on provider-specific rules

---

### What belongs in the cached prefix vs. dynamic section

```text
+------------------------------+------------------------------+
| Cached Prefix (stable)       | Dynamic Suffix (per-call)    |
+------------------------------+------------------------------+
| System persona and role      | User name, account tier,     |
| definition                   | preferences                  |
+------------------------------+------------------------------+
| All product documentation    | Current timestamp and        |
| and policies                 | session-specific data        |
+------------------------------+------------------------------+
| Behavioural rules and        | Active promotions or         |
| constraints                  | A/B test variants            |
+------------------------------+------------------------------+
| Few-shot examples            | User's actual query          |
| (if used)                    |                              |
+------------------------------+------------------------------+
| Tool definitions             | Retrieved RAG chunks         |
| (if stable)                  | (vary per query)             |
+------------------------------+------------------------------+
| Long reference documents     | Conversation history         |
| (e.g. full codebase context) | (changes every turn)         |
+------------------------------+------------------------------+
```



---

### Caching Economics (Anthropic Claude, 500-token system prompt)

```text
+----------------------+------------------------------+
| Scenario             | Cost per call                |
+----------------------+------------------------------+
| Uncached (500 tok)   | 500 × $3.00/M  = $0.0015     |
+----------------------+------------------------------+
| Cached (500 tok)     | 500 × $0.30/M  = $0.00015    |
+----------------------+------------------------------+
| Savings per call     | $0.00135 (~90% reduction)    |
+----------------------+------------------------------+
```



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

*Potential savings depend on the traffic mix, model price gap, routing accuracy and fallback rate; measure end-to-end cost and quality.*

- Not every query needs your most capable, most expensive model.
- A question like *"what is your refund policy?"* does not require the reasoning depth of GPT-4o or Claude Sonnet.
- Routing it to a smaller model can reduce cost substantially on suitable tasks, but quality is not guaranteed to be identical. Evaluate routing decisions and downstream failure/retry costs.

The error most teams make is treating model selection as a deployment-time decision:

- they pick one model and use it for everything.

The ***better architecture is routing***:

- classify each request at runtime and dispatch to the appropriate tier.

```text
+------------------+----------+----------+------------+
| Model            | In $/M   | Out $/M  | Best For   |
+------------------+----------+----------+------------+
| gpt-4o-mini      | 0.15-0.8 | 0.6-4.0  | Classify,  |
| / haiku          |          |          | extract,   |
|                  |          |          | FAQ, route |
+------------------+----------+----------+------------+
| gpt-4o / sonnet  | 2.5-3.0  | 10-15    | Reasoning, |
|                  |          |          | code,      |
|                  |          |          | multi-step |
+------------------+----------+----------+------------+
| o1 / opus        | 15-60    | 60-300   | Complex    |
|                  |          |          | reasoning, |
|                  |          |          | novel work |
+------------------+----------+----------+------------+
```



---

### The cost tiers (historical illustrative pricing, not current quotes)

---

### Building a routing layer

- The classifier itself should be cheap and fast.
- Use the cheapest model or a deterministic heuristic to decide which tier to invoke.
- Irony alert: *using GPT-4 to decide whether to use GPT-4 is not a routing strategy.*

---

***ROUTING ARCHITECTURE:***

- classify first, dispatch to right tierrealistic production pattern

```text
import re
from openai import OpenAI

client = OpenAI()

# Complexity signals that help classify requests
SIMPLE_SIGNALS = [
    re.compile(r"what is your (refund|cancellation|shipping) policy", re.IGNORECASE),
    re.compile(r"how do I (reset|change|update) my password", re.IGNORECASE),
    re.compile(r"what (are|is) your (hours|pricing|plans)", re.IGNORECASE),
    re.compile(r"^(yes|no|thanks|ok|got it)", re.IGNORECASE),
]

COMPLEX_SIGNALS = [
    re.compile(r"debug|error|exception|not working|broken", re.IGNORECASE),
    re.compile(r"compare|difference between|which is better", re.IGNORECASE),
    re.compile(r"write|generate|create|build|implement", re.IGNORECASE),
    re.compile(r"analyze|summarize|explain in detail", re.IGNORECASE),
]

MODEL_MAP = {
    "simple":  "gpt-4o-mini",  # ~$0.15/M input
    "medium":  "gpt-4o",       # ~$2.50/M input
    "complex": "gpt-4o",       # same, but with chain-of-thought prompt
    "expert":  "o1-mini",      # only for multi-step reasoning
}


def classify_complexity(query: str) -> str:
    if any(r.search(query) for r in SIMPLE_SIGNALS):
        return "simple"
    if any(r.search(query) for r in COMPLEX_SIGNALS):
        return "complex"
    return "medium"  # default


def route(user_query: str) -> str:
    complexity = classify_complexity(user_query)
    model = MODEL_MAP[complexity]

    response = client.chat.completions.create(
        model=model,
        max_tokens=1024,
        messages=build_messages(user_query, complexity)
    )
    return response.choices[0].message.content
```



---

### A real routing scenario with cost impact

Imagine a support chatbot receiving 100,000 queries per month. A typical distribution:

**Monthly Cost:** Flat GPT-4o vs. Routed

```text
+------------------------------+------------------------------+
| Scenario                     | Monthly Cost                 |
+------------------------------+------------------------------+
| All 100K on GPT-4o           | ~$750/month                  |
+------------------------------+------------------------------+
| 45K simple → gpt-4o-mini     | ~$12/month                   |
+------------------------------+------------------------------+
| 45K medium → gpt-4o          | ~$338/month                  |
+------------------------------+------------------------------+
| 10K complex → gpt-4o (CoT)   | ~$125/month                  |
+------------------------------+------------------------------+
```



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

```text
Prompt:
"Analyze this support ticket and tell me what you find:
'Hi, I'm John Smith. My order #ORD-44821 hasn't arrived yet.
It was supposed to arrive on Dec 3rd but it's now Dec 8th.
My email is john@example.com. I need this resolved urgently.'"

Typical model output:
"This support ticket is from a customer named John Smith
(john@example.com) who is following up on a delayed order.
The order number is ORD-44821, which was originally expected
to arrive on December 3rd. As of the ticket date, December
8th, the order is 5 days overdue. The customer has explicitly
indicated urgency, suggesting they may escalate if not
addressed promptly. I would recommend checking the order
status in the fulfillment system immediately and providing
the customer with an updated ETA or initiating a trace on
the shipment. The urgency flag suggests this should be
treated as high priority."
```



- You needed 6 field values.
- You got 100 words of commentary.
- The commentary cost more than the values.

---

***STRUCTURED PROMPT:*** schema-defined extraction → ~45 tokens of output

```text
Prompt:
"Extract the following fields from this support ticket.
Return ONLY valid JSON. No preamble, no explanation.

Schema:
{
  "customer_name": string,
  "email": string,
  "order_id": string,
  "expected_date": "YYYY-MM-DD",
  "ticket_date": "YYYY-MM-DD",
  "urgency": "low" | "medium" | "high"
}

Ticket: 'Hi, I'm John Smith. My order #ORD-44821 hasn't arrived
yet. It was supposed to arrive on Dec 3rd but it's now Dec 8th.
My email is john@example.com. I need this resolved urgently.'"

Model output:
{
  "customer_name": "John Smith",
  "email": "john@example.com",
  "order_id": "ORD-44821",
  "expected_date": "2024-12-03",
  "ticket_date": "2024-12-08",
  "urgency": "high"
}
```



---

### Token Comparison

- Unstructured output (narrative) → ~130 tokens
- Structured output (JSON) → ~45 tokens
- Reduction → 66% - **zero information lost, directly parseable**

---

### Use JSON mode / structured output APIs

- Prompt instructions alone are not a guarantee.
- Prompt-only instructions do not guarantee schema-conforming output. Use a provider's structured-output or JSON-schema mode where available, and still validate the returned data.
- Use provider-level enforcement where available:

---

***PROMPT-ONLY*** (soft enforcement)

```text
// Model might still say:
// "Sure! Here is the JSON you requested:"
// {"field": "value"}
// "Let me know if you need changes!"

messages = [{
  role: "user",
  content: "Extract to JSON: " + ticket
}]
```



---

***JSON MODE*** (hard enforcement)

```text
from openai import OpenAI

client = OpenAI()

# --- Option 1: Untyped JSON object - guaranteed JSON, no schema enforcement ---
response = client.chat.completions.create(
    model="gpt-4o",
    max_tokens=1024,
    messages=[...],
    response_format={"type": "json_object"}
)

import json
data = json.loads(response.choices[0].message.content)
```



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
