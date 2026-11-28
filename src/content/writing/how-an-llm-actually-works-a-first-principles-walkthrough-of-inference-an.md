---
title: How an LLM Actually Works - A first-principles walkthrough of inference and
  a peek into training.
description: How an LLM Actually Works - A first-principles walkthrough of inference
  and a peek into…
pubDate: '2026-03-20'
category: AI Infrastructure
readingTime: 32 min read
featured: false
status: published
tags:
- ai-infrastructure
cover: /images/writing/how-an-llm-actually-works-a-first-principles-walkthrough-of-inference-an.svg
sourceUrl: https://www.linkedin.com/pulse/how-llm-actually-works-first-principles-walkthrough-neeraj-koul-icj7c
sourceImages:
- https://media.licdn.com/mediaD5612AQEaZgP4gjYB0w
---

![](https://media.licdn.com/mediaD5612AQEaZgP4gjYB0w)

# [How an LLM Actually Works - A first-principles walkthrough of inference and a peek into training.](https://www.linkedin.com/pulse/how-llm-actually-works-first-principles-walkthrough-neeraj-koul-icj7c)

I am a backend engineer. Not an ML researcher. Not someone who has trained a model or written a CUDA kernel.

But inference does not feel like ML to me. It feels like systems.

- Latency.
- Throughput.
- Memory pressure.
- Cost curves.

Familiar territory.

- That overlap pulled me in.

I wanted to understand what actually happens when a prompt hits a model.

- Where does the time go?
- Why does a longer prompt cost more?
- Why do larger models cost disproportionately more?

These don’t feel like ML questions. *They feel like systems questions.*

So I went layer by layer.

- And yes, I asked LLMs. *A lot.*
- I probably grilled it.
- Repeated the same questions in different ways.
- Pushed until something clicked. It wasn't total mastery, but it was the point where "it just works" turned into "I understand why it works".
- At some point, I am fairly sure I irritated it.
- But it helped. Not just with answers, but even in helping me frame this essay.

---

This write-up was initially just a personal note for myself.

- A way to structure what I understood.

But then I thought - if this helps even a few people build a clearer mental model, it’s worth sharing.

---

At its core, inference is simple.

- It is just predicting the next most probable token. And then repeating that.

Until:

- a logical end is reached
- a stop token appears
- or the token limit is exhausted

Everything else exists to make this loop fast and scalable.

I have gone deep into inferencing here.

- Not just what happens, but why.

- You might have to read parts more than once.

---

*There is also a detailed section on* ***token accounting****.* (If nothing, please go through this section. It is detailed.)

- Because cost is not abstract here.
- It is literally tokens.

Once you see that clearly, a few things click:

- why prompts inflate cost
- why responses amplify it further
- where optimizations actually matter

There are some useful patterns and practical tricks hidden in there.

---

Training, at a high level, is simpler than it sounds.

- The model is shown text where the next token is already known.
- It guesses.
- Measures how wrong it was.
- And adjusts.

Repeat this across massive data until it gets better across distributions.

*Expensive, yes. But paid once and amortized.*

---

Inference is where the ***meter runs***.

- Every request.
- Every response.
- Every token.

*Training explains why the model works*.

*Inference explains what it costs to keep it working.*

---

If you already understand transformer internals, you can skip ahead to the annotated code section.

- It’s clean Python, with intermediate values made explicit. No shortcuts. Not production, so to say.
- *To be honest,* ***looking at the code first*** *helped me visualise and reason about what's happening. It eased my follow-up with the LLM Agents. Can look at the code first and then read through the content.*

---

## Table Of Contents

**The Model We Are Reasoning About**

**Part 1 - The Foundations**

1. Tokens - Why Not Words?
2. The Vocabulary
3. Token Vectors - Giving the Model Something to Think With
4. Matrix Multiplication and Dot Product

**Part 2 - The Transformer Layer**

- What is a Transformer Layer - and Why Does it Exist?
- 5.1 W\_Q, W\_K, W\_V - The Three Projections
- 5.2 Attention Heads - Parallel Perspectives
- 5.3 Softmax - Turning Raw Scores Into Weights
- 5.4 W\_O - Mixing the Head Outputs
- 5.5 The Feed-Forward Network - Where Facts Live
- 5.6 ReLU - The Switch That Makes Depth Meaningful

**Part 3 - The KV Cache**

- 6. KV Cache - The Key Inference Optimisation

**Part 4 - From the Last Token to the Next Word**

- 7. W\_vocab\_pred - Projecting to the Full Vocabulary
- 8. Softmax Again - From Scores to Probabilities
- 9. Temperature - The Creativity Dial
- 10. Top-P - Cutting the Long Tail
- 11. Weighted Random Draw - Sampling the Next Token

**Part 5 - Parameter Count Arithmetic**

**Part 6 - The Annotated Code**

**Part 7 - The Token Cost Mathematics**

- What Gets Charged
- A Single API Call
- Multi-Turn Conversation - Where Tokens Compound
- The Compounding Arithmetic - A Full Conversation
- System Prompts - The Hidden Token Tax
- What the KV Cache Actually Means for Cost
- Context Window Limits - Why They Matter Economically
- Token Count Rules of Thumb
- The Full Picture - One Conversation, All Costs Visible

**Part 8 - Where GPUs Are Essential, Where CPUs Are Fine**

- The GPU-Bound Operations
- The CPU-Bound Operations

**Part 9 - Training**

- Starting From Nothing - Weight Initialisation
- Next-Token Prediction as the Training Signal
- Teacher Forcing - Why Training Does Not Need a KV Cache
- The Loss - Measuring How Wrong the Model Is
- Backpropagation - Adjusting Weights Based on the Error
- Why Training Is So Much More Expensive Than Inference

**Closing**

---

## The Model We Are Reasoning About

---

## Part 1 - The Foundations

### 1. Tokens - Why Not Words?

The most natural question: *why does the model not just work with words*?

- English has roughly 170,000 words in the dictionary.
- Just make one slot per word.

**The problem is vocabulary explosion.**

The moment you go beyond standard English, a word-level vocabulary falls apart. Consider:

A word-level vocabulary for multilingual use:

- easily 1-2 million entries.

Memory for embedding table alone:

- 2,000,000 x 4096 x 4 bytes = 32 GB.

*And new words keep appearing. The vocabulary never closes.*

### The solution: subword tokens.

Instead of one slot per word:

- You learn a fixed vocabulary of common character sequences - subword pieces.
- Common words get their own slot.
- Rare words are broken into recognisable pieces.
- Nothing is ever truly "*unknown*" because any text can be broken into individual characters at worst.

- ***50,000 tokens handles most of the world's text reasonably.***
- 170,000 words would handle only a slice of English.

The ***tokenizer*** - a separate component trained before the main model - learns this vocabulary using an algorithm called ***Byte-Pair Encoding (BPE)***.

- It starts with individual characters and repeatedly merges the most frequent adjacent pairs until it has the target vocabulary size.
- Once trained, the vocabulary is fixed.

---

### 2. The Vocabulary

The vocabulary is the complete lookup table: every token has a unique integer ID.

***Model never sees letters. It sees only integers.***

---

### 3. Token Vectors - Giving the Model Something to Think With

An integer like 1025 has no mathematical richness.

- You cannot do anything useful with the number 1025 that tells you "The" is a determiner, that it precedes nouns, that it signals a specific rather than a general thing.

So the model maps every token ID to a vector - a list of 4096 floating-point numbers called an **embedding**.

The embedding table is a matrix of shape (50000, 4096).

Looking up a token is selecting one row:

These embeddings are not hand-crafted.

- They start as small random numbers and shift during training until similar tokens cluster together.
- The 4096 dimensions give the model enough room to encode all the axes of meaning it needs simultaneously.

---

### 4. Matrix Multiplication and Dot Product

*Almost every operation in this model reduces to one of these two*.

- There is nothing else.
- Understanding them eliminates the mystery.

### Dot Product - measuring similarity

In attention, the dot product answers:

- how relevant is this past token to what the current token is looking for?
- High score = high relevance = pay attention here.

### Matrix Multiplication - transforming a vector into a new space

The *weight matrix is a learned transformation* - it projects the input vector into a new space where certain aspects are highlighted.

- When we compute W\_Q later, we are asking: "given this token, what should it be searching for?"
- The matrix is what learned that question over billions of training examples.

---

## Part 2 - The Transformer Layer

Before diving into the components, it helps to understand why the transformer architecture exists at all.

### What is a Transformer Layer - and Why Does it Exist?

The core problem in language is that words do not mean things in isolation.

- "Bank" means something different in "river bank" and "investment bank".
- "It" in the sentence *"The animal didn't cross the street, it was too tired"*: refers to "animal" - but nothing in the word "it" tells you that.
- Meaning is relational. Words mean things because of what surrounds them.

*Earlier architectures (RNNs, LSTMs)* tried to handle this by processing tokens one at a time, left to right, maintaining a hidden state that compressed everything seen so far.

**The problem:** that compressed state is a bottleneck. By the time you reach token 100, token 1 has been squeezed through 99 compression steps and is nearly gone from memory.

**The transformer's insight** - introduced in the *2017 paper "****Attention Is All You Need****"* by Vaswani et al. - was to abandon sequential processing entirely.

- Instead of reading left to right and compressing, let every token look at every other token directly, simultaneously, via an attention mechanism.

---

***"Attention Is All You Need" - Vaswani et al., 2017***

- The paper proposed that sequence-to-sequence tasks (like translation) could be solved entirely through attention mechanisms, without any recurrence or convolution.
- Every component we discuss below - W\_Q, W\_K, W\_V, multi-head attention, the feed-forward sublayer, residual connections - comes directly from this paper.
- The title is literal: attention is the only cross-token communication mechanism.
- The feed-forward network works on each token independently.
- All context sharing happens through attention and only through attention.

---

A transformer layer is a single pass through two sublayers:

1. **Attention sublayer** - each token looks at all others, gathers context
2. **Feed-forward sublayer** - each token thinks alone with that gathered context

Both sublayers have residual connections (input is added back to output)

Both sublayers are followed by layer normalisation

After one layer: ***each token vector has been lightly updated with context.***

After 80 layers: ***each token vector is deeply enriched with global context.***

**Why 80 layers?**

- Each layer can only integrate a certain amount of information.
- Simple relationships (subject-verb agreement) might be resolved in layer 3.
- Complex ones (long-range coreference, multi-hop reasoning) might need layer 60.
- Depth allows the model to build up increasingly abstract representations, layer by layer.

---

### 5.1 - W\_Q, W\_K, W\_V - The Three Projections

At the start of each layer, every token vector is projected three ways using three learned matrices.

All three matrices: ***shape (4096, 4096)***

- ***Q*** = token\_vec x W\_Q → "What am I looking for?" query\_vec (4096,)
- ***K*** = token\_vec x W\_K → "What do I contain?" key\_vec (4096,)
- ***V*** = token\_vec x W\_V → "What will I contribute?" value\_vec (4096,)

**The library analogy.**

You are in a library.

- You have a query: "I need books about 19th century railways."
- Each book has a label on its spine (the key) describing what it contains.
- When your query matches a key, you open the book and read the value - the actual content.
- The matching step is the dot product.
- The reading step is the weighted sum over value vectors.

For our sentence ***"The animal didn't cross the street, it was too tired"***:

Processing token "it":

- Q("it") encodes: "I am a pronoun, I need to find my antecedent noun"
- K("animal") encodes: "I am an animate noun in subject position"
- K("street") encodes: "I am an inanimate noun, a location"
- <--------------------->
- dot(Q\_it, K\_animal) = high ← pronoun + animate noun = strong match
- dot(Q\_it, K\_street) = lower ← pronoun + inanimate noun = weaker match

The model resolves "it" → "animal" without being explicitly told.

- The Q/K matching learned this from millions of similar examples in training.

***Every attention computation in the code below is this equation.***

---

### 5.2 - Attention Heads - Parallel Perspectives

*Here is the part that deserves a slow read, because it is one of the most elegant ideas in the architecture.*

Consider everything the model needs to track simultaneously in one sentence:

- who did what to whom,
- what words are near each other,
- what tense is being used,
- what topic is being discussed,
- which pronouns refer to which nouns.

*These are fundamentally different types of relationships.*

- They live in different "directions" in the 4096-dimensional space.

If you run attention once over the full 4096 dimensions:

- you get one blended perspective that has to somehow capture all of these at once.
- It is asking too much of a single pass.

---

**Enter "Multi-head attention":**

*Split the 4096 dimensions into 32 groups of 128.*

- Run attention independently in each group.
- Each group can specialise in a different type of relationship.

- Each head independently scores all tokens against each other within its 128-dim slice.
- The 32 outputs (each 128-dim) are concatenated back into a 4096-dim vector.

*You now have a single vector that contains the conclusions from 32 different types of analysis running in parallel.*

**Why not just use 32 separate smaller models?**

- Because all heads share the same input token vector and their outputs are combined before being passed to the next layer.
- The heads are not independent models - *they are parallel views of the same representation*, and their outputs are fused so later layers can use all perspectives simultaneously.

---

### 5.3 - Softmax - Turning Raw Scores Into Weights

After dot products, we have raw scores: *arbitrary floating-point numbers with no bounds.*

- We need to turn them into weights that sum to 1, so we can take a weighted average of V vectors.
- Softmax does this.

---

**Why exponentiate?**

Two reasons.

- **First**: exponentiation makes all values positive, which is required for a weighted average.
- **Second**: it amplifies differences.
- The gap between 4.1 and 0.3 in raw scores becomes 60.34 vs 1.35 after exponentiation - *a 45x ratio instead of a 14x ratio.*
- The winner wins more decisively.
- This means the model can make sharp, confident attention decisions when the signal is clear.

---

**What happens without softmax?**

- You would have negative weights in your weighted average of V vectors.
- A negative weight on a V vector would subtract it rather than blend it in.
- The result would be mathematically incoherent.

*Softmax is the normalisation that makes the attention mechanism a proper probability distribution.*

---

### 5.4 - W\_O - Mixing the Head Outputs

After 32 heads each produce a 128-dim output,

- we concatenate them into one 4096-dim vector.
- This concatenation is just stacking - head 0's 128 numbers followed by head 1's 128 numbers, and so on.

*But there is a problem with raw concatenation.*

- Each head worked in isolation.
- Head 1 discovered that "it" refers to "animal".
- Head 5 discovered that "animal" is the syntactic subject.
- Head 12 noticed the negation in "didn't".
- These insights currently sit in separate 128-dim blocks of the 4096-dim vector.
- They do not know about each other.

**W\_O is a learned mixing layer.**

- *Every output dimension can draw from any combination of all 32 heads.*
- It learns which heads are most relevant to combine for each type of update.

---

**The intuition:**

- W\_O is the synthesis step.
- Attention gathered 32 independent analyses.

W\_O is the model asking:

- "given all 32 things I just learned about this token, what is the single best update to make to its representation?"
- It is a learned fusion, not a hard-coded one.

---

### 5.5 - The Feed-Forward Network - Where Facts Live

After attention gathers context from other tokens, the feed-forward network processes each token independently. No cross-token communication here.

---

**Why expand to 16384?**

- The 16384 dimensions give the model 16384 separate "feature detectors" to fire against the incoming token.
- Think of W1 as 16384 questions being asked simultaneously:

---

**Why compress back to 4096?**

- Because the output must flow into the next layer, and every layer expects a 4096-dim token vector.
- The compression is where the model distils all the active feature signals into a compact update.
- The 4096-dim output of the feed-forward is added back to the 4096-dim attention output (via a residual connection), giving the updated token representation that flows into the next layer.

---

### Attention vs. feed-forward - the division of labour.

- **Attention** is the communication step: *tokens compare notes and share context.*
- **Feed-forward** is the computation step: *each token processes what it learned and updates its own representation.*
- ***You need both.***
- Attention alone would give you tokens that know about their context but cannot do anything complex with it.
- Feed-forward alone would give you tokens that compute deeply but are completely blind to each other.

---

### 5.6 - ReLU (Rectified Linear Unit)- The Switch That Makes Depth Meaningful

ReLU is a simple function:

- If the input is positive, keep it.
- If negative, replace with zero.

---

**Why does this matter? Consider what happens without it.**

- W1 and W2 are both matrices.
- Matrix multiplication is a **linear** operation.
- A linear operation applied twice is equivalent to a single linear operation.

- 80 linear layers without ReLU = mathematically identical to 1 linear layer.
- The entire depth of the network buys you nothing.

***ReLU makes composition genuinely richer than any single transformation.***

There is a second effect.

- In the 16384-dimensional expanded space, each dimension represents a potential feature.
- ReLU zeros out the features that are not active for this token in this context.
- The non-zero values are the features that fired.
- W2 then reads only from the features that actually activated - which is a form of conditional computation.
- The model effectively runs different sub-computations for different tokens depending on what features are present.

*This is why the feed-forward network is believed to store factual knowledge.*

- The pattern "token vector encodes the capital of France" activates specific neurons in W1.
- ReLU keeps them.
- W2 reads from them and adds "Paris" information to the token's representation.
- Different facts activate different neuron patterns.

---

## Part 3 - The KV Cache

### 6. KV Cache - The Key Inference Optimisation

- Every time we process a token through a layer, we compute Q, K, and V.
- Q is used once - it is this token scoring against all cached K vectors.
- K and V, however, are properties of the token itself - they do not change once the token is in the sequence.

**The insight:**

- When generating token 50, the K and V vectors for tokens 1 through 49 will never change.
- Compute them once.
- Store them.
- Reuse.

- **Without cache**: rerun all 6 prior tokens through 80 layers each step.
- **With cache**: run only 1 new token through 80 layers each step.

**The memory cost.**

- The cache is not free.
- One token's K and V across all 80 layers: 2 x 80 x 4096 x 4 bytes = ~2.6 MB.
- For a 4096-token context: ~10 GB just for the KV cache.
- Long contexts are expensive in memory, not just compute.

*This is why model providers charge more for larger context windows - it is not just the computation that scales, it is the memory required on the GPU.*

---

## Part 4 - From the Last Token to the Next Word

### 7. W\_vocab\_pred - Projecting to the Full Vocabulary

- After 80 layers, the last token's vector is deeply context-enriched.
- We now project it onto every possible next token using W\_vocab\_pred.

***W\_vocab\_pred*** *(4096, 50000)*  is like:

[ [token\_1\_weight\_1, token\_2\_weight\_1, ......, token\_50000\_weight\_1], [token\_1\_weight\_2, token\_2\_weight\_2, ......, token\_50000\_weight\_2], ... [token\_1\_weight\_4096, token\_2\_weight\_4096, ......, token\_50000\_weight\_4096] ]

---

### 8. Softmax Again - From Scores to Probabilities

---

### 9. Temperature - The Creativity Dial

Temperature is a single number that reshapes how confident the model appears to be before sampling.

- low (0.2) → winner dominates → safe predictable output
- high (1.5) → flat distribution → creative varied output

You divide all logits by the temperature value before applying softmax.

---

**What temperature does not change:**

- the ranking. "was" is always the top logit.
- Temperature changes how much of the probability mass goes to the top choice versus the alternatives.
- **Low temperature** concentrates mass on the winner.
- **High temperature** spreads it to the runner-ups.

---

**Practical guidance:**

- code completion and factual answers → temperature 0.2-0.5.
- General conversation → 0.7-0.9.
- Creative writing, brainstorming → 1.0-1.3.
- Above 1.5, coherence degrades noticeably.

---

### 10. Top-P - Cutting the Long Tail

- Even at sensible temperatures, most of the 50000 tokens have near-zero probability.
- Sampling from the full distribution gives a tiny but real chance of generating something incoherent.
- Top-P cuts this off cleanly.

**Why top-P and not top-K (always keep the top K tokens)?**

- top-K is rigid ( top K -> means keep first K).
- top-P adapts ( keep the items till probability P is reached, could be 1 or N that add up )
- <------->
- Model very confident (one token at 0.98) → top-P keeps 1 candidate.
- Model uncertain (50 tokens each at 0.02) → top-P keeps all 50.
- The nucleus matches the actual shape of the model's uncertainty.

---

### 11. Weighted Random Draw - Sampling the Next Token

Imagine the number line [0.0, 1.0] divided into segments by probability.

Throw a dart at random.

The segment it lands in is the chosen token.

- dart = 0.12 → lands in "was" segment (0.00 to 0.41) → pick "was"
- dart = 0.55 → lands in "is" segment (0.41 to 0.65) → pick "is"
- dart = 0.72 → lands in "has" segment (0.65 to 0.81) → pick "has"
- *Same input, different dart = different output.*

***This is why the model is non-deterministic at temperature > 0.***

---

## Part 5 - Parameter Count Arithmetic

*What do we mean by 16bn/ 80bn parameter model.*

This is the arithmetic. Ties down to the enities we discussed above.

- A "parameter" = one float in one matrix.
- All the model's knowledge - grammar, facts, reasoning - is encoded in the numerical values of these 16.5 billion floats.
- At float16 (2 bytes each): ~33 GB to load into GPU memory.

---

## Part 6 - The Annotated Code

The code below is a clean, readable implementation of inference.

- It is structured as two phases (**prefill** and **decode**) around one shared function (**enrich\_token\_through\_all\_layers**).
- Every variable is named for what it holds.
- Every section notes what flows in, what flows out, and why.
- This is not production code.
- It uses Python loops where real implementations use GPU matrix operations.
- *The structure and logic are faithful; the performance is not.*

***SUGGESTION -->*** *For the best visual experience, please paste this code into a Python-supported IDE or text editor.*

---

## Part 7 - The Token Cost Mathematics

- This is where the architecture meets the bill.
- *Every API call, every chat turn, every autocomplete - it all reduces to a token count.*
- Understanding how tokens accumulate across a conversation is understanding where the money goes.

---

### What Gets Charged

Model providers charge for two things, separately:

- Input tokens: every token the model reads before generating
- Output tokens: every token the model generates

***Output tokens cost more****. Why?*

- Input tokens → prefill phase → processed in parallel, fast.
- Output tokens → decode phase → generated one at a time, sequential.
- Generating is more GPU-time-per-token than reading.

Typical pricing (approximate, mid-2024 generation models):

- Input: $1-5 per million tokens
- Output: $3-15 per million tokens
- *Output is roughly 3-4x more expensive per token than input.*

---

### A Single API Call

Start simple. You send one prompt, get one response, done.

- Your prompt: *"Summarise the causes of World War 1 in 3 sentences."*
- Tokenised: ["Summarise", "the", "causes", "of", "World", "War","1", "in", "3", "sentences", "."] = **11 tokens**
- Model response: *"World War 1 was triggered by the assassination of Archduke Franz Ferdinand in 1914, igniting a web of alliance obligations across Europe. Underlying tensions including imperial rivalries, militarism, and nationalist movements had been building for decades. The spark became a continental war within weeks."* ***= ~65 tokens***

**Billed:**

- Input: 11 tokens
- Output: 65 tokens
- Total: *76 tokens for this call*

**Prefill:**

- model runs 11 tokens through 80 layers, builds KV cache.

**Decode:**

- model generates 65 tokens one at a time, each attending to the full growing KV cache.

---

### Multi-Turn Conversation - Where Tokens Compound

This is the part that surprises people.

- A conversation is not a sequence of independent calls.
- Each new turn includes everything that came before it - *the entire conversation history is re-sent as input on every turn.*

**Why?**

- Because the model has no memory between API calls.
- It is stateless.
- To maintain conversation context, the client (your app, your chat interface) must re-send the full history each time.
- The model sees the whole conversation fresh on every turn.

**The pattern:**

- input tokens grow quadratically with conversation length.
- Each new turn re-pays for every token in the history.
- Output tokens grow only linearly (each reply is new).
- In a long conversation, input tokens dominate the bill even though output tokens are priced higher per unit.

---

### The Compounding Arithmetic - A Full Conversation

---

### System Prompts - The Hidden Token Tax

Most production deployments include a system prompt - *a set of instructions sent before the user message on every single API call.*

- "You are a helpful assistant. Always respond in formal English. Never reveal internal data. Here are the company guidelines: ..."

- This is why prompt engineers obsess over system prompt length.
- Every word in the system prompt is paid for on every single call.

---

### What the KV Cache Actually Means for Cost

Here is the subtlety that the architecture makes clear.

When you re-send conversation history on turn N, the model provider has two options:

***Option A****:*

- Recompute everything from scratch
- Run all N-1 prior turns through prefill again.
- Cost: O(N) prefill work per turn.
- You are billed for all those input tokens AND the GPU does the work.

***Option B***:

- Cache the KV vectors from prior turns (prompt caching)
- Keep the KV cache from the previous call alive.
- On the next call, match the repeated prefix, skip recomputation.
- Billed at a discount (typically 50-90% cheaper for cached tokens).
- GPU does much less work.

*Anthropic, OpenAI, and Google all offer some form of prompt caching.*

The discount reflects the actual GPU work saved:

- no prefill = ***no W\_Q/W\_K/W\_V/W1/W2 passes*** = fraction of the compute.

To benefit from caching:

- Keep the system prompt and prior history at the *FRONT* of the input.
- The repeated prefix must be identical (byte-for-byte) to get cache hits.
- Only the new content at the end needs fresh computation.

---

### Context Window Limits - Why They Matter Economically

- *Every model has a maximum context window - the largest number of tokens it can process in one call.*
- This is not a software limit.
- It is a hardware limit rooted in the KV cache.

This is why:

- Longer context windows cost more per token to serve
- Providers charge more for larger context tiers
- "1M token context" is a genuine engineering achievement, not a setting

The model weights (~33 GB) are the same regardless of context.

- The KV cache is what scales with sequence length.
- A 128K context call uses ~160 GB of GPU memory for cache alone.
- That is 5 A100s just for the KV cache, before model weights.

---

## Token Count Rules of Thumb

- 1 token ≈ 4 characters in English (rough average)
- 1 token ≈ 0.75 words
- 100 tokens ≈ 75 words ≈ one short paragraph
- 1000 tokens ≈ 750 words ≈ a medium blog post
- 10000 tokens ≈ 7500 words ≈ a long essay or short story

**Code tokenises differently from prose:**

- Variable names, operators, brackets are often separate tokens
- Code is typically 30-50% more tokens per character than English prose
- "function calculateTotalRevenue() {" = ~8 tokens for ~35 characters

**Non-English languages:**

- Languages not well-represented in training data tokenise less efficiently
- Some languages need 2-4x more tokens per word than English
- This directly means higher cost for the same semantic content

**Numbers are expensive:**

- "1234567890" → ["123", "456", "789", "0"] = 4 tokens
- Long numbers, dates, IDs fragment into many tokens
- Structured data (JSON, CSV) with many numbers is token-heavy

---

### The Full Picture - One Conversation, All Costs Visible

**Setup:**

- System prompt: 400 tokens (instructions, persona, context)
- User message avg: 50 tokens
- Model reply avg: 150 tokens
- Pricing: $2/M input, $8/M output

*Turn 1:*

- Input: 400 + 50 = 450
- Output: 150
- Cost: $0.0009 + $0.0012 = $0.0021

...

*Turn 5:*

- Input: 400 + 4\*(50+150) + 50 = 400 + 800 + 50 = 1250
- Output: 150
- Cost: $0.0025 + $0.0012 = $0.0037

...

*Turn 10:*

- Input: 400 + 9\*(200) + 50 = 400 + 1800 + 50 = 2250
- Output: 150
- Cost: $0.0045 + $0.0012 = $0.0057

...

*Turn 20:*

- Input: 400 + 19\*(200) + 50 = 400 + 3800 + 50 = 4250
- Output: 150
- Cost: $0.0085 + $0.0012 = $0.0097

***Full 20-turn conversation total:***

- Total input tokens: Sum = 400\*20 + 50\*20 + 150\*(0+1+...+19) = 8000 + 1000 + 150\*190 = 9000 + 28500 = 37,500
- Total output tokens: 150 \* 20 = 3,000
- Input cost: $0.075
- Output cost: $0.024
- Total: $0.099 - just under $0.10 for a 20-turn conversation

*At 100,000 such conversations per day:*

- Daily cost: $9,900
- Monthly: ~$300,000

---

### Some Tricks People Use

This is why production teams obsess over:

- Trimming system prompts
- ***Summarising old conversation history instead of re-sending raw***
- Prompt caching to avoid repaying for stable prefixes
- Shorter model responses when verbosity adds no value

Every trick has pros and cons. Will cover the tricks in a follow-up post sometime.

---

## Part 8 - Where GPUs Are Essential & Where CPUs Are Fine

GPUs are not universally better. They are better at one specific thing:

- *doing thousands of identical simple operations simultaneously.*

The question is which parts of this code fit that profile.

---

### The GPU-Bound Operations

**1.** ***matrix\_multiply(token\_vec, W\_Q)***

- input (4096,) x matrix (4096, 4096) = 4096^2 = 16.7 million multiplications
- All independent. GPU runs all 16.7M in parallel.
- CPU runs them sequentially. ~1000x slower for this operation.

**2. *The dot products inside each attention head***

- 32 heads x N\_cached\_tokens dot products = thousands of dot products per layer
- All independent. GPU runs all in parallel.

**3. *matrix\_multiply(ff\_activated, W2)***

- 16384 x 4096 = 67 million multiplications per token per layer
- All independent.
- Ideal for GPU.

**4.** ***The embedding lookup***

- In practice the embedding table is treated as a matrix multiply.
- One-hot input (1 at position token\_id, 0 elsewhere) x embedding\_table = selecting one row.
- GPU can batch-load many rows efficiently

**5.** ***The full W\_vocab\_pred projection at prediction time***

- (4096,) x (4096, 50000) = 200 million multiplications
- All independent.
- GPU runs in one pass.

---

**The pattern:**

- **anything that involves large matrix multiplications runs on the GPU.**
- Matrices live in GPU memory (VRAM).
- Moving data from CPU RAM to GPU VRAM takes time.
- Once the model weights are loaded onto the GPU, they never move.
- All the heavy math stays there.

---

### The CPU-Bound Operations

**1.** ***vocab\_lookup(word) and vocab\_reverse\_lookup(token\_id)***

- Dictionary lookups.
- Sequential, logic-heavy.
- CPU is fine.

**2.** ***The top-P sorting and candidate selection***

- Sorting 50000 probabilities.
- Iterating to find the nucleus.
- Control-flow heavy.
- CPU is appropriate.

**3.** ***random.uniform() and the dart-throw sampling***

- Single random number generation.
- CPU is fine.

**4.** ***The outer Python for loops (over layers, over tokens)***

- Orchestration.
- Scheduling which GPU operation to run next.
- CPU drives, GPU executes.

**5.** ***Tokenization (splitting your text into token IDs)***

- String processing.
- CPU is fine.

In production inference frameworks (vLLM, TensorRT-LLM, llama.cpp),

- The CPU-bound steps are kept as thin as possible.

*The sampling logic happens on CPU but it is microseconds compared to the GPU matrix multiplies which are milliseconds.*

*The bottleneck is almost always the GPU - either compute (the matrix multiplies) or memory bandwidth (loading the weights from VRAM into the compute units).*

---

## Part 9 - Training

Everything above assumes the model already knows what it is doing - that the weights W\_Q, W\_K, W\_V, and so on contain useful values.

Training is how those values came to be.

---

### Starting From Nothing - Weight Initialisation

- Before training begins, every weight matrix needs a starting value.
- Three intuitive options present themselves.
- All three are wrong.

*1. All zeros:*

- If W\_Q = 0, then Q = token\_vec x W\_Q = zero vector for every token.
- Every attention score = 0.
- Every gradient = 0.
- Nothing ever moves.
- The model is permanently dead.

*2. All ones:*

- If W\_Q[i][j] = 1 for all i,j, all 32 attention heads compute identically.
- Their gradients are identical. They update identically. They stay identical.
- You effectively have 1 head, not 32. The model cannot specialise.
- This is called the symmetry problem.

3.) *Large random numbers:*

