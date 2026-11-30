---
title: How an LLM Actually Works - A first-principles walkthrough of inference and
  a peek into training.
description: A first-principles walkthrough of tokens, transformer inference, KV caching, token economics, GPU execution and model training.
pubDate: '2026-03-20'
category: "AI Systems & Infrastructure"
readingTime: 32 min read
featured: false
status: published
tags:
- ai-infrastructure
cover: /images/writing/how-an-llm-actually-works-a-first-principles-walkthrough-of-inference-an.svg
sourceImages: []
---


# How an LLM Actually Works - A first-principles walkthrough of inference and a peek into training.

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

- It is predicting a probability distribution over the next token, selecting a token according to the decoding strategy, and repeating that process.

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

- The model is shown a sequence where the target next token is known.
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

```text
VOCAB_SIZE       = 50,000   tokens in the vocabulary

TOKEN_VECTOR_DIM = 4,096    every token is a list of 4096 floats

ATTENTION_HEADS  = 32       parallel attention perspectives per 
                            layer

HEAD_DIM         = 128      (4096 / 32) = 128 dims per head

FF_EXPANDED_DIM  = 16,384   feed-forward inner width (4 x 
                             TOKEN_VECTOR_DIM)

NUM_LAYERS       = 80       transformer layers stacked

  
Why these numbers?
4096-dim vectors: enough room to encode rich meaning across many axes.
  
80 layers: enough depth for meaning to compound across many passes.

32 heads: enough parallel perspectives to catch different relationships.

16384 FF width: 4x expansion gives the model room to check many features.

A 16B parameter model results from these choices.
(We will compute that arithmetic later)
```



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
- 5.5 The Feed-Forward Network - Token-wise Transformation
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

```text
"running"    →  one word, but is it the same as "run"?  Different slot?
"ran"        →  same concept, different form.  Another slot?
"dogs"       →  "dog" + "s".  Do you need a slot for every plural?
"unhappiness"→  "un" + "happy" + "ness".  One slot or three?
"ChatGPT"    →  brand new word.  Not in any dictionary from 2015.
"नमस्ते"    →  Hindi.  Entire scripts absent from an English vocabulary.
"😊"         →  emoji.  Valid input.  Where does it go?
```



A word-level vocabulary becomes awkward as soon as you need to cover inflections, names, new words, code, emoji and many writing systems. Consider:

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

```text
"unhappiness" → ["un", "happiness"]          2 tokens
"ChatGPT"     → ["Chat", "G", "PT"]          3 tokens
"running"     → ["running"]                  1 token  (common enough)
"नमस्ते"      → ["न", "म", "स", "्", "त", "े"]   6 tokens (character level)
"😊"          → ["<0xF0>", "<0x9F>", ...]    4 tokens (UTF-8 bytes)
```



- ***A vocabulary of 50,000 pieces is one illustrative design choice, not a universal size or a guarantee of equal coverage across languages.***
- 170,000 words would handle only a slice of English.

The ***tokenizer*** - a separate component trained before the main model - learns this vocabulary using an algorithm called ***Byte-Pair Encoding (BPE)***.

- In a classic BPE setup, it starts from smaller units and repeatedly merges frequent adjacent pairs. Real tokenizers differ in their pre-tokenisation, byte fallback and merge rules.
- Once trained, the vocabulary is fixed.

---

### 2. The Vocabulary

The vocabulary is the complete lookup table: every token has a unique integer ID.

```text
Token ID 0      → "<pad>"    (padding - fills short sequences in training)
Token ID 1      → "<start>"  (marks beginning of a sequence)
Token ID 2      → "<end>"    (model outputs this when it wants to stop)
...
Token ID 1024   → "the"
Token ID 1025   → "The"      (capital T is a DIFFERENT token)
Token ID 1026   → " the"     (with leading space - also different)
...
Token ID 49999  → some rare unicode symbol

"The animal"  →  tokenizer  →  [1025, 892]
```



***Model never sees letters. It sees only integers.***

---

### 3. Token Vectors - Giving the Model Something to Think With

An integer like 1025 has no mathematical richness.

- You cannot do anything useful with the number 1025 that tells you "The" is a determiner, that it precedes nouns, that it signals a specific rather than a general thing.

So the model maps every token ID to a vector - a list of 4096 floating-point numbers called an **embedding**.

The embedding table is a matrix of shape (50000, 4096).

Looking up a token is selecting one row:

```text
embedding_table[892]   →   [0.21, -0.88, 0.04, 1.33, ..., -0.17]
                                ↑ 4096 numbers

After training:
  - "cat" and "kitten" have vectors that are close to each other
  - "cat" and "democracy" are far apart
  - "run", "running", "ran" form a cluster, displaced from "walk"

The 4096 dimensions encode things like:
  dim 0:   is this a noun?
  dim 1:   is this animate?
  dim 2:   is this past-tense?
  dim 100: is this associated with motion?
  dim 500: is this formal language?
  ... (nobody chose these - they emerge from training)
```



These embeddings are not hand-crafted.

- They start as small random numbers and shift during training until similar tokens cluster together.
- The embedding dimension is a capacity choice in this illustrative architecture; there is no fixed number of dimensions that guarantees all semantic features can be represented.

---

### 4. Matrix Multiplication and Dot Product

*Almost every operation in this model reduces to one of these two*.

- There is nothing else.
- Understanding them eliminates the mystery.

### Dot Product - measuring similarity

```text
vec_a = [1.0, 2.0, 3.0]   (Q slice for "it",     head 1)

  vec_b = [4.0, 5.0, 6.0]   (K slice for "animal", head 1)
  dot = (1.0*4.0) + (2.0*5.0) + (3.0*6.0)
      = 4.0 + 10.0 + 18.0
      = 32.0   ← high number means high alignment

  vec_c = [-3.0, 1.0, -1.0]  (K slice for "street", head 1)
  dot = (1.0*-3.0) + (2.0*1.0) + (3.0*-1.0)
      = -3.0 + 2.0 - 3.0
      = -4.0   ← negative means misaligned

Don't bother about Q and K slices yet.
```



In attention, the dot product answers:

- how relevant is this past token to what the current token is looking for?
- High score = high relevance = pay attention here.

### Matrix Multiplication - transforming a vector into a new space

```text
input_vector  = [1.0, 2.0, 3.0]          shape: (3,)
weight_matrix = [[0.1, 0.4],             shape: (3, 2)
                 [0.2, 0.5],
                 [0.3, 0.6]]

output[0] = (1.0*0.1) + (2.0*0.2) + (3.0*0.3) = 0.1 + 0.4 + 0.9 = 1.4
output[1] = (1.0*0.4) + (2.0*0.5) + (3.0*0.6) = 0.4 + 1.0 + 1.8 = 3.2

output_vector = [1.4, 3.2]               shape: (2,)
```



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
- In the original Transformer encoder-decoder architecture, attention provides cross-token communication within the sequence representation; this statement is about that architecture, not every modern model component or architecture.
- The position-wise feed-forward sublayer applies independently to each token position; attention is what mixes information across positions.
- In this Transformer block, attention is the sublayer that mixes information across token positions. Other architectures may add additional cross-token mechanisms.

---

A transformer layer is a single pass through two sublayers:

1. **Attention sublayer** - each token looks at all others, gathers context
2. **Feed-forward sublayer** - each token thinks alone with that gathered context

Both sublayers have residual connections (input is added back to output)

The exact order of residual connections and layer normalisation depends on the Transformer variant (post-norm and pre-norm are common designs).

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

A trained attention head may learn to assign a high score from "it" to "animal" in this context. This is an intuition for the learned interaction, not a literal symbolic rule.

- The Q/K matching learned this from millions of similar examples in training.

```text
"Attention Is All You Need" - This is Equation 1 in the paper.

Attention(Q, K, V) = softmax(Q * K^T / sqrt(d_k)) * V

Q * K^T      =  all pairwise dot products between queries and keys
/ sqrt(d_k)  =  scale down to prevent vanishing gradients in softmax
softmax()    =  convert scores to weights summing to 1
* V          =  weighted blend of value vectors
```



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

```text
HEAD_DIM = TOKEN_VECTOR_DIM / ATTENTION_HEADS = 4096 / 32 = 128

Head 0:  dims    0-127   may learn → syntax (subject-verb relationships)
Head 1:  dims  128-255   may learn → coreference ("it" → "animal")
Head 2:  dims  256-383   may learn → positional proximity
Head 5:  dims  640-767   may learn → semantic roles (who did what)
Head 12: dims 1536-1663  may learn → negation tracking
...
Head 31: dims 3968-4095

Nobody assigns these roles.  
Each head discovers its specialisation during training by gradient descent.
```



- Each head independently scores all tokens against each other within its 128-dim slice.
- The 32 outputs (each 128-dim) are concatenated back into a 4096-dim vector.

*You now have a single vector formed by concatenating the 32 head outputs. The heads need not correspond to 32 distinct, interpretable kinds of analysis.*

**Why not just use 32 separate smaller models?**

- Because all heads share the same input token vector and their outputs are combined before being passed to the next layer.
- The heads are not independent models - *they are parallel views of the same representation*, and their outputs are fused so later layers can use all perspectives simultaneously.

---

### 5.3 - Softmax - Turning Raw Scores Into Weights

After dot products, we have raw scores: *arbitrary floating-point numbers with no bounds.*

- We need to turn them into weights that sum to 1, so we can take a weighted average of V vectors.
- Softmax does this.

