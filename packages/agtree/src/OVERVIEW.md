# Parsing pipeline overview

The pipeline parser is structured as three sequential stages:

```text
source string
    │
    ▼
 Tokenizer          (src/tokenizer/)
    │  Tokenizer output — typed-array token stream (types, ends, tokenCount)
    ▼
 Parser             (src/structural/)
    │  ctx.data — flat Int32Array of source offsets
    ▼
 AST builder        (src/ast-builder/)
    │
    ▼
 AST node
```

All three stages share the same pre-allocated buffers that are reused across
calls. Most heap allocations happen in the final AST builder stage, when AST
objects and their `value` strings are created. Some structural parsers also create
helper values that do not become a part of the AST, e.g. a view of the buffer or a
short array.

> The v5 pipeline API is documented in the [package README](../README.md#quick-start).

---

## Benefits & Design Rationale

### The Old Approach (Tokenizer → AST Parser)

Previously, the parser went directly from tokens to AST nodes:

```text
source → Tokenizer → AST Parser → AST node
                     ↑
                     allocates strings & objects immediately
```

**Problems:**

- **Wasteful allocations**: Every parse created strings and objects, even for rules you might filter out
- **No classification without an AST**: Couldn't determine rule type without building the full AST
- **Memory pressure**: Parsing 100,000+ filter rules allocated millions of temporary objects
- **No structural validation**: Syntax errors only discovered during AST construction
- **Poor cache locality**: Scattered object allocations across heap

### Why the Structural Parser Layer?

The structural parser solves these problems by inserting a **structural analysis**
stage, which allocates little, between tokenization and AST building:

```text
source → Tokenizer → Parser → AST builder → AST node
                     ↑          ↑
                     offsets    AST objects
```

**Key Benefits:**

1. **Rule classification without an AST**
   - Know rule type (Comment/Network/Cosmetic) before any AST node is created
   - Can filter/skip rules before building AST
   - Essential for processing large filter lists efficiently

2. **Memory efficiency**
   - Stages 1-2 reuse the same buffers across all rules
   - Few allocations before stage 3, which runs only for rules you actually need
   - Reduces GC pressure for large filter lists

3. **Structural validation before the AST**
   - Catch syntax errors during parse (cheap)
   - Avoid building invalid ASTs (expensive)
   - Better error messages with source offsets ready

4. **Better cache locality**
   - Flat `Int32Array` buffer vs scattered heap objects
   - Sequential access patterns vs pointer chasing
   - V8 can optimize hot loops more aggressively

5. **Separation of concerns**
   - Tokenizer: character classification
   - Parser: structural boundaries
   - AST builder: semantic object construction
   - Each stage is simpler and easier to maintain

6. **Flexible consumption**
   - Some use cases only need classification (no AST needed)
   - Others need full AST for transformation
   - Parser stage enables both without waste

7. **Sub-range composition**
   - All structural parsers accept `(ctx, startTi, endTi, dataOffset)` params
   - Enables composing parsers over token sub-ranges without re-tokenizing
   - High-level parsers expose `parseRange()` for caller-supplied contexts

---

## 1. Tokenizer

**File:** `tokenizer/tokenizer.ts`

Scans the raw source string character-by-character and classifies spans into
token types (`Letter`, `Comma`, `OpenParen`, `Whitespace`, …).

Output is written into the tokenizer's own arrays:

```typescript
Tokenizer {
  tokenCount: number       — how many tokens were produced
  types:  Uint8Array       — TokenType per token
  ends:   Uint32Array      — exclusive source end of each token
}
```

Token **starts** are implicit: `token[i].start = token[i-1].end` (or 0 for
the first token). Storing only ends halves the memory required and the first
start is always derivable.

The same `Tokenizer` instance is reused across calls — both typed arrays are
overwritten in-place each time.

A plain network rule, e.g. `||example.com^`, usually skips this stage and the next
one. Such a rule ends with a `^`, does not start with a `!` and has no `$`, `#` or
line break. `PlainNetworkRuleFastPath` writes the same `ctx.data` directly from the
text, and `ctx.tokenCount` is `0`. The rule still has its tokens if it is longer
than the token buffer, with the `ignoreNetwork` option, and in `parseRange()`.

---

## 2. Structural Parser

**Files:** `structural/`, `parser/css/`

Walks the token stream and identifies the structural boundaries of a rule —
where the directive name starts, where parameters end, etc. — **without**
building AST nodes.

Results are written into a flat `Int32Array` called `ctx.data`, using fixed
slot offsets that are defined per rule type as named constants.

### ParserContext

```typescript
ParserContext {
  source:     string       — original source string (read-only)
  types:      Uint8Array   — token types (from tokenizer)
  ends:       Uint32Array  — token ends  (from tokenizer)
  tokenCount: number       — 0 if the rule was read without tokens
  data:       Int32Array   — output: structural indices
  status:     0 | 1 | 2    — 0 = success, 1 = capacity overflow (grow:false), 2 = hard-cap overflow
  maxDomains: number       — domain records that fit in `data`
  maxMods:    number       — modifier records that fit in `data`
}
```

A single `ParserContext` is created once and reused. `initParserContext`
rebinds the tokenizer arrays and resets `status`. For a rule without tokens it
gets `null` instead of the tokenizer and only sets `tokenCount` to `0`, so `types`
and `ends` still have the tokens of an older rule. It does **not** clear `data`:
the buffer contents are undefined on entry, and every slot a parser reads must be
written by that parse.

### ctx.data layout (example: preprocessor comment)

Each rule type reserves a fixed region of `ctx.data`. For example, a
`!#directive params` comment writes:

```text
data[0]  KIND          — CommentKind discriminator
data[1]  NAME_START    — source offset where directive name starts
data[2]  NAME_END      — source offset where directive name ends
data[3]  PARAMS_START  — source offset where params start (-1 if absent)
data[4]  PARAMS_END    — source offset where params end
```

Specialised directives share the remaining slots with an embedded sub-buffer.
For example, `!#if` embeds a flat logical-expression node tree starting at
`data[5]`, and `!#safari_cb_affinity` embeds a flat parameter-list at the
same offset (they are mutually exclusive, so they share the region).

### Parser API: `parse()`, `parseRange()`, and the two-phase reader surface

The single consumer-facing pipeline (`RuleParserPipeline`) exposes three
consumer entry points:

- **`parse(source, options?)`** — the common case. Runs the full pipeline on
  `source` internally, returning an AST node.
- **`parseStructural(source, options?)`** — classifies `source` and fills
  `ctx.data` without building an AST. It returns a `StructuralParseResult` (`kind`,
  `isHostCandidate`, and the populated shared `ctx`), which callers can feed to
  `parseFromCurrentCtx` to build the AST without re-tokenizing/re-parsing.
  This is the two-phase path used for AST-free (reduced-allocation)
  materialization of high-volume rule kinds.
- **`parseRange(ctx, startTi, endTi, dataOffset, options?)`** — for callers
  that have already tokenized and want to parse a sub-range of tokens,
  optionally writing into a non-zero region of `ctx.data`. Cosmetic rules
  require `dataOffset === 0` and throw otherwise.

The two-phase flow is complemented by encapsulated structural readers —
`CosmeticRuleDataReader` and `NetworkRuleDataReader` — that expose semantic
getters over `ctx.data` without leaking the buffer layout:

```typescript
import { CosmeticRuleDataReader, RuleParserPipeline } from '@adguard/agtree';

const pipeline = new RuleParserPipeline();
const { ctx } = pipeline.parseStructural('example.org##.ad');
const reader = new CosmeticRuleDataReader(ctx, 0);

reader.exception;       // false
reader.separatorKind;   // CosmeticRuleSeparatorKind.ElementHiding
reader.getBody();       // '.ad'
reader.getDomains();    // [{ value: 'example.org', exception: false }]
```

Readers borrow the pipeline's buffers: consume all fields and discard the
reader before reusing the pipeline (see the class documentation). This is
enforced, not advisory — every getter compares the context's `generation` with
the one captured at construction and throws once the context has been reused
by another parse (or by `reset()`).

All structural parser methods accept `(ctx, startTi?, endTi?, dataOffset?)`
with sensible defaults so existing call sites continue to work unchanged.

### Dispatcher chain

```text
StructuralRuleParser.parse(ctx, startTi?, endTi?, dataOffset?)
  └── RuleClassifier  →  Comment / Network / Cosmetic
        ├── CommentParser.parse(ctx, startTi?, endTi?, dataOffset?)
        │     └── dispatches to: SimpleCommentParser
        │                        PreprocessorCommentParser
        │                          └── LogicalExpressionParser  (!#if)
        │                          └── ParameterListParser      (!#safari_cb_affinity)
        │                        HintCommentParser
        │                        MetadataCommentParser
        │                        AgentCommentParser
        ├── Cosmetic: parseCommonCosmeticHeader() reads the part before the body.
        │     The separator and the body select the parser of the body:
        │           ElementHidingParser     (also uBO modifiers)
        │           AdgCssInjectionParser
        │           ScriptletBodyParser
        │           AdgHtmlFilteringParser
        │           UboHtmlFilteringParser
        │           none                    (JS injection, and HTML filtering without
        │                                    `parseHtmlFilteringRuleBodies`)
        └── NetworkRuleParser.parse(ctx, startTi?, endTi?, dataOffset?)
              └── ModifierListParser
                    └── ModifierParser  (×N)
```

For a plain network rule, `PlainNetworkRuleFastPath` usually replaces this chain.

Each structural parser reads tokens and writes integer offsets. Some of them also
create helper values, see the first of the [design rules](#design-rules).

---

## 3. AST Builder

**Files:** `ast-builder/`

Reads `ctx.data` (the pre-filled offset map) together with the original
source string and creates the final AST nodes. **This is the stage that creates
the objects and the strings of the AST.**

```typescript
// Example — building a Value node from a parser slot:
const value: Value = {
    type: 'Value',
    value: source.slice(start, end),   // ← the string is created here
};
```

The dispatcher mirrors the structural parser:

```text
RuleParserPipeline.parse(source, options?)
  └── RuleAstBuilder.build(ctx, kind, start, end, options?)
        ├── kind === Comment  →  CommentAstBuilder
        │     └── dispatches on ctx.data[0] (CommentKind) to:
        │           SimpleCommentAstBuilder
        │           PreprocessorCommentAstBuilder
        │             └── LogicalExpressionAstBuilder  (!#if)
        │             └── ParameterListAstBuilder       (!#safari_cb_affinity)
        │           HintCommentAstBuilder
        │           MetadataCommentAstBuilder
        │           AgentCommentAstBuilder
        ├── kind === Cosmetic  →  dispatches on the separator and the flags to:
        │     ElementHidingAstBuilder
        │     CssInjectionAstBuilder
        │     UboCssInjectionAstBuilder
        │     ScriptletInjectionAstBuilder
        │     HtmlFilteringAstBuilder
        │     JsInjectionAstBuilder
        └── kind === Network  →  NetworkRuleAstBuilder
              │                    (HostRuleAstBuilder with `parseHostRules`)
              └── ModifierListAstBuilder
                    └── ModifierAstBuilder (×N)
```

---

## How the three stages fit together

```typescript
// Allocate once, reuse forever — RuleParserPipeline owns the tokenizer + context
import { RuleParserPipeline } from '@adguard/agtree';

const parser = new RuleParserPipeline({ tokenCapacity: 1024, itemCapacity: 64 });

// Per rule (hot path — few allocations until stage 3)
const ast = parser.parse(source, options);   // all stages run inside
```

For advanced callers that need manual control over the pipeline:

```typescript
import { Tokenizer } from './tokenizer/tokenizer';
import { createParserContext, initParserContext } from './structural/context';
import { StructuralRuleParser, RuleKind } from './structural/rule';
import { CommentAstBuilder } from './ast-builder/comment/comment';

// Allocate once
const tokenizer = new Tokenizer(1024);
const ctx = createParserContext(1024, 64);

// Per rule
tokenizer.setSource(source);                    // stage 1: tokenize
initParserContext(ctx, source, tokenizer);       // bind tokenizer output
const kind = StructuralRuleParser.parse(ctx);  // stage 2: structural parse
if (kind === RuleKind.Comment) {
    const ast = CommentAstBuilder.parse(ctx, 0, options); // stage 3
}
```

The `RuleParserPipeline` class wraps this loop and owns the reusable buffers, so
callers only see a single `parse(source)` method. It also tries
`PlainNetworkRuleFastPath` before the first stage.

---

## Design Rules

These invariants apply to every parser in this package. AI agents and new
contributors **must** follow all of them when adding or modifying parsers.

1. **No copies of the text in stages 1 and 2.**
   The tokenizer and structural parser stages MUST NOT copy the text of a rule or
   allocate for every token, and SHOULD NOT create objects for a usual rule. The
   offsets go into the pre-allocated `ctx.data` buffer. Some rules need helper
   values. For example, there is a scanner for a CSS block, and
   `collectRegexValueRegions()` creates an array for some rules with a regexp
   value. There are more examples in
   [`structural/README.md`](structural/README.md#heap-allocations).

2. **Buffers grow on demand up to a hard cap.**
   Buffers are allocated at construction with a caller-chosen capacity. If a
   rule exceeds the buffer and `grow` is `true` (the default), `growCtxRegion`
   doubles the affected region up to the hard cap defined in `src/limits.ts`.
   When the hard cap is reached `ctx.status = 2` and `ctx.overflowRegion` are
   set; the pipeline parser then throws `CapacityOverflowError`. When
   `grow: false`, the old behaviour is preserved: `ctx.status = 1` is set and a
   generic error is thrown.

3. **No static singletons for pipeline parsers.**
   Classes that own a `Tokenizer` and `ParserContext`, such as
   `RuleParserPipeline`, MUST be instance-based. Static `readonly tokenizer` /
   `readonly ctx` fields are forbidden on these classes.

4. **Capacity overflow signals via `ctx.status`, not exceptions.**
   When the number of records exceeds the allocated capacity (e.g., too many
   domains or modifiers), structural parsers call `growCtxRegion(ctx, region,
   needed)` if `ctx.grow` is `true`, where `needed` is the number of the needed
   records or slots. On success parsing continues normally. If
   growth is disabled or the hard cap is reached, set `ctx.status = 1` or `2`
   (respectively) and return immediately. Pipeline parsers inspect `ctx.status`
   after each structural parse and throw accordingly — `CapacityOverflowError`
   for `status === 2`, a generic `Error` for `status === 1`.

5. **Options objects are immutable pass-throughs.**
   No parser or builder may mutate the `options` argument. Pass it by
   reference to sub-parsers and sub-builders as-is.

6. **Structural parsers and pipeline parsers both use `parse()` / `parseRange()`.**
   - Structural parsers (in `src/structural/`): `static parse(ctx, startTi?,
     endTi?, dataOffset?)` — writes to `ctx.data`.
   - Pipeline parsers (in `src/ast-builder/`): `parse(source, options?)` and
     `parseRange(ctx, startTi, endTi, dataOffset, options?)`.

7. **Structural parsers have a `MIN_DATA_SLOTS`.**
   `public static readonly MIN_DATA_SLOTS: number` — the minimum
   `ctx.data.length` needed to call `parse()` with the default capacity.
   Callers use this constant when pre-sizing a shared buffer for sub-range
   composition. The parsers of the single kinds of comments share
   `CM_COMMENT_MIN_DATA_SLOTS`.

---

## Pipeline Parser vs AST Builder

The three-stage pipeline has two consumer-facing tiers:

| | Pipeline Parser (Tier 1) | AST Builder (Tier 2) |
|---|---|---|
| Location | `src/ast-builder/rule-parser.ts`, `src/parser/filter-list-parser.ts` | `src/ast-builder/*/` (other files) |
| Owns buffers | ✅ yes — `Tokenizer` + `ParserContext` | ❌ no — reads caller-provided buffers |
| Entry point | `parse(source, options?)` | static methods: `parse(source, data, ...)` or `parse(ctx, ...)` |
| Allocates | Yes — mostly in stage 3 (AST nodes, strings) | Yes — AST nodes, strings |
| Selects the builder | With `RuleAstBuilder` (`src/ast-builder/rule.ts`), also for the rules of a list | — |
| Also exposes | `parseRange(ctx, startTi, endTi, dataOffset, options?)` | — |
| Example | `RuleParserPipeline`, `FilterListPipeline` | `NetworkRuleAstBuilder`, `CommentAstBuilder` |

**Decision guide:**

- *"I have a source string and want an AST node."* → **use a pipeline parser**
  (`new RuleParserPipeline().parse(source)`).
- *"I have an already-tokenized context and want to avoid re-tokenizing."* →
  **use `parseRange()`** on a pipeline parser.
- *"I have `ctx.data` already filled and just want to materialize the AST."* →
  **call the AST builder directly** (e.g., `NetworkRuleAstBuilder.parse(source,
  ctx.data, 0, options)`).

---

## Canonical API Patterns

### `ParserCapacity` — pipeline parser constructors

```typescript
interface ParserCapacity {
    tokenCapacity?:     number;   // initial tokens per rule    (default 1024)
    itemCapacity?:      number;   // initial modifier records   (default 64)
    secondaryCapacity?: number;   // initial domain records     (default 128)
    grow?:              boolean;  // auto-grow buffers up to hard cap (default true)
}

// Usage:
const parser = new RuleParserPipeline({ tokenCapacity: 2048, itemCapacity: 128 });
// Disable auto-growth (legacy behaviour — throws on overflow):
const strictParser = new RuleParserPipeline({ grow: false });
```

### `reset()` — release grown memory

After parsing a large rule, call `parser.reset()` to shrink all buffers back
to their construction-time defaults and release any memory acquired by
auto-growth:

```typescript
const parser = new RuleParserPipeline();   // default capacities
parser.parse(massiveRule);         // buffers may have grown
parser.reset();                    // shrink back & free grown memory
parser.parse(smallRule);           // next parse starts with compact buffers
```

### `ParseOptions` — parse-time flags

```typescript
interface ParseOptions {
    isLocIncluded?:                boolean;  // include source locations in AST
    parseUboSpecificRules?:        boolean;  // @default true  — uBO-only cosmetic syntax
    parseAbpSpecificRules?:        boolean;  // @default true  — ABP snippet injection
    parseHtmlFilteringRuleBodies?: boolean;  // @default false — parse HTML-filtering bodies
    parseCssSelectorList?:         boolean;  // @default false — parse CSS-injection selectors
    parseCssDeclarationList?:      boolean;  // @default false — parse CSS-injection declarations
    ignoreCosmetic?:               boolean;  // @default false — cosmetic → RawRule
    ignoreNetwork?:                boolean;  // @default false — network → RawRule
    parseHostRules?:               boolean;  // @default false — /etc/hosts-style → HostRule
}

// See src/options/parse-options.ts for authoritative JSDoc.
```

### `parse(source, options?)` — full pipeline entry point

```typescript
// Pipeline parser — owns tokenizer + context
const parser = new RuleParserPipeline();
const ast = parser.parse('||example.com^$script', { isLocIncluded: true });
```

### `parseRange(ctx, startTi, endTi, dataOffset, options?)` — sub-range entry point

```typescript
// Caller has already tokenized and wants to re-use the context
const ast: SelectorList = selectorParser.parseRange(ctx, startTi, endTi, 0, options);
```

### `parse(ctx, startTi?, endTi?, dataOffset?, ...)` — structural parser signature

```typescript
// Structural parser — writes integer offsets to ctx.data
NetworkRuleParser.parse(ctx);                             // full range
NetworkRuleParser.parse(ctx, 3, 15, 0);                   // sub-range
```

### AST builder `parse()` signatures

```typescript
// AST builder — reads ctx.data, allocates AST nodes
const ast = NetworkRuleAstBuilder.parse(source, ctx.data, 0, options);

// Most builders of cosmetic rules need the capacities too, because the records of
// the domains and of the body stand after the reserved space for the modifiers
const html = HtmlFilteringAstBuilder.parse(source, ctx.data, 0, ctx.maxMods, options);
const css = CssInjectionAstBuilder.parse(source, ctx.data, 0, ctx.maxMods, ctx.maxDomains, options);

// Some builders also need the tokens of the rule, so they take the whole context
const comment = CommentAstBuilder.parse(ctx, 0, options);
```

---

## Buffer Layout

All structural parsers share a single `Int32Array` (`ctx.data`) that is
divided into regions. Understanding this layout is essential for composing
sub-parsers (e.g., `CssRuleParser` calling `SelectorListParser`).

### The `ctx.data` region map (default capacities)

```text
Offset   Size    Region
──────────────────────────────────────────────────────────────────────
0        7       Rule header. Network rules use 5 slots (NR_*); cosmetic
                 rules use all 7 (CR_*). Slots 5-6 hold the rest of the CR
                 header for cosmetic rules.
7        476     Modifier records (28 reserved slots for four uBO records +
                 64 × stride 7 — the region is sized for the largest, uBO,
                 stride; network and AdGuard records use
                 stride 5). Network records start at slot 5. uBO modifier
                 records for element-hiding rules occupy [7..34] (4 × 7).
483      384     Domain records (128 × stride 3), after `DATA_HEADER_SIZE`
                 (7 + 28) + 64 × 7.
867      128     Scriptlet body data
──────────────────────────────────────────────────────────────────────
995      —       Base length (7 + 28 + 64 × 7 + 128 × 3 + 128)
995      730     Selector-list region (2 + 8 × 3 + 64 × 11), at the END of
                 the buffer so a long selector cannot overwrite domains or a
                 `[$…]` modifier list.
──────────────────────────────────────────────────────────────────────
Total    1725    995 + 730 (`SL_MIN_DATA_SLOTS`)
```

`growCtxRegion()` reallocates the whole buffer, preserves the part before a
non-zero `dataOffset` and the selector-list tail at the end, and copies every
region at its offset relative to the rule header.

Network rules and cosmetic rules are mutually exclusive, so their header and
modifier regions safely overlap.

### Header + records + stride pattern

Every structural parser with variable-length output follows:

```text
data[dataOffset + 0]            ← kind / flags (header field 0)
data[dataOffset + 1..H-1]       ← remaining header fields
data[dataOffset + H + i*STRIDE] ← start of record i
data[dataOffset + H + i*STRIDE + FIELD] ← specific field of record i
```

Where `H` is the header size (number of fixed slots before the first record)
and `STRIDE` is the number of slots per record.

### `MIN_DATA_SLOTS` convention

A structural parser class exposes this constant. The parsers of the single
kinds of comments share `CM_COMMENT_MIN_DATA_SLOTS` instead.

```typescript
public static readonly MIN_DATA_SLOTS: number;
// = HEADER_SIZE + DEFAULT_MAX_RECORDS * STRIDE
```

Use this when verifying that a caller-supplied buffer is large enough before
calling `parse()` at a given `dataOffset`:

```typescript
if (ctx.data.length - dataOffset < NetworkRuleParser.MIN_DATA_SLOTS) {
    throw new Error('Buffer too small');
}
```

### `dataOffset` for sub-parser composition

When a pipeline parser embeds a sub-parser, it passes a non-zero `dataOffset`
so each sub-parser writes into its own slice of `ctx.data`:

```typescript
// CssRuleParser embeds SelectorListParser at a fixed sub-offset:
SelectorListParser.parse(ctx, bodyStartTi, bodyEndTi, dataOffset + SL_DATA_OFFSET, maxComplex);
// Then embeds DeclarationListParser at a different offset:
DeclarationListParser.parse(ctx, bodyStartTi, bodyEndTi, dataOffset + DL_DATA_OFFSET, maxDecl);
```

Each sub-parser region is non-overlapping. The parent is responsible for
computing correct offsets and ensuring the total buffer is large enough
(`CR_MIN_DATA_SLOTS` covers the combined maximum).

---

## How to Add a New Rule Type

Follow these steps to add a new rule kind (e.g., a `FooRule`) to the
three-stage pipeline.

### Step 1: Define data layout constants

Create `src/structural/foo/constants.ts`:

```typescript
// Header fields
export const FOO_KIND_OFFSET = 0;
export const FOO_FIELD_A_OFFSET = 1;
export const FOO_HEADER_SIZE = 2;

// Record fields (if variable-length)
export const FOO_RECORD_STRIDE = 3;
export const FOO_DEFAULT_MAX_RECORDS = 32;
export const FOO_MIN_DATA_SLOTS =
    FOO_HEADER_SIZE + FOO_DEFAULT_MAX_RECORDS * FOO_RECORD_STRIDE;
```

### Step 2: Create the structural parser

Create `src/structural/foo/foo.ts`:

```typescript
import type { ParserContext } from '../context';
import { FOO_HEADER_SIZE, FOO_MIN_DATA_SLOTS, FOO_RECORD_STRIDE } from './constants';

export class FooParser {
    public static readonly MIN_DATA_SLOTS = FOO_MIN_DATA_SLOTS;

    public static parse(
        ctx: ParserContext,
        startTi = 0,
        endTi = ctx.tokenCount,
        dataOffset = 0,
    ): void {
        // Write offsets to ctx.data[dataOffset + FOO_*], do not build AST nodes
    }
}
```

### Step 3: Register in the dispatcher

In `src/structural/rule.ts`, add a `RuleKind.Foo` branch inside
`StructuralRuleParser.parse()` and call `FooParser.parse(ctx, startTi,
endTi, dataOffset)`.

In `src/structural/classifier.ts`, extend `RuleClassifier.classify()` to detect
the new separator/prefix and return the new `RuleKind`.

### Step 4: Create the AST builder

Create `src/ast-builder/foo/foo.ts`:

```typescript
import type { ParseOptions } from '../../options/parse-options';
import type { FooRule } from '../../nodes';
import { FOO_FIELD_A_OFFSET, FOO_HEADER_SIZE, FOO_RECORD_STRIDE } from '../../structural/foo/constants';

export class FooAstBuilder {
    public static parse(
        source: string,
        data: Int32Array,
        dataOffset: number,
        options?: ParseOptions,
    ): FooRule {
        const fieldA = data[dataOffset + FOO_FIELD_A_OFFSET];
        // Read from data[] + source.slice() → construct AST node
    }
}
```

In `src/ast-builder/rule.ts`, add a `RuleKind.Foo` branch to
`RuleAstBuilder.build()` that calls `FooAstBuilder.parse()`, and in
`src/converter/converted-rule-parser.ts`, add the category of the new kind to
`CATEGORY_BY_KIND`. Without them, `pnpm lint:types` reports an error there.

### Step 5: Create the pipeline parser

Create `src/ast-builder/foo/foo-parser.ts`:

```typescript
import type { ParserCapacity } from '../capacity';
import type { ParseOptions } from '../../options/parse-options';
import { Tokenizer } from '../../tokenizer/tokenizer';
import { createParserContext, initParserContext } from '../../structural/context';
import { FooParser } from '../../structural/foo/foo';
import { FooAstBuilder } from './foo';
import type { FooRule } from '../../nodes';

const DEFAULT_TOKEN_CAPACITY = 1024;
const DEFAULT_ITEM_CAPACITY = 32;

export class FooPipelineParser {
    private tokenizer: Tokenizer;
    private ctx: ReturnType<typeof createParserContext>;

    constructor(capacity?: ParserCapacity) {
        const tokenCap = capacity?.tokenCapacity ?? DEFAULT_TOKEN_CAPACITY;
        const itemCap = capacity?.itemCapacity ?? DEFAULT_ITEM_CAPACITY;
        this.tokenizer = new Tokenizer(tokenCap);
        this.ctx = createParserContext(tokenCap, itemCap);
    }

    public parse(source: string, options?: ParseOptions): FooRule {
        const { tokenizer, ctx } = this;
        tokenizer.setSource(source);
        initParserContext(ctx, source, tokenizer);
        FooParser.parse(ctx);
        return FooAstBuilder.parse(source, ctx.data, 0, options);
    }

    public parseRange(
        ctx: typeof this.ctx,
        startTi: number,
        endTi: number,
        dataOffset: number,
        options?: ParseOptions,
    ): FooRule {
        FooParser.parse(ctx, startTi, endTi, dataOffset);
        return FooAstBuilder.parse(ctx.source, ctx.data, dataOffset, options);
    }
}
```

### Step 6: Export from barrel files

- Add to `src/ast-builder/index.ts`: export `FooPipelineParser` and `FooAstBuilder`.
- Add to `src/index.ts`: re-export `FooParser`.

### Step 7: Add tests

- `test/cases/foo/*.cases.ts` — behavior cases with rule text and expected facts.
  Import the file in `test/cases/index.ts` and add it to the catalog there. Then
  the compliance tests run the cases through every parser layer.
- `test/unit/foo/*.test.ts` — details of the public AST which a case cannot
  express, e.g. node locations.
- `test/unit/structural/*.test.ts` — record layout and buffer capacity only.

See `test/README.md` for the case format.