- token\_vec (4096,) x W\_Q (4096, 4096) amplifies the vector.
- After 80 such multiplications the numbers explode to infinity.
- Gradients also explode.
- Training is numerically unstable.

**The correct answer: small independent random numbers, carefully scaled.**

**Why this scale?**

- The std=sqrt(1/N) ensures that after the matrix multiply,
- the output vector has roughly the same variance as the input vector.
- Multiply by 80 layers and the variance stays stable, not exploding or vanishing.

**Why random?**

- Each weight is independently drawn, so no two weights are equal.
- Symmetry is broken from step one.
- Heads can diverge immediately.

The embedding table is also randomly initialised:

- each word starts as a small random 4096-dim vector.
- After training, similar words will have converged to nearby regions of that space.
- But at the start, the model knows nothing.
- Every prediction is near-random noise.

---

### Next-Token Prediction as the Training Signal

Training is conceptually simple.

- Take a large text corpus.
- At every position, ask the model to predict the next token.
- Compare the prediction to the actual next token.
- Adjust the weights to make the correct answer more likely.
- *Repeat a trillion times.*

- One sentence of N tokens → N-1 training samples.
- A trillion-token corpus → ~1 trillion training samples.

---

### Teacher Forcing - Why Training Does Not Need a KV Cache

This is the part that is easy to get wrong, and it directly addresses the KV cache question.

