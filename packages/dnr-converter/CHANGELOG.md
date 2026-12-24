# DNR Converter Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased wip v5.7

### Added

- Rules with the `$reason` modifier are now accepted and converted like the
  same rules without it, because DNR has no equivalent [tsurlfilter#163].
  The modifier still requires `$document`, and its value must not be empty.
- `POPULAR_TLDS` is now exported as a `readonly string[]`: the top-level domains
  that a wildcard TLD entry such as `example.*` is expanded into for DNR, so
  consumers can match the same hosts as the converted rule.
- `Rule.applyBadfilters()` applies `$badfilter` rules to a rule and returns the
  narrowed copy, or `null` when a badfilter cancels the rule completely.
  `Rule.withPermittedDomains()` and `Rule.withExcludedDomains()` create copies
  with a different `$domain` list, and `Rule.originalPermittedDomains` and
  `Rule.originalRestrictedDomains` keep the `$domain` entries as written in the
  rule text.
- `serializeCompact()` accepts an `omitSourceMaps` option that writes a rule
  set without its source map and rules hash map, replacing them with
  placeholders; a rule set converted with options a rebuild cannot replay is
  rejected, also after it was read back from a file with the tables. The
  `convert` CLI command exposes it as `--omit-source-maps`, which makes the
  shipped rulesets about 20% smaller.
- `IRulesetWithSourceMap` gains `loadRulesHashMap()`, `isSourceMapsOmitted()`,
  `getFilterTexts()` and `getSerializedSourceMaps()`. A rule set that was read
  without its source map and rules hash map rebuilds them from its own filter
  text on first use, and accepts a cache of previously rebuilt tables.
- `SourceMap` and `re2Validator` are now exported, so build tools can compare
  serialized source maps and consumers can set their own regexp validator.
  `regexValidatorNode()` is exported from `@adguard/dnr-converter/node` for
  conversions in Node.js.

- `UnrepresentableDomainsError`: reported when DNR would drop a `$to` regexp
  that restricts the rule, e.g. `$to=example.com|/foo/` or `$to=~/foo/`. A
  permitted `$to` list that loses every entry still reports
  `EmptyDomainsError`.

### Changed

- `computeRulesToDisable()` skips the rules hash map of a rule set whose filter
  text cannot contain a target of a user `$badfilter` rule, and loads no hash
  map at all when there are no such rules.
- `IRulesetWithSourceMap` gained the required `loadRulesHashMap()`,
  `isSourceMapsOmitted()`, `getFilterTexts()` and `getSerializedSourceMaps()`
  methods, and `getRulesHashMap()` throws `UnavailableRulesetSourceError` for
  a rule set read without the source tables until `loadRulesHashMap()`
  resolves.

### Deprecated

- `getRulesHashMap()` is deprecated in favour of `loadRulesHashMap()`: for a
  rule set that was read without its source tables it throws until
  `loadRulesHashMap()` has resolved.

### Removed

### Fixed

- The total declarative-rule limit counted rules that the unsafe-rule limit had
  already dropped, so it could drop safe rules that fit and report a wrong
  number of excluded rules. It now counts the rules that remain after the
  unsafe limit.
- `TooManyRulesError` and `TooManyUnsafeRulesError` shared one list of excluded
  source rules, so each error listed rules excluded by the other limit.
  `TooManyRulesError` now lists only the rules that the total limit drops, and
  `TooManyUnsafeRulesError` also lists the unsafe rules that the total limit
  drops, so, when the unsafe limit is exceeded too, a consumer can account for
  the unsafe rules that these two limits exclude. Both lists hold source-rule
  ids, one per source rule of each excluded declarative rule, so a source rule
  that produces several excluded declarative rules is listed several times and
  a declarative rule merged from several source rules adds several ids. The
  unsafe list does not include unsafe rules that the regexp limit drops, so its
  length can differ from the number of excluded unsafe rules.
- `$badfilter` with `$domain` cancelled the whole target rule in MV3 instead of
  only the domains that the badfilter covers, so
  `||example.com^$domain=foo.com|bar.com` stopped applying on `bar.com` after
  `||example.com^$domain=foo.com,badfilter`. The converter now narrows the
  `$domain` list of the target rule, as MV2 and CoreLibs do: it removes a target
  entry that the badfilter covers and excludes a badfilter entry that overlaps a
  kept target entry. Regular expression domains keep their case in the
  comparison, so `$domain=/A/` no longer cancels `$domain=/a/`, and this
  exception applies only while neither rule has a negated `~domain`; otherwise
  the whole text is compared. A target rule without `$domain` is still cancelled
  completely, because the converter narrows only an existing permitted list. A
  blocking target rule whose kept entries a regexp badfilter entry may cover is
  also cancelled completely unless the entry is an anchored literal domain that
  cannot match a kept domain, because DNR cannot express an exclusion that
  matches a regexp; an exception rule is narrowed instead. A `$badfilter` from a
  dynamic ruleset still disables a whole rule from an already-built static
  ruleset, because such a rule can only be disabled as a whole. Wildcard-TLD
  entries are expanded with a popular TLD list, so an entry outside that list is
  not covered.

- A `$domain` value with a wildcard that does not end it, e.g.
  `$domain=~*.example.com`, is now a conversion error instead of a dropped
  domain condition, as in MV2. A `$denyallow` value with a wildcard, e.g.
  `$denyallow=example.*`, is now a conversion error instead of a wildcard
  expansion, as in MV2 and the `@adguard/agtree` modifier validator.

- A `$to` value that DNR cannot represent no longer changes which requests
  the rule matches: `$to=/foo/`, `$to=foo*`, `$to=~/foo/`,
  `$to=example.com|/foo/` and `$to=/foo/|~evil.com` are now conversion
  errors. A permitted bare `*` still means "no restriction". A negated bare
  `*` is still dropped, so such a rule can apply where MV2 does not.

- A negated `$to` value combined with `$denyallow`, e.g.
  `||ads^$to=~example.com,denyallow=example.org`, is now rejected.

- Rules with an unclosed regexp literal that is followed by another list
  item in a `$domain`, `$denyallow` or `$to` value are now rejected during
  parsing instead of producing an invalid DNR domain, e.g.
  `$domain=~/a\/|example.org` (via `@adguard/agtree`).

- A `$domain`, `$to` or `$denyallow` value with an invalid regexp, e.g.
  `$domain=~/a\/` or `$domain=~/a[/`, is now a conversion error instead of
  producing a rule with a wrong domain condition, e.g. one that applies on
  every site.

- The regexp-literal check is now escape-aware, so a rule pattern with an
  escaped closing slash, e.g. `/a\/$script`, is a basic pattern and does not
  produce an unsupported `regexFilter`.

- Fixed conversion of `$urltransform` rules with an escaped comma: `\,` is now
  a literal comma in `regexFilter` and `regexSubstitution`, e.g.
  `$urltransform=/\/id-\d{2\,4}\//\/a\,b\//` produces the `{2,4}` quantifier
  and the `/a,b/` replacement [AdguardBrowserExtension#3019].

### Security

[AdguardBrowserExtension#3019]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3019

## [3.0.1] - 2026-12-11

### Changed

- Updated [@adguard/scriptlets] to `v3.0.1`.

[3.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v3.0.1

## [3.0.0] - 2026-12-10

### Changed

- **BREAKING:** `engines.node` now requires Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`.
  Older Node.js versions are no longer supported.
- `@adguard/re2-wasm` peer dependency is now `1.3.0`. `regexValidatorNode` does
  not work with older versions.

### Fixed

- `regexValidatorNode` and the `convert` CLI command free every regexp they
  validate, so a Node.js process that converts many filters no longer runs out
  of memory.

[3.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v3.0.0

[tsurlfilter#163]: https://github.com/AdguardTeam/tsurlfilter/issues/163

## [2.1.1] - 2026-11-17

### Fixed

- Fixed named `$removeparam` rules with an anchored pattern without a path,
  e.g. `||example.com^$removeparam=foo`, being converted to regexp rules: a
  filter list with thousands of them exceeded the DNR limit of 1000 regexp
  rules. Such rules use `urlFilter` again, and only patterns with a path, e.g.
  `||example.com/path^$removeparam=foo`, generate a regexp.

[2.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v2.1.1

## [2.1.0] - 2026-11-12

### Added

- Partial `$csp` exception support for exact conditions, exceptions which are
  wider than the blocker, and clean domain exclusions, including a standalone
  CSP conversion API, `FilterConverter.convertCspRules()`, which resolves
  exceptions across all filters at once. It parses only candidate lines instead
  of the whole filter list; the regular `convert()` still rejects an allowlist
  `$csp` rule and owns `$badfilter` lines.
- `TooManyError`, `UnexpectedConversionError` and `RuleScanError` are now
  exported, so an error can be checked with `instanceof`;
  `isCspDeclarativeRule`, `isRuleScanError` and `isUnavailableFilterSourceError`
  are exported too. `IRulesetWithSourceMap` gained a required
  `getSourceRuleIndexes()`, which returns `SourceRuleIdxAndFilterId[]` and maps a
  declarative rule id to source rule indexes without reading the rule text, and
  `ComputedWithSourceMapOptions` describes the source-map-only options.
- `excludeCspRules` conversion option leaves CSP rules to the standalone CSP
  conversion. It is available only in source-map mode (`withSourceMap: true`),
  and `convertCspRules()` has to run afterwards, otherwise the CSP rules are not
  converted at all.
- `Rule.cspDirective` keeps the `$csp` directive in a dedicated field.
- `Rule.originalText` keeps the rule text as written, and `$badfilter` compares
  it, so a rule no longer needs a separate comparison key.
- A `$csp` exception is applied only when it really covers the blocking rule:
  the URL identity is compared field by field, and an exception which would
  lose a part of its condition is rejected and reported instead of matching
  more than written. An exception whose condition cannot be built at all, e.g. a
  domain label punycode cannot encode, is reported the same way instead of
  failing the whole conversion. An exception whose `$domain`, `$to` or
  `$denyallow` value contains a port is rejected, since a DNR domain list
  cannot hold one.
- An exception with a permitted `$domain` against a blocker with the additional
  `main_frame` rule is rejected only when the excluded domain overlaps the
  target domains: `*$csp=x,domain=a.com` + `@@||cdn.example.net^$csp,domain=a.com`
  is resolvable, while an exception for `sub.a.com` stays rejected.
- A `$csp` exception applies only when it outranks the blocking rule, so
  `$important` keeps its policy: `@@||example.com^$csp` does not cancel
  `||example.com^$csp=...,important`, and neither does a valued exception. In
  MV2 only a value-less exception cancels the blocking rule; a valued one goes
  through the same priority check.
- A filter whose content cannot be read does not fail the standalone CSP pass:
  the pass skips it and reports an `UnavailableFilterSourceError`.
- A `$csp` exception is recognized when its pattern ends right after the domain
  (`@@||example.com$csp`), and a url filter is compared case-insensitively when
  the exception is not marked with `$match-case`, like DNR matches it. A pattern
  which ends right after the domain is a host prefix, so it is never called
  disjoint from another domain: `||example.com$csp=script-src 'none'` with
  `@@||example.company^$csp` excludes `example.company` instead of dropping the
  exception.

### Changed

- A blocking `$csp` rule without a directive is a parse error instead of a
  plain block rule, and so are a `$csp` directive which contains `report-`
  (as in tsurlfilter), a value-less `$permissions` or `$removeheader`, and `$csp`
  combined with `$cookie`: such rules used to degrade into a plain blocking
  rule, to send violation reports to a third-party host, or to produce no rule
  at all, because one declarative rule carries one action.
- `$csp` rules with the same condition in one filter are no longer combined
  into one policy: CSP applies only the first copy of a repeated directive, so a merge
  either dropped the second policy or changed what is blocked through the
  `default-src` fallback. Only identical policies are deduplicated now,
  everything else stays in its own header, where a browser enforces both.

### Fixed

- Non-ASCII values no longer break the conversion: a hostname in a URL filter is
  converted to punycode, also after a `*` or `*.` wildcard and in unanchored or
  scheme-prefixed patterns, the rest of the pattern is percent-encoded, and
  `$domain`, `$to` and `$denyallow` values are lowercased before the punycode
  conversion, so `ПРИМЕР.рф` and `пример.рф` give the same domain. A `*` inside
  an anchored hostname is converted label by label, so `||пример.рф*/x` keeps
  the wildcard a separator instead of folding it into a label, and the hostname
  of the pattern is lowercased, so `||ПРИМЕР.рф^` matches the host
  `xn--e1afmkfd.xn--p1ai`.
- The `$csp` directive is no longer replaced by a following value-bearing
  advanced modifier: `$csp=script-src 'none',urltransform=/a/b/` used to emit a
  CSP header with `/a/b/`, and `$redirect=noopjs,csp=x` redirected to the wrong
  resource.
- `$domain` did not match the target hostname of a document request. Chrome
  matches `initiatorDomains` against the request initiator only, and a document
  request started by the browser (new tab page, address bar, bookmark, reload)
  has no initiator. A rule such as
  `*$document,csp=script-src-attr 'none',domain=example.com` now
  also produces a `main_frame` rule with `requestDomains`, so it works on the
  first page load, as it does in MV2. The additional rule is not created when
  the rule does not target `main_frame`, when the rule has `$third-party` or
  `$~third-party`, when a permitted `$to` and a permitted `$domain` are both
  present, or when a `$domain`, `$to`, or `$denyallow` value cannot be
  represented in DNR. A `$domain` with permitted domains still needs a
  non-domain-specific, non-regexp pattern, as in the MV2 matcher.
  `$urltransform` rules do not get the additional rule: a `$domain` with
  permitted domains does not match browser-started navigations, while an
  excluded-only `$domain` still matches them through the base rule.
  Affected rules now consume two declarative rules, and two regex-rule slots
  when a `$removeparam` rule generates a regexp, so they count against the
  rule and regex budgets.
- `$badfilter` incorrectly negated rules with different values of value-bearing
  modifiers, e.g. `||example.com^$removeparam=foo,badfilter` cancelled
  `||example.com^$removeparam=bar`. A `$badfilter` now disables a rule only when
  the whole modifier list is written the same way — names, values, their order
  and repeats, `$permissions` included — so `$redirect-rule` is no longer treated
  as `$redirect`, and spellings that are equivalent after parsing (e.g.
  `Set-Cookie` and `set-cookie`) do not negate each other.
- `$badfilter` with `$domain` still disables the rule it refers to for the
  domains present in both lists, and plain domains are now compared
  case-insensitively, so `$domain=foo.com,badfilter` also disables
  `$domain=FOO.com`, which 2.0.0 left alone. Regular expression domains keep
  their case, as before. This exception applies only while neither rule has a
  negated `~domain`; otherwise the whole text is compared. As before, the whole
  declarative rule is disabled rather than only the domains named in both lists.
- `$badfilter` rules that also carried a convertible modifier (e.g.
  `||example.com^$csp=script-src 'none',badfilter`) were converted into
  declarative rules instead of disabling the rule they refer to.
- Fixed named `$removeparam` rules with an anchored literal URL pattern ending
  in `^` failing to remove the first query parameter before MV3 requests.
  Rules whose generated regexp fails validation retain their previous matching
  [AdguardBrowserExtension#3615].

[AdguardBrowserExtension#3615]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3615
[2.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v2.1.0

## [2.0.0] - 2026-09-29

### Added

- `parseCompactRuleset()` reads a parsed ruleset file: metadata, ordinary
  rules and the number of metadata rules.
- `RulesetWithSourceMap.fromCompact()` and
  `RulesetWithSourceMap.fromDeserialized()` build a rule set from
  `parseCompactRuleset()` or `deserialize()` output.
- `IRulesetWithSourceMap.getMetadataRulesCount()` returns the number of
  metadata rules in the ruleset file, for static rule quota accounting.
- `InvalidMetadataChunksError` for missing or malformed metadata rules.

### Changed

- **BREAKING:** Ruleset metadata is split into `metadata.chunk` fragments of
  at most 64 KiB in leading metadata rules, so that Edge Add-ons accepts MV3
  packages [MicrosoftEdge-Extensions#603]. Applies to filter rulesets and
  `ruleset_0`. 1.x and 2.x ruleset files are incompatible; rebuild rulesets
  with this version.

[2.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v2.0.0

## [1.1.2] - 2026-08-25

### Changed

- Updated [@adguard/scriptlets] to `v2.5.1`.

## [1.1.1] - 2026-08-24

### Fixed

- Unknown and unsupported modifiers were silently discarded during MV3
  conversion, which could turn the remaining rule into a broader blocking or
  allow DNR rule [AdguardFilters#238305].
- Value-less `$removeparam` rules (e.g. `||example.org^$removeparam`) converted
  into blocking DNR rules instead of a redirect that removes the whole query
  string, so matching sites were blocked [AdguardBrowserExtension#3602].
- Unanchored `$urltransform` substitution patterns did not match query strings
  in MV3 [AdguardBrowserExtension#3600].

[AdguardFilters#238305]: https://github.com/AdguardTeam/AdguardFilters/issues/238305
[AdguardBrowserExtension#3602]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3602
[AdguardBrowserExtension#3600]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3600

## [1.1.0] - 2026-07-28

### Changed

- `RegularRuleConverter` now uses a template method (`groupConverted()`) instead
  of having each subclass duplicate `convert()`. `CspConverter` and
  `RemoveHeaderConverter` override `groupConverted()` instead.
- Renamed `DEFAULT_DEST_RULE_SETS_DIR` to `DEFAULT_DEST_RULESETS_DIR` in the CLI.
- Updated `.eslintrc.cjs` to align with other packages: separated
  `builtin`/`external` import groups, added `@adguard/**` pathGroups,
  added `curly` rule.
- Renamed `test/src/rulesets/` to `test/src/ruleset/` to match source directory
  naming.

### Fixed

- Fixed stale `@typedef` import paths in `TooManyError` subclasses (pointed to
  non-existent `../../source-map` instead of `../../ruleset/source-map`).
- Fixed README: repo URL, added `$urltransform` and `$cookie` to supported
  modifiers, corrected `NetworkRule[]` → `Rule[]` in ConverterOptions docs.
- Removed redundant `FilterConverterOptions` duplicate export.

### Removed

- Deleted dead `bamboo-specs/scripts/dnr-converter-tests.sh` (never referenced
  by CI).

[1.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v1.1.0

## [1.0.0] - 2026-07-10

### Added

- Initial release: DNR conversion stack (rule converters, rulesets, source maps,
  CLI) extracted from `@adguard/tsurlfilter`.

[1.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v1.1.2
[1.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v1.1.1
[1.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-converter-v1.0.0

[@adguard/scriptlets]: https://github.com/AdguardTeam/Scriptlets/blob/master/CHANGELOG.md
[MicrosoftEdge-Extensions#603]: https://github.com/microsoft/MicrosoftEdge-Extensions/issues/603
