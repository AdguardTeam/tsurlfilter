# AGTree Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog], and this project adheres to [Semantic Versioning].

[Keep a Changelog]: https://keepachangelog.com/en/1.0.0/
[Semantic Versioning]: https://semver.org/spec/v2.0.0.html

## [Unreleased]

### Added

- The parser, generator and converter stack was rewritten around a zero-AST
  structural pipeline. `RuleParserPipeline` and `FilterListPipeline` tokenize
  and classify a rule once and build AST nodes only when needed;
  `StructuralRuleParser` is the low-level classifier exposed from
  `@adguard/agtree/parser`.
- A `walker` module (`@adguard/agtree/walker`) with explicitly typed
  depth-first traversal: `walk()`, `find()`, `findLast()` and `findAll()`,
  `enter`/`leave` hooks, `WalkAction.Skip`/`WalkAction.Stop`, reverse
  traversal, node-type filtering and a typed `context` object.
- `find()`, `findLast()` and `findAll()` accept a type guard and narrow the
  result, so `find(root, isNetworkRule)` is `NetworkRule | undefined` instead
  of `AnyWalkNode | undefined`.
- The compatibility tables use a trie with wildcard queries and support
  `PlatformExpressionEvaluator` expressions (including negation) and the
  `Safari` platform type.
- `translate(name, platform)` on the compatibility tables maps a name or alias
  of any product onto the entry of the given platform, e.g.
  `scriptletsCompatibilityTable.translate('acs', Platform.AdgAny)`.
- Compatibility tables expose `exists(name, platform)`, and the legacy
  `GenericPlatform`/`SpecificPlatform` bitmask enums are re-exported. A
  combined bitmask is accepted and a feature exists for it when it exists for
  any member.
- The `parseHostRules` option and `HostRule` nodes for `/etc/hosts`-style
  input, including the `isHostRuleCandidate` and `splitHostRule` helpers and the
  `DomainItem` type.
- New public exports: `parseDomainList`, `parseModifier`, `parseAppList`,
  `parseMethodList`, `parseStealthOptionList`; `FilterListGenerator` from the
  package root; `CosmeticRuleSeparatorKind`; a standalone
  `hasNativeCssPseudoClass` function (previously only a `CssTokenStream`
  method in 5.x); and the node vocabulary as an explicit allow-list
  (`NodeType`, `ValueKind`, `ListNodeType`, `ListItemNodeType` and the node
  interfaces). Internal helpers stay out of the public surface.
- `NetworkRuleDataReader` and `CosmeticRuleDataReader`, and
  `RuleParserPipeline.parseStructural` / `parseFromCurrentCtx`, for
  zero-AST consumption of the structural parser output.
- `FilterListParseOptions.onParseError(error, lineStart, lineEnd)`, invoked
  for every rule that fails in tolerant mode before it becomes an
  `InvalidRule` (the parser-level callback existed in 5.x; the filter-list
  pipeline option is new).
- `AdgScriptletInjectionBodyGenerator.generateFromRawParams` renders canonical
  ADG scriptlet bodies from raw structural parameters without AST nodes.
- `RawFilterListConverter.convertToAdg` returns a
  `FilterListConversionResult` with a reverse source map
  (`ConversionSourceMap`), non-fatal per-rule errors and reverse-lookup
  helpers (`getOriginalContent`, `getOriginalRuleText`, …), plus
  `conversionSourceMapValidator` and `createEmptyConversionSourceMap`.
- `QuoteUtils.quoteAndEscape()` encloses a string in quotes and escapes the quotes in
  it.
- `CosmeticRuleSeparatorUtils.findModifierListEnd()` finds the `]` that closes the
  modifier list of a cosmetic rule.
- `collectRegexValueRegions()` and the `RegexValueRegion` type are exported
  from `@adguard/agtree/utils`; they locate the `=/…/` value regions of a
  network rule, including the replacement part of `$replace`, without
  tokenizing the rule.
- `isModifierListStart()` is exported from `@adguard/agtree/utils`; it reports
  whether a `$` can start a modifier list, matching the structural parser.
- `combineSyntax(...flags)` builds a `SyntaxFlags` value from product bits, so
  `SYNTAX_ADG | SYNTAX_UBO` no longer needs an `as SyntaxFlags` cast.
- `AttributeSelectorWithValue` has an optional `quoteType: QuoteType`.
  Parsing records `QuoteType.Single` for a single-quoted value; generation
  uses the recorded quote style and falls back to double quotes.
- Scriptlet compatibility data now covers the current AdGuard Scriptlets,
  uBlock Origin and AdBlock Plus registries, including trusted variants,
  JSON-edit and JSONL-edit request and response scriptlets, navigation and
  clipboard protections, Eyeo monitoring snippets, and AdGuard redirect
  resources exposed as scriptlets.
- `ScriptletsCompatibilityTable.validate()` validates scriptlet names,
  required parameters, variadic arguments, uBO key-value tokens and
  parameter patterns. uBlock Origin scriptlet names without the `.js`
  suffix resolve to the suffixed entries.
- `modifiersCompatibilityTable.validate()` validates a modifier and its value, and
  checks whether it conflicts with the other modifiers of the rule. In
  `ruleModifierNames`, write a negated modifier with `~`, e.g. `~script`.
- `extendedCssPseudoClassesCompatibilityTable` tells which Extended CSS
  pseudo-classes AdGuard, uBlock Origin and Adblock Plus support, e.g.
  `:contains()`, `:upward()` or `:remove()`, and which arguments they accept. Its
  `validate()` checks a single pseudo-class.
- `ValidationContext` and `ValidationIssue` are exported from the package
  for compatibility table validators.
- The redirect compatibility table now includes the `freewheel-admanager` and
  `google-ima3-dai` AdGuard redirects, and the newer uBlock Origin redirects
  such as `adthrive_abd.js`, `optimizely.js`, `piano-analytics.js`,
  `sensors-analytics.js`, `noop-vast2.xml`, `noop-vast3.xml`,
  `noop-vast4.xml`, and `noeval-silent.js`, together with their aliases and
  resource types.
- `getCssInjectionMarkers()` is exported from `@adguard/agtree/utils`. It reads
  the `remove` and `debug` markers of a CSS injection rule.
- `CssDeclarationList` and `ScriptletInjectionRuleBody` have a
  `trailingSemicolon` flag, so the last `;` is kept when a rule is generated.
- `firstLineStart()`, `findLineEnd()` and `skipLineBreak()` are exported from
  `@adguard/agtree/utils`. They find the lines of a filter list text as the
  parser does.
- The constants `BOM`, `CR` and `LF` are exported from `@adguard/agtree/utils`.
- `FilterList.byteOrderMark` tells whether a filter list starts with a byte order
  mark. The mark is kept when the list is generated.
- Modifier compatibility data for more modifiers: `$xmlprune`, `$reason`,
  `$popunder`, `$strict-first-party` and `$strict-third-party` in AdGuard apps;
  `$permissions` in AdGuard Browser Extension; `$ipaddress`, `$urlskip`, `$top`,
  `$requestheader`, `$reason`, `$uritransform` and `$permissions` in uBlock
  Origin; `$addheader`, `$header` (Firefox), `$sitekey` and `$webbundle` in
  Adblock Plus.
- Support for `$method` without negation in AdGuard for iOS and Safari.
- `modifierValidator.validate()` has an `isDollarSignAllowed` parameter. Set it to
  `true` if AdGuard apps do not read the `$` in the value as the start of the
  modifiers because of the rest of the rule, e.g. for the `$cookie` modifier of
  `||example.com^$cookie=/[a$b]/,domain=/example.org$/`.
- `Platform` has the MV3 versions of the browser extensions, e.g.
  `Platform.AdgExtChromeMv3` and `Platform.UboExtChromeMv3`. Their modifier
  compatibility data has only what they support, e.g. no `$redirect-rule`.
- `Platform` has the DNS products of AdGuard: `Platform.AdgDnsHome` (AdGuard Home),
  `Platform.AdgDnsCloud` (AdGuard DNS), `Platform.AdgDnsApps` (DNS filtering of
  AdGuard apps) and `Platform.AdgDnsAny`. `Platform.Any` and `Platform.AdgAny` do not
  contain them.
- Modifier compatibility data of the DNS products: `$important`, `$badfilter` and
  `$denyallow`, and the new `$client`, `$ctag`, `$dnsrewrite`, `$dnstype` and
  `$respgeo`. The validator checks the values of the new modifiers too, but for
  `Platform.Any` it accepts every value.