```text
 Raw scores for "it" attending to all 6 tokens (head 1):
  ["The": 0.3, "animal": 4.1, "didn't": 0.5, "cross": 0.2, "street": 0.8, "it": 1.1]

Step 1 - exponentiate (e^x):
  [e^0.3, e^4.1, e^0.5, e^0.2, e^0.8, e^1.1]
= [1.35, 60.34, 1.65, 1.22, 2.23, 3.00]

Step 2 - sum all: 1.35 + 60.34 + 1.65 + 1.22 + 2.23 + 3.00 = 69.79

Step 3 - divide each by the sum:
  [1.35/69.79, 60.34/69.79, 1.65/69.79, 1.22/6.79, 2.23/69.79, 
    3.00/69.79] 
=  [0.019, 0.864, 0.024, 0.017, 0.032, 0.043]
     ↑        ↑        
   "The"    "animal"
   gets 2%   gets 86% of the attention weight
```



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

*Softmax is a common way to turn attention scores into normalised non-negative weights. Other attention formulations can use different normalisations.*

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

```text
After concatenation - the raw heads side by side:
  [head0_output | head1_output | ... | head31_output]
   0       127   128      255          3968     4095

head1 knows "it" → "animal" but doesn't know head5's subject finding.

head5 knows "animal" is subject but doesn't know head1's   coreference.

W_O: shape (4096, 4096)
concatenated_heads (4096,)  x  W_O  →  attention_output (4096,)
```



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

### 5.5 - The Feed-Forward Network - Token-wise Transformation

After attention gathers context from other tokens, the feed-forward network processes each token independently. No cross-token communication here.

```text
W1: shape (4096, 16384)   "expander"  - 4x wider
W2: shape (16384, 4096)   "compressor" - back to token dimension

flow for one token:
  attention_output (4096,)
    → x W1  → ff_expanded  (16384,)   project into feature detection space
    → ReLU  → ff_activated (16384,)   zero out inactive features
    → x W2  → layer_output (4096,)    compress active features into  update
```



---

**Why expand to 16384?**

- The 16384 dimensions give the model 16384 separate "feature detectors" to fire against the incoming token.
- Think of W1 as 16384 questions being asked simultaneously:

```text
Neuron 0:    "Is this token past tense?"
Neuron 1:    "Is this a proper noun?"
Neuron 44:   "Is this a token that was recently resolved by a pronoun?"
Neuron 1200: "Is this a country?"
Neuron 8000: "Is this a word that typically precedes a verb?"
... (16384 total questions)

A positive dot product in W1 → feature fires → ReLU keeps it.
A negative dot product       → feature absent → ReLU zeros it.


W2 then reads: "given which of the 16384 features fired, what update do I make to this token's vector?"
```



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

```text
ReLU(x) = x   if x > 0
        = 0   if x <= 0

Input:  [-2.3,  0.8,  1.5, -0.1,  3.2,  0.0,  -0.9,  2.1]
Output: [ 0.0,  0.8,  1.5,  0.0,  3.2,  0.0,   0.0,  2.1]
```



---

**Why does this matter? Consider what happens without it.**

- W1 and W2 are both matrices.
- Matrix multiplication is a **linear** operation.
- A linear operation applied twice is equivalent to a single linear operation.

```text
Without ReLU:
  output = (input x W1) x W2
         = input x (W1 x W2)    ← two matrices collapse into one
         = input x W_combined   ← you gain nothing from having two layers
```



- 80 linear layers without ReLU = mathematically identical to 1 linear layer.
- The entire depth of the network buys you nothing.

```text
With ReLU:
  expanded = input x W1                  ← linear step
  activated = relu(expanded)             ← NON-linear step - breaks the chain
  output = activated x W2                ← linear step
```



***ReLU makes composition genuinely richer than any single transformation.***

There is a second effect.

- In the 16384-dimensional expanded space, each dimension represents a potential feature.
- ReLU zeros out the features that are not active for this token in this context.
- The non-zero values are the features that fired.
- W2 then reads only from the features that actually activated - which is a form of conditional computation.
- ReLU changes which activations are non-zero for each token, but a standard dense feed-forward layer still computes the dense matrix multiplications. This is not sparse/MoE-style conditional computation that skips inactive weights.

*The feed-forward sublayer contributes to storing and transforming learned information, including factual associations. It is misleading to treat facts as neatly stored in individual neurons or a single layer.*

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

```text
Cache structure:
  kv_cache[layer_idx]["K"][token_idx] = (4096,) key vector
  kv_cache[layer_idx]["V"][token_idx] = (4096,) value vector

After prefill of 6 prompt tokens:
  kv_cache[0]["K"] = [K_The, K_animal, K_didnt, K_cross, K_street, K_it]
  kv_cache[0]["V"] = [V_The, V_animal, V_didnt, V_cross, V_street, V_it]
  ... same for all 80 layers

Generating token 7 ("was"):
  - Compute Q for "was" only  (one matrix multiply)
  - Fetch K from cache for all 6 prior tokens  (no recomputation)
  - 6 dot products to get attention scores
  - Blend 6 V vectors by scores
  - Compute K and V for "was", add to cache
  - Cache is now size 7
```



- **Without cache**: rerun all 6 prior tokens through 80 layers each step.
- **With cache**: run only 1 new token through 80 layers each step.

**The memory cost.**

- The cache is not free.
- For this illustrative architecture with 80 layers, 4096 KV dimensions per layer and FP32 cache values: 2 × 80 × 4096 × 4 bytes ≈ 2.5 MiB per token. With FP16/BF16 values, it is about half that.
- At FP32, 4096 tokens would require roughly 10 GiB for this illustrative full multi-head KV layout; at FP16/BF16, roughly 5 GiB. Actual models can use fewer KV heads (GQA/MQA), quantised caches, sliding windows or other layouts.
- Long contexts are expensive in memory, not just compute.

*Longer contexts increase attention work and generally increase KV-cache memory, although actual serving cost and pricing depend on architecture, cache layout, batching, implementation and provider pricing.*

---

## Part 4 - From the Last Token to the Next Word

### 7. W\_vocab\_pred - Projecting to the Full Vocabulary

- After 80 layers, the last token's vector is deeply context-enriched.
- We now project it onto every possible next token using W\_vocab\_pred.

```text
W_vocab_pred: shape (4096, 50000)

last_token_vec (4096,) x W_vocab_pred (4096, 50000) → vocab_logits (50000,)

vocab_logits[1024] = 12.3   ← score for token "was"
vocab_logits[2048] =  8.1   ← score for token "is"
vocab_logits[3312] =  7.4   ← score for token "has"
vocab_logits[3000] =  1.2   ← score for token "apple"
... (50000 total)
```



***W\_vocab\_pred*** *(4096, 50000)*  is like:

[ [token\_1\_weight\_1, token\_2\_weight\_1, ......, token\_50000\_weight\_1], [token\_1\_weight\_2, token\_2\_weight\_2, ......, token\_50000\_weight\_2], ... [token\_1\_weight\_4096, token\_2\_weight\_4096, ......, token\_50000\_weight\_4096] ]

---

### 8. Softmax Again - From Scores to Probabilities

```text
vocab_logits (50000 raw scores)
     ↓  softmax
vocab_probabilities (50000 values, all positive, sum = 1.0)

vocab_probabilities["was"]   = 0.38   ← 38% chance
vocab_probabilities["is"]    = 0.11   ← 11% chance
vocab_probabilities["apple"] = 0.00   ← effectively zero
```



---

### 9. Temperature - The Creativity Dial

Temperature rescales logits before softmax, changing the sharpness of the resulting probability distribution. It does not make the model intrinsically more or less knowledgeable.

- low (0.2) → winner dominates → safe predictable output
- high (1.5) → flat distribution → creative varied output

You divide all logits by the temperature value before applying softmax.

```text
scaled_logit[i] = logit[i] / temperature

Original top-3 logits: ["was": 12.3,  "is": 8.1,  "had": 6.9]

── temperature = 0.2 (very low / deterministic) ──────────────────
Scaled: [61.5, 40.5, 34.5]   ← differences massively amplified
After softmax: [1.000, 0.000, 0.000]
Outcome: model always picks "was".  No variation.  Safe.

── temperature = 1.0 (neutral) ───────────────────────────────────
Scaled: [12.3, 8.1, 6.9]   ← original logits unchanged
After softmax: [0.975, 0.016, 0.006]
Outcome: "was" almost always, small chance of "is" or "had".

── temperature = 1.8 (high / creative) ──────────────────────────
Scaled: [6.8, 4.5, 3.8]   ← differences compressed
After softmax: [0.89, 0.08, 0.04]
Outcome: "was" usually, but "is" and "had" get meaningful chances.

── temperature = 3.0 (very high / chaotic) ──────────────────────
Scaled: [4.1, 2.7, 2.3]   ← almost flat
After softmax: [0.58, 0.20, 0.14]
Outcome: lots of variation.  Surprising completions.  Often 
         nonsense.
```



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

```text
top_p = 0.9

Sort all tokens by probability, highest first.

Walk the sorted list.  Accumulate probability.  Stop at 0.9.

  "was"    0.38  → cumulative: 0.38
  "is"     0.22  → cumulative: 0.60
  "has"    0.15  → cumulative: 0.75
  "had"    0.10  → cumulative: 0.85
  "became" 0.07  → cumulative: 0.92  ← crossed 0.9, stop.

Candidates: [was, is, has, had, became]  (~5 tokens from 50000)
Everything else: discarded before sampling.
```



**Why top-P and not top-K (always keep the top K tokens)?**

- top-K is rigid ( top K -> means keep first K).
- top-P adapts ( keep the items till probability P is reached, could be 1 or N that add up )
- <------->
- Model very confident (one token at 0.98) → top-P keeps 1 candidate.
- Model uncertain (50 tokens each at 0.02) → top-P keeps all 50.
- The nucleus matches the actual shape of the model's uncertainty.

---

### 11. Weighted Random Draw - Sampling the Next Token

