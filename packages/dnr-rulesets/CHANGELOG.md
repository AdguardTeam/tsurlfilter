# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased wip v5.7

### Added

- Rules with the `$reason` modifier are converted; the modifier is ignored in
  the generated DNR rules [tsurlfilter#163].

### Changed

- **BREAKING:** Built-in MV3 rulesets no longer include the source map and the
  rules hash map, which makes them about 20% smaller. Reading such rulesets
  requires `@adguard/tswebextension` 8.0.2 or later, which rebuilds the tables
  from the filter text when the filtering log, a user `$badfilter` rule or a
  limit report needs them.

### Deprecated

### Removed

### Fixed

- `$badfilter` rules with `$domain` now cancel a target rule only for the
  domains that the badfilter covers, so the built MV3 rulesets keep rules that
  were previously removed for every domain. A target rule without `$domain` is
  still cancelled completely.

- A `$domain` value with a wildcard that does not end it, e.g.
  `$domain=~*.example.com`, is now a conversion error instead of a dropped
  domain condition, and a `$denyallow` value with a wildcard, e.g.
  `$denyallow=example.*`, is now a conversion error instead of a wildcard
  expansion (via `@adguard/dnr-converter`).

- A `$to` value that DNR cannot represent no longer changes which requests
  the rule matches: `$to=/foo/`, `$to=foo*`, `$to=~/foo/`,
  `$to=example.com|/foo/` and `$to=/foo/|~evil.com` are now conversion
  errors. A permitted bare `*` still means "no restriction". A negated bare
  `*` is still dropped, so such a rule can apply where MV2 does not (via
  `@adguard/dnr-converter`).

- Rules with an unclosed regexp literal that is followed by another list
  item in a `$domain`, `$denyallow` or `$to` value are now rejected during
  conversion instead of producing an invalid DNR domain (via
  `@adguard/dnr-converter`).

- A `$domain`, `$to` or `$denyallow` value with an invalid regexp, e.g.
  `$domain=~/a\/` or `$domain=~/a[/`, is now a conversion error instead of
  producing a rule with a wrong domain condition, e.g. one that applies on
  every site (via `@adguard/dnr-converter`).

- A rule pattern with an escaped closing slash, e.g. `/a\/$script`, is now a
  basic pattern instead of an unsupported regexp (via
  `@adguard/dnr-converter`).

- Fixed `$urltransform` rules with an escaped comma in the built rulesets: `\,`
  is now a literal comma in `regexFilter` and `regexSubstitution`
  [AdguardBrowserExtension#3019] (via `@adguard/dnr-converter`).

### Security

[AdguardBrowserExtension#3019]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3019
[tsurlfilter#163]: https://github.com/AdguardTeam/tsurlfilter/issues/163

## [7.0.0] - 2026-12-10

### Changed

- **BREAKING:** `engines.node` now requires Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`.
  Older Node.js versions are no longer supported.

[7.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v7.0.0

## [6.1.1] - 2026-11-17

[6.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v6.1.1

## [6.1.0] - 2026-11-13

### Added

- AdGuard Italian filter (ID 26) and AdGuard Polish filter (ID 27) to the MV3
  rulesets (`chromium-mv3`, `edge-mv3`, `opera-mv3`). Updated
  `tasks/validator-data.json` accordingly.

### Changed

- Inherited the updated `@adguard/dnr-converter` behavior: `$badfilter` compares
  the whole modifier list as written, different `$csp` policies are no longer
  merged into one header, and `$csp` rules with an empty or `report-` directive
  or combined with `$cookie` are parse errors. Note that this package builds rule sets
  through `convert()`, which still rejects allowlist `$csp` rules: `$csp`
  exceptions are resolved by `tswebextension` at runtime, not here. Rebuilt CSP
  rules replace only the CSP rules stored in the metadata, so rule sets must be
  built with `exclude-unsafe-rules`; otherwise the static copy of a CSP rule
  stays in the rule set and a `$csp` exception has no effect.

### Removed

- Removed Polish Anti Adblock Filters (ID 238) from the MV3 rulesets
  (`chromium-mv3`, `edge-mv3`, `opera-mv3`), because the filter is no longer
  present in the filters metadata on `filters.adtidy.org`.

### Fixed

- Fixed rules with `$domain` not matching document navigations started by the
  browser (new tab page, address bar, bookmark, reload). The MV3 rulesets now
  contain an additional `main_frame` rule with `requestDomains` for such rules,
  so `$csp`, `$removeheader`, `$removeparam` and allowlist rules with `$domain`
  work on the first page load. Affected rules now consume two declarative
  rules, and two regex-rule slots when a `$removeparam` rule generates a
  regexp, so they count against the rule and regex budgets.
- Fixed `dnr-rulesets load` failing to copy packaged assets and returning a
  successful exit status after copy errors.

### Security

[6.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v6.1.0

## [6.0.0] - 2026-09-29

### Changed

- Updated [@adguard/dnr-converter] to `v2.0.0`.
- **BREAKING:** Ruleset metadata is split into `metadata.chunk` fragments of
  at most 64 KiB; reading the rulesets requires `@adguard/dnr-converter` 2.x.

[6.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v6.0.0

## [5.1.0-beta.1] - 2026-09-22

### Added

- Support for Edge MV3 filters (`BrowserFilters.EdgeMv3`), including
  rulesets generation, metadata, localized metadata, local script rules,
  assets loading, and CLI browser selection (following the Opera MV3
  implementation).

### Changed

- Updated [@adguard/dnr-converter] to `v1.1.2`.
- Updated [@adguard/tsurlfilter] to `v6.0.3`.

[5.1.0-beta.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v5.1.0-beta.1

## [5.0.1] - 2026-07-29

### Changed

- Renamed internal `RuleSet`/`ruleSet` identifiers to `Ruleset`/`ruleset` for naming
  consistency with `@adguard/dnr-converter` and `@adguard/tswebextension`.
- Updated `validator-data.json` to reflect the rename of `rulesCount` to
  `safeRulesCount` in metadata keys produced by `@adguard/dnr-converter`.
- Replaced `@adguard/tsurlfilter` DNR APIs with `@adguard/dnr-converter`.
  All DNR-related imports now use the standalone `@adguard/dnr-converter`
  package. The `@adguard/tsurlfilter` dependency has been removed.
- The serialized ruleset metadata produced by `@adguard/dnr-converter` now always
  includes the `unsafeRules` key. Test fixtures for the initial (pre-exclusion) ruleset
  state were aligned accordingly; no source change was required.

### Added

- AdGuard Mail Tracking Protection filter list (ID 25) to `chromium-mv3` and
  `opera-mv3` rulesets.
- Stevo's AI Blocklist filter list (ID 260) to `chromium-mv3` and
  `opera-mv3` rulesets. Updated `tasks/validator-data.json` accordingly.

## [4.2.1] - 2026-04-24

### Changed

- Updated [@adguard/scriptlets] to `v2.4.2`.
- Updated [@adguard/tsurlfilter] to `v5.0.1`.

<!-- 4.2.0-beta.2 is the same as 4.2.0-beta.1, just a new build with latest filters -->

## [4.2.0-beta.1] - 2026-04-17

### Added

- `ROList` filter list [AdguardBrowserExtension#3473].

[AdguardBrowserExtension#3473]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3473

## [4.2.0-beta] - 2026-04-16

### Changed

- Updated [@adguard/tsurlfilter] to `v5.0.0-beta.1`.
- Updated [@adguard/scriptlets] to `v2.4.0-beta`.

### Added

- Support for `DNR_FILTER_KNOWN_ONLY` environment variable in the auto-build
  process. When set to `'true'`, only filters whose IDs are listed in
  `validator-data.json` are downloaded and included in the build, preventing
  newly added filters from leaking into older stable branches (to maintain build
  reproducibility).

### Fixed

- Smoke test failure in Docker CI by adding `--ignore-scripts` to
  `pnpm install` in `test/smoke/exports/test.sh`.

## [4.1.0] - 2026-02-25

### Changed

- Build output structure for declarative rules, see [README](./README.md#output-structure) for details.

### Added

- Opera MV3 filters support.
- New option `-b, --browser` for `load` command to specify for which browser to load filters.
- New option `-b, --browser` for `watch` command to specify for which browser to download latest filters.

## [4.0.20260217160105] - 2026-02-17

### Added

- `onlyDeclarativeRulesets` option to `AssetsLoader.load()` and
  `--only-declarative-rulesets` CLI flag for the `load` command. When enabled,
  only the `declarative/` rulesets directory is copied, skipping all other files
  (`filters_i18n.json`, `local_script_rules.js`, etc.). This preserves Chrome
  Web Store skip review eligibility.

## [4.0.0] - 2026-01-21

### Changed

- **BREAKING:** Updated [@adguard/tsurlfilter] to v4.0.0 with `FilterList` API.
    - Ruleset metadata now uses `conversionData` instead of `conversionMap`.
    - `conversionData` structure: `{ originals: string[], conversions: Record<number, number> }`.

## [3.3.1] - 2025-12-01

### Added

- Ability to extend local script rules and build them from custom path.

## [3.3.0] - 2025-11-12

### Added

- Local script rules support.

## [3.2.0] - 2025-07-09

### Changed

- Version of DNR rulesets is now packed into metadata ruleset.

## [3.1.3] - 2025-07-03

### Updated

- Updated [@adguard/tsurlfilter] to `v3.4.2`.

## [3.1.2] - 2025-07-02

### Removed

- `filters.json` after build.

## [3.1.1] - 2025-07-02

### Added

- New `exclude-unsafe-rules` CLI command to exclude unsafe rules from rulesets
  and save them to the metadata of rulesets for use "skip review" feature in CWS.
- New `watch` command to watch for changes in the filters
  and automatically rebuild DNR.
- New option `--latest-filters` for `load` command to load fresh text filters
  instead of DNR rulesets and save them to the specified directory.

### Updated

- Updated [@adguard/tsurlfilter] to `v3.4.1`.

## [3.1.0] - 2025-06-06

### Added

- `utils` entry point with `getVersion` and `getVersionTimestampMs` functions.

### Changed

- Updated [@adguard/logger] to `v2.0.0`.
- Updated [@adguard/tsurlfilter] to `v3.4.0`.

## [3.0.0-alpha.12] - 2025-05-28

### Changed

- Updated `@adguard/tsurlfilter` to `v3.3.4`.

### Fixed

- Types for `NodeNext` module resolution.

## [3.0.0-alpha.7] - 2025-05-19

### Changed

- Updated `@adguard/tsurlfilter` to `v3.3.2`.

### Fixed

- Updated `zod` dependency to version `3.24.4` to resolve vulnerability warnings.

## [3.0.0-alpha.3] - 2025-05-15

### Changed

- Updated `@adguard/tsurlfilter` to `3.3.1`.

## [3.0.0-alpha.0] - 2025-04-30

### Changed

- Updated `@adguard/tsurlfilter` to `3.3.0-alpha.0`.

### Removed

- Byte ranges from metadata ruleset.

## [2.0.0] - 2025-02-28

## Added

- [BREAKING] `unsafeRulesCount` in ruleset metadata to specify the number of unsafe rules in the ruleset.

### Changed

- Updated `@adguard/tsurlfilter` to `3.2.0-alpha.0`.

### Removed

- Text files from the build result. Now only JSON files are generated and they are including all the necessary data.
- `filters.json` from the build result. We embedded it to the metadata ruleset.

## [1.2.20240930132036] - 2024-09-30

### Added

- `Polish GDPR-Cookies Filters` [FiltersRegistry#1015].

[FiltersRegistry#1015]: https://github.com/AdguardTeam/FiltersRegistry/issues/1015

## 1.2.0 - 2024-09-05

### Changed

- Excluded `AdGuard Quick Fixes` with id 24 from the build.

## 1.1.0 - 2024-08-08

### Added

- New `ManifestPatcher.patch` method option `filtersMatch`
  to specify the filters matching glob pattern. default is `filter_+([0-9]).txt`.
- New CLI option `--filters-match` for customizing search pattern via `manifest` command.

### Fixed

- Download missed filters metadata files.

## 1.0.0 - 2024-08-06

### Added

- New library `RulesetsInjector` class for applying rulesets to the manifest object in the JS/TS code.
It will be useful for customizing the manifest object before saving it to the file.
For example, while bundling the manifest with the extension.
- Two new options for `manifest` CLI command:
    - `enable` option for specifying rulesets enabled by default
    - `ruleset-prefix` option for specifying the prefix for ruleset IDs.

### Changed

- [BREAKING] `patchManifest` library function replaced with `ManifestPatcher.patch` method. Now function is synchronous.
- [BREAKING] `loadAssets` library function replaced with `AssetsLoader.load` method.

## 0.1.0 - 2024-06-26

### Added

- New API for using library functionality in code.
- `--force-update` option for `manifest` command to overwrite existing rulesets.
- `--ids` option for `manifest` command to specify ruleset IDs to generate.

### Changed

- Improve filters compatibility with Declarative Net Request API.

[5.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v5.0.1
[4.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v4.2.1
[4.2.0-beta.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v4.2.0-beta.1
[4.2.0-beta]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v4.2.0-beta
[4.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v4.1.20260225164826
[4.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v4.0.0
[3.3.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.3.1
[3.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.3.0
[3.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.2.0
[3.1.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.1.3
[3.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.1.2
[3.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.1.1
[3.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.1.0
[3.0.0-alpha.12]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.0.0-alpha.12
[3.0.0-alpha.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.0.0-alpha.7
[3.0.0-alpha.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.0.0-alpha.3
[3.0.0-alpha.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v3.0.0-alpha.0
[2.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v2.0.0
[1.2.20240930132036]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/dnr-rulesets-v1.2.20240930132036

[@adguard/dnr-converter]: ../dnr-converter/CHANGELOG.md
[@adguard/logger]: ../logger/CHANGELOG.md
[@adguard/tsurlfilter]: ../tsurlfilter/CHANGELOG.md
