# TSWebExtension Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased wip v5.7

### Added

- The document blocking page URL now carries the `$reason` modifier value of
  the applied rule in the `reason` query parameter [tsurlfilter#163].
- `allowlist.isDomainListed()` and the `allowlist.invertedMatch` getter expose
  the hosts selected by the inverted allowlist, so consumers can apply the same
  selection as frame matching and canvas protection.
- Exported `CSS_HITS_MARKER_PREFIX` and `CSS_HITS_MARKER_PROPERTY`, the prefix
  and the `--adguard-hit` custom property that encode CSS hits.
- `TsWebExtension.syncContentScripts()` static method (MV3-only) for dynamic
  content script synchronization via `chrome.scripting` API.
- Added optional MV3 `preregisteredScripts` configuration to run scriptlets
  and JavaScript rules earlier on selected sites, including restored tabs.
- Rule sets built without their source map and rules hash map are supported
  in MV3: the tables are rebuilt from the filter text when the filtering log,
  a user `$badfilter` rule or a limit report needs them, and cached in
  IndexedDB until the rule set file or the converter changes.

### Changed

- ExtendedCSS rules in MV2 and MV3 are now applied solely by the background
  injection path — removed from the content scripts (`GetCosmeticData`
  returns `extCssRules: null`, `@adguard/extended-css` is no longer
  instantiated in the content-script bundles). In MV2 the background
  serializes the shared payload into a `tabs.executeScript` code string, and
  in MV3 the background injects them after a document commits, without
  blocking startup on the injection.
- **BREAKING:** ExtendedCSS is now applied from the prebuilt
  `dist/extcss-inject.js` asset (the new `./extcss-inject` entry point): the
  background injects this file into a frame before it passes the matching
  rule strings. Copy the file into the extension and point the new required
  `settings.extCssScriptUrl` option to it, otherwise ExtendedCSS rules do not
  apply. The asset must come from the same package version: a stale asset is
  logged as an error instead of running an older engine.
  Because the option is required, a configuration persisted by a previous
  version no longer parses, so merge the stored settings with the new
  defaults on upgrade.
- MV2 `:contains()` now uses the `init()` snapshot of the native
  `textContent` getter, matching MV3.
- A cosmetic injection whose frame context is gone is no longer retried, so a
  closed tab or a replaced document does not repeat it up to a hundred times.
- Updated [@adguard/assistant] to `v4.4.17`.

### Deprecated

### Removed

### Fixed

- In MV3, the WebRTC policy requested while another extension controls it is
  now applied as soon as that extension releases the policy, and
  `setBlockWebRTC()` no longer reports the option as disabled in this case.
- In Firefox MV2, ExtendedCss rules now apply in iframes after a redirect and
  in `srcdoc` iframes.
- `$removeparam` rules with an upper-case hostname, such as
  `||EXAMPLE.COM^$removeparam=x`, now match (via [@adguard/tsurlfilter]).
- Rules with an upper-case `$domain` value, such as
  `$domain=EXAMPLE.COM`, now apply (via [@adguard/tsurlfilter]).
- Domain-anchored rules with a non-default port, such as
  `||example.com:8080^$removeparam=x`, now match requests to that host and port
  (via [@adguard/tsurlfilter]).
- Domain-anchored rules with a bracketed IPv6 host, such as `||[::1]^`, now
  match requests to that host (via [@adguard/tsurlfilter]).
- Fixed Firefox HTML filtering altering page attributes, fallback content
  and literal character references on pages with `noscript` elements.
- In MV2, a `$to` rule that lists both permitted and excluded domains, e.g.
  `$to=example.com|~sub.example.com`, now applies only to the permitted
  domains except the excluded ones, as in AdGuard for Windows, Mac, Android
  and Linux (via [@adguard/tsurlfilter]).
- In MV2, `$to` values with internationalized domains, e.g.
  `$to=example.рф|~www.example.рф`, now apply to requests whose URL host is
  written in punycode (via [@adguard/tsurlfilter]).
- In MV2, a permitted bare `*` in `$to`, e.g. `$to=*`, now applies to every
  request, including a request to an IP address (via [@adguard/tsurlfilter]).
- ExtendedCss CSS hits are no longer reported twice after a failed apply
  dropped the retained instance: the per-node dedupe state is kept per
  document and cleared only when the document's filtering session ends.
- An ExtendedCss apply or disposal that threw in the page is no longer
  recorded as completed: the injected functions return an explicit success
  sentinel, and the background accepts only that value, so a missing result
  (`executeScript` resolves with `null` after an in-page exception) is
  reported as a failure. A replacement is aborted when disposing the previous
  instance throws, a failed disposal or replacement drops the retained rule
  set and the applied record so a later request applies or disposes again
  instead of taking the equal-rules no-op, and a cleanup failure after a
  partial apply is reported together with the apply error.
- Fixed matching of `$domain` lists containing regular expressions, escaped
  separators or uppercase names (via [@adguard/tsurlfilter]).
- Fixed case-sensitive matching for `$match-case` rules with wildcard patterns
  (via [@adguard/tsurlfilter]).
- In MV2, a higher-priority matching `$stealth` exception now wins in the
  filtering log (via [@adguard/tsurlfilter]).
- In MV2, a `$stealth` exception with only unsupported values, e.g.
  `@@||example.org^$stealth=webrtc`, no longer turns Stealth Mode off for the
  site (via [@adguard/tsurlfilter]).
- In MV2, a valueless `$stealth` exception, e.g. `@@||example.org^$stealth`,
  now also stops self-destructing cookies for the site (via
  [@adguard/tsurlfilter]).
- In MV3, ad slots could stay hidden forever on pages that Chrome loaded via
  prerendering while the site was disabled from filtering. Cosmetic and cookie
  rules for such documents are now matched by the document's own URL instead
  of the previous page's state, and the content script requests cosmetic data
  only after the prerendered document becomes active
  [AdguardBrowserExtension#3618].
- Fixed path-scoped and stale `$removeparam` rules removing parameters from
  the wrong SPA route or hash fragment.
- In the inverted allowlist mode, a `*.example.com` entry now covers the apex and
  subdomains at any depth in the page-level decision, canvas protection and
  network filtering, which previously selected different hosts for the same
  entry.
- In the inverted allowlist mode, an `example.*` entry covers any TLD in MV2 and
  the popular top-level domains of the converter in MV3, so the page-level
  decision, canvas protection and network filtering agree within each manifest.
- In the MV3 inverted allowlist mode, a plain `example.com` entry now covers
  subdomains at any depth, because the DNR rule for the entry does. MV2 keeps
  the host and `www.` limit for plain entries.
- In the MV2 inverted allowlist mode, a `www.*` entry now also covers hosts such
  as `www.example.com`.
- In the MV3 inverted allowlist mode, an entry the DNR rule cannot express, such
  as `*example.com`, is now ignored by the page-level decision and canvas
  protection as well, so cosmetic and scriptlet filtering agree with network
  filtering.
- An allowlist entry that produces no allowlist rule, such as a hosts-file line
  from an imported list, no longer ends up in the generated allowlist rules or
  in the DNR `$to` list.
- The MV3 rules-limits page could overcount unsafe rules, because the
  excluded-rule list shared by the total and unsafe limit errors included rules
  dropped by the other limit. The total limit error now carries only the rules
  it drops, and the unsafe limit error also carries the unsafe rules that the
  total limit drops, so, when the unsafe limit is exceeded too, the page can
  account for the unsafe rules that these two limits exclude; the total limit
  also no longer drops safe rules that the unsafe limit made room for. Both
  lists hold source-rule ids, one per source rule of each excluded declarative
  rule, so their length can differ from the number of excluded rules, and unsafe
  rules dropped by the regexp limit are not included.
- In MV3, `$badfilter` rules with `$domain` cancelled the whole target rule
  instead of only the domains that the badfilter covers. Such a rule now keeps
  applying on the other domains. A target rule without `$domain` is still
  cancelled completely. A blocking target rule whose kept entries a regexp
  badfilter entry may cover is also cancelled completely unless the entry is an
  anchored literal domain that cannot match a kept domain; an exception rule is
  narrowed instead. A `$badfilter` from a dynamic ruleset still disables a whole
  rule from a static ruleset, because DNR cannot disable a rule for a part of
  its domains.
- CSS hits statistics now pause and resume immediately when the `collectStats`
  setting changes, without reloading the page. Enabling collection on an open
  page re-applies the marked cosmetic data, and a bfcache restore re-syncs the
  state with the background. In MV2 and MV3 the marked ExtendedCss rules are
  injected by the background, like the rest of that engine's rules, and a
  failed injection no longer reports the markers as applied. A live disable
  also stops the ExtendedCss hits that the page reports to the background
  directly. After the configuration loads, the hits of an allowlisted document
  do not reach the filtering log.
- In MV3, enabling CSS hits collection on an open page keeps the marked
  ExtendedCss instance, so ExtendedCss hits are still counted for the rest of
  the document.
- In MV3, enabling CSS hits collection on an open page counts ExtendedCss
  hits even when the marked rules are still being applied or the first
  injection failed.
- In MV3, ExtendedCss rules now apply after an `about:blank` or `srcdoc`
  subframe navigates to a new document.
- Partial CSS hits from an interrupted full DOM scan are no longer reported;
  the next scan reports them.
- The allowlist rules generated by `Allowlist.getAllowlistRules()` now match only
  the documents whose URL host is the allowlisted domain or its `www.` subdomain,
  so a site is no longer excluded from filtering when its host only starts with an
  allowlisted domain (e.g. `example.community` for an entry for `example.com`),
  nor when the domain appears in the path or the query of another host. A `*.`
  entry still covers the domain with all its subdomains but no longer covers
  hosts that only start with it; in MV3, the `*.` twin added to every entry keeps
  subdomains covered.
- An allowlist entry that produces no rule — a bare `*`, `**` or `*.`, padded with
  spaces or not — is now dropped when the allowlist is configured, so in MV3 it no
  longer adds the `*.` twin, which turned into the full wildcard and disabled
  filtering on every site, and in MV2 the canvas protection policy no longer turns
  it into a match-all exclusion. The documented `*.*` full wildcard keeps working.
  The twin of a wildcard entry stays within the host as well, so `example.*` no
  longer allowlists `https://example.com@evil.org/`.
- The MV3 `*.` twin is now built from the normalized entry, so `www.example.com`
  covers `sub.example.com` through it, like the DNR rule for the same entry, and a
  path in an entry is ignored the same way as in MV2.
- The rule combined for DNR no longer passes a wildcard inside a label
  (`*example.com`, `example*.com`) to `$to`: the converter dropped such a value
  and kept the rule without a domain condition, which allowed every main frame.
  A wildcard TLD is still supported, but DNR covers only the popular top-level
  domains of the converter: `example.*` becomes `example.<tld>` for those, and
  `www.*` becomes `www.<tld>`, so a host like `www.example.com` stays filtered
  there. The full wildcard `*.*` becomes a rule without `$to`, and in the inverted
  mode it adds no rule at all, so network filtering stays on everywhere as the
  page decision does; a list that ends up without expressible entries becomes
  a rule without `$to` instead, which allows every document like frame matching.
  A disabled allowlist now adds no rule
  at all: in the inverted mode it used to add one that allowed every document.
- CSS injection rules with mixed-case forbidden functions such as `URL(...)` or
  `Image-Set(...)` are now rejected and can no longer load external resources
  (via [@adguard/tsurlfilter]).
- In MV3, cosmetic rules prepared for the previous document could be applied
  to a new document committed into the same frame (e.g. after a speculative
  request or a prerender activation); cosmetics are now recalculated on
  `onCommitted` when the document id changes.
- In MV3, cosmetic rules and scriptlets now apply to `about:blank` and `srcdoc`
  subframes created after the embedding frame has finished loading.
- In MV3, native CSS selector repair and native CSS hit counting being
  skipped for documents that loaded before the background engine started:
  the content script now retries `GetCosmeticData` while the background
  answers `undefined`, instead of giving up on the first response.
- ExtendedCss hits are now counted for every element matched by a rule, in MV2
  and MV3. Previously only the first element matched by a rule was counted and
  elements matched later were not.
- Malformed CSS hit markers no longer break cosmetic application in MV2: a
  `URIError` from `decodeURIComponent` is treated as a non-matching marker
  instead of propagating.
- Popup exceptions such as `@@||example.com^$popup` no longer close a popup tab
  blocked by a plain `$popup` rule; an `$all` rule keeps closing it.
- Cosmetic exceptions such as `@@||example.com^$generichide` no longer cancel
  blocking, `$redirect` and `$popup` rules for the same request (via
  [@adguard/tsurlfilter]).
- Fixed cosmetic rules not being applied in MV3 when the browser does not send
  navigation events, e.g. in the Edge for Game Bar widget
  [AdguardBrowserExtension#3623].
- A failed `$removeparam` main-world injection is now detected instead of
  being shown as applied. This includes a page CSP that blocks the inline
  History API patch in MV2 and a rejected `executeScript` call or a patch
  that does not confirm installation in MV3: the filtering log no longer
  shows the rule as applied, and the extension log records the failure.
- A failed `$removeparam` main-world injection no longer stops `$removeparam`
  rules from applying to the next document in the same tab, for example after
  a same-URL reload.
- The filtering log no longer reports a `$removeparam` removal when the page
  navigated to another URL before the main-world patch installed.
- Fixed script rules missing from the filtering log in Firefox MV2, and a false
  `request context not found` error, when Firefox reports a network error for
  a page that then loads successfully.

- `$path` and `$url` values with an escaped closing slash, e.g.
  `[$path=/a\/]example.com##.foo`, are no longer regexps and now match their
  literal text instead of compiling to an invalid regexp and never matching
  (via [@adguard/tsurlfilter]). For `http` and `https` URLs, the URL parser
  keeps a backslash only in the query or fragment, so the example matches
  `https://example.com/?q=/a\/`, not a page path.

- Rules whose `$domain` or `$denyallow` value has an unclosed regexp
  literal followed by another list item, e.g.
  `$domain=~/a\/|example.org` and `$domain=~/|example.org`, are now
  rejected by the list parser with
  `Unclosed regexp literal, no closing delimiter found` (via
  [@adguard/tsurlfilter]). Previously the parser kept the rest of the list
  in one value that could not match a host, so a negated value turned the
  rule on for every site.

- Bare `$removeparam` rules no longer duplicate the hash fragment when a
  History API URL has no query string but its fragment contains `?`, e.g.
  `/page#route?x=1` now stays unchanged instead of becoming
  `/page#route#route?x=1`.

- uBO→ADG conversion of HTML filtering `:has-text()` and `:contains()` now
  unquotes the argument and matches it case-insensitively, e.g.
  `##^script:has-text("admc")` becomes `$$script:contains(/admc/i)` (via
  [@adguard/tsurlfilter]). The case-insensitive match folds ASCII case only.
  Chained text constraints of one element selector are merged into a single
  `:contains()` regexp, because CoreLibs rejects an element selector with more
  than one regexp `:contains()`. A plain text stays case-insensitive in a
  merged chain. The merged regexp keeps the `i` flag unless a constraint in the
  chain needs a case-sensitive match. In such a mixed chain, a
  case-insensitive regexp becomes case-sensitive, because the merged regexp has
  a single flag set.

- A single trailing `$domain` or `$denyallow` value that starts with a
  slash but is not a regexp literal is now rejected with
  `Invalid regular expression as domain pattern`, e.g. `$domain=//` or
  `$domain=/a/x` (via [@adguard/tsurlfilter]). Before, the bare delimiters
  `/` and `//` compiled to an empty regexp that matched every domain, and
  a slash-leading value without a closing slash became a plain domain that
  never matched a host, so a negated value left an empty restriction and
  the rule applied on every site. `$domain=/a\/` was already rejected
  because its pattern did not compile.

- In MV3, a `$domain` value with a wildcard that does not end it, e.g.
  `$domain=~*.example.com`, is now a conversion error instead of a dropped
  domain condition, and a `$denyallow` value with a wildcard, e.g.
  `$denyallow=example.*`, is now a conversion error instead of a wildcard
  expansion (via [@adguard/dnr-converter]).

- In MV3, a `$to` value that DNR cannot represent no longer changes which
  requests the rule matches: `$to=/foo/`, `$to=foo*`, `$to=~/foo/`,
  `$to=example.com|/foo/` and `$to=/foo/|~evil.com` are now conversion
  errors. A permitted bare `*` still means "no restriction". A negated bare
  `*` is still dropped, so such a rule can apply where MV2 does not (via
  [@adguard/dnr-converter]).

- In MV3, a `$domain`, `$to` or `$denyallow` value with an invalid regexp,
  e.g. `$domain=~/a\/` or `$domain=~/a[/`, is now a conversion error instead
  of producing a rule with a wrong domain condition, e.g. one that applies on
  every site (via [@adguard/dnr-converter]).

- A rule pattern with an escaped closing slash, e.g. `/a\/$script`, is now a
  basic MV3 rule instead of an unsupported regexp (via
  [@adguard/dnr-converter]).

- Path-relative URLs passed to `history.pushState()` and
  `history.replaceState()` are now resolved against the base URI from
  before the navigation, so `$removeparam` rules remove tracking
  parameters synchronously instead of leaving them in the address bar.

- A document-wide allowlist, e.g. `@@||example.org^$document`, now also stops
  the `$removeparam` rules it outranks, so tracking parameters stay in the URL
  of an allowlisted page instead of being removed (via
  [@adguard/tsurlfilter]). A `$removeparam` rule with `$important` still
  applies.

- Extended CSS pseudo-class arguments with a right parenthesis inside a quoted
  value now load in these shapes: `example.com$$div:matches-attr(data-x="a)b")`
  and `example.com$$div:contains(Ready: "a)b"):contains(/two/)`
  (via [@adguard/tsurlfilter]).

- In MV2, a document-wide allowlist, e.g. `@@||example.org^$document`, now also
  keeps the `$removeheader` rules it outranks from removing headers for
  requests on the allowlisted page (via [@adguard/tsurlfilter]). A
  `$removeheader` rule with `$important` still applies.

- In MV2, a document-wide allowlist, e.g. `@@||example.org^$document`, now also
  keeps the `$urltransform` rules it outranks from rewriting the page URL (via
  [@adguard/tsurlfilter]). A `$urltransform` rule with `$important` still
  applies.

- A document-wide allowlist, e.g. `@@||example.org^$document`, now also
  disables the `$cookie` rules on the page, even when a higher-priority rule
  such as `@@||example.org^$important` or `@@||example.org^$content,important`
  also matches, so cookies are no longer blocked or modified on an allowlisted
  site (via [@adguard/tsurlfilter]).

- In MV2, a document-wide allowlist, e.g. `@@||example.org^$document`, now
  also disables the blocking rules it outranks on the page and in its frames
  when a higher-priority rule such as `@@||example.org^$content,important`
  also matches. As a result, the browser no longer blocks those requests (via
  [@adguard/tsurlfilter]).

- In MV2, a `$genericblock` exception now keeps the generic blocking rules it
  outranks disabled when a `$content` exception also matches the page (via
  [@adguard/tsurlfilter]).

- The context of a completed document or subframe request is now removed even
  when the frame has no cosmetic result. In MV3, the context of a request that
  failed for a reason other than blocking, e.g. `net::ERR_ABORTED`, is now
  removed too.
- In MV3, the filtering log no longer shows the open page's script rules for a
  page that Chrome prefetched.
- Fixed the `Cookie sameSite is invalid` error in MV2: `$cookie` rules now
  apply to a cookie whose `SameSite` value is surrounded by spaces or tabs, and
  an unrecognized `SameSite` value is ignored, as in browsers
  [AdguardBrowserExtension#2791].
- Fixed `$cookie` rules dropping a cookie attribute, e.g. `Secure` or
  `HttpOnly`, whose name is followed by a space or a tab.
- Fixed the loss of the other response header changes in MV2 when a `$cookie`
  rule cannot rewrite a cookie in the `Set-Cookie` header, e.g. a cookie with
  a non-Latin value.
- Fixed `$replace` and `$urltransform` rules with an escaped comma: `\,` is now
  a literal comma in the regexp and in the replacement, e.g.
  `||example.org^$replace=/Example Domain/Example\, Domain/` inserts
  `Example, Domain` [AdguardBrowserExtension#3019] (via [@adguard/tsurlfilter]
  in MV2 and [@adguard/dnr-converter] in MV3).

### Security

[AdguardBrowserExtension#2791]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2791
[AdguardBrowserExtension#3019]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3019

## [8.0.3] - 2026-12-22

### Fixed

- Fixed cosmetic, script and scriptlet rules sometimes not being applied to a
  newly opened page in Firefox MV2.

[8.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v8.0.3

## [8.0.2] - 2026-12-21

### Fixed

- Fixed repeated cosmetic injection on completed requests in Firefox MV2,
  which caused high CPU load on pages with dynamic frames.
- Removed redundant subframe cosmetic injection on completed requests in
  Chromium MV2; subframe cosmetics are now injected by webNavigation events.

[8.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v8.0.2

## [8.0.1] - 2026-12-11

### Changed

- Updated [@adguard/scriptlets] to `v3.0.1`.

[8.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v8.0.1

## [8.0.0] - 2026-12-10

### Changed

- **BREAKING:** `engines.node` now requires Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`.
  Older Node.js versions are no longer supported.
- The filtering log no longer records CSS hits for elements that a page adds
  and removes while loading, e.g. anti-adblock baits created by a script in
  `<head>`.
- The filtering log no longer records CSS hits for form controls that a page
  adds and removes, at any moment, because putting one back into the page
  changes the page state.

### Deprecated

### Removed

### Fixed

- CSS hit statistics no longer change the selected value of a `<select>` when a
  page rebuilds its options [AdguardBrowserExtension#3684].

### Security

[AdguardBrowserExtension#3684]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3684

[tsurlfilter#163]: https://github.com/AdguardTeam/tsurlfilter/issues/163
[AdguardBrowserExtension#3623]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3623
[8.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v8.0.0

## [7.0.1] - 2026-11-17

### Fixed

- HTML filtering rules with a right parenthesis inside a regexp character
  class now load, e.g. `$$div:contains(/a[)]b/)` and
  `##^div:has-text(/a[)]b/)` (via [@adguard/tsurlfilter]). uBO `:contains()`
  rules such as `##^div:contains(foo)` are no longer a conversion error.

[7.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v7.0.1

## [7.0.0] - 2026-11-12

### Added

- Partial support for `$csp` exceptions in Manifest V3 across built-in, custom,
  and user filters [AdguardBrowserExtension#2965]: rebuilt CSP rules replace the
  previous ones atomically within each DNR scope, are fitted into the quotas left
  after the regular conversion, and the dynamic scope is rolled back when the
  session update fails. Rule sets must be built with `exclude-unsafe-rules`,
  otherwise the static copy of a CSP rule stays in the rule set and a `$csp`
  exception has no effect.
- `ConfigurationResult` reports what was dropped or failed: `cspRules.errors`
  for built-in filters (user rules stay in `dynamicRules.errors`),
  `dynamicRules.limitations` and `sessionRules.limitations` for the two separate
  quotas, so the session overflow never reaches the dynamic counters, and
  `dynamicRules.counts` with the final counts, rebuilt CSP rules included.
  `configure()` logs the errors of built-in CSP rules at the debug level, since
  built-in filters always hold a few `$csp` exceptions which DNR cannot
  express, and the session limitations; `dynamicRules.errors` and
  `dynamicRules.limitations` are left to the consumer.
- `UnexpectedConversionError`, `RuleScanError`, `isRuleScanError` and
  `DynamicRulesCounts` are now re-exported, so consumers can check errors with
  `instanceof` and use the counters type.
- Added opt-in canvas protection for Chromium MV3, Chromium MV2 and Firefox
  MV2 with `stealth.protectCanvas` and methods to update protection.
  Exceptions are compiled from filter rules and the allowlist, including
  `$stealth=fingerprinting` and `$document`, with host boundaries preserved
  and inverted wildcard entries covering one level below the domain, as frame
  matching does. The filtering log shows the `$stealth` exception that keeps
  a document native [AdguardBrowserExtension#3475].
- MV3: `ConfigurationResult.loadDisabledStaticFilter()` and
  `loadDisabledStaticFilters()` create the static rulesets of the filters not
  enabled in the browser on demand, so the caller can read their rule counters
  off the startup path. The per-filter loader lets callers wait only for the
  counter they need; the batch loader creates the rest one at a time.

### Changed

- Updated `@types/webextension-polyfill` to `0.12.6`, which adds Firefox 153+
  `documentId`/`parentDocumentId` support to webNavigation types and renames
  `WebRequest.BlockingResponseOrPromise` to `BlockingResponseOrPromiseOrVoid`;
  documentation now reflects that document tracking works the same in Firefox 153+
  as in Chromium. Consumers compiling against the published declarations must use
  `@types/webextension-polyfill` >= 0.12.6, since the previous alias is gone.
- Updated [@adguard/extended-css] to `v2.3.0`, which adds support for uBlock Origin
  `:remove-attr()` and `:remove-class()` pseudo-classes [AdguardBrowserExtension#3538].
- **BREAKING:** MV3: `start()` and `configure()` create only the static
  rulesets enabled in the browser, so `ConfigurationResult.staticFilters` no
  longer contains the rulesets of disabled filters. Creating a ruleset for the
  first time prepares its filter list at runtime, which took over a second for
  all bundled rulesets on a clean install. Call
  `ConfigurationResult.loadDisabledStaticFilters()` to get the rest.

### Fixed

- Canvas protection keeps the script that the browser acknowledged across
  service worker restarts, instead of removing it and registering it again on
  every start.
- MV3: the engine no longer prepares the enabled static filter lists again on
  every start; it gets them from IndexedDB with their conversion data. Cached
  filter lists are prepared again when the versions of the libraries that
  perform the conversion change, so conversion fixes apply without a filter
  update.
- An overflow of the unsafe session rules reports how many of them can be
  applied (the quota minus the ids reserved for stealth rules) instead of the
  raw quota, so the counters of the limits warning are exact.
- A CSP rule of an unreadable filter is reported in the channel of that filter
  instead of being dropped from both: the error is classified by its filter id,
  not by its kind only, and the session update re-adds the CSP rules of such a
  filter from its own ruleset instead of dropping them with the rebuilt list.
- The declarative filtering log listener is restarted when any step of
  `configure()` fails after it was stopped, so the log does not stay silent
  until the next successful `configure()`.
- Filtering log now records CSS hits for elements that pages add and remove
  while the page is loading, e.g. anti-adblock bait elements created by a
  script in `<head>`.
- `CssHitsCounter` now applies its documented `elementToString` default
  (`true`) when the option is omitted or `undefined`; previously an options
  object without this property disabled element stringification.
- In MV3, `$domain` did not match the target hostname of a document request.
  A document request started by the browser (new tab page, address bar,
  bookmark, reload) has no initiator, so a rule such as
  `*$document,csp=script-src-attr 'none',domain=example.com` did not work on the
  first page load. The conversion now adds a `main_frame` rule with
  `requestDomains` for such rules. Affected rules now consume two declarative
  rules, and two regex-rule slots when a `$removeparam` rule generates a
  regexp, so they count against the rule and regex budgets.
- In MV3, static filters, custom filters and user rules were handed to the
  converter already converted by the extension, so `$badfilter` rules from those
  sources were compared by the converted text instead of the text as written and
  could cancel a rule written differently, e.g. `$queryprune=foo` against
  `$removeparam=foo`. The adapters now pass the original rule spelling.
- Wrong `frameDomain` in cosmetic hits filtering-log events for subframes, breaking
  exception rules created from the filtering log [AdguardBrowserExtension#1449].
- Domain-scoped cosmetic and JavaScript rules not applying on hosts with labels
  ending in an underscore in MV2 and MV3 extensions, and incorrect third-party
  request classification for such hosts.
- Browsing session from incognito window sometimes leaks to normal window when
  "delete third-party cookies" option is enabled [AdguardBrowserExtension#3553].
- Inverted allowlist entries with uppercase letters not matching their sites.
- `$stealth` exception rules shown as `<dynamic rule text is not specified>`
  instead of their text in the MV3 filtering log.
- History API `$removeparam` rules now parse regexp values the same way as
  network `$removeparam`. A value with an escaped slash, e.g. `/utm_\/(a|b)`,
  no longer disables all History API `$removeparam` rules on the page.
- HTML filtering `[tag-content]` values that CoreLibs reads as a regular
  expression, e.g. `/ads/`, now match the literal text (via
  [@adguard/tsurlfilter]): `$$div[tag-content="/ads/"]` no longer matches a
  plain `ads` substring.
- HTML filtering `:contains()` regexp arguments that end with an escaped
  backslash (`/foo\\/`) or have one in a character class (`/[\\]/`) are now
  compiled as regexps instead of being matched as text (via
  [@adguard/tsurlfilter]).
- HTML filtering rules whose selector starts with `html` or `:root` now
  match the document root and continue matching from it, e.g.
  `$$html > body > script` and `$$:root div`.
- HTML filtering `:contains()` regexp arguments now ignore all flags except
  `i`, `s`, and the Unicode flags `u` and `v`. Matching is stateless and does
  not depend on the previously matched element (via [@adguard/tsurlfilter]).
- HTML filtering rules with `:-abp-contains()` and `:has-text()` now work,
  and HTML filtering rules with an empty `:contains()` argument are now
  rejected (via [@adguard/tsurlfilter]).
- Spaces around a quoted HTML filtering `:contains()` argument are no longer
  trimmed (via [@adguard/tsurlfilter]): `$$div:contains( "foo" )` now matches
  the text `"foo"` with a space on each side.
- `$removeparam` regexp values with the `g` or `y` flag are now matched
  statelessly: matching no longer depends on the previously tested URL
  parameter, so all matching parameters are removed.

[AdguardBrowserExtension#2965]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2965
[AdguardBrowserExtension#1449]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/1449
[AdguardBrowserExtension#3475]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3475
[AdguardBrowserExtension#3538]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3538
[AdguardBrowserExtension#3553]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3553
[AdguardBrowserExtension#3618]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3618
[7.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v7.0.0

## [6.0.1] - 2026-10-15

### Changed

- HTML filtering `:contains()` arguments are now handled with CoreLibs
  semantics (via [@adguard/tsurlfilter]): wrapping quotes of any kind are
  literal characters of the matched text, unbalanced arguments (e.g.
  `$$script:contains((function(g,b,a,c,e,d)`) are matched as-is, and
  `/regexp/`-looking arguments keep their regexp semantics.
- Updated [@adguard/agtree] to `v4.3.0`.
- Updated [@adguard/tsurlfilter] to `v6.0.4`.

[6.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v6.0.1

## [6.0.0] - 2026-09-29

### Added

- `getMetadataRulesCount()` on the static rule sets in
  `ConfigurationResult.staticFilters`: the number of metadata rules of the
  rule set file.

### Changed

- Updated [@adguard/dnr-converter] to `v2.0.0`.
- **BREAKING:** Rule set metadata is read from `metadata.chunk` rules written
  by `@adguard/dnr-converter` 2.x; rule sets built with 1.x are no longer
  supported.

[6.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v6.0.0

## [5.0.3] - 2026-08-25

### Changed

- Updated [@adguard/dnr-converter] to `v1.1.2`.
- Updated [@adguard/tsurlfilter] to `v6.0.3`.
- Updated [@adguard/scriptlets] to `v2.5.1`.

[5.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v5.0.3

## [5.0.2] - 2026-08-24

### Changed

- Updated [@adguard/dnr-converter] to `v1.1.1`.

[5.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v5.0.2

## [5.0.1] - 2026-08-21

### Changed

- Updated [@adguard/agtree] to `v4.2.1`.

### Fixed

- Short-lived duplicated elements on pages when CSS hits counting is enabled.

[5.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v5.0.1

## [5.0.0] - 2026-07-28

### Changed

- **BREAKING:** Renamed all `RuleSet`/`ruleSet` symbols to `Ruleset`/`ruleset` for naming
  consistency. Public API renames: `syncRuleSetWithIdbByFilterId`→`syncRulesetWithIdbByFilterId`,
  `RuleSetsLoaderApi`→`RulesetsLoaderApi`, `FiltersApi.getEnabledRuleSets`→`getEnabledRulesets`,
  `FailedEnableRuleSetsError`→`FailedEnableRulesetsError`.
- Migrated DNR conversion imports from `@adguard/tsurlfilter/es/declarative-converter`
  to `@adguard/dnr-converter`.
- `TsWebExtension.start()` and `TsWebExtension.configure()` now return
  `{ conversionErrors: FilterListConversionError[] }` instead of `void`,
  surfacing filter list rule conversion errors to callers.
- Conversion metadata (`badFilterRules`, `rulesHashMap`) is now kept in
  memory after `configure()` instead of being freed via the previous
  `unloadMetadata()` call. Keeping it avoids stale cached rulesets
  returning empty metadata on subsequent `configure()` calls.
- Updated [@adguard/extended-css] to `v2.2.0`.
- WebRTC IP handling policy changed from `disable_non_proxied_udp` to
  `default_public_interface_only` to reduce VoIP breakage while still
  preventing IP leaks.
- Updated [@adguard/agtree] to `v4.2.0`.
- Updated [@adguard/tsurlfilter] to `v6.0.2`.

### Added

- Support of `$urltransform` modifier [tsurlfilter#111].
- `$removeparam` support for SPA navigations via `history.pushState` /
  `history.replaceState`. Supports plain-value and regex
  modifiers with allowlist / `$important` priority [tsurlfilter#188].
- New `FilteringEventType.PopupBlocked` filtering log event (with matching
  `PopupBlockedEvent` / `PopupBlockedEventData` types) dispatched when
  `$popup` modifier rule is applied [AdguardBrowserExtension#1686].

### Fixed

- Firefox freezes when playing Douyin videos, triggered by custom filter rule all.txt [AdguardBrowserExtension#3525].
- Sites loading-slowly in Firefox 118 when AdGuard extension is enabled [AdguardBrowserExtension#2524].
- Hit marker text leaking into `::before`/`::after` pseudo-elements for
  CSS inject rules (`#$#`). Native injection now uses a non-inheriting
  `--adguard-hit` custom property (`@property`) instead of `content:`
  [AdguardBrowserExtension#1486].
- Memory leak during rapid page navigations that could cause extension OOM when a
  page refreshes repeatedly [AdguardBrowserExtension#3547].
- Filtering log now includes generic (domain-less) scriptlet rules in `JsInject`
  events instead of silently skipping them [AdguardBrowserExtension#2895].
- Element hiding rules not being applied on fast page reload in MV3
  [AdguardBrowserExtension#3537].
- monkeytype.com fails to load — requests stuck "Pending" with AdGuard MV2 enabled [AdguardBrowserExtension#3565].

[tsurlfilter#111]: https://github.com/AdguardTeam/tsurlfilter/issues/111
[tsurlfilter#188]: https://github.com/AdguardTeam/tsurlfilter/issues/188
[AdguardBrowserExtension#1486]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/1486
[AdguardBrowserExtension#1686]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/1686
[AdguardBrowserExtension#2524]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2524
[AdguardBrowserExtension#2895]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2895
[AdguardBrowserExtension#3525]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3525
[AdguardBrowserExtension#3537]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3537
[AdguardBrowserExtension#3547]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3547
[AdguardBrowserExtension#3565]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3565

[5.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v5.0.0

## [4.1.2] - 2026-05-13

### Fixed

- Fixed false-negative CSS selector validation for comma-containing selectors
  (e.g., `IMG[alt="Reklama"], .l-box--99.l-box > .text-center`). The browser's
  `CSS.supports('selector(A, B)')` fails for top-level commas; the validator now
  splits such selectors and validates each part individually.

[4.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.1.2

## [4.1.1] - 2026-04-24

### Changed

- Updated [@adguard/scriptlets] to `v2.4.2`.

[4.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.1.1

## [4.1.0-beta.1] - 2026-04-17

### Added

- Correctly handle prerender speculative requests in Chromium-based browsers.

### Changed

- Reduced MV3 extension memory usage by unloading heavy ruleset metadata
  (`badFilterRules`, `rulesHashMap`) after `configure()` completes. Metadata is
  lazy-loaded from IndexedDB on demand and freed immediately after use.
- Ruleset content (`sourceMap`, `declarativeRules`, `filterList`) is now also
  unloaded when the declarative filtering log is disabled.
- `RuleSetsLoaderApi` now provides lazy metadata loaders that read from IndexedDB
  on demand instead of eagerly constructing heavy objects at ruleset creation time.
- Updated [@adguard/tsurlfilter] to `v5.0.0-beta.1`.
- Updated [@adguard/assistant] to `v4.4.3`.
- Updated [@adguard/scriptlets] to `v2.4.0-beta`.

### Fixed

- `StealthHelper.hideDocumentReferrer()` now returns
  `document.location.origin` with a trailing slash to match the real
  referrer format. [AdguardBrowserExtension#3393].
- Use of invalid CSS selectors in element hiding rules affects all injected styles
  [AdguardBrowserExtension#3329].
- Blocked requests in cross-domain iframes were not counted in the extension badge
  [AdguardBrowserExtension#3446].
- MV3: prefetch requests (via Chrome's Speculation Rules API) matching `$document` rules no longer
  incorrectly redirect to the document blocking page. Prefetch requests are now detected in
  `webRequest.onBeforeRequest` via `details.documentId` (excluding prerender requests) and are
  silently blocked without showing the blocking page [AdguardBrowserExtension#3414].
- Smoke test failure in Docker CI by adding `--ignore-scripts` to
  `pnpm install` in `test/smoke/exports/test.sh` to prevent the root
  `prepare` script from running (`.husky` is excluded via `.dockerignore`).
- "Block ads manual" doesn't work on tabs opened before the update [AdguardBrowserExtension#3452].

[4.1.0-beta.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.1.0-beta.1
[AdguardBrowserExtension#3393]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3393
[AdguardBrowserExtension#3329]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3329
[AdguardBrowserExtension#3414]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3414
[AdguardBrowserExtension#3446]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3446
[AdguardBrowserExtension#3452]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3452

## [4.0.6] - 2026-03-26

### Changed

- Updated [@adguard/agtree] to `v4.0.4`.
- Updated [@adguard/tsurlfilter] to `v4.0.5`.

[4.0.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.0.6

## [4.0.5] - 2026-03-24

### Changed

- Updated [@adguard/agtree] to `v4.0.3`.
- Updated [@adguard/tsurlfilter] to `v4.0.4`.
- Updated [@adguard/scriptlets] to `v2.3.1`.

[4.0.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.0.5

## [4.0.4] - 2026-03-18

### Changed

- Updated [@adguard/agtree] to `v4.0.2`.
- Updated [@adguard/tsurlfilter] to `v4.0.3`.
- Updated [@adguard/scriptlets] to `v2.3.0`.

[4.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.0.4

## [4.0.3] - 2026-02-26

### Added

- Added guard for timeouts injecting content scripts in MV3.

[4.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.0.3

## [4.0.2] - 2026-02-19

### Changed

- Updated [@adguard/agtree] to `v4.0.1`.
- Updated [@adguard/scriptlets] to `v2.2.16`.
- Updated [@adguard/tsurlfilter] to `v4.0.2`.

[4.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.0.2

## [4.0.1] - 2026-02-17

### Changed

- Updated [@adguard/tsurlfilter] to `v4.0.1`.

[4.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.0.1

## [4.0.0] - 2026-01-26

### Added

- Export `isUserScriptsApiSupported` function to check if the current browser
  supports User Scripts API.
- CSP report blocking service for Manifest V3.
- Detection whether the `:has()`, `:not()`, and `:is()` pseudo-classes
  are supported by browser natively, and if not, apply rules with them
  as extended CSS, otherwise apply as standard CSS [AdguardBrowserExtension#2587].
- **New `RuleTextProvider` utility** for retrieving rule texts (both applied and original).
- New `retrieveOriginalRuleText()` method on `TsWebExtension` for accessing unconverted rule text.
- Export `FilterList` class from `@adguard/tsurlfilter` for filter list management.
- Full CSS selector syntax support in HTML filtering rules [#96].

### Changed

- **BREAKING:** Updated [@adguard/tsurlfilter] to v4.0.0 with `FilterList` API.
- **BREAKING: Replaced `FilterListPreprocessor` with `FilterList`** from `@adguard/tsurlfilter`.
    - Use `new FilterList(content)` instead of `FilterListPreprocessor.preprocess(content)`.
    - Use `filterList.getContent()` instead of `preprocessed.filterList`.
    - Use `filterList.getOriginalContent()` instead of `FilterListPreprocessor.getOriginalFilterListText()`.
- **BREAKING: Configuration structure changes**:
    - **MV2**: Filters now use `content` and `conversionData` instead of `content` and `sourceMap`.
    - **MV3**: Custom filters now use `content` and `conversionData`
      instead of `rawFilterList`, `sourceMap`, and `conversionMap`.
- **BREAKING: Renamed configuration property** `sourceMap` to `conversionData` across all filter configurations.
- **BREAKING: Renamed property** `conversionMap` to `conversionData` in filter metadata.
- Moved `rule-info.ts` from `content-script` directory to `common` directory for better reusability.
- Improved internal rule text retrieval with centralized `RuleTextProvider` implementation.

### Removed

- **BREAKING: `getRawFilterList()` method** (MV3 only) - use `FilterList` directly instead.
- **BREAKING: `getPreprocessedFilterList()` method** (MV3 only) - use `FilterList` directly instead.
- **BREAKING: `FilterListPreprocessor` re-export** - import `FilterList` from `@adguard/tsurlfilter` instead.
- `quickFixesRules` property from MV3 configuration.

### Fixed

- Network rules with `$important` modifier are applied
  even if protection is disabled [AdguardBrowserExtension#3227].
- Some requests are blocked in *Inverted allowlist* mode even though
  there're no websites added to the Allowlist [AdguardBrowserExtension#3193].
- Tracking protection rules are applied after filtering is disabled in MV3.
- Blocked iframes are not collapsed on Firefox [AdguardBrowserExtension#3116].

[4.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v4.0.0
[AdguardBrowserExtension#2587]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2587
[AdguardBrowserExtension#3116]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3116
[AdguardBrowserExtension#3193]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3193
[AdguardBrowserExtension#3227]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3227
[#96]: https://github.com/AdguardTeam/tsurlfilter/issues/96

## [3.2.19] - 2025-12-24

### Fixed

- Memory leak caused by storing data URL favicons in tab contexts [AdguardBrowserExtension#2594].

[3.2.19]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.19

## [3.2.18] - 2025-12-16

### Changed

- Updated [@adguard/agtree] to `v3.4.3`.
- Updated [@adguard/scriptlets] to `v2.2.14`.
- Updated [@adguard/tsurlfilter] to `v3.5.2`.

[3.2.18]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.18

## [3.2.17] - 2025-12-01

### Changed

- Export `LocalScriptRules` type from MV2.

[3.2.17]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.17

## [3.2.16] - 2025-11-26

### Changed

- Updated [@adguard/assistant] to `v4.3.77`.
- Updated [@adguard/agtree] to `v3.3.1`.
- Updated [@adguard/scriptlets] to `v2.2.13`.
- Updated [@adguard/tsurlfilter] to `v3.5.1`.

[3.2.16]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.16

## [3.2.15] - 2025-11-12

### Changed

- Updated [@adguard/agtree] to `v3.2.5`.
- Updated [@adguard/scriptlets] to `v2.2.12`.
- Updated [@adguard/tsurlfilter] to `v3.4.8`.

[3.2.15]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.15

## [3.2.14] - 2025-10-17

### Changed

- Updated [@adguard/agtree] to `v3.2.4`.
- Updated [@adguard/scriptlets] to `v2.2.11`.
- Updated [@adguard/tsurlfilter] to `v3.4.7`.

[3.2.14]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.14

## [3.2.13] - 2025-10-15

### Fixed

- Original DNR rules for unsafe rules aren’t being logged in the Filtering Log [AdguardBrowserExtension#3327].

[3.2.13]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.13
[AdguardBrowserExtension#3327]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3327

## [3.2.12] - 2025-10-14

### Fixed

- Unsafe rules were not removed on disabling filtering in MV3.

[3.2.12]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.12

## [3.2.11] - 2025-09-11

### Changed

- Updated [@adguard/agtree] to `v3.2.3`.
- Updated [@adguard/scriptlets] to `v2.2.10`.
- Updated [@adguard/tsurlfilter] to `v3.4.6`.

[3.2.11]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.11

## [3.2.10] - 2025-09-09

### Fixed

- Mismatches in caching strategy for rulesets in MV3.

[3.2.10]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.10

## [3.2.9] - 2025-09-02

### Fixed

- Incorrect handling internal error message when passed empty array of user rules.

[3.2.9]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.9

## [3.2.8] - 2025-09-02

### Removed

- Static getter `isUserScriptsApiSupported`.

### Added

- Separate export `isUserScriptsApiEnabled` function from
  `@adguard/tswebextension/mv3/utils` to check if the current browser supports
  User Scripts API.

[3.2.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.8

## [3.2.7] - 2025-07-30

### Changed

- Updated [@adguard/assistant] to `v4.3.75`.

[3.2.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.7

## [3.2.6] - 2025-07-25

### Fixed

- Declarative filtering log errors while new configuration applying in MV3.

[3.2.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.6

## [3.2.5] - 2025-07-10

### Changed

- Updated [@adguard/tsurlfilter] to `v3.4.5`.

### Fixed

- Wrong rule is displayed for page blocked by `$document` rule in MV3 [AdguardBrowserExtension#3260].

[3.2.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.5
[AdguardBrowserExtension#3260]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3260

## [3.2.4] - 2025-07-03

### Changed

- Updated [@adguard/tsurlfilter] to `v3.4.2`.

[3.2.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.4

## [3.2.3] - 2025-07-02

### Added

- Using unsafe rules from rulesets metadata in MV3 to allow "skip review"
  feature in CWS.

### Changed

- Updated [@adguard/tsurlfilter] to `v3.4.1`.

### Fixed

- CLI was not worked since switch to ESM builds.

[3.2.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.3

## [3.2.2] - 2025-06-30

### Changed

- Updated [@adguard/assistant] to `v4.3.74`.

[3.2.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.2

## [3.2.1] - 2025-06-11

### Fixed

- Error logging during user script execution via `chrome.userScripts` API.
- Session rules logging which are used for Tracking protection.

[3.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.1

## [3.2.0] - 2025-06-06

### Added

- Extension blocking page support for requests blocked by `$document` rules in MV3.
- `filterId` query param to `documentBlockingPageUrl` for both MV2 and MV3 [#35].
- Support for Chrome's User Scripts API that allows more reliable script
  injection in MV3 if developer mode is enabled.
- Static getter `isUserScriptsApiSupported` to check if the current browser
  supports User Scripts API.

### Changed

- Updated [@adguard/logger] to `v2.0.0`.
- Updated [@adguard/scriptlets] to `v2.2.7`.
- Updated [@adguard/tsurlfilter] to `v3.4.0`.

### Fixed

- Invalid HTML filtering rule selectors are breaking site loading
  [AdguardBrowserExtension#2646], [AdguardBrowserExtension#2826].
- Scriptlet rules are not displayed in the filtering log [AdguardBrowserExtension#3164].
- Stealth mode's `Hide Referer from third parties` option may break some websites [AdguardBrowserExtension#2839].
- Filtering doesn't work in Edge's split screen [AdguardBrowserExtension#2832].
- `$replace` rules may break some websites [AdguardBrowserExtension#3122].
- Increase file size limit to 10MB for `$replace` rules in Firefox [AdguardBrowserExtension#3192].
- Allow to specify attributes without value in selector for HTML filtering rules [#147].

[3.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.2.0
[#35]: https://github.com/AdguardTeam/tsurlfilter/issues/35
[#147]: https://github.com/AdguardTeam/tsurlfilter/issues/147
[AdguardBrowserExtension#2646]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2646
[AdguardBrowserExtension#2826]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2826
[AdguardBrowserExtension#2832]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2832
[AdguardBrowserExtension#2839]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2839
[AdguardBrowserExtension#3122]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3122
[AdguardBrowserExtension#3164]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3164
[AdguardBrowserExtension#3192]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3192

## [3.1.0] - 2025-05-28

### Changed

- Updated [@adguard/agtree] to `v3.2.1`.
- Updated [@adguard/tsurlfilter] to `v3.3.4`.

### Fixed

- Types for `NodeNext` module resolution.

[3.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.1.0

## [3.1.0-alpha.3] - 2025-05-22

### Changed

- Updated [@adguard/agtree] to `v3.2.0`.
- Updated [@adguard/tsurlfilter] to `v3.3.3`.

### Fixed

- Improved rule set caching to avoid inconsistent behaviors.
- Improved rule set update in declarative filtering log to avoid unexpected behaviors during configuration changes.

[3.1.0-alpha.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.1.0-alpha.3

## [3.1.0-alpha.2] - 2025-05-19

### Changed

- Updated [@adguard/agtree] to `v3.1.4`.
- Updated [@adguard/tsurlfilter] to `v3.3.2`.

### Fixed

- Updated `zod` dependency to version `3.24.4` to resolve vulnerability warnings.

[3.1.0-alpha.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.1.0-alpha.2

## [3.1.0-alpha.1] - 2025-05-15

### Changed

- Updated [@adguard/tsurlfilter] to `v3.3.1`.

[3.1.0-alpha.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.1.0-alpha.1

## [3.1.0-alpha.0] - 2025-04-30

### Changed

- Updated [@adguard/agtree] to `v3.1.3`.
- Updated [@adguard/tsurlfilter] to `v3.3.0-alpha.0`.
- Instead of byte ranges, rulesets will be synchronized to IndexedDB internally.

### Removed

- `FiltersApi` export.

[3.1.0-alpha.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.1.0-alpha.0

## [3.0.2] - 2025-04-15

### Changed

- Updated [@adguard/tsurlfilter] to `v3.2.3`.

## [3.0.1] - 2025-03-06

### Changed

- Updated [@adguard/scriptlets] to `v2.1.6`.

[3.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.0.1

## [3.0.0] - 2025-02-28

### Added

- Possibility to get filter data from "sync storage" in MV3.

### Changed

- Updated [@adguard/tsurlfilter] to `v3.2.0`.
- Updated [@adguard/scriptlets] to `v2.1.5`.
- Updated [@adguard/agtree] to `v3.0.1`.
- Renamed the export `RULE_SET_NAME_PREFIX` to `RULESET_NAME_PREFIX`.
- `retrieveDynamicRuleNode` function was renamed to `retrieveRuleNode`
  and can now retrieve any rule node from the engine.
- Minimum supported Chromium-based MV2 browsers version now 106+ for support
  prerender requests.

### Fixed

- Cosmetic rules injecting into `about:blank` iframes in MV2.
- Scriptlets and scripts are executed too late on website reload
  or navigation in MV2 [AdguardBrowserExtension#2855].
- Do not inject cosmetic rules into the Assistant frame in MV3.

[3.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.0.0
[AdguardBrowserExtension#2855]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2855

## [3.0.0-alpha.1] - 2025-01-30

### Added

- `StealthActions` event to filtering log for MV3.
- Implemented `StealthAllowlistAction` event to filtering log.
- Graceful handling errors about enabling/disabling stealth rules.
- Support for separating rules into safe and unsafe in declarative converter.

### Changed

- Drop UMD support, now only ESM builds.
- Updated [@adguard/agtree] to `v3.0.0-alpha.3`.
- Updated [@adguard/scriptlets] to `v2.1.4`.
- Updated [@adguard/tsurlfilter] to `v3.1.0-alpha.8`.
- Updated [@adguard/extended-css] to `v2.1.1`.

### Fixed

- Once allowlisted tab considers all following websites in the tab as allowlisted [AdguardBrowserExtension#3020].
- A rule from a disabled filter list disables another rule [AdguardBrowserExtension#3002].
- Matching of `companyCategoryName` for subdomains.

[3.0.0-alpha.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v3.0.0-alpha.1
[AdguardBrowserExtension#3020]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3020
[AdguardBrowserExtension#3002]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3002

## [2.4.0-alpha.11] - 2025-01-29

### Removed

- Local Scriptlet rules allowing. This is a reversion of `2.4.0-alpha.10` changes
  so there is no more limitation on Scriptlet rules execution.

[2.4.0-alpha.11]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.11

## [2.4.0-alpha.10] - 2025-01-17

### Changed

- Remade Scriptlet rules execution in MV3 — only rules from the pre-built filters are allowed now.

[2.4.0-alpha.10]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.10

## [2.4.0-alpha.9] - 2025-01-13

### Removed

- Injection of remotely hosted script rules.

[2.4.0-alpha.9]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.9

## [2.4.0-alpha.8] - 2024-12-23

### Changed

- Remade JS rules injections in MV3:
    - use `chrome.scripting` API for injecting functions for script rules from the pre-built filters,
    - use script tag injection only for script rules manually added by users —
      rules from *User rules* and *Custom filters*.

[2.4.0-alpha.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.8

## [2.0.7] - 2024-11-20

### Fixed

- Memory leak caused by multiple script injections on the same pages
  after an event page in Firefox restarts in MV2 [AdguardBrowserExtension#2594].

[2.0.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.7

## [2.4.0-alpha.7] - 2024-11-20

### Fixed

- Memory leak caused by multiple script injections on the same pages
  after a service worker or event page restart [AdguardBrowserExtension#2594].

[2.4.0-alpha.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.6
[AdguardBrowserExtension#2594]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2594

## [2.0.6] - 2024-11-19

### Changed

- Updated [@adguard/tsurlfilter] to `v3.0.7`.

[2.0.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.6

## [2.0.5] - 2024-11-02

### Changed

- Updated [@adguard/agtree] to `v2.1.3`.
- Updated [@adguard/tsurlfilter] to `v3.0.6`.

[2.0.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.5

## [2.4.0-alpha.6] - 2024-10-18

### Fixed

- Incorrect caching strategy for filters and rulesets.

[2.4.0-alpha.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.6

## [2.4.0-alpha.5] - 2024-10-17

### Fixed

- Allowlist determination for a new tab.

[2.4.0-alpha.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.5

## [2.4.0-alpha.4] - 2024-10-16

### Changed

- Updated [@adguard/tsurlfilter] to `v3.1.0-alpha.7`.

### Fixed

- Correct export of `EXTENDED_CSS_VERSION` for MV3 version.

[2.4.0-alpha.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.4

## [2.0.4] - 2024-10-16

### Fixed

- Not unique `eventId` on `ApplyPermissionsRule` filtering log events.

[2.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.4

## [2.4.0-alpha.3] - 2024-10-09

### Changed

- Updated [@adguard/logger] to `v1.1.0`.

### Fixed

- MV3 extension cannot apply rules to `about:blank` iframes [AdguardBrowserExtension#2975].
- JS rules are blocked by Trusted Types on some websites [AdguardBrowserExtension#2980].
- Scriptlets logging does not work [AdguardBrowserExtension#2977].

[2.4.0-alpha.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.4.0-alpha.3
[AdguardBrowserExtension#2975]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2975
[AdguardBrowserExtension#2977]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2977
[AdguardBrowserExtension#2980]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2980

## [2.3.0-alpha.1] - 2024-10-02

### Changed

- Added new field to MV3 config: `quickFixesRules` which will be applied to
  the dynamic rules.
- Updated [@adguard/tsurlfilter] to `v3.1.0-alpha.5`.
- Updated [@adguard/scriptlets] to `v1.12.1`.

### Added

- `companyCategoryName` property in filtering log `ApplyBasicRuleEvent` for `$redirect` rules [#137].
- `isAssuredlyBlocked` property in filtering log `ApplyBasicRuleEvent` for definitely blocked requests im MV3.

[2.3.0-alpha.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.3.0-alpha.1
[#137]: https://github.com/AdguardTeam/tsurlfilter/issues/137

## [2.0.3] - 2024-09-26

### Changed

- Updated [@adguard/agtree] to `v2.1.2`.
- Updated [@adguard/tsurlfilter] to `v3.0.5`.
- Updated [@adguard/scriptlets] to `v1.12.1`.

[2.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.3

## [2.2.0-alpha.1] - 2024-08-30

### Changed

- Filtering log `ApplyBasicRuleEvent` now contains `companyCategoryName` property
  which represents a matched company from `AdguardTeam/companiesdb`'s `trackers.json` database in MV3.
  It allows to determinate the tracker category for the blocked request.
- Inject scriptlets separately to avoid CSP issues in MV3.
- Updated [@adguard/scriptlets] to `v1.11.27`.

### Fixed

- Incorrect applying allowlist [#139].

[2.2.0-alpha.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.2.0-alpha.1
[#139]: https://github.com/AdguardTeam/tsurlfilter/issues/139

## [2.0.2] - 2024-08-29

### Changed

- Updated [@adguard/tsurlfilter] to `v3.0.2`.
- Updated [@adguard/scriptlets] to `v1.11.27`.

[2.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.2

## [2.0.1] - 2024-08-27

### Fixed

- Redirect rule causes a CSP error instead of redirecting [AdguardBrowserExtension#2913].

[2.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.1
[AdguardBrowserExtension#2913]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2913

## [2.0.0] - 2024-08-15

### Added

- Stealth Mode support for MV3. New required `gpcScriptUrl` and `hideDocumentReferrerScriptUrl` configuration
  properties are provided to specify the path to stealth content scripts.
- Content Script for setting GPC signal bundled to separate module `@adguard/tswebextension/mv3/gpc`.
- Content Script for hiding Document Referrer bundled
  to separate module `@adguard/tswebextension/mv3/hideDocumentReferrer`.
- Possibility to retrieve AST for dynamically generated rules via the `retrieveDynamicRuleNode` method.
- Support for `$cookie` modifier in MV3 via `browser.cookies` API and content-script.
- Support for disabling specific `$stealth` options: `searchqueries`, `donottrack`, `referrer`, `xclientdata`,
  `1p-cookie` and `3p-cookie` [#100].
- Export `EventChannel` utility class in MV3 build.

### Changed

- Filtering log to not reload on History API navigation [AdguardBrowserExtension#2598].
- Extension to stop injecting content-script into xml documents
  to prevent pretty printer breakage in Firefox [AdguardBrowserExtension#2194].
- Configuration interface now expects an AGTree byte buffer instead of a raw filter list.
- CSS hits counter uses rule index instead of rule text.
- Filtering log events are simplified and now contain only the necessary information, not the entire rule.
- Allowlist rule generation logic is moved to [@adguard/tsurlfilter] package.
- Updated [@adguard/tsurlfilter] to `v3.0.0`.
- Updated [@adguard/scriptlets] to `v1.11.6`.

### Fixed

- Handling of internal urls (e.g `view-source:...`) [AdguardBrowserExtension#2549].
- Blocked ads count leaking between websites [AdguardBrowserExtension#2080].
- Breakage of cookie string in Firefox and unnecessary cookie serialization [AdguardBrowserExtension#2552].
- Use data URL-based redirect resources where possible [AdguardBrowserExtension#2278].
- `$permissions` modifier service now correctly handles subdocuments and exceptions.
- Applying `$cookie` rules on the content-script side.
- `$csp`, `$removeparam` and `$removeheader` allowlist rules not being published as filtering log events.
- Detection of popup tabs [AdguardBrowserExtension#2890].

[2.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.0
[#100]: https://github.com/AdguardTeam/tsurlfilter/issues/100
[AdguardBrowserExtension#2890]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2890
[AdguardBrowserExtension#2080]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2080
[AdguardBrowserExtension#2194]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2194
[AdguardBrowserExtension#2278]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2278
[AdguardBrowserExtension#2549]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2549
[AdguardBrowserExtension#2552]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2552
[AdguardBrowserExtension#2598]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2598

## [1.0.32] - 2024-08-01

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.23`.
- Updated [@adguard/scriptlets] to `v1.11.16`.

[1.0.32]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.32

## [2.1.0-alpha.3] - 2024-08-01

### Added

- Applied cosmetic rules now logging in the `mv3` build.

[2.1.0-alpha.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.1.0-alpha.3

## [2.0.0-beta.0] - 2024-07-30

### Fixed

- [@adguard/agtree] dependency now used consistently in the project.

[2.0.0-beta.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.0-beta.0

## [2.0.0-alpha.2] - 2024-07-17

### Changed

- Updated [@adguard/tsurlfilter] to `v3.0.0-alpha.1`.
- Updated [@adguard/scriptlets] to `v1.11.6`.

[2.0.0-alpha.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.0-alpha.2

## [2.0.0-alpha.1] - 2024-07-08

### Added

- Export `EventChannel` utility class in MV3 build.

[2.0.0-alpha.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v2.0.0-alpha.1

## [1.0.30] - 2024-07-17

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.22`.

[1.0.30]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.30

## [1.0.29] - 2024-07-12

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.21`.
- Updated [@adguard/scriptlets] to `v1.11.6`.

[1.0.29]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.29

## [1.0.28] - 2024-07-08

### Fixed

- CssHitsCounter logs elements blocked by elemhide rules.

[1.0.28]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.28

## [1.0.27] - 2024-07-08

### Changed

- CssHitsCounter can log elements without converting to string [CoreLibs#180].

[1.0.27]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.27
[CoreLibs#180]: https://github.com/AdguardTeam/CoreLibs/issues/180

## [1.0.26] - 2024-07-01

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.20`.
- Updated [@adguard/scriptlets] to `v1.11.1`.

[1.0.26]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.26

## [1.0.25] - 2024-05-23

## Fixed

- Extension injects scripts every time the extension's background event page wakes up [AdguardBrowserExtension#2792].

[1.0.25]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.25
[AdguardBrowserExtension#2792]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2792

## [1.0.24] - 2024-04-15

### Fixed

- Script rules are not applied in Firefox due to CSP [AdguardBrowserExtension#1733].

[1.0.24]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.24
[AdguardBrowserExtension#1733]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/1733

## [1.0.23] - 2024-04-15

### Changed

- Error logging level on setting cookie with mismatched domain and request URL [AdguardBrowserExtension#2683].

[1.0.23]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.23
[AdguardBrowserExtension#2683]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2683

## [1.0.21] - 2024-03-29

### Fixed

- Do not block "Should collapse" mechanism with `$popup` rules.

[1.0.21]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.21

## [1.0.20] - 2024-03-28

### Changed

- Analysis of `$popup` rules (in addition to the basic one) to determine
  the result of blocking a request [AdguardBrowserExtension#2620], [AdguardBrowserExtension#2728].
- Updated [@adguard/tsurlfilter] to `v2.2.17`.
- Updated [@adguard/scriptlets] to `v1.10.25`.

[1.0.20]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.20

## [1.0.18] - 2024-03-25

### Fixed

- Improved assistant iframe checking for cosmetic rules injection [AdguardBrowserExtension#1848].

[1.0.18]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.18

## [1.0.17] - 2024-03-25

### Fixed

- Assistant iframe styles are affected by cosmetic rules specific for websites [AdguardBrowserExtension#1848].

[1.0.17]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.17
[AdguardBrowserExtension#1848]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/1848

## [1.0.16] - 2024-03-01

### Changed

- `$popup` should not disable simple blocking rule [AdguardBrowserExtension#2728].

[1.0.16]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.16
[AdguardBrowserExtension#2728]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2728

## [1.0.15] - 2024-02-22

### Fixed

- `$popup` modifier block other types of resources [AdguardBrowserExtension#2723].

[1.0.15]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.15
[AdguardBrowserExtension#2723]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2723

## [1.0.14] - 2024-02-13

### Changed

- Filtering engine now uses the new `BufferRuleList` provided by [@adguard/tsurlfilter]
  to improve performance and memory usage.

[1.0.14]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.14

## [1.0.13] - 2024-02-13

### Added

- New cleanup mechanism for `RequestContextStorage` to prevent memory leaks
  during internal redirects.

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.13`.
- Updated [@adguard/scriptlets] to `v1.10.1`.

### Fixed

- Prevent memory leaks due to V8 optimizations of substring operations.

[1.0.13]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.13

## [1.0.12] - 2024-02-07

### Fixed

- Applying of `$all` modifier rules [AdguardBrowserExtension#2620].

[1.0.12]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.12
[AdguardBrowserExtension#2620]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2620

## [1.0.11] - 2024-02-06

### Fixed

- Incorrect handling hook `webNavigation.onCommitted` for Opera with force
  recalculating matching result.
- Correct export of `EXTENDED_CSS_VERSION` for mv2 version.

[1.0.11]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.11

## [1.0.10] - 2024-01-27

### Fixed

- Export correct types for TS.
- Exclude usage of ExtendedCSS in common to prevent errors in background in the
  MV.

[1.0.10]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.10

## [1.0.9] - 2024-01-25

### Changed

- Correct usage of `setConfiguration`.

[1.0.9]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.9

## [1.0.8] - 2023-12-27

### Changed

- `webNavigation.onCommitted` event handler to take into account Opera event
firing bug.
- Updated [@adguard/tsurlfilter] to `v2.2.9`.
- Updated [@adguard/scriptlets] to `v1.9.105`.

[1.0.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.8

## [1.0.6] - 2023-12-19

### Changed

- Stealth options that are applied to the document can now be disabled by a
  `$stealth` rule [AdguardBrowserExtension#2648].

[1.0.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.6
[AdguardBrowserExtension#2648]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2648

## [1.0.5] - 2023-12-08

### Fixed

- `Do Not Track` and `Hide Referrer from third parties` ignoring global Stealth
mode toggle.

[1.0.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.5

## [1.0.4] - 2023-12-08

### Fixed

- Session storage error in old browsers [AdguardBrowserExtension#2636].

[1.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.4
[AdguardBrowserExtension#2636]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2636

## [1.0.3] - 2023-12-08

### Fixed

- Incorrect path for `typings` in `package.json`.

[1.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.3

## [1.0.2] - 2023-12-07

### Added

- Library version number to the exports [AdguardBrowserExtension#2237].

### Changed

- Updated [@adguard/extended-css] to `v2.0.56`.
- Updated [@adguard/tsurlfilter] to `v2.2.8`.

### Fixed

- Remove referrer from the document.referrer [AdguardBrowserExtension#1844].

[1.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.2
[AdguardBrowserExtension#2237]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2237
[AdguardBrowserExtension#1844]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/1844

## [1.0.1] - 2023-12-06

### Fixed

- HTML ($$) rules break encoding on some websites [AdguardBrowserExtension#2249].

[1.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.1
[AdguardBrowserExtension#2249]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2249

## [1.0.0] - 2023-12-01

### Added

- New `TsWebExtension.initStorage` method to initialize persistent values for the background script.
- New `createTsWebExtension` function to create `TsWebExtension` instance.

### Changed

- [BREAKING CHANGE] In preparation for using event-driven background scripts,
  we started using a session store to persist application context on restart.
  Since the extension session store CRUD operations are asynchronous, we added
  protection against reading the context before initialization to avoid
  unexpected behavior. Some code that depends on this restored data may be
  called before the `start` method to prepare the `configuration`, so we split
  the initialization process into two parts: the new `initStorage` method, which
  is called as soon as possible and allows access to the actual context before
  directly starting the filtering, and the `start` method, which initializes
  the filtering process.
- [BREAKING CHANGE] `TsWebExtension` constructor now accepts submodules as
  arguments. To get the `TsWebExtension` instance with `webAccessibleResources`
  param, use the new `createTsWebExtension` method.

[1.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v1.0.0

## [0.4.9] - 2023-11-30

### Added

- API `settings.debugScriptlets` property and `setDebugScriptlets()` method for
its setting [AdguardBrowserExtension#2584].

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.7`.
- Updated [@adguard/scriptlets] to `v1.9.101`.

[0.4.9]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.9
[AdguardBrowserExtension#2584]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2584

## [0.4.8] - 2023-11-29

### Changed

- `MessageHandlerMV2` type is exported now.

[0.4.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.8

## [0.4.7] - 2023-11-21

### Fixed

- Fix cosmetic apply logging.

[0.4.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.7

## [0.4.6] - 2023-11-16

### Added

- Support for `POST` requests to `$removeparam` modifier [#99].

### Fixed

- Fix 'storage not initialized' error on extension install.

[0.4.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.6
[#99]: https://github.com/AdguardTeam/tsurlfilter/issues/99

## [0.4.5] - 2023-11-15

### Added

- Allowlist wildcard support [AdguardBrowserExtension#2020].

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.6`.
- Updated [@adguard/scriptlets] to `v1.9.96`.

[0.4.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.5
[AdguardBrowserExtension#2020]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2020

## [0.4.4] - 2023-11-13

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.5`.
- Updated [@adguard/scriptlets] to `v1.9.91`.

[0.4.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.4

## [0.4.3] - 2023-11-09

### Fixed

- Ads displayed on the first visit on 'pikabu.ru' [AdguardBrowserExtension#2571].
- Memory leaks associated with storing refs to old filter lists in context of frames.

### Added

- Added new `ExtensionStorage`, `PersistentValueContainer`, `createExtensionStorageDecorator` interfaces
  and for restoring data in event-driven background scripts [AdguardBrowserExtension#2286].

[0.4.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.3
[AdguardBrowserExtension#2571]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2571
[AdguardBrowserExtension#2286]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2286

## [0.4.2] - 2023-10-17

### Fixed

- Removed grouping rules with `\r\n` for extended css rules which cause its
  error in MV3.

[0.4.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.2

## [0.4.1] - 2023-10-13

### Changed

- Updated [@adguard/tsurlfilter] to `v2.2.1`.
- Updated [@adguard/scriptlets] to `v1.9.83`.

[0.4.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.1

## [0.4.0] - 2023-10-12

### Added

- Support for $badfilter rules to Declarative Converter.

[0.4.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.4.0

## [0.3.22] - 2023-10-02

### Fixed

- AdGuard v4.2.168 is not working in the Firefox after update [AdguardBrowserExtension#2501].

[0.3.22]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.22
[AdguardBrowserExtension#2501]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2501

## [0.3.21] - 2023-09-25

### Fixed

- Incorrect logging and applying of `$removeheader` allowlist rules.
- Proceed anyway is not working for more than two level domains [AdguardBrowserExtension#2497].

[0.3.21]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.21
[AdguardBrowserExtension#2497]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2497

## [0.3.20] - 2023-09-19

### Added

- CSP `trusted-types` directive modifying for response headers [AdguardBrowserExtension#2068].

[0.3.20]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.20
[AdguardBrowserExtension#2068]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2068

## [0.3.19] - 2023-09-18

### Fixed

- `$csp`, `$removeparam` and `$removeheader` allowlist rules not being published as filtering log events.
- Fixed cosmetic rules injection into a cached subdocument [AdguardBrowserExtension#2420],
  [AdguardBrowserExtension#2190], [AdguardBrowserExtension#2328].

[0.3.19]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.19
[AdguardBrowserExtension#2190]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2190
[AdguardBrowserExtension#2328]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2328
[AdguardBrowserExtension#2420]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2420

## [0.3.18] - 2023-09-13

### Fixed

- Do not block a tab loading by `$popup` modifier rule on direct url navigation
  [AdguardBrowserExtension#2449].

[0.3.18]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.18
[AdguardBrowserExtension#2449]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2449

## [0.3.17] - 2023-09-13

### Added

- New `requestUrl`, `frameUrl` and `requestType` fields in `ApplyBasicRuleEvent`.

### Fixed

- Tab title is now correctly updated on url change when the document does not
  provide it itself [AdguardBrowserExtension#2428].
- Filter id for StealthApi to display Stealth Mode cookie events in the
  Filtering Log properly [AdguardBrowserExtension#2487].

[0.3.17]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.17
[AdguardBrowserExtension#2428]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2428
[AdguardBrowserExtension#2487]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2487

## [0.3.16] - 2023-09-05

### Fixed

- Do not apply cosmetic rules to extension pages while fallback processing
  [AdguardBrowserExtension#2459].

[0.3.16]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.16

## [0.3.15] - 2023-09-05

### Fixed

- Redirects are not included into tab's blocked requests count [AdguardBrowserExtension#2443].

[0.3.15]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.15
[AdguardBrowserExtension#2443]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2443

## [0.3.14] - 2023-09-05

### Fixed

- Domains from the allowlist are not properly escaped before being passed into
  the regular expression rules [AdguardBrowserExtension#2461].
- Cosmetic rule false positive applying when tab context changed while injection
  retry [AdguardBrowserExtension#2459].

[AdguardBrowserExtension#2459]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2459
[AdguardBrowserExtension#2461]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2461

[0.3.14]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.14

## [0.3.13] - 2023-08-25

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.11`.
- Updated [@adguard/scriptlets] to `v1.9.72`.

[0.3.13]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.13

## [0.3.12] - 2023-08-23

### Fixed

- Incorrect order of `onBeforeRequest` handlers.
- Blocked csp reports do not increment the blocked requests counter.

[0.3.12]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.12

## [0.3.11] - 2023-08-21

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.10`.
- Updated [@adguard/scriptlets] to `v1.9.70`.

### Fixed

- Applying `$cookie` rules on the content-script side.

[0.3.11]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.11

## [0.3.10] - 2023-08-18

### Added

- Blocking third-party requests with `csp_report` content-type.
- Handling discarded tabs replacement on wake up.

### Fixed

- Do not expose JS rules in global page scope.

[0.3.10]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.10

## [0.3.9] - 2023-08-10

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.7`.

[0.3.9]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.9

## [0.3.8] - 2023-08-04

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.6`.
- Updated [@adguard/scriptlets] to `v1.9.62`.

[0.3.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.8

## [0.3.7] - 2023-07-21

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.5`.
- Updated [@adguard/scriptlets] to `v1.9.57`.

### Fixed

- Duplicate `eventId` of filtering events.

[0.3.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.7

## [0.3.6] - 2023-07-11

### Fixed

- Rules with the `$popup` modifier were ignored and showed an incorrect dummy.
  page instead of closing the tab.
- In some cases, rules with the `$document` modifier did not show the dummy page.

[0.3.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.6

## [0.3.5] - 2023-07-11

### Fixed

- Cosmetic rule logging.

[0.3.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.5

## [0.3.4] - 2023-07-11

### Added

- Support of $elemhide, $specifichide and $generichide modifiers.

### Fixed

- Cosmetic rule matching for frames loaded from the service worker cache.

[0.3.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.4

## [0.3.3] - 2023-06-19

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.2`.

[0.3.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.3

## [0.3.2] - 2023-06-14

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.1`.

[0.3.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.2

## [0.3.1] - 2023-06-15

### Added

- new `DocumentApi` class, with frame-matching taking into account the state of the `Allowlist`.

### Changed

- `AllowlistApi` renamed to `Allowlist`. `matchFrame` method moved to `DocumentApi` class.

### Fixed

- Extra headers handling in chromium browsers.
- Filtering log update on cached pages reload.

[0.3.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.1

## [0.3.0] - 2023-06-14

### Changed

- Updated [@adguard/tsurlfilter] to `v2.1.0`.

[0.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.3.0

## [0.2.8] - 2023-06-13

### Changed

- `logLevel` configuration property type to `string`.
- `RequestContextStorage` to extend from `Map`.

### Deleted

- `record`, `find` methods and `onUpdate`, `onCreate` events from
  `RequestContextStorage`.

[0.2.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.2.8

## [0.2.6] - 2023-06-06

### Changed

- Updated [@adguard/scriptlets] to `v1.9.37`.

[0.2.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.2.6

## [0.2.5] - 2023-06-06

### Fixed

- Tab context matching for pages with cached document page.

[0.2.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.2.5

## [0.2.4] - 2023-06-05

### Fixed

- `hideRequestInitiatorElement` function return more accurate css selector `src`
  attribute value for first party requests.
- `ElementCollapser` inject styles via isolated style tag.

[0.2.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.2.4

## [0.2.3] - 2023-05-31

### Fixed

- Script rules injection.

[0.2.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.2.3

## [0.2.2] - 2023-05-29

### Added

- New `logLevel` optional property for MV2 configuration to control logging
  levels.

### Changed

- `verbose` MV2 configuration property is now optional.

[0.2.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.2.2

## [0.2.0] - 2023-05-23

### Added

- New MV2 API methods for configuration updating without engine restart:
  `setFilteringEnabled`,`setCollectHitStats`, `setStealthModeEnabled`,
  `setSelfDestructFirstPartyCookies`, `setSelfDestructThirdPartyCookies`,
  `setSelfDestructThirdPartyCookies`, `setSelfDestructFirstPartyCookiesTime`,
  `setSelfDestructThirdPartyCookiesTime`, `setHideReferrer`,
  `setHideSearchQueries`, `setBlockChromeClientData`, `setSendDoNotTrack`,
  `setBlockWebRTC`.

### Changed

- Updated `getMessageHandler` API method return type.
- `start`, `update` and `setFilteringEnabled` API methods now flush browser
  in-memory cache. This change improve filtering on pages with service workers
  and inactive tabs.

### Fixed

- Stealth module correctly sets browser privacy network settings based on
`blockWebRTC`, `stealthModeEnabled` and `filteringEnabled` options.
- unique `eventId` for `FilteringEventType.JsInject` events.

[0.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.2.0

## [0.1.4] - 2023-04-18

### Fixed

- The cookies lifetime in Stealth Mode does not apply after the engine is
  started, only after restarting.
- Incorrect work of $cookie rules: incorrect parsing of `domain` and `path`
  fields leads to errors when using browser.cookies and creating multiple
  "child" cookies for each sub-request with a more specific path, e.g. request
  to '/assets/script.js' from '/' will create a new cookie for '/assets/'.
- Wrong expirationDate for cookies.

### Added

- Applying $cookie rules to the requests before sending them to a server in the
  onBeforeSendHeaders hook.

[0.1.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.1.4

## [0.1.3] - 2023-04-17

### Changed

- Updated [@adguard/extended-css] to `v2.0.52`.
- Updated [@adguard/scriptlets] to `v1.9.7`.

[0.1.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.1.3

## [0.1.2] - 2023-04-11

### Added

- Separated export of CssHitsCounter to better tree shaking on external
  applications.

[0.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.1.2

## [0.1.1] - 2023-04-04

### Changed

- Improved injection algorithm for cosmetic rules (js and css).
  logic using the Finite State Machine to avoid double injections with
  the previous boolean flag scheme.
- Set injectScript and injectCss error to debug level.

[0.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.1.1

## [0.1.0] - 2023-03-31

### Changed

- Updated [@adguard/tsurlfilter] to `v2.0`.

[0.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.1.0

## [0.0.68] - 2023-03-24

### Added

- Described event flow scheme for webRequestModule.

### Fixed

- Changed enums according to our guideline.

[0.0.68]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.68

## [0.0.67] - 2023-03-23

### Fixed

- Order of injecting scripts with setDomSignal.

[0.0.67]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.67

## [0.0.66] - 2023-03-14

### Fixed

- Executing of html and replace rules for Firefox.

[0.0.66]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.66

## [0.0.65] - 2023-03-10

### Fixed

- Executing of scriptlets rules for Firefox.

### Added

- Stricter checking for non local JS rules for Firefox AMO.

[0.0.65]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.65

## [0.0.64] - 2023-03-10

### Changed

- Updated [@adguard/scriptlets] to `v1.9.1`.

### Fixed

- Cosmetic rules applying if CssHitsCounter is disabled.
- Mark requests from navigation from address bar as first-party requests.

[0.0.64]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.64

## [0.0.63] - 2023-02-17

### Changed

- Updated [@adguard/extended-css] to `v2.0.51`.

[0.0.63]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.63

## [0.0.62] - 2023-02-10

### Added

- Added cosmetic rules injection in tabs opened before API initialization.

### Fixed

- Fix js rule injections via WebRequest API.
- Fix extended css rule injections via content-script on API initialization.
  Content-script wait for engine start before processing.
- Fix css hit counter enabling.
  Now, it is initialized only if `collectHitStats` configuration prop is true.

[0.0.62]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.62

## [0.0.61] - 2023-02-07

### Added

- Support for browser.windows.onWindowFocusChanged to make browser.tabs.onActivated
  event calls work better when focus changes between windows.

[0.0.61]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.61

## [0.0.60] - 2023-02-03

### Changed

- Updated [@adguard/extended-css] to `v2.0.49`.

[0.0.60]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.60

## [0.0.59] - 2023-02-03

### Changed

- Updated [@adguard/extended-css] to `v2.0.45`.

[0.0.59]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.59

## [0.0.58] - 2023-02-02

### Fixed

- When opens phishing or malware site, extension will open new tab in the
  standard window with information about blocked domain and possible actions.

[0.0.58]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.58

## [0.0.57] - 2023-01-20

### Changed

- The order of imports to avoid side effects on tree shaking.
- Made load of AdGuard Assistant lazy to decrease size of content-script bundle.

### Fixed

- Allowlist api rule generation and matching.

[0.0.57]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.57

## [0.0.56] - 2023-01-12

### Fixed

- Simultaneous increase of package numbers for packages tsurlfilter and
  tswebextension in the branch epic.
- Working with DNT-headers and GPC from stealth mode.
- JS and CSS injection error handling.
- Request events initialization.
- Memory leaks in the tests.

### Removed

- Previous url from tab's metadata.

### Changes

- Merged changed from master branch.

[0.0.56]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.56

## [0.0.47] - 2022-12-27

### Fixed

- Allowlist rule priority.

### Added

- Simple support of `$jsonprune`.

### Removed

- Unused injectExtCss method in the CosmeticAPI.

[0.0.47]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.47

## [0.0.45] - 2022-12-26

### Fixed

- Recovered work of the blocking scriptlets `click2load.html`.

### Changed

- Updated [@adguard/scriptlets] to `v1.7.20`.

[0.0.45]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.45

## [0.0.44] - 2022-12-23

### Added

- Merged changed from master branch.

### Removed

- Support of $webrtc rules.

### Fixed

- JS and CSS injection error handling
- Request events initialization

[0.0.44]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tswebextension-v0.0.44

[@adguard/agtree]: ../agtree/CHANGELOG.md
[@adguard/dnr-converter]: ../dnr-converter/CHANGELOG.md
[@adguard/logger]: ../logger/CHANGELOG.md
[@adguard/tsurlfilter]: ../tsurlfilter/CHANGELOG.md

[@adguard/assistant]: https://github.com/AdguardTeam/AdguardAssistant/blob/master/CHANGELOG.md
[@adguard/extended-css]: https://github.com/AdguardTeam/ExtendedCss/blob/master/CHANGELOG.md
[@adguard/scriptlets]: https://github.com/AdguardTeam/Scriptlets/blob/master/CHANGELOG.md