```text
Candidates after top-P (re-normalised to sum to 1):

  "was"    0.41  ████████████████████
  "is"     0.24  ████████████
  "has"    0.16  ████████
  "had"    0.11  █████
  "became" 0.08  ████
```



Imagine the number line [0.0, 1.0] divided into segments by probability.

Throw a dart at random.

The segment it lands in is the chosen token.

- dart = 0.12 → lands in "was" segment (0.00 to 0.41) → pick "was"
- dart = 0.55 → lands in "is" segment (0.41 to 0.65) → pick "is"
- dart = 0.72 → lands in "has" segment (0.65 to 0.81) → pick "has"
- *Same input, different dart = different output.*

***Sampling with non-zero temperature can produce different outputs across runs. The actual determinism also depends on the sampler, random seed, hardware and serving implementation.***

---

## Part 5 - Parameter Count Arithmetic

*What do we mean by 16bn/ 80bn parameter model.*

This is the arithmetic. Ties down to the enities we discussed above.

```text
── Per layer (80 layers) ─────────────────────────────────────
  W_Q:   4096 x 4096    =  16,777,216
  W_K:   4096 x 4096    =  16,777,216
  W_V:   4096 x 4096    =  16,777,216
  W_O:   4096 x 4096    =  16,777,216
  W1:    4096 x 16384   =  67,108,864   (= 4096 x 4 x 4096)
  W2:    16384 x 4096   =  67,108,864
  Per layer:             ~ 201,326,592  (~201 million)

  80 layers:             ~ 16,106,127,360  (~16 billion)

── Outside layers ───────────────────────────────────────────
  embedding_table:  50000 x 4096  =  204,800,000  (~0.2B)
  W_vocab_pred:     4096 x 50000  =  204,800,000  (~0.2B)

── Grand total ──────────────────────────────────────────────
  ~16.5 billion parameters
```



- A "parameter" = one float in one matrix.
- The learned parameters encode statistical structure acquired during training. The model's behaviour also depends on architecture, tokenizer, inference-time context and decoding; it is not useful to think of each fact as a discrete value stored in one parameter.
- At FP16 (2 bytes per parameter), the raw parameter storage is about 33 GB decimal (roughly 30.7 GiB), before runtime overhead, temporary buffers, KV cache and allocator reservations.

---

## Part 6 - The Annotated Code

The code below is a clean, readable implementation of inference.
The code below is a deliberately simplified teaching model, not a complete implementation of the Transformer described in the paper or a production LLM. It is an explanatory sketch, not a runnable end-to-end model: learned weights, tokenizer lookups and vocabulary mappings are assumed to exist rather than initialized here. To keep the mechanics visible, it omits several important pieces, including positional information, normalisation, residual connections, a full batched causal-mask implementation, and production-grade numerical and memory handling. Its token-by-token prefill is a pedagogical path, not how efficient inference engines normally process a prompt. Treat the code as an illustration of the data flow, not as a faithful executable reference architecture.


- It is structured as two phases (**prefill** and **decode**) around one shared function (**enrich_token_through_all_layers**).
- Every variable is named for what it holds.
- Every section notes what flows in, what flows out, and why.
- This is not production code.
- It uses Python loops where real implementations use GPU matrix operations.
- *The structure and logic are faithful; the performance is not.*