- More modifier aliases in the compatibility data, e.g. `$queryprune` for AdGuard
  and uBlock Origin, `$beacon` and `$responseheader` for uBlock Origin, and
  `$background` for Adblock Plus.

### Changed

- **BREAKING:** only LF, CRLF and a lone CR end a line of a filter list. A form
  feed is a character of the rule, also in `PositionProvider`.
- **BREAKING:** a line break at the end of a filter list no longer adds an
  `EmptyRule`, and an empty filter list has no rules. The new
  `FilterList.trailingLineBreak` flag keeps the last line break when the list is
  generated.
- A byte order mark is not part of the first rule, so the location of this rule
  starts at 1, e.g. in `\uFEFF||example.com^`.
- **BREAKING:** a comment that is over one of these limits is a syntax error: 32
  parameters in a hint or `!#safari_cb_affinity`, 240 hints, 480 agents, and 32
  operands, operators and pairs of parentheses in `!#if`. With
  `parseHtmlFilteringRuleBodies`, an HTML filtering rule can have 8 selectors
  with 64 parts in total.
- **BREAKING:** a rule with more than 65,536 modifiers, 262,144 tokens or 32,767
  scriptlet arguments throws a `CapacityOverflowError`. So does a cosmetic rule
  with more than 65,536 domains.
- **BREAKING:** a line such as `## .ad` or `#@# .ad` is an element hiding rule,
  not a comment.
- **BREAKING:** white space in a comma-separated domain list, e.g.
  `example.com, example.org##.ad`, is an `AdblockSyntaxError`.
- **BREAKING:** a `~` at the end of a domain, e.g. `example.com~##.ad`, or two
  `~` in it, e.g. `example.com~~example.org##.ad`, are an `AdblockSyntaxError`.
- **BREAKING:** an unknown flag of a regexp domain is an `AdblockSyntaxError` if
  another domain follows, e.g. `/a/z,example.com##.ad`.
- **BREAKING:** an `#$#` rule with an empty block, e.g. `#$#body { ; }` or
  `#$#log {}`, or with an `@media` in another `@media` is an
  `AdblockSyntaxError`. So is a rule with an unclosed block, e.g.
  `#$#.ad { color: red`, if it does not start with a word that can be a snippet
  name.
- **BREAKING:** an empty `#%#//scriptlet()` call is allowed only in an exception
  rule.
- **BREAKING:** `:remove()` with an argument, e.g. `##.ad:remove(1)`, is an
  `AdblockSyntaxError`. So is `:matches-path()` or `:matches-media()` without an
  argument.
- A CSS injection rule with `remove: true` keeps its block in
  `declarationList`, so other declarations, e.g. `debug: true`, are not lost. The
  generated rule has no comments in this block, and `remove: true !important` is
  generated as `remove: true`, because Extended CSS accepts only this form.
- **BREAKING:** the modifier compatibility data follows the behavior of each
  product, so the modifier validator rejects modifiers and aliases that a product
  does not support, e.g. `$popup` for AdGuard Content Blocker for Android,
  `$object` for AdGuard for iOS and Safari, `$from` for AdGuard Browser Extension,
  `$cname` for uBlock Origin in Chromium-based browsers, or `$xhr` for Adblock
  Plus.
- **BREAKING:** the modifier validator rejects a negation that a product does not
  support, e.g. `$~match-case` for AdGuard apps and uBlock Origin, or
  `$~inline-script` for AdGuard apps and browser extensions.
- **BREAKING:** for AdGuard Browser Extension MV2 and uBlock Origin, the modifier
  validator rejects lists in `$removeparam`, e.g. `$removeparam=a|b`.
- For AdGuard Browser Extension MV2 and uBlock Origin, the modifier validator
  accepts `$removeparam=~`.
- **BREAKING:** for AdGuard apps and browser extensions, the modifier validator
  rejects a `$removeparam` regular expression without an end, e.g.
  `$removeparam=/foo` or `$removeparam=~/foo`.
- **BREAKING:** for AdGuard apps, the modifier validator rejects `=` in a
  `$removeparam` name, e.g. `$removeparam=a=b`.
- **BREAKING:** for AdGuard apps, the modifier validator accepts only the flag `i`
  in `$removeparam`, e.g. `$removeparam=/x/g` is not valid.
- **BREAKING:** for AdGuard apps, the modifier validator accepts only the flags
  `i` and `s` in `$replace`, e.g. `$replace=/a/b/g` is not valid.
- **BREAKING:** for AdGuard apps and browser extensions, the modifier validator
  rejects an invalid regular expression in `$urltransform`, e.g.
  `$urltransform=/(/b/`.
- **BREAKING:** for AdGuard apps, the modifier validator accepts only the flags
  `i` and `s` in `$urltransform`, e.g. `$urltransform=/a/b/g` is not valid.
- For AdGuard apps and extensions, the modifier validator accepts every character
  of an HTTP header name in `$removeheader`.
- For uBlock Origin, the modifier validator accepts `$removeparam` without a
  value.
- For uBlock Origin, the modifier validator accepts `$popunder` in exception rules.
- The conflict lists of modifiers contain only the restrictions which the
  products enforce.
- The redirect compatibility table now matches the AdGuard Scriptlets,
  uBlock Origin, and Adblock Plus redirect manifests: aliases, product
  mappings, `docs`, `version_added`, and `resource_types` are corrected.
  Redirects that are scriptlets, not redirect resources (`nowebrtc`,
  `no-topics`, `no-protected-audience`), are removed from the redirects table,
  and `nobab.js` removed in uBlock Origin 1.73.0 is marked as removed.
- A name or alias can now resolve to different entries per platform: `get()`
  and `translate()` return `noeval` for `silent-noeval.js` on AdGuard and
  `noeval-silent.js` on uBlock Origin, and `queryAll()` returns all matching
  entries.
- **BREAKING:** bitwise `GenericPlatform`/`SpecificPlatform` platforms are
  replaced by the `Platform` class with `ProductCode`/`PlatformType`,
  `ModifierValidator.validate()` takes `Platform[]` instead of a bitwise
  `AnyPlatform`, and the compatibility table API is renamed: `find()` →
  `query()`, `query()` → `queryAll()`, `existsAny()` → `has()`. The
  compatibility-table exports are simplified, and the `platform-helpers`
  utilities are gone (use the `Platform` methods).
- **BREAKING:** the new pipelines take the canonical module names. The
  `./generator-new` and `./converter-new` subpaths are removed, and
  `./parser` now exposes the structural parser rather than the v4 parser.
- **BREAKING:** `RuleParserPipeline.parse()`/`parseRange()` return the public
  `AnyRule` union, the structural rule parser is named `StructuralRuleParser`,
  and `@adguard/agtree/parser` no longer exports buffer-layout constants,
  field offsets or low-level utilities (`isPotentialNetModifier`,
  `matchMetadataHeader`, `regionEquals`, `skipWs`, …, `domainRecordsOffset`).
  It exposes the context lifecycle, the classifier and `RuleKind`, the
  structural parser classes and the `*_MIN_DATA_SLOTS` constants.
- **BREAKING:** `RawFilterListConverter.convertToAdg(list, options)` takes an
  options object (`convertToAdg(list, false)` becomes
  `convertToAdg(list, { tolerant: false })`; the old JavaScript call silently
  enables tolerant mode) and returns converted text in `.converted` rather
  than `.result`. `FilterListConversionResult.isConverted` is a getter
  derived from the source map, and `product` is a `SpecificProductCode`.
- **BREAKING:** the v4-compatible `RuleParser` shim returns v6 nodes whose
  `syntax` is a numeric `SyntaxFlags` bitmask, not the legacy string
  `AdblockSyntax`. Consumers that compare `rule.syntax` with the string enum
  (e.g. `@adguard/scriptlets` 2.x predicates) need a v6-compatible release.
- `@adguard/css-tokenizer` is no longer a runtime dependency: the package uses
  its own CSS tokenizer.
- `RawRuleConverter` reuses a shared `RuleParserPipeline`; both raw converters
  parse at a fixed converter detail level (CSS selector/declaration and HTML
  filtering bodies enabled), so conversions no longer silently under-parse.
