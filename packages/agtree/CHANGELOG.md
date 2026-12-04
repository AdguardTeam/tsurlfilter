# AGTree Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog], and this project adheres to [Semantic Versioning].

[Keep a Changelog]: https://keepachangelog.com/en/1.0.0/
[Semantic Versioning]: https://semver.org/spec/v2.0.0.html

## [Unreleased]

### Added

- `RegExpUtils.globToUboRegExp()` is exported. It converts a glob to a
  uBlock-compatible regular expression with no flags.
- `RegExpUtils.escapeRegexSpecials()` accepts an optional `escapeQuotes`
  argument. It defaults to `false`, so the existing behavior does not
  change. When it is `true`, single and double quotes are emitted as
  `\x27` and `\x22`.
- `RegExpUtils.parseCoreLibsRegexArgument()` and
  `RegExpUtils.isCoreLibsRegexArgument()` are added, together with the
  `RegexLiteralParts` type. The first splits the `:contains()` arguments that
  CoreLibs reads as normal regular expressions; the second also covers the
  underflow class, e.g. `/ads`.
- `collectRegexValueRegions()` and the `RegexValueRegion` type are exported
  from `@adguard/agtree/utils`. They locate the `=/…/` regex value regions of
  a network rule, including the replacement part of `$replace`, without
  tokenizing the rule.
- `isModifierListStart()` is exported from `@adguard/agtree/utils`. It
  reports whether a `$` can start a modifier list, matching the structural
  parser, so consumers can split network rules without tokenizing them.
- `SPECIAL_PSEUDO_CLASS_NAMES` is now exported, so consumers can use the
  same list of special pseudo-class names as the parser and the converter.
- `:has-text()` is now accepted as a synonym of `:contains()` in AdGuard
  HTML filtering rules during ADG→ADG conversion.
- `combineSyntax(...flags)` builds a `SyntaxFlags` value from product bits, so
  `SYNTAX_ADG | SYNTAX_UBO` no longer needs an `as SyntaxFlags` cast at every
  call site.
- The walker `find()`, `findLast()` and `findAll()` utilities accept a type
  guard and narrow their result, e.g. `find(root, isNetworkRule)` is
  `NetworkRule | undefined` instead of `AnyWalkNode | undefined`.
- The `@adguard/agtree/compat` subpath for the v4-compatible `RuleParser` shim.
- `translate(name, platform)` is added to the compatibility tables. It maps a
  name or alias of any product onto the entry of the given platform, e.g.
  `scriptletsCompatibilityTable.translate('acs', Platform.AdgAny)`. It keeps
  the cross-product lookup that converters need, now that `supports()`,
  `get()`, `query()` and `queryAll()` are pinned to the platform's own names
  (see Fixed).

### Changed

- **BREAKING:** `engines.node` now requires Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`.
  Older Node.js versions are no longer supported.
- Data readers (`NetworkRuleDataReader`, `CosmeticRuleDataReader`) refuse to
  read once the parser context has been reused by another parse: every getter
  compares the context generation captured at construction. They borrow
  `ctx.data` and `ctx.source` instead of copying them, so before this change a
  reader kept across a parse silently returned another rule's data. Read the
  fields before parsing the next rule, or copy them.
- Syntax rejections of cosmetic headers, uBO modifiers and domain lists are
  `AdblockSyntaxError`s with a range instead of plain `Error`s, so tolerant
  consumers such as AGLint can report where the rule is wrong: an unclosed or
  empty `[$...]` list, an empty cosmetic body, `:style()`/`:remove()` not at
  the end or nested in a pseudo-class, a duplicate or misplaced uBO modifier,
  a mixed AdGuard/uBO rule, and the list pre-validator errors
  (`Value list cannot end with a separator`, `Empty value specified in the
  list`, …). The messages are unchanged, and the errors still satisfy
  `instanceof Error`.
- `@adguard/css-tokenizer` is no longer a runtime dependency: the package uses
  its own zero-allocation CSS tokenizer, so consumers no longer install the
  extra package. It stays a devDependency for the differential tests.
- The minimum `ParserContext` data buffer grows by the selector-list region
  (`SL_MIN_DATA_SLOTS`, 730 Int32 slots ≈ 2.9 KB) because the selector list is
  stored at the end of the buffer. Code that pre-sizes buffers from
  `ParserContext` capacities sees a larger minimum; `HF_MIN_DATA_SLOTS` now
  includes the complete default modifier, domain and scriptlet storage before
  `SL_MIN_DATA_SLOTS`, and `CommentParser.MIN_DATA_SLOTS` covers full hint and
  agent record lists.
- `CommentKind` is a regular `enum` instead of a `const enum`, so consumers
  compiling with `isolatedModules` can use it in a value position.
- AdGuard HTML filtering rule bodies with an unbalanced or unterminated
  special pseudo-class argument (`:contains()` / `:-abp-contains()` /
  `:has-text()`), e.g.
  `$$script:contains((function(g,b,a,c,e,d)`, are now parsed leniently,
  mirroring CoreLibs: the argument is the raw text between the opening
  parenthesis of the pseudo-class and the last closing parenthesis of
  the body, taken as-is. Previously such bodies threw a parse error.
  A descendant combinator in front of the special pseudo-class is
  preserved as well, so `$$div :has-text(/foo[)]/)` converts to
  `$$div :contains(/foo[)]/)` instead of being glued into
  `$$div:contains(/foo[)]/)`. The same lenient path now accepts a body
  that starts with the special pseudo-class (`$$:contains(...)`) and a
  body with a trailing explicit combinator before it
  (`$$div > :contains(...)`); both shapes are supported by CoreLibs and
  by tswebextension's `HtmlRuleSelector`. The selector list and last
  complex selector source ranges are extended to cover the appended
  pseudo-class when locations are enabled.
- Special pseudo-class arguments are no longer trimmed in selector lists:
  the argument is taken from the source as-is, so
  `##div:has-text( foo ):style(color: red)` converts to
  `#$?#div:contains( foo ) { color: red }`, and `##^div:has-text(  )`
  converts instead of throwing.
- ADG→uBO conversion now keeps `:has-text()` as-is instead of throwing a
  mixed-syntax error, e.g. `$$div:has-text(example)` converts to
  `##^div:has-text(example)`. `:has-text()` is native uBlock syntax and a
  documented synonym of `:contains()` in AdGuard products, so a rule that
  ADG→ADG conversion accepts is no longer rejected in the other direction.
  Only uBlock-only constructs such as `:min-text-length()` still raise the
  mixed-syntax error.
- uBO→ADG conversion now accepts `:contains()` in uBlock HTML filtering
  rules and converts it like `:has-text()`, e.g. `##^div:contains(foo)`
  becomes `$$div:contains(/foo/i)`. uBlock Origin accepts this pseudo-class
  in `##^` rules and normalizes it to `:has-text()`. Previously the
  converter threw a mixed-syntax error.

### Deprecated

### Removed

- `RuleParser` and `defaultParserOptions` are no longer exported from the
  `@adguard/agtree/parser` subpath. Import them from the new
  `@adguard/agtree/compat` subpath instead; the package root still re-exports
  them, marked `@deprecated`, until `@adguard/scriptlets` ships a v5 build.
  `./parser` is the light structural layer again: it no longer pulls the AST
  builders, the node barrel and the walker into the module graph.

### Fixed

- ABP snippet fallback and selector-list capacity handling now use dedicated
  `AdblockSyntaxError` subclasses instead of comparing error messages. Their
  messages and ranges are unchanged, and unrelated syntax errors still
  propagate.
- `findLast()` accepts an ordinary boolean predicate again, like `find()` and
  `findAll()`, while retaining type-guard narrowing.