```text
import math
import random

# ══════════════════════════════════════════════════════════════════
# ARCHITECTURE CONSTANTS
# These six numbers define the entire model shape and parameter count.
# Changing any one changes the number of parameters and the
#  capacity.
# ══════════════════════════════════════════════════════════════════

VOCAB_SIZE        = 50_000   # total tokens the model knows
TOKEN_VECTOR_DIM  = 4_096    # every token is a list of 4096 floats
ATTENTION_HEADS   = 32       # parallel attention perspectives per layer

HEAD_DIM          = 128      # TOKEN_VECTOR_DIM / ATTENTION_HEADS
FF_EXPANDED_DIM   = 16_384   # feed-forward inner width (4 *
                             #  TOKEN_VECTOR_DIM)
NUM_LAYERS        = 80       # transformer layers stacked
MAX_NEW_TOKENS    = 100      # generation budget before we force-
                             #  stop

# ══════════════════════════════════════════════════════════════════
# WEIGHTS  -  loaded once, frozen during inference
#
# Total parameters:
#   Per layer: (4 x 4096^2) + (2 x 4096 x 16384) = 4 x 16.7M + 2 x 67.1M= 66.8M + 134.2M = ~201M per layer
#   80 layers: ~16.1B
#   Embedding + prediction head: ~0.4B
#   Grand total: ~16.5B parameters
#
# At float16 (2 bytes per parameter): ~33 GB of GPU memory just for weights.
# ══════════════════════════════════════════════════════════════════

# embedding_table: maps each token ID to a 4096-float vector
# Shape: (50000, 4096)
# Usage: embedding_table[892] → [0.21, -0.44, ..., 1.33]  for
#       "animal"
# Loaded onto GPU.  All lookups are GPU memory reads.
embedding_table = load("embedding_table")   # (50000, 4096)

layer_weights = []
for _ in range(NUM_LAYERS):
    layer_weights.append({
        # W_Q, W_K, W_V: the three attention projections
        # Each is (4096, 4096) = 16.7M parameters
        # GPU: every matrix multiply here is 16.7M multiplications
        #      in parallel

        "W_Q": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),
        "W_K": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),
        "W_V": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),

        # W_O: mixes the 32 head outputs back into one coherent  update
        # Shape: (4096, 4096) = 16.7M parameters
        "W_O": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),

        # W1: expands each token into 16384-dim feature detection space
        # Shape: (4096, 16384) = 67.1M parameters
        # GPU: 67.1M multiplications per token per layer
        "W1":  load_matrix(TOKEN_VECTOR_DIM, FF_EXPANDED_DIM),

        # W2: compresses active features back to 4096-dim token vector
        # Shape: (16384, 4096) = 67.1M parameters
        "W2":  load_matrix(FF_EXPANDED_DIM,  TOKEN_VECTOR_DIM),
    })

# W_vocab_pred: maps final token vector to scores over 50000 vocabulary tokens
# Shape: (4096, 50000) = 204.8M parameters
# Usage: token_vec (4096,) x W_vocab_pred → logits (50000,)
# GPU: 204.8M multiplications per prediction step

W_vocab_pred = load_matrix(TOKEN_VECTOR_DIM, VOCAB_SIZE)

# ══════════════════════════════════════════════════════════════════
# KV CACHE
#
# Stores K and V vectors for every token seen so far, at every layer.
# Once computed, K and V for a token never change.
# Future tokens fetch them without recomputing.
#
# Memory per token: 2 x 80 layers x 4096 floats x 4 bytes = ~2.6 MB
# For 1000-token context: ~2.6 GB on GPU just for KV cache.
# ══════════════════════════════════════════════════════════════════
kv_cache = []
for _ in range(NUM_LAYERS):
    kv_cache.append({
        "K": [],   # grows by 1 entry per token processed
        "V": [],   # same
    })

# After prefill of 6 prompt tokens:
# kv_cache[0]["K"] = [K_The, K_animal, K_didnt, K_cross, K_street, K_it]
# kv_cache[0]["V"] = [V_The, V_animal, V_didnt, V_cross, V_street, V_it]

# ══════════════════════════════════════════════════════════════════
# HELPER FUNCTIONS
# ══════════════════════════════════════════════════════════════════

def dot_product(vector_a, vector_b):
    """
    (N,) · (N,) → one float.  Measures alignment between two
                              vectors.

    Used in attention to score: how relevant is past token B to
                                current token A?

    Example (head 1, "it" attending to "animal"):
      vector_a = Q_it    slice (128,) = [1.0, 2.0, 3.0, ...]
      vector_b = K_animal slice (128,) = [4.0, 5.0, 6.0, ...]
      result = 1*4 + 2*5 + 3*6 + ... = high positive number
      → "it" should pay a lot of attention to "animal"

    GPU note: in real implementation, all dot products for all
          cached tokens run in a single matrix multiply on the GPU.
    """

    total = 0.0
    for i in range(len(vector_a)):
        total += vector_a[i] * vector_b[i]
    return total


def matrix_multiply(input_vector, weight_matrix):
    """
    (N,) x (N, M) → (M,).  Projects a vector into a new learned
                          space.
    Used for: W_Q, W_K, W_V, W_O, W1, W2, W_vocab_pred.

    Example (W_Q projection):
      input_vector  = token_vec for "it"  (4096,)
      weight_matrix = W_Q                 (4096, 4096)
      result        = query_vec for "it"  (4096,)
      → encodes "I am a pronoun seeking an antecedent noun"

    GPU note: this is the core operation the GPU is built for.
    16.7M multiplications, all independent, all in parallel.
    """

    num_output_dims = len(weight_matrix[0])
    num_input_dims  = len(weight_matrix)
    output_vector   = []
    for out_dim in range(num_output_dims):
        total = 0.0
        for in_dim in range(num_input_dims):
            total += input_vector[in_dim] * weight_matrix[in_dim][out_dim]
        output_vector.append(total)
    return output_vector


def softmax(raw_scores):
    """
    List of floats → list of floats summing to 1.0.
    Used twice: (1) to normalise attention scores, (2) to get token
                probabilities.

    Example (attention, "it" over 6 tokens):
      raw_scores = [0.3, 4.1, 0.5, 0.2, 0.8, 1.1]
      exponentiated = [1.35, 60.34, 1.65, 1.22, 2.23, 3.00]
      sum = 69.79
      result = [0.019, 0.864, 0.024, 0.017, 0.032, 0.043]
      → "animal" (index 1) gets 86% of the attention weight
    """
    exponentiated = [math.exp(s) for s in raw_scores]
    total = sum(exponentiated)
    return [e / total for e in exponentiated]


def relu(expanded_vector):
    """
    Zeros out negative values.  Keeps positive values unchanged.

    This is the non-linearity between W1 and W2.
    Without it: W1 x W2 collapses into a single matrix.
    With it: each token activates a different subset of the 16384
             features.

    Example:
      input:  [-2.3,  0.8,  1.5, -0.1,  3.2,  0.0]
      output: [ 0.0,  0.8,  1.5,  0.0,  3.2,  0.0]
      → features 1, 2, 4 fired for this token in this context.
    """
    return [max(0.0, x) for x in expanded_vector]


def blend_value_vectors_by_attention_weights(value_vectors, attention_weights):
    """
    Weighted average of V vectors.  The payoff of attention.

    Example (head 1, "it" attending to all prior tokens):
      value_vectors    = [V_The, V_animal, V_didnt, V_cross,
                         V_street, V_it]
      attention_weights = [0.019, 0.864, 0.024, 0.017, 0.032, 0.043]

      result = 0.864*V_animal + 0.043*V_it + 0.032*V_street + ...
             ≈ mostly V_animal with small contributions from others

      The output vector is 86% "animal's value" in this head.
      This is how "it" absorbs the meaning of "animal".
    """

    output = [0.0] * len(value_vectors[0])
    for token_idx, weight in enumerate(attention_weights):
        for dim_idx in range(len(output)):
            output[dim_idx] += weight * value_vectors[token_idx][dim_idx]
    return output

# ══════════════════════════════════════════════════════════════════
# CORE FUNCTION: run one token through one transformer layer
#
# Input:
#   token_vec      (4096,) - current representation of this token
#   layer_idx      int     - which of the 80 layers we are in
#   token_position int     - position in sequence (0-indexed)
#
# Output:
#   updated_token_vec (4096,) - richer representation after this layer
#
# Side effect:
#   Adds K and V for this token to kv_cache[layer_idx]
# ══════════════════════════════════════════════════════════════════

def process_token_through_one_layer(token_vec, layer_idx, token_position):

    layer = layer_weights[layer_idx]

    # ── STEP 1: COMPUTE Q (never cached, always fresh) ────────
    # Q = "what is this token looking for right now?"
    # Used once: this token scores Q against all cached K vectors.
    # Not cached because Q is only needed in this one step.
    #
    # input:  token_vec (4096,)
    # output: query_vec (4096,)
    # example: Q for "it" encodes
    #          "pronoun seeking animate antecedent"

    query_vec = matrix_multiply(token_vec, layer["W_Q"])

    # ── STEP 2: COMPUTE K and V, SAVE TO CACHE ───────────────
    # K = "what does this token advertise about itself?"
    # V = "what will this token contribute if attended to?"
    # These are cached so future tokens can fetch without
    # recomputing.
    #
    # input:  token_vec (4096,)
    # output: key_vec (4096,), value_vec (4096,) - saved to kv_cache

    key_vec   = matrix_multiply(token_vec, layer["W_K"])
    value_vec = matrix_multiply(token_vec, layer["W_V"])

    kv_cache[layer_idx]["K"].append(key_vec)
    kv_cache[layer_idx]["V"].append(value_vec)

    # kv_cache[0]["K"] after 6 prompt tokens:
    # [K_The, K_animal, K_didnt, K_cross, K_street, K_it]

    # ── STEP 3: RUN 32 ATTENTION HEADS ────────────────────────
    # Each head works on a 128-dim slice of the 4096-dim vectors.
    # Each head independently discovers a different type of
    # relationship.
    all_head_outputs = []

    for head_idx in range(ATTENTION_HEADS):
        slice_start = head_idx * HEAD_DIM       # head 1: 128
        slice_end   = slice_start + HEAD_DIM    # head 1: 256

        # Slice this head's 128 dims from the 4096-dim query
        head_query = query_vec[slice_start:slice_end]   # (128,)

        # Score this token's query against every cached key
        # Result: one relevance score per cached token
        #
        # Example (head 1, processing "it", cache has 6 tokens):
        #   score for "The"    = 0.3   (low)
        #   score for "animal" = 4.1   (high - pronoun + animate
        #    noun)
        #   score for "didn't" = 0.5
        #   score for "cross"  = 0.2
        #   score for "street" = 0.8
        #   score for "it"     = 1.1   (self-attention)

        num_cached = len(kv_cache[layer_idx]["K"])
        raw_attention_scores = []
        for past_idx in range(num_cached):
            cached_key_slice = kv_cache[layer_idx]["K"][past_idx][slice_start:slice_end]
            score = dot_product(head_query, cached_key_slice)
            raw_attention_scores.append(score)

        # raw_attention_scores = [0.3, 4.1, 0.5, 0.2, 0.8, 1.1]

        # Softmax: raw scores → weights summing to 1
        # [0.3, 4.1, ...] → [0.019, 0.864, 0.024, 0.017, 0.032,
        #                    0.043]

        attention_weights = softmax(raw_attention_scores)

        # Blend V vectors by attention weights
        # Result ≈ 0.864 * V_animal + 0.043 * V_it + ...
        cached_value_slices = [
            kv_cache[layer_idx]["V"][past_idx][slice_start:slice_end]
            for past_idx in range(num_cached)
        ]
        head_output = blend_value_vectors_by_attention_weights(
            cached_value_slices, attention_weights)

        # head_output: (128,) - this head's conclusion about "it"

        all_head_outputs.append(head_output)

    # ── STEP 4: CONCATENATE HEADS + W_O ──────────────────────
    # Flatten 32 x (128,) → (4096,)
    # W_O learns to blend the 32 independent head conclusions.

    concatenated_heads = []
    for head_output in all_head_outputs:
        concatenated_heads.extend(head_output)

    # concatenated_heads: (4096,) = all 32 heads side by side

    # W_O: every output dim can draw from any of the 32 heads
    # input:  concatenated_heads (4096,)
    # output: attention_output   (4096,)  - the fused attention
    # result

    attention_output = matrix_multiply(concatenated_heads, layer["W_O"])

    # ── STEP 5: FEED-FORWARD NETWORK ─────────────────────────
    # Each token thinks alone here.  No cross-token communication.
    # W1 expands to detect features.  ReLU silences inactive ones.
    # W2 compresses the active features into an update vector.
    #
    # W1: (4096, 16384) - 16384 feature detectors
    # example activations after ReLU:
    #   neuron 44 fires  → "this token was resolved by a pronoun"
    #   neuron 1200 zero → "this is not a country name"

    ff_expanded  = matrix_multiply(attention_output, layer["W1"])

    # ff_expanded: (16384,)  values: any range, positive and
    # negative

    ff_activated = relu(ff_expanded)

    # ff_activated: (16384,)  negatives zeroed, positives kept
    # only the features that fired for this token survive

    # W2: (16384, 4096) - distil active features into an update
    layer_output = matrix_multiply(ff_activated, layer["W2"])

    # layer_output: (4096,) - enriched token vector, ready for next
    # layer

    return layer_output

# ══════════════════════════════════════════════════════════════════
# SHARED: enrich one token through all 80 layers
#
# This is the only core function needed.
# Both prefill and decode call this - the operation is identical.
#
# Input:  raw or partially-enriched token_vec (4096,)
# Output: fully context-enriched token_vec    (4096,)
# Side effect: fills kv_cache for this token at all 80 layers
# ══════════════════════════════════════════════════════════════════

def enrich_token_through_all_layers(token_vec, token_position):
    current_vec = token_vec
    for layer_idx in range(NUM_LAYERS):
        current_vec = process_token_through_one_layer(
            token_vec      = current_vec,
            layer_idx      = layer_idx,
            token_position = token_position
        )
    return current_vec

    # After 80 layers, current_vec has attended to all prior tokens
    # at every level of abstraction.  It is ready to predict.


# ══════════════════════════════════════════════════════════════════
# PREDICT NEXT TOKEN from a context-enriched token vector
#
# Input:  enriched_vec (4096,)
# Output: (next_word string, next_token_id int)
# CPU: the sorting and sampling logic runs on CPU, not GPU
# ══════════════════════════════════════════════════════════════════

SAMPLING_TEMPERATURE = 0.8
TOP_P_THRESHOLD      = 0.9

def predict_next_token(enriched_vec):

    # Project to full vocabulary: (4096,) x (4096, 50000) → (50000,)
    # GPU: 204.8M multiplications in one pass

    vocab_logits = matrix_multiply(enriched_vec, W_vocab_pred)

    # vocab_logits: 50000 raw scores
    # example top-3: ["was": 12.3, "is": 8.1, "had": 6.9]

    # Temperature: divide all logits before softmax
    # 0.8 slightly sharpens the distribution (safer than 1.0)

    temperature_scaled = [logit / SAMPLING_TEMPERATURE for logit in vocab_logits]

    # Softmax: 50000 scores → 50000 probabilities summing to 1.0

    vocab_probabilities = softmax(temperature_scaled)
    # vocab_probabilities["was"] ≈ 0.38

    # Top-P: keep only the nucleus of tokens covering
    #        TOP_P_THRESHOLD
    # CPU: sorting is sequential logic, not a parallelisable matrix
    #      op

    token_ids_by_prob = sorted(range(VOCAB_SIZE),
                          key=lambda tid: vocab_probabilities[tid],
                          reverse=True)
    cumulative     = 0.0
    candidate_ids  = []
    for token_id in token_ids_by_prob:
        cumulative += vocab_probabilities[token_id]
        candidate_ids.append(token_id)
        if cumulative >= TOP_P_THRESHOLD:
            break

    # candidate_ids: ~5-200 tokens from 50000
    # example: [id("was"), id("is"), id("has"), id("had"),
    #           id("became")]

    # Weighted random draw from candidates
    # CPU: single random number + sequential scan

    total_candidate_prob = sum(vocab_probabilities[tid] for tid in candidate_ids)
    dart = random.uniform(0.0, total_candidate_prob)
    running = 0.0
    selected_id = candidate_ids[-1]   # fallback to last candidate
    for token_id in candidate_ids:
        running += vocab_probabilities[token_id]
        if running >= dart:
            selected_id = token_id
            break

    return vocab_reverse_lookup(selected_id), selected_id

# ══════════════════════════════════════════════════════════════════
# THE INPUT
# ══════════════════════════════════════════════════════════════════

prompt_words = ["The", "animal", "didn't", "cross", "street", "it"]

# In production: tokenizer converts text → list of integer IDs
# We use words here for readability


# ══════════════════════════════════════════════════════════════════
# PHASE 1: PREFILL
#
# Process every prompt token through all 80 layers.
# Build the KV cache for all prompt tokens.
# We only need the last token's enriched vector to start generation.
#
# Why only the last token?
# We are predicting what comes AFTER the prompt.
# The last token in the prompt is the most recent context.
# Its enriched vector, after attending to all previous tokens,
# is what determines the first generated token.
#
# Cost: O(N_prompt) enrichments = 6 x 80 layers
# ══════════════════════════════════════════════════════════════════

print("PREFILL: processing 6 prompt tokens through 80 layers each...")

last_enriched_vec = None

for position, word in enumerate(prompt_words):
    token_id  = vocab_lookup(word)
    raw_vec   = embedding_table[token_id]   # (4096,) context-free
                                            # embedding

    enriched_vec = enrich_token_through_all_layers(raw_vec, position)

    # enriched_vec: (4096,) now contains context from all prior
    #                      tokens
    # At position 5 ("it"): the vector knows "it" refers to "animal"

    last_enriched_vec = enriched_vec

    # We overwrite on each step - only the last one matters for
    # prediction

# After prefill:
# kv_cache[any_layer]["K"] has 6 entries
# last_enriched_vec = "it" fully enriched over 80 layers

print(f"PREFILL DONE.  Cache has {len(kv_cache[0]['K'])} tokens per layer.")

# Output: PREFILL DONE.  Cache has 6 tokens per layer.


# ══════════════════════════════════════════════════════════════════
# PHASE 2: DECODE LOOP
#
# Generate one token at a time.
# Each iteration:
#   1. Predict next token from current enriched vector
#   2. Enrich the new token through all 80 layers
#   3. Repeat
#
# Why do we need to enrich the new token?
# The raw embedding for "was" is context-free.
# To predict what comes after "was", we need "was" to know:
#   - it is a past-tense verb
#   - it follows a pronoun that refers to "animal"
#   - the sentence has negation in it
# That context comes only after running "was" through 80 layers
# attending to everything in the KV cache.
#
# Cost per step: O(1) enrichment + O(seq_len) dot products
# ══════════════════════════════════════════════════════════════════

generated_words       = []
current_enriched_vec  = last_enriched_vec

for step in range(MAX_NEW_TOKENS):

    # ── Predict next token from the current enriched vector ────
    next_word, next_token_id = predict_next_token(current_enriched_vec)
    print(f"Step {step+1}: generated = '{next_word}'")
    # Output:
    # Step 1: generated = 'was'
    # Step 2: generated = 'too'
    # Step 3: generated = 'tired'
    # Step 4: generated = '.'
    # Step 5: generated = '<end>'

    if next_word == "<end>":
        break

    generated_words.append(next_word)

    # ── Enrich the new token so it can predict what follows ────
    # "was" starts as a context-free 4096-float embedding.
    # After enrich_token_through_all_layers, "was" has attended to
    # all 6 prompt tokens + any previously generated tokens in the
    #                       cache.
    # Only then can it sensibly predict "too".

    raw_new_token_vec     = embedding_table[next_token_id] # (4096,)
    current_enriched_vec  = enrich_token_through_all_layers(
                                raw_new_token_vec,
                                token_position = len(prompt_words) +
                                step
                            )

    print(f"  Cache size: {len(kv_cache[0]['K'])} tokens")

    # Output:
    # Step 1:  Cache size: 7   (6 prompt + 1 generated)
    # Step 2:  Cache size: 8
    # Step 3:  Cache size: 9


# ══════════════════════════════════════════════════════════════════
# RESULT
# ══════════════════════════════════════════════════════════════════

print("Prompt:    ", " ".join(prompt_words))
print("Generated: ", " ".join(generated_words))

# Output:
# Prompt:     The animal didn't cross street it
# Generated:  was too tired .
```