- Data readers (`NetworkRuleDataReader`, `CosmeticRuleDataReader`) refuse to
  read once the parser context has been reused: every getter compares the
  context generation captured at construction. They borrow `ctx.data` and
  `ctx.source` instead of copying them, so a reader kept across a parse
  throws instead of silently returning another rule's data.
- Syntax rejections of cosmetic headers, uBO modifiers and domain lists are
  `AdblockSyntaxError`s with a range instead of plain `Error`s, so tolerant
  consumers can report the location: unclosed/empty `[$...]`, empty cosmetic
  body, misplaced `:style()`/`:remove()`, duplicate/misplaced uBO modifiers,
  mixed AdGuard/uBO rules and the list pre-validator errors. Messages are
  unchanged and the errors still satisfy `instanceof Error`.
- The minimum `ParserContext` data buffer grows by the selector-list region
  (`SL_MIN_DATA_SLOTS`, 730 Int32 slots ≈ 2.9 KB); `HF_MIN_DATA_SLOTS` now
  includes the complete default modifier, domain and scriptlet storage, and
  `CommentParser.MIN_DATA_SLOTS` covers full hint and agent record lists.
  Code that pre-sizes buffers from `ParserContext` capacities sees a larger
  minimum.
- `RuleKind` (exported from `@adguard/agtree/parser`) and `CommentKind` are
  regular enums instead of `const enum`s, so consumers compiling with
  `isolatedModules` can use them in a value position.
- AdGuard HTML filtering bodies that start with the special pseudo-class
  (`$$:contains(...)`) or have a trailing explicit combinator before it
  (`$$div > :contains(...)`) are accepted. Both shapes are supported by
  CoreLibs and tswebextension's `HtmlRuleSelector`; the selector-list and last
  complex selector source ranges cover the appended pseudo-class when
  locations are enabled.
- ADG→uBO conversion keeps `:has-text()` as-is instead of throwing a
  mixed-syntax error, e.g. `$$div:has-text(example)` converts to
  `##^div:has-text(example)`. A quoted argument, e.g. `$$div:has-text("foo")`, is
  still an error.
- uBO→ADG conversion of HTML filtering `:has-text()` and `:contains()` now
  mirrors uBlock for plain text: one pair of outer quotes is removed and the
  text is matched case-insensitively through an escaped `:contains()` regexp
  with the `i` flag, e.g.
  `example.com##^script:has-text(x)` becomes
  `example.com$$script:contains(/x/i)`.
  In AdGuard apps, the `i` flag folds ASCII case only. The argument is not trimmed, so
  `##^div:has-text( "foo" )` keeps its spaces and quotes; a rule with
  characters after the closing quote, e.g. `##^div:has-text("foo"bar)`, is
  rejected, as in uBlock.
- Chained text constraints of one compound selector are merged into a single
  `:contains()` regexp because CoreLibs allows at most one regexp
  `:contains()` per element selector:
  `##^div:has-text(a):has-text(/b/i)` becomes
  `$$div:contains(/^(?=[\s\S]*?a)(?=[\s\S]*?(?:b))/i)`, and several
  `:min-text-length()` collapse to the largest one. Constraints with mixed
  case sensitivity or capturing groups are rejected, but a text without letters,
  e.g. `===`, fits any regexp; tolerant whole-list conversion keeps the original
  rule and records the degradation.
- Scriptlet compatibility data uses current upstream canonical names and
  `.js`-free uBlock Origin aliases. uBlock Origin token metadata includes the
  actual key-value arguments for `json-prune`, `json-edit`, `prevent-fetch`,
  `set-constant`, `set-attr`, node-text and other scriptlets.
- ADG→uBO conversion writes the `:contains()` text of element hiding rules as a
  quoted `:has-text()` argument, e.g. `#?#div:contains(ad)` becomes
  `##div:has-text('ad')`.
- The `syntax` of the `!#safari_cb_affinity` directive is AdGuard instead of
  common.
- Trailing whitespace is no longer part of comments and preprocessor
  directives, and `!#safari_cb_affinity` followed by a space is accepted.
- A `$` that does not start a valid modifier list stays in the network rule
  pattern, e.g. `||example.com^$script\,image`.
- Scriptlet entries keep nested metadata in camelCase, so parameters,
  variadic arguments and uBO tokens expose the documented fields.
- **BREAKING:** the modifier list of a network or cosmetic rule is stricter.
  Text after a modifier name, e.g. `$script,third-party.x`, and white space
  next to the `$`, `,`, `~` or `=` of the list, e.g. `$script, image` or
  `||example.com^ $script`, are an `AdblockSyntaxError`.
- `CosmeticRuleSeparatorUtils.find()` finds the same separator as the parser,
  also after a space.
- Element hiding rules with domains, network rules with modifiers, uBlock Origin
  scriptlet rules and Adblock Plus snippet rules are generated faster.
- Most network rules without modifiers that end with a `^`, e.g. `||example.com^`,
  are parsed faster.
- **BREAKING:** a line feed or a carriage return inside a single rule is an
  `AdblockSyntaxError`. Parse text with several lines with
  `FilterListPipeline`.
- **BREAKING:** only `!#if`, `!#else`, `!#endif`, `!#include` and
  `!#safari_cb_affinity` are preprocessor directives. Any other `!#…` line, e.g.
  `!#------` or `!# if (adguard)`, is a `CommentRule`.
- **BREAKING:** a letter, a digit or `_` directly after `!#if`, `!#else` or
  `!#endif` is a syntax error. Other text is allowed there, e.g. `!#endif//x`.
- **BREAKING:** a hint name with other characters than uppercase letters and `_`,
  e.g. `!+ platform(windows)`, is a syntax error.
- White space around a rule never changes how the rule is parsed. This includes
  a trailing `\r`, a byte order mark and a no-break space. The generated rule
  has no such padding.
- Network rules with several modifiers or with a regular expression as a
  modifier value are parsed faster.

### Deprecated

- The v4-compatible `RuleParser` and `defaultParserOptions` shim, available
  from the package root, the `./parser` subpath and the new
  `@adguard/agtree/compat` subpath, is deprecated. It is a temporary bridge
  for legacy consumers until Scriptlets ships a v6-compatible build; new code
  should use `RuleParserPipeline` and `FilterListPipeline`.

### Removed

- **BREAKING:** the legacy `parser-legacy` module and its monolithic parser
  implementations are removed. Use `RuleParserPipeline` and
  `FilterListPipeline`, or the deprecated `RuleParser` compatibility shim.
- **BREAKING:** AGLint configuration comments, e.g. `! aglint-disable`, are no
  longer parsed into `ConfigCommentRule`. They are plain `CommentRule` nodes
  that keep the original text.
- **BREAKING:** `ConfigCommentRule`, `ConfigCommentParser`,
  `AGLINT_COMMAND_PREFIX`, `CommentRuleType.ConfigCommentRule` and
  `CommentKind.Config` are removed.
- **BREAKING:** the legacy `converter`, `generator`, `nodes` and `ast-utils`
  implementations are replaced by the pipeline stack.
- **BREAKING:** the `platform-helpers` utilities, replaced by `Platform`
  class methods (`platformToAdblockProduct`, `getPlatformsByProduct`,
  `stringifyPlatforms`, …).

### Fixed

- A rule converted to AdGuard syntax always parses as an AdGuard rule, and its
  nodes are the same as the nodes that the parser gives for the generated text.
- Cosmetic rules without an AdGuard modifier list no longer have a `modifiers`
  property with an `undefined` value.
- `:matches-media()` converts to an AdGuard CSS injection rule with a media
  query, e.g. `##.ad:matches-media(print)` to
  `#$#@media print { .ad { display: none !important; } }`. The negated operator
  converts to `@media not`, except for a query with a comma, with `only`, with
  `not` before a media type, or with a media type other than `all`, `print`,
  `screen` and `speech`.
- **BREAKING:** conversion to AdGuard syntax reports an error instead of
  returning a rule that does not work or has another meaning. This includes
  redirect resources without an AdGuard equivalent, e.g. `$redirect=unknown`,
  the `:others()` and `:watch-attr()` operators, negated aliases such as
  `$~inline-script` or `$~ehide`, negated domains or paths before
  `##^responseheader()`, a `[min-length]` greater than `[max-length]`, and
  different `$domain` lists, e.g. `$domain=example.com,from=example.org`.
- uBlock Origin scriptlets convert to a name that AdGuard has, e.g.
  `##+js(prevent-setTimeout, ad)` to `#%#//scriptlet('prevent-setTimeout', 'ad')`,
  and `##+js(popads)` to `#%#//scriptlet('prevent-popads-net')`.