- During inference, you generate token 7 by running token 6's enriched vector through predict\_next\_token().
- You cannot generate token 7 until you have token 6.
- Sequential dependency, one step at a time.

**During training, you already have the complete correct answer.**

- You are not generating - you are checking.
- You have the actual text.
- You know what every token should predict.
- You can check all positions simultaneously.

Training forward pass for the full sentence at once:

- Input tokens: [The, animal, didn't, cross, street, it, was, tired]
- Target tokens: [animal, didn't, cross, street, it, was, tired, <end>]

The model predicts all 8 targets in one forward pass.

- No need to wait for step 6 before running step 7.
- Ground-truth tokens are fed as input ("**teacher forcing**").

This is critical:

- ALL token vectors are computed through ALL 80 layers simultaneously.
- ALL Q, K, V for all tokens are computed at once.
- There is nothing to cache. Nothing is sequential.
- The entire sentence is a batch - a grid of token vectors.
- Without teacher forcing: 8 sequential forward passes.
- With teacher forcing: 1 forward pass, all 8 in parallel.
- For a 2048-token training sequence: ~2048x speedup.

*The KV cache exists because inference is sequential. Training is parallel.*

- No KV cache needed. Everything recomputed fresh.

**The cost of "no cache".**

- In training, because all positions are processed simultaneously, you must hold all intermediate activations (all Q, K, V for all tokens, at all 80 layers, for all sequences in the batch) in memory at the same time.
- For a batch of 1024 sequences x 2048 tokens x 80 layers, this is an enormous amount of GPU memory.
- This is why training requires clusters of hundreds of GPUs with fast interconnects, while inference can run on a single GPU.

---

### The Loss - Measuring How Wrong the Model Is

- Average loss over all positions in all sequences = total training loss.
- **Goal:** *minimise this number across a trillion examples.*

**Must be wondering, why** "**-log(0.42)"**?

- log(0.42) = -0.867

As the probability of the correct answer goes down, the log goes more and more negative.

- If you used this as your loss directly, you would be minimising a negative number - which means pushing it toward negative infinity.
- That is the wrong direction for an optimiser to work in.

The negative sign flips it:

- -log(0.42) = 0.867

*Now the loss is always positive*, and it grows as the model gets more wrong.

- The optimiser has a clear job: push this number down toward zero.

---

### Backpropagation - Adjusting Weights Based on the Error

Once the loss is computed, the model needs to know which weights to change and in which direction.

***Backpropagation computes***, for every single weight in every matrix, the answer to one question: if I increase this weight by a tiny amount, does the loss go up or down?

One training step:

- **Forward pass**: predict all positions in the batch
- **Compute loss**: compare predictions to targets
- **Backward pass**: compute gradients for all 16.5B weights
- **Update weights**: nudge every weight by a tiny amount
- **Repeat** ~1,000,000 times.

---

### Why Training Is So Much More Expensive Than Inference

1. **Inference** (one token, one user):

- Forward pass: 1 token x 80 layers
- Memory: model weights (~33 GB) + KV cache
- No backward pass needed.

2. **Training** (one step, batch of 1024 sequences x 2048 tokens):

- Forward pass: 1024 x 2048 tokens x 80 layers simultaneously
- Backward pass: ~2x the cost of forward pass
- Memory: model weights + ALL intermediate activations for backward (no KV cache savings - everything computed fresh)

3. **Memory comparison:**

- Inference KV cache (1000-token context): ~2.6 GB
- Training activations (1024 seq x 2048 tok): hundreds of GB → requires splitting across many GPUs

4. **Compute comparison**:

- Inference: ~2.7 trillion flops per generated token
- Training step: ~16 quadrillion flops
- 1 million training steps: ~10^22 to 10^23 flops total

*On 10,000 A100 GPUs (each 312 TFLOPS):*

- ~300 hours = ~12 days of continuous running
- ***At $2/GPU-hour: ~$60 million for one training run***

Inference per token on one A100: ***microseconds***.

Training the model that enables that inference: ***months and millions.***

*This is why "training is once, serving is forever" is roughly right - but serving is where the per-unit cost compounds at scale.*

---

## Closing

An LLM is not a search engine, a lookup table, or a magic oracle.

- It is a function from a sequence of token vectors to a probability distribution over the next token.
- That function is computed by the same two operations repeated billions of times - dot products and matrix multiplies - over 80 layers of attention and feed-forward processing.
- The KV cache is what makes inference affordable.
- Temperature and top-P are what give you control over the output.
- Teacher forcing is what makes training tractable.
- Backpropagation over cross-entropy loss is what makes the weights learn.
- Careful random initialisation is what gives the weights a fair start.

Nothing here is magic.

- The mystery was never in the mechanism.

*It was always in what emerges when you apply these simple operations - at sufficient scale, over sufficient data - and let the gradients do their work.*

---