```python
import math
import random

# ══════════════════════════════════════════════════════════════════
# ARCHITECTURE CONSTANTS
# These six numbers define the entire model shape and parameter count.
# Changing any one changes the number of parameters and the
# capacity.
# ══════════════════════════════════════════════════════════════════

VOCAB_SIZE        = 50_000   # total tokens the model knows
TOKEN_VECTOR_DIM  = 4_096    # every token is a list of 4096 floats
ATTENTION_HEADS   = 32       # parallel attention perspectives per layer

HEAD_DIM          = 128      # TOKEN_VECTOR_DIM / ATTENTION_HEADS
FF_EXPANDED_DIM   = 16_384   # feed-forward inner width (4 *
                             # TOKEN_VECTOR_DIM)
NUM_LAYERS        = 80       # transformer layers stacked
MAX_NEW_TOKENS    = 100      # generation budget before we force-
                             # stop

# ══════════════════════════════════════════════════════════════════
# WEIGHTS  -  loaded once, frozen during inference
#
# Total parameters:
#   Per layer: (4 x 4096^2) + (2 x 4096 x 16384) = 4 x 16.7M + 2 x 67.1M= 66.8M + 134.2M = ~201M per layer
#   80 layers: ~16.1B
#   Embedding + prediction head: ~0.4B
#   Grand total: ~16.5B parameters
#
# At float16 (2 bytes per parameter): ~33 GB of GPU memory just for weights.
# ══════════════════════════════════════════════════════════════════

# embedding_table: maps each token ID to a 4096-float vector
# Shape: (50000, 4096)
# Usage: embedding_table[892] → [0.21, -0.44, ..., 1.33]  for
#       "animal"
# Loaded onto GPU.  All lookups are GPU memory reads.
embedding_table = load("embedding_table")   # (50000, 4096)

layer_weights = []
for _ in range(NUM_LAYERS):
    layer_weights.append({
        # W_Q, W_K, W_V: the three attention projections
        # Each is (4096, 4096) = 16.7M parameters
        # GPU: every matrix multiply here is 16.7M multiplications
        #      in parallel

        "W_Q": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),
        "W_K": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),
        "W_V": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),
        # W_O: mixes the 32 head outputs back into one coherent update
        # Shape: (4096, 4096) = 16.7M parameters
        "W_O": load_matrix(TOKEN_VECTOR_DIM, TOKEN_VECTOR_DIM),

        # W1: expands each token into 16384-dim feature detection space
        # Shape: (4096, 16384) = 67.1M parameters
        # GPU: 67.1M multiplications per token per layer
        "W1":  load_matrix(TOKEN_VECTOR_DIM, FF_EXPANDED_DIM),
        # W2: compresses active features back to 4096-dim token vector
        # Shape: (16384, 4096) = 67.1M parameters
        "W2":  load_matrix(FF_EXPANDED_DIM,  TOKEN_VECTOR_DIM),
    })

# W_vocab_pred: maps final token vector to scores over 50000 vocabulary tokens
# Shape: (4096, 50000) = 204.8M parameters
# Usage: token_vec (4096,) x W_vocab_pred → logits (50000,)
# GPU: 204.8M multiplications per prediction step
W_vocab_pred = load_matrix(TOKEN_VECTOR_DIM, VOCAB_SIZE)

# ══════════════════════════════════════════════════════════════════
# KV CACHE
#
# Stores K and V vectors for every token seen so far, at every layer.
# Once computed, K and V for a token never change.
# Future tokens fetch them without recomputing.
#
# Memory per token: 2 x 80 layers x 4096 dimensions x 4 bytes (FP32) ≈ 2.5 MiB
# For 1000 tokens: ≈2.4 GiB at FP32, or half that at FP16/BF16, before allocator/layout overhead.
# ══════════════════════════════════════════════════════════════════
kv_cache = []
for _ in range(NUM_LAYERS):
    kv_cache.append({
        "K": [],   # grows by 1 entry per token processed
        "V": [],   # same
    })

# After prefill of 6 prompt tokens:
# kv_cache[0]["K"] = [K_The, K_animal, K_didnt, K_cross, K_street, K_it]
# kv_cache[0]["V"] = [V_The, V_animal, V_didnt, V_cross, V_street, V_it]
# ══════════════════════════════════════════════════════════════════
# HELPER FUNCTIONS
# ══════════════════════════════════════════════════════════════════

def dot_product(vector_a, vector_b):
    """
    (N,) · (N,) → one float.  Measures alignment between two
                              vectors.

    Used in attention to score: how relevant is past token B to
                                current token A?
    Example (head 1, "it" attending to "animal"):
      vector_a = Q_it    slice (128,) = [1.0, 2.0, 3.0, ...]
      vector_b = K_animal slice (128,) = [4.0, 5.0, 6.0, ...]
      result = 1*4 + 2*5 + 3*6 + ... = high positive number
      → "it" should pay a lot of attention to "animal"

    GPU note: in real implementation, all dot products for all
              cached tokens run in a single matrix multiply on the GPU.
    """

    total = 0.0
    for i in range(len(vector_a)):
        total += vector_a[i] * vector_b[i]
    return total


def matrix_multiply(input_vector, weight_matrix):
    """
    (N,) x (N, M) → (M,).  Projects a vector into a new learned
                          space.
    Used for: W_Q, W_K, W_V, W_O, W1, W2, W_vocab_pred.

    Example (W_Q projection):
      input_vector  = token_vec for "it"  (4096,)
      weight_matrix = W_Q                 (4096, 4096)
      result        = query_vec for "it"  (4096,)
      → encodes "I am a pronoun seeking an antecedent noun"

    GPU note: this is the core operation the GPU is built for.
    16.7M multiplications, all independent, all in parallel.
    """

    num_output_dims = len(weight_matrix[0])
    num_input_dims  = len(weight_matrix)
    output_vector   = []
    for out_dim in range(num_output_dims):
        total = 0.0
        for in_dim in range(num_input_dims):
            total += input_vector[in_dim] * weight_matrix[in_dim][out_dim]
        output_vector.append(total)
    return output_vector


def softmax(raw_scores):
    """
    List of floats → list of floats summing to 1.0.
    Used twice: (1) to normalise attention scores, (2) to get token
                probabilities.

    Example (attention, "it" over 6 tokens):
      raw_scores = [0.3, 4.1, 0.5, 0.2, 0.8, 1.1]
      exponentiated = [1.35, 60.34, 1.65, 1.22, 2.23, 3.00]
      sum = 69.79
      result = [0.019, 0.864, 0.024, 0.017, 0.032, 0.043]
      → "animal" (index 1) gets 86% of the attention weight
    """
    # Subtract the maximum before exponentiation to avoid overflow.
    max_score = max(raw_scores)
    exponentiated = [math.exp(s - max_score) for s in raw_scores]
    total = sum(exponentiated)
    return [e / total for e in exponentiated]


def relu(expanded_vector):
    """
    Zeros out negative values.  Keeps positive values unchanged.

    This is the non-linearity between W1 and W2.
    Without it: W1 x W2 collapses into a single matrix.
    With it: each token activates a different subset of the 16384
             features.

    Example:
      input:  [-2.3,  0.8,  1.5, -0.1,  3.2,  0.0]
      output: [ 0.0,  0.8,  1.5,  0.0,  3.2,  0.0]
      → features 1, 2, 4 fired for this token in this context.
    """
    return [max(0.0, x) for x in expanded_vector]


def blend_value_vectors_by_attention_weights(value_vectors, attention_weights):
    """
    Weighted average of V vectors.  The payoff of attention.

    Example (head 1, "it" attending to all prior tokens):
      value_vectors    = [V_The, V_animal, V_didnt, V_cross,
                          V_street, V_it]
      attention_weights = [0.019, 0.864, 0.024, 0.017, 0.032, 0.043]
      result = 0.864*V_animal + 0.043*V_it + 0.032*V_street + ...
             ≈ mostly V_animal with small contributions from others

      The output vector is 86% "animal's value" in this head.
      This is how "it" absorbs the meaning of "animal".
    """

    output = [0.0] * len(value_vectors[0])
    for token_idx, weight in enumerate(attention_weights):
        for dim_idx in range(len(output)):
            output[dim_idx] += weight * value_vectors[token_idx][dim_idx]
    return output

# ══════════════════════════════════════════════════════════════════
# CORE FUNCTION: run one token through one transformer layer
#
# Input:
#   token_vec      (4096,) - current representation of this token
#   layer_idx      int     - which of the 80 layers we are in
#   token_position int     - position in sequence (0-indexed)
#
# Output:
#   updated_token_vec (4096,) - richer representation after this layer
#
# Side effect:
#   Adds K and V for this token to kv_cache[layer_idx]
# ══════════════════════════════════════════════════════════════════

def process_token_through_one_layer(token_vec, layer_idx, token_position):

    layer = layer_weights[layer_idx]

    # ── STEP 1: COMPUTE Q (never cached, always fresh) ────────
    # Q = "what is this token looking for right now?"
    # Used once: this token scores Q against all cached K vectors.
    # Not cached because Q is only needed in this one step.
    #
    # input:  token_vec (4096,)
    # output: query_vec (4096,)
    # example: Q for "it" encodes
    #          "pronoun seeking animate antecedent"

    query_vec = matrix_multiply(token_vec, layer["W_Q"])

    # ── STEP 2: COMPUTE K and V, SAVE TO CACHE ───────────────
    # K = "what does this token advertise about itself?"
    # V = "what will this token contribute if attended to?"
    # These are cached so future tokens can fetch without
    # recomputing.
    #
    # input:  token_vec (4096,)
    # output: key_vec (4096,), value_vec (4096,) - saved to kv_cache

    key_vec   = matrix_multiply(token_vec, layer["W_K"])
    value_vec = matrix_multiply(token_vec, layer["W_V"])

    kv_cache[layer_idx]["K"].append(key_vec)
    kv_cache[layer_idx]["V"].append(value_vec)
    # kv_cache[0]["K"] after 6 prompt tokens:
    # [K_The, K_animal, K_didnt, K_cross, K_street, K_it]

    # ── STEP 3: RUN 32 ATTENTION HEADS ────────────────────────
    # Each head works on a 128-dim slice of the 4096-dim vectors.
    # Each head independently discovers a different type of
    # relationship.
    all_head_outputs = []

    for head_idx in range(ATTENTION_HEADS):
        slice_start = head_idx * HEAD_DIM       # head 1: 128
        slice_end   = slice_start + HEAD_DIM    # head 1: 256

        # Slice this head's 128 dims from the 4096-dim query
        head_query = query_vec[slice_start:slice_end]   # (128,)

        # Score this token's query against every cached key
        # Result: one relevance score per cached token
        #
        # Example (head 1, processing "it", cache has 6 tokens):
        #   score for "The"    = 0.3   (low)
        #   score for "animal" = 4.1   (high - pronoun + animate
        #    noun)
        #   score for "didn't" = 0.5
        #   score for "cross"  = 0.2
        #   score for "street" = 0.8
        #   score for "it"     = 1.1   (self-attention)

        num_cached = len(kv_cache[layer_idx]["K"])
        raw_attention_scores = []
        for past_idx in range(num_cached):
            cached_key_slice = kv_cache[layer_idx]["K"][past_idx][slice_start:slice_end]
            # Scaled dot-product attention: divide by sqrt(head dimension).
            # Without this, score magnitudes grow with dimension and softmax
            # can become overly peaked.
            score = dot_product(head_query, cached_key_slice) / math.sqrt(HEAD_DIM)
            raw_attention_scores.append(score)

        # raw_attention_scores = [0.3, 4.1, 0.5, 0.2, 0.8, 1.1]

        # Softmax: raw scores → weights summing to 1
        # [0.3, 4.1, ...] → [0.019, 0.864, 0.024, 0.017, 0.032,
        #                    0.043]
        attention_weights = softmax(raw_attention_scores)

        # Blend V vectors by attention weights
        # Result ≈ 0.864 * V_animal + 0.043 * V_it + ...
        cached_value_slices = [
            kv_cache[layer_idx]["V"][past_idx][slice_start:slice_end]
            for past_idx in range(num_cached)
        ]
        head_output = blend_value_vectors_by_attention_weights(
            cached_value_slices, attention_weights)
        # head_output: (128,) - this head's conclusion about "it"

        all_head_outputs.append(head_output)

    # ── STEP 4: CONCATENATE HEADS + W_O ──────────────────────
    # Flatten 32 x (128,) → (4096,)
    # W_O learns to blend the 32 independent head conclusions.

    concatenated_heads = []
    for head_output in all_head_outputs:
        concatenated_heads.extend(head_output)
    # concatenated_heads: (4096,) = all 32 heads side by side

    # W_O: every output dim can draw from any of the 32 heads
    # input:  concatenated_heads (4096,)
    # output: attention_output   (4096,)  - the fused attention
    # result

    attention_output = matrix_multiply(concatenated_heads, layer["W_O"])

    # ── STEP 5: FEED-FORWARD NETWORK ─────────────────────────
    # Each token thinks alone here.  No cross-token communication.
    # W1 expands to detect features.  ReLU silences inactive ones.
    # W2 compresses the active features into an update vector.
    #
    # W1: (4096, 16384) - 16384 feature detectors
    # example activations after ReLU:
    #   neuron 44 fires  → "this token was resolved by a pronoun"
    #   neuron 1200 zero → "this is not a country name"

    ff_expanded  = matrix_multiply(attention_output, layer["W1"])
    # ff_expanded: (16384,)  values: any range, positive and
    # negative

    ff_activated = relu(ff_expanded)

    # ff_activated: (16384,)  negatives zeroed, positives kept
    # only the features that fired for this token survive

    # W2: (16384, 4096) - distil active features into an update
    layer_output = matrix_multiply(ff_activated, layer["W2"])

    # Simplification: residual connections and layer normalisation
    # are omitted from this teaching sketch. Real Transformer blocks
    # require them (with ordering depending on the model variant).
    return layer_output

# ══════════════════════════════════════════════════════════════════
# SHARED: enrich one token through all 80 layers
#
# This is the only core function needed.
# Both prefill and decode call this - the operation is identical.
#
# Input:  raw or partially-enriched token_vec (4096,)
# Output: fully context-enriched token_vec    (4096,)
# Side effect: fills kv_cache for this token at all 80 layers
# ══════════════════════════════════════════════════════════════════

def enrich_token_through_all_layers(token_vec, token_position):
    current_vec = token_vec
    for layer_idx in range(NUM_LAYERS):
        current_vec = process_token_through_one_layer(
            token_vec      = current_vec,
            layer_idx      = layer_idx,
            token_position = token_position
        )
    return current_vec
    # After 80 layers, current_vec has attended to all prior tokens
    # at every level of abstraction.  It is ready to predict.


# ══════════════════════════════════════════════════════════════════
# PREDICT NEXT TOKEN from a context-enriched token vector
#
# Input:  enriched_vec (4096,)
# Output: (next_word string, next_token_id int)
# CPU: the sorting and sampling logic runs on CPU, not GPU
# ══════════════════════════════════════════════════════════════════

SAMPLING_TEMPERATURE = 0.8
TOP_P_THRESHOLD      = 0.9

def predict_next_token(enriched_vec):

    # Project to full vocabulary: (4096,) x (4096, 50000) → (50000,)
    # GPU: 204.8M multiplications in one pass

    vocab_logits = matrix_multiply(enriched_vec, W_vocab_pred)

    # vocab_logits: 50000 raw scores
    # example top-3: ["was": 12.3, "is": 8.1, "had": 6.9]

    # Temperature: divide all logits before softmax
    # 0.8 sharpens the distribution relative to 1.0; it does not make output safer or more correct.

    temperature_scaled = [logit / SAMPLING_TEMPERATURE for logit in vocab_logits]

    # Softmax: 50000 scores → 50000 probabilities summing to 1.0

    vocab_probabilities = softmax(temperature_scaled)
    # vocab_probabilities["was"] ≈ 0.38

    # Top-P: keep only the nucleus of tokens covering
    #        TOP_P_THRESHOLD
    # CPU: sorting is sequential logic, not a parallelisable matrix
    #      op

    token_ids_by_prob = sorted(range(VOCAB_SIZE),
                          key=lambda tid: vocab_probabilities[tid],
                          reverse=True)
    cumulative     = 0.0
    candidate_ids  = []
    for token_id in token_ids_by_prob:
        cumulative += vocab_probabilities[token_id]
        candidate_ids.append(token_id)
        if cumulative >= TOP_P_THRESHOLD:
            break
    # candidate_ids: ~5-200 tokens from 50000
    # example: [id("was"), id("is"), id("has"), id("had"),
    #           id("became")]

    # Weighted random draw from candidates
    # CPU: single random number + sequential scan

    total_candidate_prob = sum(vocab_probabilities[tid] for tid in candidate_ids)
    dart = random.uniform(0.0, total_candidate_prob)
    running = 0.0
    selected_id = candidate_ids[-1]   # fallback to last candidate
    for token_id in candidate_ids:
        running += vocab_probabilities[token_id]
        if running >= dart:
            selected_id = token_id
            break

    return vocab_reverse_lookup(selected_id), selected_id


# ══════════════════════════════════════════════════════════════════
# THE INPUT
# ══════════════════════════════════════════════════════════════════

prompt_words = ["The", "animal", "didn't", "cross", "street", "it"]
# In production: tokenizer converts text → list of integer IDs
# We use words here for readability


# ══════════════════════════════════════════════════════════════════
# PHASE 1: PREFILL
#
# Process every prompt token through all 80 layers.
# Build the KV cache for all prompt tokens.
# We only need the last token's enriched vector to start generation.
#
# Why only the last token?
# We are predicting what comes AFTER the prompt.
# The last token in the prompt is the most recent context.
# Its enriched vector, after attending to all previous tokens,
# is what determines the first generated token.
#
# Cost: O(N_prompt) enrichments = 6 x 80 layers
# ══════════════════════════════════════════════════════════════════

print("PREFILL: processing 6 prompt tokens through 80 layers each...")

last_enriched_vec = None

for position, word in enumerate(prompt_words):
    token_id  = vocab_lookup(word)
    raw_vec   = embedding_table[token_id]   # (4096,) context-free
                                            # embedding
    # Simplification: this sketch omits positional embeddings / RoPE.
    # A real decoder must inject position information before attention.

    enriched_vec = enrich_token_through_all_layers(raw_vec, position)

    # enriched_vec: (4096,) now contains context from all prior
    #                      tokens
    # At position 5 ("it"): the vector knows "it" refers to "animal"

    last_enriched_vec = enriched_vec
    # We overwrite on each step - only the last one matters for
    # prediction

# After prefill:
# kv_cache[any_layer]["K"] has 6 entries
# last_enriched_vec = "it" fully enriched over 80 layers

print(f"PREFILL DONE.  Cache has {len(kv_cache[0]['K'])} tokens per layer.")

# Output: PREFILL DONE.  Cache has 6 tokens per layer.


# ══════════════════════════════════════════════════════════════════
# PHASE 2: DECODE LOOP
#
# Generate one token at a time.
# Each iteration:
#   1. Predict next token from current enriched vector
#   2. Enrich the new token through all 80 layers
#   3. Repeat
#
# Why do we need to enrich the new token?
# The raw embedding for "was" is context-free.
# To predict what comes after "was", we need "was" to know:
#   - it is a past-tense verb
#   - it follows a pronoun that refers to "animal"
#   - the sentence has negation in it
# That context comes only after running "was" through 80 layers
# attending to everything in the KV cache.
#
# Cost per step: O(1) enrichment + O(seq_len) dot products
# ══════════════════════════════════════════════════════════════════

generated_words       = []
current_enriched_vec  = last_enriched_vec

for step in range(MAX_NEW_TOKENS):

    # ── Predict next token from the current enriched vector ────
    next_word, next_token_id = predict_next_token(current_enriched_vec)
    print(f"Step {step+1}: generated = '{next_word}'")
    # Output:
    # Step 1: generated = 'was'
    # Step 2: generated = 'too'
    # Step 3: generated = 'tired'
    # Step 4: generated = '.'
    # Step 5: generated = '<end>'

    if next_word == "<end>":
        break

    generated_words.append(next_word)
    # ── Enrich the new token so it can predict what follows ────
    # "was" starts as a context-free 4096-float embedding.
    # After enrich_token_through_all_layers, "was" has attended to
    # all 6 prompt tokens + any previously generated tokens in the
    # cache.
    # Only then can it sensibly predict "too".

    raw_new_token_vec     = embedding_table[next_token_id] # (4096,)
    current_enriched_vec  = enrich_token_through_all_layers(
                                raw_new_token_vec,
                                token_position = len(prompt_words) +
                                step
                            )

    print(f"  Cache size: {len(kv_cache[0]['K'])} tokens")

    # Output:
    # Step 1:  Cache size: 7   (6 prompt + 1 generated)
    # Step 2:  Cache size: 8
    # Step 3:  Cache size: 9


# ══════════════════════════════════════════════════════════════════
# RESULT
# ══════════════════════════════════════════════════════════════════

print("Prompt:    ", " ".join(prompt_words))
print("Generated: ", " ".join(generated_words))

# Output:
# Prompt:     The animal didn't cross street it
# Generated:  was too tired .
```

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