- **BREAKING:** uBlock Origin and Adblock Plus scriptlets without an AdGuard
  equivalent, e.g. `##+js(foo)`, are reported as conversion errors. This
  includes scriptlets that only have a trusted counterpart, e.g. `##+js(rpnt)`.
  One such snippet in an Adblock Plus snippet chain makes the whole rule an
  error.
- HTML filtering rules keep their `[$…]` modifiers when they are converted to
  AdGuard syntax.
- An HTML filtering rule keeps the domains of `$domain` when it is converted to
  uBlock Origin syntax, e.g. `[$domain=example.org]$$div` converts to
  `example.org##^div`.
- **BREAKING:** an HTML filtering rule with a modifier other than `$domain`, e.g.
  `[$path=/page]example.org$$div`, cannot be converted to uBlock Origin syntax.
- **BREAKING:** a cosmetic rule that has other domains besides `$domain` or `$url`,
  e.g. `[$domain=example.org]example.com##.ad`, cannot be converted to uBlock
  Origin syntax. The same applies to a `$domain` or `$url` that is negated or has
  no value.
- The conversion of a cosmetic rule with `$app` to uBlock Origin syntax throws a
  `RuleConversionError`.
- `:-abp-contains()` in a uBlock Origin HTML filtering rule converts to
  `:contains()`, e.g. `##^div:-abp-contains(ad)` to `$$div:contains(/ad/i)`.
- `$from` converts to `$domain`.
- The conversion to uBlock Origin syntax writes the names of network rule modifiers
  in lower case, e.g. `$IMAGE` as `$image`.
- `[-ext-abp-has="…"]` converts to `:has()`.
- `@@||example.com^$csp,inline-script` converts to `@@||example.com^$csp`.
- A cosmetic rule with the path `/`, e.g. `example.org/##.ad`, converts to
  `[$path=/]example.org##.ad`.
- A cosmetic rule whose path also applies to every domain, e.g.
  `example.com/path,/path##.ad`, converts to `[$path=/path]##.ad`.
- A cosmetic rule with a path in a regular expression of its domain list applies
  only to the end of the domain after its conversion, as in uBlock Origin, e.g.
  `/example\.org\/x/##.ad` converts to `[$path=/\/x/]/example\.org$/##.ad`.
- Escaped characters in this path keep their meaning, e.g.
  `/example\.org\/a\[b\]/##.ad` converts to
  `[$path=/\/a\x5Bb\x5D/]/example\.org$/##.ad`.
- **BREAKING:** a cosmetic rule with a path in a group or a character class of a
  regular expression, e.g. `/(example\.org\/x)/##.ad`, is a conversion error.
- AdGuard apps accept an HTML filtering rule with a `$` in a regular expression of
  its domain list after the conversion, e.g. `/example\.org$/##^div` converts to
  `/example\.org(?!.)/$$div`.
- A comma in a regular expression of a cosmetic domain list is escaped for AdGuard,
  e.g. `/example{1,2}\.org/##+js(aopr, a)` converts to
  `/example{1\,2}\.org/#%#//scriptlet('ubo-aopr', 'a')`. The conversion to uBlock
  Origin removes the `\`.
- The conversion to uBlock Origin keeps the priority of a redirect, e.g. `:99` in
  `||example.com^$script,redirect=noopjs:99`.
- A rule with `:matches-path()` applies to the same pages after its conversion,
  e.g. `##.ad:matches-path(/a,b)` converts to `[$path=/\/a\,b/]##.ad`. Only the
  letter case is different: `$path` ignores it.
- AdGuard apps accept a converted rule with a bracket or a backslash in
  `:matches-path()`, e.g. `##.ad:matches-path(/a[b)` converts to
  `[$path=/\/a\\x5Bb/]##.ad`.
- **BREAKING:** `:matches-path()` with an invalid regular expression or with the
  `u` flag is a conversion error.
- Converted scriptlet arguments keep their values, e.g. `##+js(aeld, a\'b)`
  converts to `#%#//scriptlet("ubo-aeld", "a\'b")`.
- **BREAKING:** a scriptlet with both `\'` and `\"` in its arguments, e.g.
  `##+js(aeld, a\'b\"c)`, is a conversion error, because no AdGuard quotes keep
  these values.
- Regular expressions in `[$path=…]` convert to `:matches-path()` without doubled
  escapes.
- Regular expressions in `[$domain=…]` and `[$url=…]` convert to uBlock Origin
  without the escapes of the modifier value, e.g.
  `[$domain=/^ads\[0-9\]\.example\.org$/]##.ad` converts to
  `/^ads[0-9]\.example\.org$/##.ad`.
- `! Diff-Path:`, `! Diff-Name:`, `! Diff-Expires:` and `! Redirect:` are parsed
  as `MetadataCommentRule`. So are header names with a hyphen or with several
  spaces between the words, e.g. `! Last-Modified:`.
- `QuoteUtils.escapeUnescapedOccurrences()` and
  `QuoteUtils.unescapeSingleEscapedOccurrences()` count the backslashes before a
  character. So the generator keeps values such as `[a="x\\"]`.
- `!+ PLATFORM()` is generated without changes.
- An unfinished `!#if` expression, e.g. `!#if (a &&`, is an `AdblockSyntaxError`,
  not a `TypeError`.
- A uBlock Origin scriptlet rule with `:matches-path()`, e.g.
  `##+js(aopr, a):matches-path(/page)`, is generated without changes.
- **BREAKING:** `:matches-media()`, `:style()` and `:remove()` after a uBlock
  Origin scriptlet are a part of its last argument, as in uBlock Origin, e.g. the
  argument is `a):matches-media(print` in `##+js(aopr, a):matches-media(print)`.
- **BREAKING:** another modifier after the `:matches-path()` of a uBlock Origin
  scriptlet, e.g. `##+js(aopr, a):matches-path(/page):matches-media(print)`, is
  an `AdblockSyntaxError`.
- A scriptlet argument can end with a backslash, e.g. `##+js(x, b\)`.
- Scriptlet arguments keep their quotes and white space when they are converted to
  uBlock Origin, e.g. `'"a"'` or `'a '`.
- Only a whole `remove: true` declaration makes a removal rule, so
  `(remove: true)` does not.
- Commas in a regular expression no longer split a modifier list, e.g. in
  `$requestheader=x-name:/a{1,2}/`, `$domain=example.com|/a,b/,script` or
  `$removeparam=~/a,b/`.
- A `$` in a network rule that is one regular expression no longer starts a
  modifier list, e.g. in `/ads[/$a-z,]$/`.
- A rule with a cosmetic separator inside a regular expression is parsed
  correctly, e.g. `||example.com^$removeparam=/a##b/` or `/a##b/i##.ad`.
- `$replace`, `$urltransform` and `$uritransform` values end at the correct `/`,
  so the modifiers after them are no longer lost, e.g. `$script` in
  `$replace=/a/b,c/,script`.
- With `parseHostRules`, every valid hostname is a `HostRule`, e.g. `localhost`,
  also with capital letters.
- **BREAKING:** with `parseHostRules`, a name that is not a valid hostname, e.g.
  `_200x250.png`, or that has non-ASCII characters and no IP address, e.g.
  `пример.рф`, is not a `HostRule`.
- In a `HostRule`, a comment can contain any text and can start directly after the
  hostname, e.g. `0.0.0.0 example.com#comment`.
- An agent or metadata comment after a byte order mark is parsed correctly, e.g.
  `\uFEFF[Adblock Plus 2.0]` or `\uFEFF! Title: Example`.
- `PositionProvider` returns the correct position for the line feed of a CRLF.
- An agent comment accepts one semver-like version as the last word of an agent,
  e.g. `[uBlock Origin 1.0.15.0]`. Other text stays in the agent name, so
  `[Adblock Plus 1.2 beta]` is generated without changes.
- A rule that starts with `[` and has text after the first `]`, e.g.
  `[ad]/banner[0-9]`, is not an agent comment.
- **BREAKING:** an AdGuard modifier list without a cosmetic rule, e.g. `[$path=/page]` or
  `[$path=/page]/banner`, is a syntax error.
- The modifier validator accepts extension names in `$extension`, e.g.
  `$extension='AdGuard Extra'`.