- A pathologically nested preprocessor expression, e.g. `!#if` with 5,000
  parentheses, is rejected with `AdblockSyntaxError` ("nested deeper than 32
  levels") instead of overflowing the call stack with a `RangeError`. A valid
  expression can never exceed that depth: each level allocates a node and the
  node limit is 32.
- A comment that starts with a metadata header name but has no colon after it,
  e.g. `! Title of the list` or `! Version 1.0`, is a plain comment again, as
  in 4.x. It used to be parsed as a metadata comment, and the generator then
  inserted a colon, changing the list text.
- A `#` line with a space after the marker, e.g. `# START HOSTS LIST ###`, is a
  plain comment again. It used to be parsed as an element hiding rule whose
  domain was the text before the trailing `###`.
- `FilterListPipeline.parse()` honours `parseHostRules`: a host-shaped line such
  as `127.0.0.1 example.com` becomes a `HostRule` when the option is enabled,
  the same AST `RuleParserPipeline.parse()` builds for it, instead of always a
  `NetworkRule`. The host check is bounded by the rule's own token range, so
  adblock-syntax tokens in a later rule cannot make an earlier host candidate
  fail. Locations of the resulting host rule are shifted to the rule's
  position in the list. Inline host comments generate with one `#` marker,
  without duplicating the marker in the stored comment value.
- A negated regexp domain item, e.g. `$domain=~/(^|\.)example\.com/`, is
  parsed as one exception item again. Regex-ness was decided before the `~`
  was consumed, so the pattern was split at its embedded separator and the
  exclusion became two permitted items, which inverted the rule scope.
- Converting an HTML filtering rule whose selector list is longer than the
  parser's fixed region (more than eight comma-separated selectors) no longer
  throws: the rule is kept as-is, and a tolerant filter-list conversion records
  a non-fatal entry describing the degradation. Before,
  `RawRuleConverter.convertToAdg` threw `Selector list exceeds maximum complex
  selector capacity`, so consumers that convert rule by rule dropped the rule.
  An AdGuard `$$` and a uBlock `##^` body behave the same way; rules within the
  limit are still converted.
- Converting rules in bulk no longer allocates a CSS cursor per extended-CSS
  selector list, nor a parser pipeline per HTML filtering body; both are
  reused. A nested conversion of a legacy `[-ext-has="…"]` attribute value
  still gets its own cursor. The shared CSS cursor releases the converted
  selector's source when the outermost conversion finishes.
- Malformed modifier lists are rejected again instead of being accepted with
  data loss: an empty slot (`$script,,domain=x.com`, `$script,`, `$~`) no
  longer drops every later modifier — which turned
  `||example.com^$script,,domain=x.com` into an unrestricted `$script` rule —
  and `$name=` with an empty value, a bare `@@`, and a `$` with no modifiers
  at the end of the rule are syntax errors with a range, as in 4.x. Dollar
  signs inside regexp patterns, including modifier-like text and character
  classes, remain pattern text instead of being treated as modifiers.
- A non-regexp `$replace` value keeps being the modifier value:
  `$replace=important` is one `replace` modifier with the value `important`
  again, not an empty `replace` plus a stray `important` modifier.
- Malformed comments and directives are rejected with a range instead of being
  accepted or rewritten: a hint whose argument list is never closed
  (`!+ HINT(`), an empty agent list (`[]`), an empty agent slot (`[;]`),
  a filter-list header naming two version-shaped values
  (`[Adblock Plus 2.0 3.1]`, `[Adblock Plus 2.0, 3.1]` or
  `[Adblock Plus 2.0-beta 3.1]`, which used to keep only the last one), and
  `!#if` / `!#include` without parameters. Headers such as
  `[Adblock Plus 1.2 beta]` remain accepted.
- Generating a cosmetic rule that carries an AdGuard `[$...]` modifier list
  now keeps the list on ABP snippet, uBO scriptlet and uBO HTML filtering
  bodies, so `[$path=/x]example.com##+js(aopr, a)` and
  `[$path=/x]example.com##^div` generate their input text again. Previously
  the list was either dropped (the rule silently lost its restrictions) or
  emitted as `:path()`/`:domain()` pseudo-class modifiers.
- Non-ASCII selectors are tokenized per CSS Syntax §4.2: a non-ASCII code
  point starts an identifier, so a class name like `.класс` or `.😀` is one
  `Ident` token in the converter cursor instead of a run of delimiters. CSS
  conversion and selector rewriting now treat such selectors the same way as
  ASCII ones; the differential against `@adguard/css-tokenizer` over the
  A04-C11 corpus reaches zero differences.
- The domain-list pre-validator now treats a complete `/…/` (and `~/…/`) item
  as opaque, so a regexp item whose pattern contains the list separator no
  longer fails with `Empty value specified in the list`. An unterminated
  literal still reports the legacy list errors, and app, method and
  stealth-option lists still reject regexp items.
- ABP CSS injection detection (`##selector { declarations }`) no longer
  counts `[` / `]` inside a quoted attribute value, so
  `##div[data-v="["] {color:red}` is parsed as a CSS injection rule instead
  of an element hiding rule.
- HTML filtering rules can now contain a right parenthesis or the other
  quote character inside a single-quoted `:xpath()` literal, e.g.
  `##^div:xpath(//div[contains(text(),')')])` and
  `##^div:xpath(//div[@a='x"y'])`. A double-quoted literal that ends with a
  reverse solidus parses as well, e.g.
  `##^div:xpath(//div[@a="C:\"])`. A reverse solidus inside a literal does
  not escape the closing quote, because XPath literals have no escape
  sequences. Previously such rules failed to parse or convert with a syntax
  error.
- The domain list parser now throws an `AdblockSyntaxError` with
  `Unclosed regexp literal, no closing delimiter found` when a list item
  starts with `/` and a real separator follows it, but no closing
  delimiter is followed by that separator or ends the value, e.g.
  `$domain=~/a\/|example.org`, `$domain=~/|example.org` or
  `$domain=/a/x|example.org`. Previously every separator inside such a
  value was lost. An escaped separator and a separator inside a character
  class or a regexp group do not count, so `$domain=/a\|b`,
  `$domain=/a[|]b` and `$domain=/a(b|c)` stay one item. A trailing item
  with no separator after it stays opaque too, e.g. `example.org|/a\/`.
- uBO→ADG conversion of HTML filtering `:has-text()` and `:contains()` now
  mirrors uBlock for plain text: one pair of outer quotes is removed and
  the text is matched case-insensitively through an escaped `:contains()`
  regexp with the `i` flag, e.g. `##^script:has-text("admc")` becomes
  `$$script:contains(/admc/i)`. The `i` flag folds ASCII case only, because
  CoreLibs compiles `:contains()` regexps with `PCRE2_NEVER_UTF`. The
  argument is not trimmed, so `##^div:has-text( "foo" )` keeps its spaces
  and quotes. A rule with characters after the closing quote, e.g.
  `##^div:has-text("foo"bar)`, is rejected, as in uBlock.
- Chained text constraints of one compound selector are merged into a single
  `:contains()` regexp, because CoreLibs allows at most one regexp
  `:contains()` per element selector: `##^div:has-text(a):has-text(/b/i)`
  becomes `$$div:contains(/^(?=[\s\S]*?a)(?=[\s\S]*?(?:b))/i)`, and several
  `:min-text-length()` collapse to the largest one. The lookaheads use a lazy
  scan, so a long script is not rescanned from every position. Constraints
  with mixed case sensitivity or capturing groups are rejected instead of
  producing a regexp with different case or backreference semantics; tolerant
  whole-list conversion keeps the original rule and records the degradation.
- HTML filtering rules with a right parenthesis inside a regexp character
  class now parse and convert, e.g. `##^div:has-text(/a[)]b/)` and
  `##^div:contains(/a[)]b/)` become `$$div:contains(/a[)]b/)`. Previously
  the `)` closed the pseudo-class argument early, and tokenization threw
  `Expected '<unknown-token>', but got '<]-token>'`.
- A value whose closing slash is escaped, e.g. `/a\/`, is no longer
  treated as a RegExp literal. `RegExpUtils.isRegexPattern()` now checks
  the consecutive backslashes before the closing slash: an odd count
  escapes the slash, an even count does not. Previously the check always
  passed. As a result, the uBO→ADG conversion of `:matches-path(/a\/)`
  keeps the backslash, and its negated form produces a valid regexp
  instead of `/^((?!a\).)*$/`. A value that ends with an escaped
  backslash, e.g. `/a\\/`, stays a RegExp literal.
- A complete `/…/` regexp value (with an optional uBO `[imu]` flag suffix) of
  a uBO `:matches-path()` modifier is now taken as raw text, so a parenthesis
  inside a character class no longer changes the modifier nesting, even when
  the class contains several parentheses. For
  example, `##div:matches-path(/[(]/):style(color:red)` now parses as a CSS
  injection rule with the value `/[(]/` and the selector `div`. Previously the
  whole body became the selector, and
  `##div:matches-path(/[)]/):style(color:red)` silently got the value `/[`
  and the selector `div]/)`. A plain value that contains `[`, e.g. `/foo[` or
  `/[/`, keeps the argument's own closing parenthesis and is not read as a
  literal that extends past it. A flag suffix, e.g. `/[)]/i`, is part of the
  literal and does not change the boundary either.
- ADG→uBO conversion now emits a `[tag-content]` value as a case-sensitive
  escaped `:has-text()` regular expression. Single and double quotes are
  emitted as `\x27` and `\x22`, so CSS-tree does not break the rule.
- ADG→uBO conversion now emits a `[wildcard]` value as a uBlock-compatible
  regular expression. `[\s\S]` replaces the unsupported `s` flag for the
  dot-all match.
- ADG→uBO conversion now keeps a rule as-is when a `[tag-content]` or
  `[wildcard]` value contains HTML markup or an ampersand and the element
  content is not serialized literally. The content of `script`, `style`,
  `xmp`, `iframe`, `noembed`, `noframes` and `plaintext` is serialized
  literally, so `innerHTML` equals `textContent` there and the rule still
  converts. `noscript` is not such an element for uBlock: it parses the
  response with scripting disabled, so the content of `noscript` is ordinary
  markup. For other elements uBlock matches `textContent`, so the converted
  rule would match different text. Limitation: a value without markup or an
  ampersand can still match an element whose `textContent` equals it while
  its `innerHTML` differs, e.g. text split across child tags.
- ADG→uBO conversion now raises a conversion error for a `:contains()`
  argument that uBlock would drop or change, e.g. an argument with an
  unterminated quote, an unbalanced block, an unterminated comment, a `)`
  that ends the function before the argument is read, text after a closing
  quote, or a quoted argument that uBlock would unquote. A closer that does
  not match the innermost open block, e.g. `)` in `[^)]` or a stray `]`, is
  a plain CSS token and stays supported.
- uBO CSS injection rules no longer treat modifier-like text inside a quoted
  CSS string as a rule modifier. Previously
  `##div[title=":matches-path(/x)"]:style(color:red)` parsed the attribute
  value as a `:matches-path()` modifier and cut it out of the selector. Now
  the selector keeps the full attribute value, and only real top-level
  modifiers apply. The same fix covers `:style()`, `:remove()` and
  `:matches-media()` text in double- or single-quoted attribute values.
  A quoted string in a `:style()` declaration value also no longer fails:
  rules such as `##div:style(content: ":remove()")` used to throw
  `:remove() cannot be nested inside a pseudo-class` (or the equivalent
  `:matches-path()` / `:matches-media()` error) and now parse as CSS
  injection rules.
  Extended-CSS arguments (`:has-text()`, `:contains()`, `:matches-path()`, …)
  are plain text now. Modifier-like text inside them no longer creates a
  modifier: `##div:has-text(:remove()):style(color:red)` used to throw the
  same nested-modifier error and now parses as a CSS injection rule. A
  parenthesis inside a quoted argument no longer hides a later `:style()`,
  for example `##div:has-text("Great :("):style(color:red)`.
- `[tag-content]` values that CoreLibs reads as regular expressions, e.g.
  `/ads/`, are now escaped when converted to a standalone `:contains()`
  argument during ADG→ADG conversion, so they still match the literal text.
  The check mirrors CoreLibs' `:contains()` argument scanner, so values
  such as `/a++/`, `/a\/`, `///`, and `/ads` are escaped instead of becoming
  dead or over-broad rules.
- HTML filtering and element-hiding rules with a long selector no longer
  overwrite their own domain records: the selector-list region now lives at
  the end of the parser buffer instead of after the rule header. Rules such
  as `example.com,example.org##^div.c0 div.c1 …` keep both domains.
- `[$...]` modifier records are no longer overwritten by `##^responseheader()`
  fields: the responseheader name and argument are stored in the free
  selector-list region, so `[$path=/x]example.com##^responseheader(foo)` keeps
  `path=/x`. The header-removal converter refuses such rules instead of
  emitting a broadened `$removeheader` rule.
- Growing the modifier or domain region preserves every region, including the
  selector-list tail and anything before a non-zero `dataOffset`, and domain
  records no longer overlap the last modifier record when a small capacity
  makes the regions adjacent.
- The uBO modifier candidate scan for cosmetic selectors is linear again: a
  selector with many `:not()` wrappers no longer makes rule parsing
  quadratic (an 8,000-wrapper selector took ~285 ms; a cap-size selector
  took 8–17 s).
- A hint comment with more than 240 hints and an agent comment with more than
  480 agents now throw an `AdblockSyntaxError` naming the capacity instead of
  writing past the parser buffer. Before, the extra hints made every hint name
  alias the whole rule text (memory amplification) and a long agent list failed
  with the misleading "Agent name cannot be empty". The limits are fixed
  constants, so they no longer depend on what the pipeline parsed before,
  including when custom cosmetic buffer capacities are used.
- Reusing a pipeline no longer leaks parameters from a parenthesized
  `!#safari_cb_affinity(...)` directive into a later unparenthesized one.
- ABP snippets (`#$#`) whose arguments contain `{`/`}` — regex quantifiers
  such as `/a{1,2}/`, `{}` literals, `;`-separated calls — are parsed as
  snippets again instead of being routed to the CSS-injection parser and
  rejected. As in 4.x, a body is CSS injection only when it ends with a
  declaration block; an empty `{}` stays snippet argument text.
- An ABP snippet regex argument containing a slash after a backslash, e.g.
  `/^https?:\/\/[^\/]+…$/`, no longer absorbs the following argument:
  the argument list matches 4.x again, so the converter emits the intended
  scriptlet call.
- A scriptlet argument ending with an escape right before the closing
  parenthesis, e.g. `a.com##+js(acs, Math, '\\x)`, is parsed again: an escape
  consumes exactly one character, so the `)` after it closes the call instead
  of making the rule fail with "no closing parentheses found". An argument
  whose quote is left unterminated by such an escape keeps its raw text
  (`'\'` is not treated as a quoted value), matching 4.x.
- `RuleParserPipeline.parseRange` now rejects a non-zero `dataOffset` for
  cosmetic rules. Their structural parsers write at fixed offsets, so a
  non-zero offset previously produced a rule with an empty selector and no
  domains instead of an error.
- A parameter list with more than 32 entries (`!#safari_cb_affinity(...)`,
  hint parameters) is now rejected instead of writing past the reserved
  `ctx.data` region.
- `adg_safari_any` now expands to `adg_cb_ios` and `adg_cb_safari`. It parses
  to a platform type that has no concrete instances, so wildcard expansion
  returned an empty list and every compatibility entry keyed by it was silently
  dropped — for example `prevent-window-open` for Safari content blockers.
  Wildcard expansion now throws when it matches no concrete platform.
- A `$` inside a `$replace`/`$removeparam` regex value is no longer treated as
  the modifier separator, so `$replace=/a$b/good/` and
  `$removeparam=/x$y,z/` parse as a single modifier.
- `collectRegexValueRegions()` accepts spaces and tabs between `=` and the
  opening `/`, matching the structural modifier parser, so
  `$replace= /(a)/$1/` and `$removeparam= /x$y/` parse as single values.
- `FilterListScanner` now reports a token-buffer hard-cap overflow as
  `CapacityOverflowError`, matching `RuleParserPipeline`, instead of a plain
  `Error`.
- Network rule separator detection no longer scans tokens before the rule
  start, so parsing rules without a `$` after a large rule no longer walks
  the whole token buffer.
- Leading whitespace before an AdGuard `[$...]` modifier list is ignored, so an
  indented rule no longer parses the modifier list as part of the domain list.
- Trailing whitespace is no longer part of a network rule pattern. A rule with
  a trailing space or tab, or with whitespace before the `$` separator,
  previously produced a pattern containing that whitespace, which made the
  engine reject the rule as a host rule. The pattern now ends at the last
  non-whitespace token, as in v4.
- `[tag-content]` values are now emitted raw during ADG→ADG conversion:
  quotes within the value (e.g. `[tag-content='"advert"']` →
  `:contains("advert")`) are literal characters of the text to match,
  not a transport encoding to strip later, mirroring CoreLibs.
- Legacy `""` double-quote escaping in HTML filtering attribute values is
  now decoded only for double-quoted values, and exactly once. A
  single-quoted value such as `$$div[tag-content='x===""']` now converts
  to `$$div:contains(x==="")` instead of collapsing the two literal
  double quotes into one. A normal attribute selector next to a special
  one, e.g. `$$div[data-x="a""b"][tag-content="c""d"]`, now converts to
  `$$div[data-x="a""b"]:contains(c"d)` instead of doubling the `""`
  escape. The same rule applies to `[wildcard]` values.
- The `value` of a double-quoted attribute selector in the AST now holds
  the decoded text: `$$div[data-x="a""b"]` gives `a"b` instead of `a""b`.
  As a result, parsing and then generating such a rule no longer doubles
  the `""` escape. Attribute values are quoted unconditionally when
  generated, so a value that starts and ends with a literal double quote
  keeps it: `$$div[data-x='"a"']` now converts to
  `$$div[data-x="""a"""]`, and to `##^div[data-x="\"a\""]` in uBlock
  syntax, instead of `$$div[data-x="a"]`. This changes the AST built by
  `5.0.0-alpha.0`.
- AdGuard HTML filtering rules whose bodies cannot be parsed as CSS
  selector lists, even leniently, are now kept as-is during conversion
  instead of throwing a parse error, e.g. `[tag-content]` with escaped
  double quotes that break CSS tokenization. This tolerant fallback is
  gated on special selector markers — unparseable bodies without
  `:contains()` / `:-abp-contains()` / `:has-text()` or `[tag-content]` /
  `[wildcard]` / `[min-length]` / `[max-length]` markers (outside of
  quoted text) still throw. The raw rule and filter list converters use
  the same tolerant fallback.
- uBlock `:min-text-length()` conversion no longer caps the generated
  length-matching regular expression at 262144, so a larger argument no
  longer produces an invalid range. The converter now splits a length bound
  into fixed-count lookaheads, so every quantifier stays within the PCRE2
  limit of 65535 and the pattern remains valid in both PCRE2 and JavaScript.
  For example,
  `$$script[tag-content="omi-service"][min-length="20000"][max-length="150000"]`
  converts to
  `$$script:contains(omi-service):contains(/^(?=.{20000})(?!(?:.{65535}){2}.{18931}).*/s)`
  instead of an invalid pattern. The same applies to the deprecated AdGuard
  `[min-length]` and `[max-length]` attributes during ADG→ADG conversion.
  `:min-text-length()` now converts to a lower bound only, e.g.
  `:min-text-length(10)` becomes `:contains(/^(?=.{10,}$).*/s)` instead of
  the previous upper bound of 262144.
- ADG→ADG conversion of HTML filtering rules now merges combinations of
  deprecated special attribute selectors that cannot be represented as a
  chain of separate `:contains()` pseudo-classes into a single regex
  `:contains()` built from lookaheads. CoreLibs allows at most one literal
  and one regex `:contains()` per selector, and its argument scanner
  treats an unbalanced or quoted literal as the last argument of the
  chain, so e.g.
  `aces.gg$$script[tag-content="$('#alert').on('click'"][max-length="250"]`
  now converts to
  `aces.gg$$script:contains(/^(?=.{0,250}$)(?=.*\$\('#alert'\)\.on\('click').*/s)`
  instead of the CoreLibs-rejected
  `aces.gg$$script:contains($('#alert').on('click'):contains(/^(?=.{0,250}$).*/s)`.
  Likewise, the body of
  `msn.com$$li[class="hasimage"][tag-content="""NativeAdHeadlineItemViewModel"""][max-length="2000"]`
  now converts to
  `msn.com$$li[class="hasimage"]:contains(/^(?=.{0,2000}$)(?=.*"NativeAdHeadlineItemViewModel").*/s)`
  instead of a chain of two `:contains()` pseudo-classes.
  Multiple `[tag-content]` values and multiple `[wildcard]` globs are
  AND-merged the same way (`$$div[tag-content="a"][tag-content="b"]` →
  `$$div:contains(/^(?=.*a)(?=.*b).*/s)`), while a literal that is safe
  to chain (non-empty, not starting with `/`, containing no quotes,
  parentheses, brackets, braces, backslashes or colons) is still emitted
  as a standalone `:contains()` followed by at most one regex
  `:contains()`. Converted special attribute pseudo-classes are now
  appended after pre-existing `:contains()` pseudo-classes of the same
  compound selector. Deferred special attributes are emitted at the end
  of the compound selector they belong to, so a constraint on an
  ancestor is not moved to a descendant:
  `$$div[tag-content="a"] > span` converts to
  `$$div:contains(a) > span`, not `$$div > span:contains(a)`.
- `QuoteUtils.escapeAttributeDoubleQuotes()` and
  `QuoteUtils.unescapeAttributeDoubleQuotes()` no longer get stuck inside
  the first quoted attribute selector's value for the rest of the
  selector: an unpaired double quote now closes the value and leaves the
  nesting state. Previously, an attribute selector following a quoted one
  was handled as if it were still inside the first value, so the legacy
  `""` quote doubling there was paired with shifted quotes and escaped
  incorrectly. For example,
  `QuoteUtils.escapeAttributeDoubleQuotes('[a="x"][b="a""b"]')` now
  returns `[a="x"][b="a\"b"]`.
- A backslash at the end of a line no longer consumes the line break. Filter
  lists are line-oriented, so the following line is parsed as a separate rule
  again (previously it was merged into the preceding comment or rule), and CRLF
  rule boundaries now end at the `\r` offset instead of the `\n` half of the
  pair.
- Scriptlet compatibility data for `set-cookie-reload`,
  `trusted-set-cookie-reload`, and `trusted-suppress-native-method` again lists
  all parameters in the AdGuard platform entries. The platform-specific
  `parameters` list replaces `common.parameters` rather than extending it, so
  the common required parameters had been dropped and valid calls were reported
  as having too many arguments.
- CSS sub-parsing of uBlock `:style()` and `:remove()` rules now
  reports node locations in the original rule source instead of the
  trimmed sub-text. In `example.com##div[title='ab']:style(color:red)`
  the attribute value `ab` now reports 24..26 and the declaration
  `color:red` 35..44.

- Compatibility table lookups check the name against the entry of the platform
  asked for, as 4.x did, instead of against the whole feature row shared by
  all products. `supports()`, `get()`, `query()`, `queryAll()`, `getAll()` and
  the legacy `exists()` no longer report a name the platform does not declare:
  `exists('rewrite', GenericPlatform.AdgAny)` and
  `exists('redirect', GenericPlatform.AbpAny)` are `false` again, and the
  modifier validator rejects `$redirect=noopjs` for uBlock Origin (it calls the
  resource `noop.js`) and `$rewrite=abp-resource:noopjs` for ABP. Code that
  relied on the old behavior to map a name of one product onto another should
  call `translate()`.

- The data returned by the compatibility tables is frozen again, as in 4.x:
  the objects from `get()`, `query()` and `queryAll()`, their nested lists, and
  the array from `getAllVariants()`. Mutating a result no longer changes every
  later answer or the outcome of the validators.
- `groupByProduct()` lists each entry once per product. An entry that applies
  to many platforms (e.g. `third-party` on every AdGuard platform) used to be
  repeated once per platform.

- Combined legacy platform bitmasks are accepted by `exists()` again, as the
  changelog of 5.0.0-alpha.0 stated: `exists('third-party',
  SpecificPlatform.AdgOsWindows | SpecificPlatform.AdgOsMac)` is `true`
  instead of throwing `Unsupported legacy platform bitmask`. A feature exists
  for a combination when it exists for any of its members; a mask that is
  empty or has an unknown bit is still rejected.
- `Platform.parse()` throws for a platform that does not exist, such as
  `ubo_os_windows`, `abp_cb_ios` or `adg_os_chrome`, instead of building an
  object that never matches anything.
- A compatibility data key with a malformed platform expression is reported
  as a schema issue, so `safeParse` returns `success: false` instead of
  throwing a raw `Error`. An expression with an empty platform (`adg_any|`)
  or one whose negations leave no platform (`adg_os_any|~adg_os_any`) is
  rejected as well, since the data stored under such a key would be silently
  dropped.

- `reset()` of `RuleParserPipeline` and `FilterListPipeline` releases the
  source they parsed last, as the documentation says. Before, the whole
  filter list stayed reachable from the pipeline, and the token buffers grown
  for one very long rule stayed referenced, until the next parse.
- Parsing a `!+ PLATFORM(...)` hint no longer keeps the filter list alive: a
  module-level tokenizer held the list it was last given for the lifetime of
  the process, even after the pipeline was reset or dropped.

### Security

## [5.0.0-alpha.0] - 2026-10-12

### Added

- Added `walker` module (`src/walker/`) with high-performance, explicitly typed
  depth-first AST traversal: `walk()`, `find()`, `findLast()`, `findAll()`.
  Supports `enter`/`leave` hooks, `WalkAction.Skip`/`WalkAction.Stop` control,
  `reverse` traversal, `Set<string>` node-type filtering, and a typed `context`
  object.
- uBO scriptlet compatibility mapping for `google-ima3`, enabling
  ADG→UBO and UBO→ADG conversion of `google-ima3`/`google-ima` scriptlet rules
  ([FiltersCompiler#274]).
- New `Platform` class replacing bitwise platform enums with hierarchical
  `ProductCode`/`PlatformType` structure.
- Trie-based storage for compatibility table data with wildcard query support.
- `PlatformExpressionEvaluator` for parsing platform expressions with negation.
- `Safari` platform type.
- `parseHostRules` option in `ParseOptions` and host-rule parsing in
  `RuleParserPipeline` (produces `HostRule` nodes for `/etc/hosts`-style input).
- `parseDomainList` is now exported from the `@adguard/agtree` package root.
- `hasNativeCssPseudoClass` selector utility (exported from the package root and
  `@adguard/agtree/utils`).
- Re-exported the public AST node vocabulary from the package root as an
  explicit allow-list, including the `NodeType`, `ValueKind`, `ListNodeType`, and
  `ListItemNodeType` discriminants and node interfaces such as `RawRule`, `Raw`,
  `AppList`, `MethodList`, and `StealthOptionList`. Internal helpers (e.g.
  `defaultLocation`, `AnyNode`, `NetworkRuleBase`, and the `Css*ParseOptions`
  option types) are intentionally kept out of the public surface.
- Exported the list-parsing helper family from the package root: `parseModifier`,
  `parseAppList`, `parseMethodList`, and `parseStealthOptionList` (joining the
  already-exported `parseDomainList`).
- Exported `FilterListGenerator` from the package root, mirroring
  `FilterListPipeline`.
- Added structural readers `NetworkRuleDataReader` and `CosmeticRuleDataReader`,
  the `isHostRuleCandidate` helper, the `DomainItem` type, and a
  `RuleParserPipeline.parseStructural` entry point for zero-AST consumption of
  the structural parser output (`@adguard/agtree/parser`).
- Added `onParseError` option to `FilterListParseOptions`. In tolerant mode the
  pipeline now invokes `onParseError(error, ruleStart, ruleEnd)` for every rule
  that fails to parse, before wrapping it into an `InvalidRule` node.
- Added `RuleParserPipeline.parseFromCurrentCtx` to build an AST node from an
  already-populated structural context without re-tokenizing or re-running the
  structural parser.
- Re-introduced backward-compatible `RuleParser` and `defaultParserOptions` via
  `@adguard/agtree/parser` and the package root as a thin shim over
  `RuleParserPipeline`. The shim restores the AGTree v4 import surface and
  `parse(raw, options, baseOffset)` signature, forwarding `tolerant`,
  `isLocIncluded`, `parseAbpSpecificRules`, `parseUboSpecificRules`,
  `parseHostRules`, and `parseHtmlFilteringRuleBodies`, and honoring
  `ignoreComments` and `onParseError`.

  Note: the shim returns v5 nodes whose `syntax` is a numeric `SyntaxFlags`
  bitmask rather than the legacy string `AdblockSyntax`. Consumers that compare
  `rule.syntax` to the string enum (e.g. `@adguard/scriptlets` v2.x syntax
  predicates) require a v5-compatible release of that package.
- Re-exported the legacy `GenericPlatform`/`SpecificPlatform` bitmask enums and
  added an `exists(name, platform)` compatibility method to the compatibility
  tables, mapping legacy bitmask platforms onto `Platform` queries (specific
  masks map to concrete platforms, combined masks expand to their members).
- Exported `CosmeticRuleSeparatorKind` (named semantic kinds for the cosmetic
  separator sub-kind) from the package root and `@adguard/agtree/parser`.
- Added `AdgScriptletInjectionBodyGenerator.generateFromRawParams` to render
  canonical ADG scriptlet bodies directly from raw structural parameters
  without allocating AST nodes.
- `RawFilterListConverter.convertToAdg` now returns a `FilterListConversionResult`
  with a reverse source map (`ConversionSourceMap`), non-fatal per-rule errors,
  and reverse-lookup helpers (`getOriginalContent`, `getOriginalRuleText`, …).
  The list converter parses each line structurally and builds an AST only for
  conversion candidates. Added `conversionSourceMapValidator` and
  `createEmptyConversionSourceMap`. **BREAKING:** the second argument is now an
  options object — `convertToAdg(list, false)` becomes
  `convertToAdg(list, { tolerant: false })` (in JavaScript the old call silently
  enables tolerant mode) — and the converted text moved from `.result` to
  `.converted`.

### Changed

- **BREAKING:** Replaced bitwise platform enums (`GenericPlatform`/`SpecificPlatform`)
  with `Platform` class using `ProductCode` and `PlatformType` enums.
- **BREAKING:** `ModifierValidator.validate()` now takes `Platform[]` instead of bitwise `AnyPlatform`.
- **BREAKING:** Compatibility table API renamed: `find()` → `query()`, `query()` → `queryAll()`,
  `existsAny()` → `has()`.
- Removed `platform-helpers.ts` utilities — replaced by `Platform` class methods.
- Simplified public exports from `compatibility-tables`.
- **BREAKING:** Promoted the new pipeline implementations to the canonical
  module names. The `./generator-new` and `./converter-new` subpath exports are
  removed; use `./generator` and `./converter`. The `./parser` subpath now
  exposes the new structural parser.
- Updated in-source READMEs, OVERVIEW, and the package README to reflect the v5
  pipeline API, including a new Quick start section and corrected import paths.
- **BREAKING:** `RuleParserPipeline.parse()` and `parseRange()` now return the
  public `AnyRule` union (the internal `AnyParsedRule` alias was removed).
- **BREAKING:** Renamed the structural rule parser exposed via
  `@adguard/agtree/parser` from `RuleParser` to `StructuralRuleParser` to avoid
  colliding with the removed v4 `RuleParser` (which accepted a source string).
- **BREAKING:** The `@adguard/agtree/parser` subpath no longer exports internal
  buffer-layout constants (field offsets, record strides, bit flags) or
  low-level utility functions (`isPotentialNetModifier`, `matchMetadataHeader`,
  `regionEquals`, `skipWs`, `skipUntil`, `tokenStart`, `domainRecordsOffset`).
  It now exposes only the composition surface: the parser context lifecycle, the
  rule classifier and `RuleKind`, the structural parser classes, and the
  `*_MIN_DATA_SLOTS` sizing constants.
- `RawRuleConverter.convertToAdg` now reuses a shared `RuleParserPipeline`
  instance instead of allocating one per call.
- `RawRuleConverter.convertToAdg` and `RawFilterListConverter.convertToAdg` now
  parse at a fixed converter detail level (CSS selector/declaration and HTML
  filtering bodies enabled), so conversions no longer silently under-parse.
- `FilterListConversionResult.isConverted` is now a getter derived from
  `sourceMap.originals` instead of a constructor argument, and `product` is
  typed as `SpecificProductCode`, so a result can never claim to be converted
  while its source map is empty (or target `ProductCode.Any`).

### Removed

- Legacy `parser-legacy` module and its public exports (`RuleParser`,
  `CommentParser`, `NetworkRuleParser`, `FilterListParser`, `AppListParser`,
  `DomainListParser`, `MethodListParser`, `StealthOptionListParser`,
  `ModifierParser`, `ModifierListParser`, `ParameterListParser`,
  `HostRuleParser`, `HintParser`, `AgentParser`, `LogicalExpressionParser`,
  `CssTokenStream`, `ParserOptions`, `OnParseError`, `defaultParserOptions`).
- Legacy `converter`, `generator`, `nodes`, and `ast-utils` implementations
  (superseded by the new pipeline stack).
- Serializer and Deserializer APIs.

### Fixed

- Modifier validation no longer throws for wildcard platforms:
  `ModifierValidator.validate()` and `ModifiersCompatibilityTable.validate()`
  accept generic platforms such as `Platform.AdgAny` or `Platform.UboAny`, and
  `$redirect`/`$redirect-rule` values no longer raise "get() requires a specific
  platform" when validated against them. `Platform.Any` spans all products, so
  product-specific checks are skipped for it and only the modifier's existence
  is verified, matching the existing multi-product behavior.
- Comments starting with `!##` (e.g. `!###...` decorative separators, commonly
  used in AdGuard filter lists) are again classified as plain comments instead
  of preprocessor directives with unknown names.
- Network rule modifier separator detection no longer splits on a `$` preceded
  by a backslash or followed by `/` (a regex end anchor), so modifier values
  like `/^\\$ja=/` parse correctly.
- AdGuard CSS injection rules whose selector contains an unterminated quote
  inside a pseudo-class argument (e.g. `:contains(blockId: 'R-A))`) are now
  parsed as CSS injection rules instead of falling back to ABP snippet rules,
  including when they are wrapped in `@media`. Unterminated quotes outside such
  arguments keep their previous behavior.
- The `remove: true` property is no longer detected inside quoted declaration
  values, so `#$#.x { content: 'remove: true' }` is generated as written instead
  of turning into a removal rule.
- CSS injection bodies with tokens after the declaration block's closing brace
  (e.g. `#$#.a { color: red } garbage`) are now rejected instead of silently
  dropping the trailing content.
- Blocking rules using `$csp`, `$redirect`, `$redirect-rule`, `$removeheader`,
  `$replace`, or `$urltransform` without a value are now invalid, matching
  `ModifierValidator`: these modifiers may omit the value only in exception
  rules.
- Media queries in `@media`-wrapped CSS injection rules are no longer corrupted
  when `parseCssSelectorList: true` is combined with small parser capacities.
- The scanner's capacity-overflow fallback now treats `\f` as a line break, as
  the tokenizer does, so an oversized rule followed by a form feed no longer
  swallows the next rule into the same error.
- If `FilterListParseOptions.onParseError` throws, the exception now propagates
  out of `FilterListPipeline.parse()` instead of being passed to the callback a
  second time as the rule error.
- Network and cosmetic (`[$…]`) modifier parsing no longer drops the `$`
  separator when the first modifier name starts with an underscore, so noop
  modifiers such as `$_`, `$___`, and `$_invalid_` are parsed correctly.
- The legacy `RuleParser` shim now honors its advertised `tolerant`,
  `ignoreComments`, and `onParseError` options and the `baseOffset` argument.
  `tolerant` wraps failures in `InvalidRule` nodes; `ignoreComments`
  short-circuits comment rules before parsing and returns an `EmptyRule` for
  them (including malformed comment bodies such as `!#if (`, matching AGTree
  4.2.1); `onParseError` is invoked for parse errors caught in tolerant mode.
- `RuleKind` is now a regular enum, so `RuleKind.Network` is usable as a runtime
  value by consumers compiling with `isolatedModules` (previously the `const
  enum` declaration caused TS2748).
- `RuleParserPipeline.parseStructural` no longer exposes the previous rule's
  context for empty input, and `parseFromCurrentCtx` returns an `EmptyRule` for
  empty input, matching `parse`.
- `CosmeticRuleDataReader.getScriptletParams` now preserves empty (`NO_VALUE`)
  argument slots as empty strings instead of dropping them.
- `CompatibilityTableBase.exists` now maps specific legacy platform masks to
  concrete platforms, expands combined masks to their members (including the
  Safari/iOS content-blocker platforms), and rejects unmapped masks instead of
  answering with name existence.
- HTML filtering rules (`$$`, `$@$`) that carry an AdGuard `[$…]` modifier list
  no longer overwrite the modifier records with the selector-list body; the
  selector-list region is now placed after the modifier records.
- Cosmetic `[$…]` modifier-list bracket matching now skips regex-literal values
  (e.g. `$path=/…/`), so a `]` inside a regex character class no longer closes
  the modifier list prematurely.
- ABP CSS injection (`##selector { declarations }`) is now gated behind the
  `parseAbpSpecificRules` option; when disabled, such rules are no longer
  promoted to `CssInjectionRule` and remain element-hiding rules (their raw body
  keeps the declaration block so consumers can reject it).
- `RawRuleConverter` and `RawFilterListConverter` no longer fail on rules whose
  CSS the strict sub-parsers reject (pseudo-element or namespace selectors,
  consecutive combinators, malformed declaration lists). Such rules fall back to
  raw CSS nodes and still convert, as they did before the fixed converter detail
  level was introduced.
- CSS declaration lists longer than `DEFAULT_MAX_DECLARATIONS` (16) no longer
  abort conversion: the declaration sub-parser signals the capacity overflow via
  `ctx.status` instead of throwing, and the cosmetic AST builders now treat that
  as a rejection and fall back to raw declaration nodes.

[5.0.0-alpha.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v5.0.0-alpha.0

## [4.2.1] - 2026-08-12

### Added

- New `value_optional_exception_only` compatibility table optional field for
  assignable modifiers whose value may be omitted only in exception rules,
  e.g. `$urltransform`, `$permissions`, etc.

### Changed

- Valueless modifiers are now invalid in blocking rules for `$urltransform`,
  `$csp`, `$permissions`, `$redirect`, `$redirect-rule` and `$removeheader` —
  the value may only be omitted in exception rules, e.g.
  `@@||example.com^$urltransform`.
- Valueless `$replace` is now valid in exception rules (previously rejected
  everywhere) but invalid in blocking rules.

### Fixed

- `redirect-rule` modifier `value_format` for AdGuard platforms was missing
  the `googletagmanager-gtm` entry (present in `redirect` modifier), causing
  `modifierValidator.validate()` to incorrectly reject valid
  `redirect-rule=googletagmanager-gtm` rules [FiltersCompiler#159].

[4.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.2.1
[FiltersCompiler#159]: https://github.com/AdguardTeam/FiltersCompiler/issues/159

## [4.2.0] - 2026-07-27

### Added

- $urltransform modifier support [AGLint#249].

[AGLint#249]: https://github.com/AdguardTeam/AGLint/issues/249
[4.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.2.0

## [4.1.2] - 2026-07-24

### Fixed

- UBO → AdGuard conversion of `json-prune-fetch-response` and
  `json-prune-xhr-response` scriptlets: uBO key/value args for `propsToMatch`
  and `stackToMatch` are now remapped into AdGuard positional argument slots
  instead of being passed through positionally [FiltersCompiler#250].

[4.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.1.2
[FiltersCompiler#250]: https://github.com/AdguardTeam/FiltersCompiler/issues/250

## [4.1.1] - 2026-04-24

### Added

- uBO scriptlet compatibility mapping for `google-ima3`, enabling
  ADG→UBO and UBO→ADG conversion of `google-ima3`/`google-ima` scriptlet rules
  ([FiltersCompiler#274]).

[4.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.1.1
[FiltersCompiler#274]: https://github.com/AdguardTeam/FiltersCompiler/issues/274

## [4.1.0-beta.0] - 2026-04-21

## Added

- Path-in-domain syntax support for cosmetic rules [#169].

[4.1.0-beta.0]:https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.1.0-beta.0
[#169]: https://github.com/AdguardTeam/tsurlfilter/issues/169

## [4.0.4] - 2026-03-26

### Fixed

- Conversion of HTML filtering rule where `[tag-content]` value contains
  an escaped double quotes `"`.

[4.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.4

## [4.0.3] - 2026-03-24

### Fixed

- Combine `min-length` and `max-length` into single regexp
  during HTML filtering rule conversion [#187].

[4.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.3
[#187]: https://github.com/AdguardTeam/tsurlfilter/issues/187

## [4.0.2] - 2026-03-17

### Fixed

- Parsing of pseudo-class selectors containing attribute selectors,
  e.g., `:not([class])`.

[4.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.2

## [4.0.1] - 2026-02-19

### Added

- Export of `CssTokenStream`.
- `CssTokenStream.hasNativeCssPseudoClass()` for checking
  if there are any pseudo-classes that may be considered as extended
  but also supported natively as standard CSS, i.e. `:has()`, `:is()`, `:not()`.
- Improved HTML filtering rule syntax support which includes following [#96]:
    - Full CSS selector syntax support in parser, generator:
        - combinators (`<space>`, `>`, `+`, `~`, `,`),
        - pseudo-class selectors (e.g., `:nth-child(2n)`, `:first-of-type`, etc.),
        - attribute selector operators (`^=`, `$=`, `*=`, `~=`, `|=`),
        - attribute selector flags (e.g., `i`, `s`),
        - attribute selector value quoting (different quote styles and unquoted values).
    - [`:contains()`] pseudo-class support.
    - Conversion of [deprecated HTML filtering special attribute selectors] to [`:contains()`] pseudo-class.
    - `parseHtmlFilteringRuleBodies` option to `ParserOptions` which enables/disables
    parsing of CSS selector into AST nodes in HTML filtering rule bodies, defaults to `false`.


### Removed

- Serializer and Deserializer APIs.
- Bitwise platform enums (`GenericPlatform`, `SpecificPlatform`) and related helpers.

[4.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.1
[#96]: https://github.com/AdguardTeam/tsurlfilter/issues/96
[`:contains()`]: https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules--contains
[deprecated HTML filtering special attribute selectors]: https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules--special-attributes

## [3.4.3] - 2025-12-11

### Added

- Support of `googlesyndication.com/adsbygoogle.js` alias for
  `googlesyndication-adsbygoogle` in compatibility tables.
- Support for `prevent-innerHTML` scriptlet in compatibility tables.

[3.4.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.4.3

## [3.4.1] - 2025-11-28

### Added

- Export for `getHumanReadableProductName`.

### Fixed

- Improved platform names.

[3.4.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.4.1


## [3.4.0] - 2025-11-28

### Added

- Export for `AdblockProduct`.
- Export for `hasPlatformMultipleProducts`, `getProductGenericPlatforms`, `getProductSpecificPlatforms`,
  `platformToAdblockProduct`, `getPlatformsByProduct`, `getHumanReadablePlatformName`, `stringifyPlatforms`,
  `getAllPlatformNames` platform helpers.
- Export for `PLATFORM_NEGATION`, `PLATFORM_SEPARATOR` constants.
- Export for `PlatformsByProduct`, `AnyPlatform` types.

### Changed

- Modifier validator now accepts compatibility platforms mask instead of syntax.

### Fixed

- Type safety for `GenericPlatform` and `SpecificPlatform` by adding branded types.
- Improved `AnyPlatform` type by adding support for numeric values.
- Improved type safety for compatibility tables functions.

[3.4.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.4.0

## [3.3.1] - 2025-11-25

### Fixed

- Support for negative priority suffix in UBO redirects rules.

[3.3.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.3.1

## [3.3.0] - 2025-11-20

### Added

- Support for regexp in `domain` modifier [#105].
- `stringifyPlatforms` for stringifying compatibility table platforms.
- `getHumanReadablePlatformName` for getting a human-readable platform name.
- `AnyPlatform` type for representing any platform.

[3.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.3.0
[#105]: https://github.com/AdguardTeam/tsurlfilter/issues/105

## [3.2.5] - 2025-11-12

### Fixed

- Selector validation for single-letter HTML tags [#172].

[3.2.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.5
[#172]: https://github.com/AdguardTeam/tsurlfilter/issues/172

## [3.2.4] - 2025-10-17

### Added

- Support for `onParseError` callback in the parser.
- Support for `prevent-canvas` scriptlet in compatibility tables [FiltersCompiler#260].

[FiltersCompiler#260]: https://github.com/AdguardTeam/FiltersCompiler/issues/260

## [3.2.3] - 2025-08-28

### Fixed

- Conversion for unquoted legacy ExtCss attribute selectors.

## [3.2.2] - 2025-07-08

### Added

- UBO alias `ubo-nobab` for AdGuard *scriptlet* `prevent-bab`.

### Fixed

- Recognition of `uBO` modifier in a string with several colons.

[3.2.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.2

## [3.2.1] - 2025-05-28

### Added

- Support for converting HTML rules to uBlock syntax in the `RuleConverter`.

### Fixed

- Types for `NodeNext` module resolution.

[3.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.1

## [3.2.0] - 2025-05-22

### Added

- Support for converting HTML rules to uBlock syntax.

[3.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.0

## [3.1.5] - 2025-05-20

### Added

- UBO alias `nofab.js` for AdGuard *scriptlet* `prevent-fab-3.2.0`.

[3.1.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.5

## [3.1.4] - 2025-05-19

### Fixed

- Updated `zod` dependency to version `3.24.4` to resolve vulnerability warnings.

[3.1.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.4

## [3.1.3] - 2025-04-29

### Added

- Export of `FilterListGenerator` from `@adguard/agtree/generator`.

[3.1.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.3

## [3.1.2] - 2025-04-23

### Added

- Export of `FilterListConverter` and `RawRuleConverter`.

[3.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.2

## [3.1.1] - 2025-04-17

### Changed

- Proper conversion of the cosmetic rule separators to uBlock Origin format.
- Limit conversion of `ADG` scriptlets to `uBO` if no equivalents are available.

### Fixed

- Removed a space in the list of parameters in the `safari_cb_affinity` directive.

[3.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.1

## [3.1.0] - 2025-03-31

### Added

- Converter of `ADG` cosmetic rule modifier list to `uBO`.

[3.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.0

## [3.0.1] - 2025-02-28

The version is the same as [3.0.0-alpha.5], just removed `alpha` channel.

[3.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.1

## [3.0.0-alpha.5] - 2025-02-07

### Changed

- No `semver` usage in `agent-parser` to improve code speed, reduce bundle size
  and avoid issues with ESM imports.

[3.0.0-alpha.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.5

## [3.0.0-alpha.4] - 2025-02-03

### Changed

- Updated [@adguard/css-tokenizer] to `v1.2.0` which introduces the `hasToken` function.

[3.0.0-alpha.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.4

## [3.0.0-alpha.3] - 2025-01-30

### Changed

- Better usage of ESM pure imports for `tldts` dependency.

[3.0.0-alpha.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.3

## [3.0.0-alpha.2] - 2024-12-17

### Changed

- Switched to a pure ESM package.

[3.0.0-alpha.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.2

## [3.0.0-alpha.1] - 2024-12-11

### Changed

- The API is separated across entry points: `@adguard/agtree/parser`, `@adguard/agtree/generator`,
  `@adguard/agtree/converter`, `@adguard/agtree/validator`, `@adguard/agtree/compatibility-tables`,
  and `@adguard/agtree/utils`.

[3.0.0-alpha.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.1

### Fixed

- Missing children data in the deserializer for certain nodes.
- Add error messages for rules parsing errors.

## [2.3.0] - 2024-12-19

### Added

- Support for ABP-syntax CSS injection rules [tsurlfilter#143].

[2.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.3.0
[tsurlfilter#143]: https://github.com/AdguardTeam/tsurlfilter/issues/143

## [2.2.0] - 2024-11-27

### Removed

- `xregexp` library as a runtime dependency. It remains a development dependency for processing YAML files,
  enabling enhanced readability and maintainability of regex patterns through free-spacing mode and inline comments.
  However, xregexp is no longer bundled with the library to significantly reduce memory usage and bundle size,
  improving overall performance.
  The library now uses native ECMAScript regex patterns at runtime, ensuring compatibility
  without the additional overhead of xregexp. Related to [AdguardBrowserExtension#3037].

[2.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.2.0
[AdguardBrowserExtension#3037]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3037

## [2.1.4] - 2024-11-25

### Added

- Error messages for rules parsing errors.

### Fixed

- Missing children data in the deserializer for certain nodes.

[2.1.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.4

## [2.1.3] - 2024-10-21

### Fixed

- Optimized performance of parsing uBlock filter parameters [AdguardBrowserExtension#2962].

[AdguardBrowserExtension#2962]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2962
[2.1.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.3

## [2.1.2] - 2024-09-19

### Fixed

- `RegExpUtils.isRegexPattern()` if a regexp contains a slash inside the pattern.

[2.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.2

## [2.1.1] - 2024-09-19

### Fixed

- Optimized build size.

[2.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.1

## [2.1.0] - 2024-09-18

### Added

- `UboParameterListParser` to parse uBO parameter lists, like scriptlet parameters.

### Changed

- Scriptlet injection parser now requires quotes for AdGuard scriptlets and uses `UboParameterListParser` for uBO
  scriptlets to provide more consistent parsing.

[2.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.0

## [2.0.2] - 2024-09-10

### Fixed

- Handling last position in `PositionProvider`.

### Removed

- Browser-specific builds. If you need to use AGTree in browser environment, you can use jsDelivr's automatic builds
  or bundlers like Webpack / Rollup / ESBuild without any issues, AGTree does not have any non-browser-compatible code.

[2.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.0.2

## [2.0.1] - 2024-09-06

### Added

- Support for uBO's legacy `script:inject` mask.
- Support for uBO's redirect priority in the compatibility table name normalization.
- `resource_types` field to the redirects compatibility table.
- Support for converting network rules to uBO syntax.

### Fixed

- Conversion for uBO's `rc` and `ra` scriptlets.
- Converter now unescape scriptlet separators from the previous rule, if needed,
  e.g. it unescapes commas when converting from uBO to AG syntax.

[2.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.0.1

## [2.0.0] - 2024-08-15

### Added

- Integrated [@adguard/css-tokenizer] package.
- Adjustable syntax parsing. This makes possible to disable parsing of uBO and ABP syntaxes, which can be useful when
  parsing known-syntax filters.
- `PositionProvider` to convert offsets to line/column pairs.
- `OutputByteBuffer` and `InputByteBuffer` utility classes.
- Binary serialization / deserialization for AST nodes. Practically, this means adding `serialize` and `deserialize`
  methods to AGTree classes.
- `decodeTextPolyfill` and `encodeIntoPolyfill` utility functions.
- `includeRaws` parser option.
- `HostRuleParser` parser class to make it possible to parse host-like rules to `HostRule` node.
- Compatibility table API.
- Compatibility table wiki, which is generated via the compatibility table API.
- Protected Audience API directives to `$permissions` modifier validator.
- Possibility to convert scriptlet rules to uBO syntax.
- Performance benchmarking.

### Changed

- Reworked CSS parsing. Now it is based on `@adguard/css-tokenizer` package, and only necessary parts of CSS are parsed.
- Consistent signature for all parser classes: `ParserClass.parse(source, options)`.
- Location parsing now optional. It can be disabled by passing `isLocIncluded: false` option to the parsers. This
  reduces memory consumption and improves performance if location is not needed.
- Modifier node's `modifier` property renamed to `name`.
- `ScriptletInjectionBodyParser` divided into `AdgScriptletInjectionBodyParser`, `UboScriptletInjectionBodyParser`
  and `AbpSnippetInjectionBodyParser`.
- Locations (`offset`, `line`, `column`) are changed to only one `offset` value. If you need to get line/column, you
  should use `PositionProvider` class.
- Parser functions signature to `parse(source, options, baseOffset, ...additionalArgs)`.
- Removed `Parameter` node from the AST and replaced it with `Value` node.
- If a parameter is empty, it parsed as `null` instead of empty string.
- `SimpleCommentParser` now has a separate class.
- Logical operator types are now consistent, we only use the `OperatorValue` enum.
- Reworked the compatibility table structure.
- Library now use CJS.
- `version` export renamed to `AGTREE_VERSION`.

### Removed

- `@adguard/scriptlets` library. It is not needed anymore, because AGTree now has its own compatibility tables.
- `css-tree` library. It is not needed anymore, because AGTree now uses `@adguard/css-tokenizer` package.
- `##^`/`#@#^` and `##+`/`#@#+` from the cosmetic rule separator finder. Instead, `##`/`#@#` is used, and the `^`/`+` is
  checked in the body parser.

### Fixed

- HTML rule converter now correctly handles the new `:contains()` syntax.
- Location handling for `FilterListParser`.
- Performance issues.

[2.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.0.0

## 1.1.8 - 2024-04-24

### Added

- Export path for type declarations.
- Support for `fenced-frame-src`, `referrer`, `require-trusted-types-for`, `script-src-attr`, `script-src-elem`,
  `style-src-attr`, `style-src-elem`, `trusted-types` CSP directives for `$csp` modifier validation: [#126].

[#126]: https://github.com/AdguardTeam/tsurlfilter/issues/126

## 1.1.7 - 2023-11-07

### Added

- Support of `referrerpolicy` modifier [#98].

[#98]: https://github.com/AdguardTeam/tsurlfilter/issues/98

## 1.1.6 - 2023-09-22

### Changed

- Converter now returns an object with `result` and `isConverted` properties instead of just `result`.
- Filter list converter now accepts a second argument `tolerant` which allows
  to convert filter lists with invalid rules.

### Added

- `RawRuleConverter` class for converting raw rules.
- `RawFilterListConverter` class for converting raw filter lists.

### Fixed

- Improved converter's performance.

## 1.1.5 - 2023-09-05

### Changed

- Validation of `$csp` and `$permissions` modifiers value
  by custom pre-defined validator instead of regular expression.

### Added

- Exports to `package.json`.

## 1.1.4 - 2023-08-30

### Fixed

- Validation of `$redirect` and `$replace` modifiers by `ModifierValidator.validate()`.

## 1.1.3 - 2023-08-28

### Added

- Validation of modifier values due to `value_format`.

## Changed

- `ModifierValidator.validate()` result type `ValidationResult` — `valid` property instead of `ok`.

## 1.1.2 - 2023-08-14

### Fixed

- Compatibility tables validation of ABP syntax `$rewrite`.
- Detecting closing parenthesis in ADG/uBO scriptlets while parsing.

## 1.1.1 - 2023-08-11

### Fixed

- Validation of assignable modifiers which may be used without a value.

## 1.1.0 - 2023-08-10

### Added

- Compatibility tables for modifiers.
- Validator for modifiers.
- Basic rule converter.
- New utils (regex, quotes).

### Changed

- Updated dependencies.
- Improved library build.
- Improved CSSTree utils.
- Export CSSTree utils.
- Store raw data while parsing.
- General code improvements.

### Fixed

- Package metadata.
- Type import/export.
- Modifier list parsing.
- Scriptlet parsing.
- Metadata parsing.

## 1.0.1 - 2023-05-24

### Added

- Migrated parser from AGLint to a separate package.

[@adguard/css-tokenizer]: ../css-tokenizer/CHANGELOG.md