The relative price of input and output tokens is provider- and model-specific and changes over time. Treat any price comparison as a dated example, not a general property of inference. Check the provider's current pricing and any cached-input rates before estimating a bill.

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
- In a stateless chat-completions-style API, the application commonly sends the relevant conversation history again on each request. Stateful APIs, server-managed conversations, truncation, summarisation and prompt caching can change what is transmitted, recomputed and billed.

**Why?**

- The model weights do not automatically retain a private conversational state between independent requests. An application can preserve state by sending history, using a stateful conversation API, or retrieving stored context.
- To maintain conversation context, the client (your app, your chat interface) must re-send the full history each time.
- The application or API reconstructs the relevant context for each turn; the exact state and cache behaviour depends on the interface.

```text
  Turn 1:
  ─────────────────────────────────────────────────────
  You send:    "What is the KV cache?"                     12 tokens
  Model reply: "The KV cache stores the Key and Value vectors for all tokens seen so far..."                     80 tokens

  Input billed:  12
  Output billed: 80
  Running total: 92 tokens

  Turn 2:
  ─────────────────────────────────────────────────────
  You send:
    [Turn 1 user message:  12 tokens]   ← re-sent in full
    [Turn 1 model reply:   80 tokens]   ← re-sent in full
    [Turn 2 user message:  "Why does output cost more?"]
                           8 tokens
  Total input this call:   12 + 80 + 8 = 100 tokens
  Model reply:             "Output requires sequential..."  60 tokens

  Input billed:  100
  Output billed: 60
  Running total: 92 + 160 = 252 tokens

  Turn 3:
  ─────────────────────────────────────────────────────
  You send:
    [Turn 1 user:    12]
    [Turn 1 model:   80]
    [Turn 2 user:     8]
    [Turn 2 model:   60]
    [Turn 3 user:   "So a long chat gets expensive?"]  9 tokens
  Total input this call:   12 + 80 + 8 + 60 + 9 = 169 tokens
  Model reply:             "Yes, exactly..."            40 tokens

  Input billed:  169
  Output billed: 40
  Running total: 252 + 209 = 461 tokens
```