- The modifier validator accepts `|pct` and `|b64` steps in `$urltransform`.
- For uBlock Origin, the modifier validator accepts every JavaScript flag in
  `$replace`, e.g. `$replace=/a/b/s`.
- **BREAKING:** the modifier validator accepts `$hls`, `$jsonprune` and
  `$referrerpolicy` without a value only in exception rules. The same applies to
  `$csp` for uBlock Origin and Adblock Plus, and to `$redirect` for uBlock Origin.
- **BREAKING:** for uBlock Origin, the modifier validator rejects `$important` in
  exception rules.
- `$~document`, `$~first-party` and uBlock Origin `$~popup` are valid in products
  which support them.
- A CSS injection rule whose Extended CSS argument contains a quote or a
  bracket, e.g. `##div:has-text(it's) { content: 'x' }`, is parsed as a CSS
  injection rule.
- With selector parsing enabled, arguments of `:remove-attr()` and
  `:remove-class()` are raw text.
- Extended CSS pseudo-class names match in any letter case when rules are parsed
  and converted, e.g. `$$div:Contains(foo)`.
- **BREAKING:** HTML filtering conversion rejects element-hiding-only Extended CSS
  pseudo-classes, such as `:matches-css()`, with an error that names the
  pseudo-class.
- Scriptlet compatibility lookups resolve product-specific aliases to the
  correct product row, including `json-edit` aliases shared by AdGuard and
  uBlock Origin, without dropping entries.
- Cookie reload scriptlets no longer collide with their base cookie entries
  in the uBlock Origin compatibility data.
- Scriptlet descriptions and `debug` metadata are no longer dropped when
  loading compatibility data.
- `trusted-set-session-storage-item` is marked as a trusted scriptlet in the
  compatibility data for AdGuard and uBlock Origin.
- `findLast()` accepts an ordinary boolean predicate again, like `find()` and
  `findAll()`, while retaining type-guard narrowing.
- A pathologically nested preprocessor expression (e.g. `!#if` with 5,000
  parentheses) is rejected with `AdblockSyntaxError` instead of overflowing
  the call stack.
- A comment that starts with a metadata header name but has no colon, e.g.
  `! Title of the list` or `! Version 1.0`, is a plain comment again instead
  of a metadata comment that gained a colon when generated.
- A `#` line with a space after the marker, e.g. `# START HOSTS LIST ###`, is
  a plain comment again instead of an element-hiding rule.
- `FilterListPipeline.parse()` honours `parseHostRules`: a host-shaped line
  such as `127.0.0.1 example.com` becomes a `HostRule` when enabled, with
  locations shifted to the rule's position and inline host comments generated
  with a single `#` marker. The host check is bounded by the rule's own token
  range.
- A negated regexp domain item, e.g. `$domain=~/(^|\.)example\.com/`, is parsed
  as one exception item again; the exclusion is no longer split into two
  permitted items.
- Converting an HTML filtering rule whose selector list exceeds the parser's
  fixed region (more than eight comma-separated selectors) no longer throws:
  the selectors are kept as-is and tolerant filter-list conversion records a
  non-fatal degradation. An AdGuard `$$` and a uBlock `##^` body behave the
  same way.
- Bulk conversion no longer allocates a CSS cursor per extended-CSS selector
  list nor a parser pipeline per HTML filtering body; both are reused, and the
  shared CSS cursor releases the converted selector's source when the
  outermost conversion finishes.
- Malformed modifier lists are rejected with a range instead of being accepted
  with data loss: empty slots (`$script,,domain=x.com`, `$script,`, `$~`),
  `$name=` with an empty value, a bare `@@` and a trailing `$` with no
  modifiers are syntax errors, as in 4.x. Dollar signs inside regexp patterns
  remain pattern text.
- A non-regexp `$replace` value keeps being the modifier value:
  `$replace=important` is one `replace` modifier with the value `important`.
- Malformed comments and directives are rejected with a range: an unclosed
  hint argument list (`!+ HINT(`), empty agent list (`[]`), empty agent slot
  (`[;]`), a header naming two version-shaped values
  (`[Adblock Plus 2.0 3.1]`, `[Adblock Plus 2.0, 3.1]`,
  `[Adblock Plus 2.0-beta 3.1]`) and `!#if`/`!#include` without parameters.
  `[Adblock Plus 1.2 beta]` remains accepted.
- Generating a cosmetic rule with an AdGuard `[$...]` modifier list keeps the
  list on ABP snippet, uBO scriptlet and uBO HTML filtering bodies, so
  `[$path=/x]example.com##+js(aopr, a)` and `[$path=/x]example.com##^div`
  generate their input text again.
- Non-ASCII selectors are tokenized per CSS Syntax §4.2: a non-ASCII code
  point starts an identifier, so `.класс` or `.😀` is one `Ident` token.
- The domain-list pre-validator treats a complete `/…/` (and `~/…/`) item as
  opaque, so a regexp item containing the list separator no longer fails with
  `Empty value specified in the list`. Unterminated literals still report the
  legacy errors, and app, method and stealth-option lists still reject regexp
  items.
- ABP CSS injection detection (`##selector { declarations }`) no longer counts
  `[`/`]` inside a quoted attribute value, so
  `##div[data-v="["] {color:red}` is a CSS injection rule.
- HTML filtering rules can contain a right parenthesis or the other quote
  character inside a single-quoted `:xpath()` literal, e.g.
  `##^div:xpath(//div[contains(text(),')')])` and
  `##^div:xpath(//div[@a='x"y'])`. A double-quoted literal ending with a
  reverse solidus parses too. A reverse solidus does not escape the closing
  quote, because XPath literals have no escape sequences.
- The domain-list parser throws `AdblockSyntaxError`
  (`Unclosed regexp literal, no closing delimiter found`) when a list item
  starts with `/` and a real separator follows but no closing delimiter does,
  e.g. `$domain=~/a\/|example.org`, `$domain=~/|example.org`,
  `$domain=/a/x|example.org`. Escaped separators and separators inside a
  character class or group stay part of the item.
- A value whose closing slash is escaped, e.g. `/a\/`, is no longer treated as
  a RegExp literal: `RegExpUtils.isRegexPattern()` checks the consecutive
  backslashes before the closing slash. `/a\\/` stays a RegExp literal.
- A complete `/…/` regexp value (with an optional uBO `[imu]` flag suffix) of
  a uBO `:matches-path()` modifier is taken as raw text, so parentheses
  inside a character class no longer change the modifier nesting, e.g.
  `##div:matches-path(/[(]/):style(color:red)`.
- **BREAKING:** ADG→uBO conversion raises a conversion error for a `:contains()`
  argument that uBlock would drop or change: unterminated quote, unbalanced block,
  unterminated comment, a `)` that ends the function before the argument is
  read, text after a closing quote, or a quoted argument that uBlock would
  unquote. A closer that does not match the innermost open block stays a plain
  CSS token. The same applies to `:-abp-contains()` and `:has-text()`.
- uBO CSS injection rules no longer treat modifier-like text inside a quoted
  CSS string as a rule modifier. `##div[title=":matches-path(/x)"]:style(color:red)`
  keeps the full attribute value; quoted `:style()`, `:remove()` and
  `:matches-media()` text and quoted `:style()` declaration values no longer
  throw nested-modifier errors. Extended-CSS arguments are plain text, so
  `##div:has-text(:remove()):style(color:red)` and
  `##div:has-text("Great :("):style(color:red)` parse as CSS injection rules.
- HTML filtering and element-hiding rules with a long selector no longer
  overwrite their own domain records: the selector-list region lives at the
  end of the parser buffer, so
  `example.com,example.org##^div.c0 div.c1 …` keeps both domains.
- `[$...]` modifier records are no longer overwritten by
  `##^responseheader()` fields; the responseheader name and argument are
  stored in the free selector-list region, so
  `[$path=/x]example.com##^responseheader(foo)` keeps `path=/x`, and the
  header-removal converter refuses such rules instead of emitting a broadened
  `$removeheader`.
- Growing the modifier or domain region preserves every region, including the
  selector-list tail and anything before a non-zero `dataOffset`; domain
  records no longer overlap the last modifier record when a small capacity
  makes the regions adjacent.
- The uBO modifier candidate scan for cosmetic selectors is linear again: a
  selector with many `:not()` wrappers no longer makes parsing quadratic.
- Reusing a pipeline no longer leaks parameters from a parenthesized
  `!#safari_cb_affinity(...)` directive into a later unparenthesized one.
