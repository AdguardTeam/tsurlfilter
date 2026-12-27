# `src/parser/` — Structural Parser Pipeline

This folder contains the **new pipeline parser** for adblock filter rules.
It is a token-driven parser that allocates little on the heap. It
produces a compact `Int32Array` data layout consumed by the AST builders in
[`../ast-builder/`](../ast-builder/).

## Folder layout

```text
src/parser/
├── README.md                 ← (this file)
├── index.ts                  ← public re-exports
├── types.ts                  ← parser contract marker interfaces
├── options.ts                ← RuleParserOptions + resolver
├── context.ts                ← ParserContext (shared Int32Array buffer)
├── classifier.ts             ← top-level rule kind dispatch
├── rule.ts                   ← StructuralRuleParser entry point
├── cosmetic-separator.ts     ← cosmetic separator token scan
├── comment/                  ← comment + classifier sub-parsers
├── cosmetic/                 ← element-hiding, CSS/JS/scriptlet/HTML body parsers
├── css/                      ← selector list + declaration list pipelines
├── network/                  ← network rule structural parser
└── misc/                     ← modifier list, parameter list, etc.
```

## Parser contracts (`types.ts`)

Parsers expose **static `parse(...)` methods** rather than instance
methods. Because TypeScript's `implements` clause only validates instance
members, the contract types in [`types.ts`](./types.ts) are intentionally
**empty marker interfaces**. Each contract documents (in JSDoc) the
required static shape, and a regex-based test in
`test/parser/contract-coverage.test.ts` verifies that every parser class
declares one of the contracts via `implements`.

The contracts are:

| Contract              | Purpose                                                                   |
| --------------------- | ------------------------------------------------------------------------- |
| `RootParser`          | Top-level entry parsers (`StructuralRuleParser`)                          |
| `StructuralParser`    | Parsers writing rule data into `ctx.data`                                 |
| `CosmeticBodyParser`  | Cosmetic-rule body parsers (scriptlet body, declaration list, …)          |
| `CursorParser`        | Token-cursor based sub-parsers                                            |
| `BufferedParser`      | Parsers operating on a sub-range of tokens                                |
| `RecordParser`        | Parsers that emit fixed-stride records (modifier list, domain list, …)    |

## Options resolution (`options.ts`)

`StructuralRuleParser.parse()` accepts an optional `RuleParserOptions` object.
The `resolveRuleParserOptions(options?)` helper merges it with
`DEFAULT_RULE_PARSER_OPTIONS`, so the default values of the dispatcher are in one
place.

## Status semantics (`context.ts`)

`ParserContext.status` is the single source of truth for parser outcomes:

| Value | Meaning                                                                                            |
| :---: | -------------------------------------------------------------------------------------------------- |
| `0`   | **Success.** `ctx.data` is populated and ready for AST building.                                   |
| `1`   | **Recoverable overflow.** A region cap was hit and the parser did not grow the region. See note below. |
| `2`   | **Hard-cap overflow.** Growing the region would exceed `src/limits.ts`.                            |

When `ctx.status === 1`, the parser has written enough state to let callers
surface a precise error; the rule is **not** valid and MUST NOT be turned
into an AST. A parser sets this when it cannot grow the region (`grow: false`)
or when a fixed limit is reached even with growth enabled, such as
`DeclarationListParser`'s `maxDeclarations`. When `ctx.status === 2`, the
parser also sets `ctx.overflowRegion` so the error names the region that
overflowed.

The translation happens in `src/ast-builder/rule-parser.ts`
(`surfaceStructuralOverflow`), `src/filter-list/scanner.ts`
(`checkCtxStatus`), and `src/ast-utils/parsing.ts`: status `2` becomes a
`CapacityOverflowError`, status `1` becomes a plain `Error`.
`src/parser/rule.ts` itself does not inspect `ctx.status`.

Parsers MUST set `ctx.status = 1` (or `2` for a hard cap) on overflow rather
than throwing — this lets the surrounding pipeline decide how to react
(re-attempt with larger capacity, log, skip, …). The one exception is a
fixed-size list whose buffer cannot grow at all: `ParameterListParser` throws
an `AdblockSyntaxError` with the list range when a list exceeds
`PL_MAX_PARAMS`.

## Heap allocations

Parsers MUST NOT copy the text of a rule or allocate for every token during the
structural parse, and SHOULD NOT create objects for a usual rule:

- The records live in `ctx.data` (an `Int32Array`).
- `regionEquals` / `regionEqualsCI` compare a name without a temporary string.
- AST allocation is deferred to `src/ast-builder/`.
- There are exceptions, for example:
    - `resolveRuleParserOptions()` creates an object for every rule if the caller
      passes options.
    - `splitHostRule()` copies the words of a line that can be a host rule with a
      comment. Only the `parseHostRules` option needs it.
    - `collectRegexValueRegions()` creates a small array for some rules with a
      regexp value.
    - `isRegexValue()` creates a `RegexLiteralFinder` for a value such as the one
      in `$removeparam=/abc/`.
    - `isWholeRuleRegex()` creates a `RegexLiteralFinder` for a network rule that
      starts and ends with a `/`, such as `/ads/`.
    - The parsers of CSS injection rules and declaration lists create a
      `CssScanner`.
    - The preprocessor parser creates a view of `ctx.data` for `!#if` and
      `!#safari_cb_affinity`.
    - `findRegexpLiteralEnd()` stores scan positions and results for a cosmetic
      rule that carries a regular expression in a raw Extended CSS argument, for
      example `:contains(/ads/)`. They keep the scan linear.

See [`../../AGENTS.md`](../../AGENTS.md) for the package-wide
contribution rules.