**The pattern:**

- If every turn appends a fixed-size user message and reply and the full history is resent, cumulative input tokens grow quadratically with the number of turns. This is an assumption of the example, not a universal property of every conversation API.
- Each new turn re-pays for every token in the history.
- Output tokens grow only linearly (each reply is new).
- In a long conversation, input tokens dominate the bill even though output tokens are priced higher per unit.

---

### The Compounding Arithmetic - A Full Conversation

```text
  Assume: each user message = U tokens, each model reply = R tokens.

  Turn N input token count:
    (N-1) x (U + R)  ← all prior turns re-sent
    + U              ← this turn's user message
    = (N-1)(U+R) + U

  Turn N output token count: R

  Cumulative input tokens after N turns:
    Sum from turn 1 to N of [(k-1)(U+R) + U]
    = N*U + (U+R) * N*(N-1)/2
    ≈ (U+R) * N^2 / 2   for large N

  This is O(N^2) in the number of turns.

  Example: U=50, R=200, 20 turns:
    Total input  ≈ (50+200) * 20*19/2 = 250 * 190 = 47,500 tokens
    Total output ≈ 200 * 20 = 4,000 tokens

    Input is 11x the output in raw token count,
    even though each reply is 4x longer than each question.

  At $3/M input and $12/M output:
    Input cost:  47,500 * $3/1M   = $0.14
    Output cost: 4,000  * $12/1M  = $0.05
    Total: $0.19 for a 20-turn conversation

  Same conversation but 100 turns:
    Total input  ≈ 250 * 100*99/2 = 1,237,500 tokens
    Total output ≈ 200 * 100 = 20,000 tokens
    Input cost:  $3.71
    Output cost: $0.24
    Total: $3.95 - 20x more expensive than 20 turns
    But only 5x more turns.  Quadratic growth in action.
```