- ABP snippets (`#$#`) whose arguments contain `{`/`}` (regex quantifiers such
  as `/a{1,2}/`, `;`-separated calls) are parsed as snippets again. A quoted
  `"{}"` stays a snippet argument.
- An ABP snippet regex argument containing a slash after a backslash, e.g.
  `/^https?:\/\/[^\/]+…$/`, no longer absorbs the following argument.
- A scriptlet argument ending with an escape before the closing parenthesis,
  e.g. `a.com##+js(acs, Math, '\\x)`, parses again; an argument whose quote is
  left unterminated keeps its raw text.
- uBlock Origin scriptlet arguments with a quote that does not enclose the
  whole argument are read as in uBlock Origin, e.g. the second argument of
  `##+js(set, ', c)` is `'`.
- A quote after an even number of backslashes is escaped in generated scriptlet
  arguments and HTML attribute values, e.g. in `'a\\\'b'`.
- uBO→ADG conversion preserves a scriptlet parameter whose closing quote is
  escaped, so `lnk2.cc##+js(aeld, , '\')` becomes
  `lnk2.cc#%#//scriptlet("ubo-aeld", "", "'\'")`.
- `RuleParserPipeline.parseRange` rejects a non-zero `dataOffset` for cosmetic
  rules instead of producing a rule with an empty selector and no domains.
- `adg_safari_any` expands to `adg_cb_ios` and `adg_cb_safari` again; wildcard
  expansion throws when it matches no concrete platform instead of silently
  dropping entries such as `prevent-window-open` for Safari content blockers.
- A `$` inside a `$replace`/`$removeparam` regex value is no longer treated as
  the modifier separator, so `$replace=/a$b/good/` and
  `$removeparam=/x$y,z/` are single modifiers.
- An unescaped comma in the `$replace` regexp no longer splits the modifier, so
  `$replace=/a{1,3}b//` is a single modifier.
- The modifier validator accepts regular expressions in `$domain`, e.g.
  `$domain=/^ads\d+\.example\.com$/|example.org`, for AdGuard and uBlock Origin,
  but not for the content blocker of Android and uBlock Origin with Manifest V3.
  For Safari, they have a warning, because they need Safari 26. For AdGuard apps,
  `/` and `|` must be escaped in them, e.g. `$domain=/^example\.(com\|org)$/`, and
  for uBlock Origin, `/`.
- ADG→uBO conversion decodes escaped quotes in scriptlet parameters, so
  `'a[title=\'x\']'` becomes `a[title='x']`.
- `collectRegexValueRegions()` accepts spaces and tabs between `=` and the
  opening `/`, matching the structural parser.
- `FilterListScanner` reports a token-buffer hard-cap overflow as
  `CapacityOverflowError`, matching `RuleParserPipeline`.
- Network rule separator detection no longer scans tokens before the rule
  start, so parsing a rule without `$` after a large rule is linear.
- Leading whitespace before an AdGuard `[$...]` modifier list is ignored.
- Trailing whitespace is no longer part of a network rule pattern; a rule with
  a trailing space/tab or whitespace before `$` no longer produces a pattern
  the engine rejects as a host rule.
- Legacy `""` double-quote escaping in HTML filtering attribute values is
  decoded only for double-quoted values and exactly once. A single-quoted
  value such as `$$div[tag-content='x===""']` converts to
  `$$div:contains(x==="")`; a normal attribute next to a special one is not
  double-escaped. The same applies to `[wildcard]`.
- The `value` of a double-quoted attribute selector in the AST holds the
  decoded text (`$$div[data-x="a""b"]` gives `a"b`), so parsing and generating
  no longer double the `""` escape. Generated attribute values are always
  quoted, so a value that starts and ends with a literal double quote keeps
  it: `$$div[data-x='"a"']` becomes `$$div[data-x="""a"""]` and
  `##^div[data-x="\"a\""]`. This changes the AST built by `5.0.0-alpha.0`.
- Length constraints above the PCRE2 quantifier limit are split into
  fixed-count lookaheads instead of being rejected, so large
  `:min-text-length()`, `[min-length]` and `[max-length]` values convert to
  valid patterns, e.g.
  `$$script[tag-content="omi-service"][min-length="20000"][max-length="150000"]`
  becomes
  `$$script:contains(omi-service):contains(/^(?=.{20000})(?!(?:.{65535}){2}.{18931}).*/s)`.
  `:min-text-length()` emits a lower bound only.
- Deferred special attribute constraints are emitted at the end of the
  compound selector they belong to, so an ancestor constraint is not moved to
  a descendant: `$$div[tag-content="a"] > span` converts to
  `$$div:contains(a) > span`.
- A backslash at the end of a line no longer consumes the line break; CRLF
  rule boundaries end at the `\r` offset.
- Scriptlet compatibility data for `set-cookie-reload`,
  `trusted-set-cookie-reload` and `trusted-suppress-native-method` again lists
  all parameters in the AdGuard platform entries (the platform-specific
  `parameters` list no longer drops `common.parameters`).
- CSS sub-parsing of uBO `:style()`/`:remove()` rules reports node locations
  in the original rule source instead of the trimmed sub-text.
- Compatibility table lookups check the name against the entry of the platform
  asked for, as 4.x did. `supports()`, `get()`, `query()`, `queryAll()`,
  `getAll()` and `exists()` no longer report a name the platform does not
  declare (`exists('redirect', GenericPlatform.AbpAny)` is `false`; the
  modifier validator rejects `$rewrite=abp-resource:noopjs` for ABP). Code that
  relied on the old cross-product mapping should call `translate()`.
- Compatibility table results are frozen again, as in 4.x: objects from
  `get()`, `query()` and `queryAll()`, their nested lists, and the array from
  `getAllVariants()`.
- `groupByProduct()` lists each entry once per product instead of repeating an
  entry that applies to many platforms.
- `Platform.parse()` throws for a platform that does not exist, such as
  `ubo_os_windows`, `abp_cb_ios` or `adg_os_chrome`.
- A compatibility data key with a malformed platform expression is reported as
  a schema issue (`safeParse` returns `success: false`); an empty platform
  (`adg_any|`) or one whose negations leave no platform
  (`adg_os_any|~adg_os_any`) is rejected.
- `reset()` of `RuleParserPipeline`/`FilterListPipeline` releases the source
  it parsed last; a `!+ PLATFORM(...)` hint no longer keeps the filter list
  alive through a module-level tokenizer, and HTML filtering conversion no
  longer keeps the last raw body and its token buffers alive.
- The modifier validator accepts the other names of a resource in `$redirect` and
  `$redirect-rule`, e.g. `$redirect=noopjs` for uBlock Origin.
- Comments starting with `!##` (e.g. decorative `!###...` separators) are
  classified as plain comments again, not preprocessor directives.
- Network rule modifier separator detection no longer splits on a `$` preceded
  by a backslash or followed by `/`, so `/^\\$ja=/` parses correctly.
- AdGuard CSS injection selectors with an unterminated quote inside a
  pseudo-class argument (e.g. `:contains(blockId: 'R-A))`) are parsed as CSS
  injection rules instead of falling back to ABP snippets, including under
  `@media`.
- `remove: true` is not detected inside quoted declaration values, so
  `#$#.x { content: 'remove: true' }` is generated as written.
- CSS injection bodies with tokens after the declaration block's closing brace
  are rejected instead of silently dropping the trailing content.
- Media queries in `@media`-wrapped CSS injection rules are not corrupted when
  `parseCssSelectorList: true` is combined with small parser capacities.
- If `FilterListParseOptions.onParseError` throws, the exception propagates
  out of `FilterListPipeline.parse()` instead of being passed to the callback
  a second time.
- Network and cosmetic (`[$…]`) modifier parsing no longer drops the `$`
  separator when the first modifier name starts with an underscore, so `$_`,
  `$___` and `$_invalid_` parse correctly.
- The legacy `RuleParser` shim honours `tolerant`, `ignoreComments`,
  `onParseError` and `baseOffset`; `ignoreComments` returns an `EmptyRule` for
  comments, including malformed bodies such as `!#if (`.
- `RuleParserPipeline.parseStructural` no longer exposes the previous rule's
  context for empty input; `parseFromCurrentCtx` returns an `EmptyRule` for
  empty input.
- `CosmeticRuleDataReader.getScriptletParams` preserves empty (`NO_VALUE`)
  argument slots as empty strings.
- HTML filtering rules that carry an AdGuard `[$...]` list no longer overwrite
  the modifier records with the selector-list body; cosmetic `[$...]`
  bracket matching skips regex-literal values, so a `]` inside a character
  class no longer closes the list early.
- ABP CSS injection (`##selector { declarations }`) is gated behind
  `parseAbpSpecificRules`; when disabled such rules remain element-hiding
  rules with the declaration block in the raw body.
- `RawRuleConverter` and `RawFilterListConverter` still convert rules whose CSS
  the strict sub-parsers reject (pseudo-element/namespace selectors,
  consecutive combinators, malformed declaration lists) by falling back to raw
  CSS nodes.
- CSS declaration lists longer than `DEFAULT_MAX_DECLARATIONS` (16) no longer
  abort conversion: the declaration sub-parser signals capacity overflow via
  `ctx.status`, and the AST builders fall back to raw declaration nodes.
- The modifier validator accepts any name in `$app` in which commas are escaped,
  e.g. `$app=Example\,App.exe`, a wildcard at the end of the name, and regular
  expressions.
- The modifier validator accepts IPv6 addresses in domain lists, e.g.
  `$domain=[::1]`.
- The modifier validator ignores the letter case of domains and `$csp`
  directives, e.g. `$domain=EXAMPLE.org`.
- **BREAKING:** the modifier validator rejects a wildcard that a product does not
  support in a domain list. Only AdGuard apps accept `$domain=*.example.org`, only
  the apps and the browser extensions of AdGuard accept `$domain=*`, and uBlock
  Origin with Manifest V3 does not accept `$domain=example.*`.
- **BREAKING:** for AdGuard apps, the modifier validator rejects a domain or a
  regular expression longer than 255 bytes in a domain list, because the apps drop
  such a rule.
- For AdGuard apps, the modifier validator accepts the syntax that JavaScript does
  not have in the regular expressions of `$app` and of domain lists, e.g.
  `$domain=/(?i)example\.org/`.
- The `%` prefix of uBlock Origin is supported in `$redirect` and
  `$redirect-rule`: `$redirect=%noopjs` is valid for uBlock Origin, but not for
  uBlock Origin Lite, and converts to `$redirect=noopjs` for AdGuard.
- For uBlock Origin, but not for uBlock Origin Lite, the modifier validator accepts
  a negative priority of a redirect, e.g. `$redirect=noop.js:-1`.
- In a uBlock Origin rule, a redirect name with the `abp-resource:` prefix can have
  a priority, e.g. `$redirect=abp-resource:blank-js:5`.
- For uBlock Origin, the modifier validator accepts the redirects
  `abp-resource:blank-js`, `abp-resource:blank-mp3` and `abp-resource:blank-mp4`.
- **BREAKING:** in `redirectsCompatibilityTable`, the names of Adblock Plus
  redirects have the `abp-resource:` prefix, e.g. `abp-resource:blank-js`, and a
  lookup needs it.
- The modifier validator accepts every directive name in `$permissions`, `|`
  between the policies, and `=` in an origin. Only `report-to` is not valid for
  uBlock Origin, except after `|`.
- **BREAKING:** the modifier validator accepts only spaces between the origins in
  `$permissions`. A tab is not valid, because browsers ignore such a policy.
- For AdGuard and uBlock Origin, the modifier validator accepts `$csp`
  directives without a value, e.g. `$csp=upgrade-insecure-requests`.
- **BREAKING:** the modifier validator rejects `report-uri` and `report-to` in
  `$csp`, because the products drop such rules. AdGuard apps accept them after a
  comma.
- **BREAKING:** the modifier validator also reports the first other problem of a
  deprecated modifier, e.g. the value in `$empty=a`.
- **BREAKING:** for AdGuard apps, the modifier validator rejects a value with an
  unescaped `$` that the apps read as the start of the modifiers, e.g.
  `$removeparam=/a$b/`. For the other AdGuard products, it is only a warning.
- For AdGuard browser extensions and uBlock Origin, the modifier validator
  accepts `$method` values in upper case.
- **BREAKING:** for uBlock Origin, the modifier validator rejects `$method=trace`.
- **BREAKING:** for AdGuard apps, the modifier validator rejects an unescaped comma
  in a modifier value, e.g. `$cookie=/a,b/`, because the apps drop such a rule. For
  the other AdGuard products, it is only a warning.
- The modifier validator names the problem of a modifier name that is not in lower
  case, e.g. `$SCRIPT`. For AdGuard apps, it is only a warning.
- Conversion of `$redirect` rules to uBlock Origin adds no resource types if the
  rule already has one, e.g. `||example.com^$xhr,redirect=nooptext` converts to
  `||example.com^$xhr,redirect=noop.txt`.
- The conversion to uBlock Origin ignores `[min-length="0"]` and `[wildcard="*"]`,
  because every element matches them, e.g. `$$div[wildcard="*"]` converts to
  `##^div`. A rule with nothing else, e.g. `$$[wildcard="*"]`, is a conversion error.
- The selector of a rule with uBlock Origin modifiers keeps an escaped space at
  its end, e.g. `##.ad\ :remove()`.

### Security

## [5.0.1] - 2026-12-11

### Added

- The redirects added in `@adguard/scriptlets` 3.0.0 — `optimizely`, `vwo`,
  `adobe-target`, `adobe-analytics`, `adobe-visitor`, `adobe-tags`, `chartbeat`,
  `cxense`, `jad`, `kameleoon`, `piano-analytics`, `sensors-analytics` and
  `wurfl` — are now in the redirect compatibility table, so `$redirect` rules
  with them are accepted by AdGuard platforms instead of being rejected.