---

### System Prompts - The Hidden Token Tax

Most production deployments include a system prompt - *a set of instructions sent before the user message on every single API call.*

- "You are a helpful assistant. Always respond in formal English. Never reveal internal data. Here are the company guidelines: ..."

```text
  System prompt: 500 tokens
  Conversation history: grows turn by turn

  Turn 1 input:  500 (system) + 12 (user) = 512 tokens
  Turn 2 input:  500 (system) + 12 + 80 + 8 = 600 tokens
  Turn 10 input: 500 (system) + 9 turns of history + current message = 500 + ~2250 + ~50 = 2800 tokens

  The system prompt is a fixed overhead on every call.
  500-token system prompt on 1 million API calls:
  = 500 million input tokens just from the system prompt
  = $500-2500 in extra costs depending on pricing tier
```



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
- Some serving systems can retain and reuse KV state for an eligible prefix across requests; whether they do so depends on the provider's caching implementation and retention policy.
- On the next call, match the repeated prefix, skip recomputation.
- Cached input may be billed at a lower rate, but the discount and cache-write rules vary by provider, model and API. Check current pricing rather than relying on a fixed percentage.
- GPU does much less work.

*Anthropic, OpenAI, and Google all offer some form of prompt caching.*

The cached-input discount is provider-specific and does not necessarily equal the exact fraction of GPU work saved:

- no prefill = ***no W\_Q/W\_K/W\_V/W1/W2 passes*** = fraction of the compute.

To benefit from caching:

- Keep the system prompt and prior history at the *FRONT* of the input.
- Prompt caching generally depends on a matching eligible prefix and provider-specific cache rules. Stable prefixes improve reuse, but cache hits are not guaranteed; cache lifetime, routing, model, tools and breakpoint rules matter.
- Only the new content at the end needs fresh computation.

---

### Context Window Limits - Why They Matter Economically

- *Every model has a maximum context window - the largest number of tokens it can process in one call.*
- A context window is a model/API limit, not simply a hardware limit. Memory and compute constrain practical serving, but supported context length is determined by the model and serving stack.

```text
  KV cache memory per token:
  2 (K and V) x 80 layers x 4096 dims x 2 bytes (float16) = 1.3 MB per token

  Context window sizes and their KV cache memory cost:
  8K  tokens  →   10 GB   (fits on one A100 with the model weights)
  32K tokens  →   40 GB   (tight even on an A100)
  128K tokens →  160 GB   (requires multiple GPUs for KV cache alone)
  1M  tokens  →  1.25 TB  (GPU cluster, very expensive)
```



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
- The relative speed depends on the CPU, GPU, precision, batch size, memory layout and kernel implementation. A large matrix multiplication is typically much better suited to GPU throughput, but there is no universal 1000× ratio.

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

### Operations Often Orchestrated by the CPU (Implementation-Dependent)

**1.** ***vocab\_lookup(word) and vocab\_reverse\_lookup(token\_id)***

- Dictionary lookups.
- Sequential, logic-heavy.
- A simple reference implementation can do this on the CPU; production tokenizers and serving stacks may use optimized native or accelerator-backed paths.

**2.** ***The top-P sorting and candidate selection***

- Sorting 50000 probabilities.
- Iterating to find the nucleus.
- Control-flow heavy.
- A Python reference implementation can sort on the CPU. Production inference engines may use GPU kernels or fused sampling operations.

**3.** ***random.uniform() and the dart-throw sampling***

- Single random number generation.
- Sampling may run on the CPU or GPU, depending on the serving runtime and batching strategy.

**4.** ***The outer Python for loops (over layers, over tokens)***

- Orchestration.
- Scheduling which GPU operation to run next.
- CPU drives, GPU executes.

**5.** ***Tokenization (splitting your text into token IDs)***

- String processing.
- CPU is fine.

In production inference frameworks (vLLM, TensorRT-LLM, llama.cpp),

- Host-side orchestration is kept thin; sampling and tokenization placement varies by runtime.

*In this Python sketch, sampling runs on the CPU. Production runtimes often fuse or execute sampling filters on the GPU; placement depends on batch size, framework, hardware and serving design.*

*The bottleneck depends on batch size, sequence length, model size, hardware and serving strategy. Decode can be memory-bandwidth-bound at low batch sizes; prefill and larger batches can be compute-bound, while CPU, networking or scheduling can also dominate.*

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

```text
  Xavier / Glorot initialisation:
  W_Q[i][j] = random_normal(mean=0, std=sqrt(1 / TOKEN_VECTOR_DIM))
             = random_normal(mean=0, std=sqrt(1 / 4096))
             = random_normal(mean=0, std=0.0156)

  Example values in W_Q at the start of training:
  [ 0.012, -0.008,  0.021, -0.003,  0.017, -0.011,  0.009,  0.024, ...]
```



**Why this scale?**

- The appropriate scale depends on fan-in, fan-out, activation functions, residual paths and depth. A single variance argument does not guarantee stable variance through an 80-layer Transformer.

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

```text
Training text: "The animal didn't cross the street because it was tired."

Training samples auto-generated from this one sentence:
  Input: ["The"]                         → target: "animal"
  Input: ["The", "animal"]               → target: "didn't"
  Input: ["The", "animal", "didn't"]    → target: "cross"
  Input: [..., "cross"]                  → target: "the"
  ... and so on for every position.
```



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

The model can compute logits for all positions in one forward pass while a causal mask prevents each position from seeing future tokens. Ground-truth preceding tokens are supplied as inputs (teacher forcing).

This is critical:

- ALL token vectors are computed through ALL 80 layers simultaneously.
- ALL Q, K, V for all tokens are computed at once.
- There is nothing to cache. Nothing is sequential.
- The entire sentence is represented as a sequence of token vectors, with a causal mask preventing future-token information from leaking into earlier positions.
- Without teacher forcing: 8 sequential forward passes.
- With teacher forcing: 1 forward pass, all 8 in parallel.
- Teacher forcing allows the model to compute predictions for all positions in parallel in a training forward pass, subject to causal masking. This removes the token-by-token generation dependency; it does not imply a 2048× wall-clock speedup.

*Autoregressive decoding is sequential across newly generated tokens. Teacher-forced training can process positions in parallel using causal masking; the two modes have different execution patterns.*

- No KV cache needed. Everything recomputed fresh.

**The cost of "no cache".**

- In training, because all positions are processed simultaneously, you must hold all intermediate activations (all Q, K, V for all tokens, at all 80 layers, for all sequences in the batch) in memory at the same time.
- Training must retain or recompute activations needed for backpropagation. Activation memory depends on batch size, sequence length, architecture, precision, checkpointing and parallelism; it is not simply all Q, K and V tensors kept uncompressed at once.
- This is why training requires clusters of hundreds of GPUs with fast interconnects, while inference can run on a single GPU.

---

### The Loss - Measuring How Wrong the Model Is

```text
 At position 2 (predicting "cross" given ["The", "animal", "didn't"]):

  Model output probabilities (top 5):
    "cross"  → 0.42   ← correct answer
    "walk"   → 0.21
    "jump"   → 0.11
    "swim"   → 0.08
    "run"    → 0.07

  Loss = -log(0.42) = 0.87 ← lower is better
                        ← perfect prediction: -log(1.0) = 0.0
                        ← completely wrong:   -log(0.001) = 6.9

  If the model were very wrong:
    "cross"  → 0.01
  
Loss = -log(0.01) = 4.60 ← much higher, much stronger gradient 
                           signal
```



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

```text
  Gradient of weight W[i][j]:
    positive gradient → increasing W[i][j] increases the loss → decrease it
    negative gradient → increasing W[i][j] decreases the loss → increase it

  Weight update (gradient descent):
    W[i][j] = W[i][j] - learning_rate * gradient[i][j]
    learning_rate = 0.0001 (typical)

  This update is applied to every weight in every matrix:
  W_Q, W_K, W_V, W_O, W1, W2, W_vocab_pred, embedding_table.
  All ~16.5 billion of them.  Simultaneously.  Per training step.
```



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

- Inference KV-cache memory scales with context length, KV-head count, layer count and cache dtype; use the formula above rather than one universal GB figure.
- Training activation memory depends on batch/sequence shape, precision, architecture, activation checkpointing and parallelism. The raw activation footprint can be very large, but it is not accurately captured by one fixed number.

4. **Compute comparison**

The FLOPs for inference and training depend on the model's actual architecture, sequence length, batch size, precision and implementation. The figures above are not sufficiently derived to support a reliable per-token or per-training-run estimate, so they should not be treated as benchmarks.

A GPU's advertised peak TFLOPS is also not sustained application throughput. A credible training-time or cost estimate needs a stated workload, achieved utilisation, parallelism strategy, communication overhead, checkpointing and hardware pricing.

The qualitative distinction remains: inference repeatedly runs forward passes to serve requests; training runs forward and backward passes over large batches and updates the weights.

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


---