[5.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v5.0.1

## [5.0.0] - 2026-12-10

### Changed

- **BREAKING:** `engines.node` now requires Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`.
  Older Node.js versions are no longer supported.
- uBO→ADG conversion now accepts `:contains()` in uBlock HTML filtering
  rules and keeps it as-is, e.g. `##^div:contains(foo)` becomes
  `$$div:contains(foo)`. uBlock Origin accepts this pseudo-class in `##^`
  rules and normalizes it to `:has-text()`. Previously the converter threw
  a mixed-syntax error.

### Fixed

- HTML filtering rules with a right parenthesis inside a regexp character
  class now parse and convert, e.g. `##^div:has-text(/a[)]b/)` and
  `##^div:contains(/a[)]b/)` become `$$div:contains(/a[)]b/)`. Previously
  the `)` closed the pseudo-class argument early, and tokenization threw
  `Expected '<unknown-token>', but got '<]-token>'`.

[5.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v5.0.0

## [4.4.0] - 2026-11-12

### Added

- `RegExpUtils.parseCoreLibsRegexArgument()` and
  `RegExpUtils.isCoreLibsRegexArgument()` are now exported. The first splits
  the `:contains()` arguments that CoreLibs reads as normal regular
  expressions; the second also covers CoreLibs regular-expression arguments
  without a usable pattern, e.g. `/ads`.
- `SPECIAL_PSEUDO_CLASS_NAMES` is now exported, so consumers can use the
  same list of special pseudo-class names as the parser and the converter.
- Added the `fingerprinting` value for the `$stealth` modifier.
- Support for uBlock Origin `:remove-attr()` and `:remove-class()` pseudo-classes
  in element hiding and CSS injection rule conversion. Like `:remove()`, they
  are validated as actions during parsing: anything other than whitespace or
  the CSS injection declaration block after them makes the rule invalid
  [AdguardBrowserExtension#3538].
- `RegExpUtils.globToUboRegExp()` is now exported. It converts a glob to a
  uBlock-compatible regexp, which uses `[\s\S]` instead of the unsupported
  dot-all `s` flag.
- `RegExpUtils.escapeRegexSpecials()` now accepts an optional `escapeQuotes`
  argument. When it is `true`, single and double quotes are emitted as
  `\x27` and `\x22`, which is required for a uBlock `:has-text()` argument,
  because CSS-tree parses it before uBlock reads the regexp. The default is
  `false`, so the existing behavior is unchanged.
- `getModifierAliases()` helper which returns raw modifier names converted to
  a given ADG modifier name.

### Changed

- `:min-text-length()` now accepts only plain decimal digits, matching uBlock:
  rules such as `##^div:min-text-length( 5 )` and
  `##^div:min-text-length(1e2)` are no longer converted.
- `[min-length]` and `[max-length]` values are validated the same way now:
  only digits are accepted, preceded by optional whitespace and an optional
  `+`, as in AdGuard apps, so `"1e2"`, `"1.5"` and `"5 "` are no longer
  converted.

### Fixed

- Hostnames with labels ending in an underscore are now accepted by domain validation,
  while domains with a leading dot remain invalid.
- ADG→uBO conversion of HTML filtering `[tag-content]` and `[wildcard]`
  attribute selectors now produces rules closer to the AdGuard behavior:
  `[tag-content]` becomes a case-sensitive escaped `:has-text()` regexp,
  and `[wildcard]` becomes a uBlock-compatible regexp that uses `[\s\S]`
  instead of the unsupported dot-all `s` flag. Rules whose values contain
  HTML markup or an HTML character reference (e.g. `&lt;`, or `&copy 2024`
  without the trailing semicolon) are kept as-is for elements other than
  `script` and `style`, because uBlock matches `textContent`. Limitation: a
  value without markup or character references still matches an element
  whose `textContent` equals it even when its `innerHTML` differs.
- `[min-length]` and `[max-length]` values are now emitted as plain decimal
  digits during ADG→ADG conversion, so large values are neither rounded nor
  switched to exponent notation. For example,
  `[min-length="1000000000000000000000"]` used to become `.{1e+21,}`.
- Pseudo-class selector arguments are no longer trimmed: the argument is the
  raw text between the pseudo-class parentheses, e.g. `$$div:contains( "foo" )`
  keeps the spaces around the quoted text, and `:not( .a )` keeps the spaces
  around the inner selector. This matches CoreLibs.
- ADG→uBO conversion no longer emits a `:contains()` rule that uBlock Origin
  drops when characters follow the closing quote: e.g.
  `$$div:contains("foo" )` now throws a conversion error instead of becoming
  `##^div:has-text("foo" )`.
- The HTML filtering rule converter now rejects `:-abp-contains()` with a
  missing or empty argument, the same as `:contains()`.
- ADG→uBO conversion now validates `[max-length]` values before dropping them:
  e.g. `$$div[max-length="1e2"]` and `$$div[max-length="abc"]` now throw a
  conversion error instead of silently becoming `##^div`. A dropped
  `[max-length]` that is the whole compound selector is replaced with `*`, so
  `$$div > [max-length="100"]` becomes `##^div > *` instead of an invalid
  rule with a dangling combinator. A complex selector that a drop leaves
  without any constraint throws `Complex selector cannot be empty`, e.g.
  `$$[max-length="100"]`, `$$*[max-length="100"]` and
  `$$[max-length="1"] > [max-length="2"]`, because the resulting all-`*`
  selector matches almost every element.
- ADG→uBO conversion now maps the `:-abp-contains()` alias to
  `:has-text()`, the same as `:contains()`, e.g. `$$div:-abp-contains(foo)`
  becomes `##^div:has-text(foo)`. Previously the alias was kept as-is, and
  uBlock Origin rejected the converted rule.
- uBO→ADG conversion now rejects `:-abp-contains()` in uBlock HTML filtering
  rules as mixed AdGuard and uBlock syntax, the same as `:contains()`.
  Previously the alias was carried over into the converted AdGuard rule.
- `[tag-content]` values that CoreLibs reads as regular expressions, e.g.
  `/ads/`, are now escaped when converted to a standalone `:contains()`
  argument during ADG→ADG conversion, so they still match the literal text.
  The check mirrors CoreLibs' `:contains()` argument scanner, so values
  such as `/a++/`, `/a\/`, `///`, and `/ads` are escaped instead of becoming
  dead or over-broad rules.

[AdguardBrowserExtension#3538]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3538
[4.4.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.4.0

## [4.3.0] - 2026-10-14

### Added

- `:has-text()` is now accepted as a synonym of `:contains()` in AdGuard
  HTML filtering rules during ADG→ADG conversion.

### Changed

- AdGuard HTML filtering rule bodies with an unbalanced or unterminated
  special pseudo-class argument (`:contains()` / `:-abp-contains()` /
  `:has-text()`), e.g.
  `$$script:contains((function(g,b,a,c,e,d)`, are now parsed leniently,
  mirroring CoreLibs: the argument is the raw text between the opening
  parenthesis of the pseudo-class and the last closing parenthesis of
  the body, taken as-is. Previously such bodies either threw a parse
  error or were normalized to a quoted argument during conversion —
  no quoting is inserted anymore. A descendant combinator in front of
  the special pseudo-class is preserved as well, so
  `$$div :has-text(/foo[)]/)` converts to `$$div :contains(/foo[)]/)`
  instead of being glued into `$$div:contains(/foo[)]/)`, and the
  selector list and last complex selector source ranges are extended to
  cover the appended pseudo-class when locations are enabled.

### Fixed

- `[tag-content]` values are now emitted raw during ADG→ADG conversion:
  quotes within the value (e.g. `[tag-content='"advert"']` →
  `:contains("advert")`) are literal characters of the text to match,
  not a transport encoding to strip later, mirroring CoreLibs.
- AdGuard HTML filtering rules whose bodies cannot be parsed as CSS
  selector lists, even leniently, are now kept as-is during conversion
  instead of throwing a parse error, e.g. `[tag-content]` with escaped
  double quotes that break CSS tokenization. This tolerant fallback is
  gated on special selector markers — unparseable bodies without
  `:contains()` / `:-abp-contains()` / `:has-text()` or `[tag-content]` /
  `[wildcard]` / `[min-length]` / `[max-length]` markers (outside of
  quoted text) still throw.
- uBlock `:min-text-length()` conversion now caps the upper bound of the
  generated length-matching regular expression at 65535 instead of 262144,
  because CoreLibs compiles `:contains(/.../)` patterns with PCRE2, which
  rejects quantifier numbers greater than 65535. `:min-text-length()`
  arguments greater than 65535 now throw a conversion error instead of
  producing a PCRE2-invalid pattern.
- ADG→ADG conversion of HTML filtering rules now merges combinations of
  deprecated special attribute selectors that cannot be represented as a
  chain of separate `:contains()` pseudo-classes into a single regex
  `:contains()` built from lookaheads. CoreLibs allows at most one literal
  and one regex `:contains()` per selector, and its argument scanner
  treats an unbalanced or quoted literal as the last argument of the
  chain, so e.g.
  `aces.gg$$script[tag-content="$('#alert').on('click'"][max-length="250"]`
  now converts to
  `aces.gg$$script:contains(/^(?=.{0,250}$)(?=.*\$\(#alert\'\)\.on\('click).*/s)`
  instead of the CoreLibs-rejected
  `aces.gg$$script:contains($('#alert').on('click'):contains(/^(?=.{0,250}$).*/s)`.
  Multiple `[tag-content]` values and multiple `[wildcard]` globs are
  AND-merged the same way (`$$div[tag-content="a"][tag-content="b"]` →
  `$$div:contains(/^(?=.*a)(?=.*b).*/s)`), while a literal that is safe
  to chain (non-empty, not starting with `/`, containing no quotes,
  parentheses, brackets, braces, backslashes or colons) is still emitted
  as a standalone `:contains()` followed by at most one regex
  `:contains()`. Converted special attribute pseudo-classes are now
  appended after pre-existing `:contains()` pseudo-classes of the same
  selector.
- `QuoteUtils.escapeAttributeDoubleQuotes()` and
  `QuoteUtils.unescapeAttributeDoubleQuotes()` no longer get stuck inside
  the first quoted attribute selector's value for the rest of the
  selector: an unpaired double quote now closes the value and leaves the
  nesting state. Previously, an attribute selector following a quoted one
  was handled as if it were still inside the first value, so the legacy
  `""` quote doubling there was paired with shifted quotes and escaped
  incorrectly. For example, the body of
  `msn.com$$li[class="hasimage"][tag-content="""NativeAdHeadlineItemViewModel"""][max-length="2000"]`
  previously failed to parse with
  `Expected '<ident-token>', but got '<string-token>'`; it now converts to
  `msn.com$$li[class="hasimage"]:contains(/^(?=.{0,2000}$)(?=.*"NativeAdHeadlineItemViewModel").*/s)`.

[4.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.3.0

## [5.0.0-alpha.0] - 2026-10-12

> This pre-release line continues as AGTree 6.0.0.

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

- $urltransform modifier support [#111].

[4.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.2.0
[#111]: https://github.com/AdguardTeam/tsurlfilter/issues/111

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
