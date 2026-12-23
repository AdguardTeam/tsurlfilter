# Development

This guide covers the development workflow for `@adguard/agtree`.

## Prerequisites

- **Node.js**: see the root `engines.node`
- **pnpm**: v10 (managed via the monorepo root)

## Getting Started

### Clone the Repository

This package lives inside the `tsurlfilter` monorepo:

```bash
git clone https://github.com/AdguardTeam/tsurlfilter.git
cd tsurlfilter
```

### Install Dependencies

From the **monorepo root**:

```bash
pnpm install
```

### Build the Package

```bash
pnpm --filter @adguard/agtree build
```

This cleans `dist/`, builds metadata, generates compatibility tables wiki,
bundles via Rollup (ESM), and emits type declarations.

### Running Locally

The package is a library with no dev server. Development consists of building,
running tests, and linting.

## Development Workflow

### Code Style

This project uses ESLint (airbnb-typescript base) with `eslint-plugin-jsdoc`
and markdownlint. Run these before committing:

```bash
# Lint code (ESLint)
pnpm --filter @adguard/agtree lint:code

# Type-check
pnpm --filter @adguard/agtree lint:types

# Lint markdown files
pnpm --filter @adguard/agtree lint:md

# All at once
pnpm --filter @adguard/agtree lint
```

### Running Tests

Run these commands from `packages/agtree/`. They are deterministic and work
offline. The default project contains no timing assertions.

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run all Vitest projects. It needs no build. |
| `pnpm test:unit` | Run unit-level test directories and `buffer-growth.test.ts`. |
| `pnpm test:integration` | Run compliance, converter, validator, golden and resource tests. |
| `pnpm test:e2e` | Run end-to-end parser tests. |
| `pnpm test:regression` | Run tests with `[regression]` in the title. |
| `pnpm test:coverage` | Run the default project with Istanbul coverage. |
| `pnpm test:api` | Build, then compare the exports with the snapshot and run the `tsd` type tests. |
| `pnpm test:api:update` | Build, then update the export snapshot after an intended change. |
| `pnpm test:corpus` | Check committed corpus samples and mutants. |
| `pnpm test:fuzz` | Run 20,000 fixed-seed mutation cases. |
| `pnpm test:grammar` | Run 5,000 generated cases per grammar family. |
| `pnpm test:dist:safety` | Build and compare every public per-input oracle against `dist`. |
| `pnpm test:packed:safety` | Compare every public per-input oracle against an unpacked tarball. |
| `pnpm test:smoke` | Check ESM imports, exports, types, and build stripping. |
| `pnpm test:package` | Check the packed tarball in an isolated offline consumer. |

The `serial` project runs retention and timing tests in one fork. It never
runs under coverage. The `complexity` and `allocation` projects run
deterministic resource checks in parallel worker groups.

Use `pnpm test:fuzz --long` or `pnpm test:grammar --long` only for explicit
long-running checks. Use `pnpm test:corpus --full` for the later downloaded
corpus integration. These modes are not part of `pnpm test`.

See [test/README.md](test/README.md) for the case format, projects, replay
commands, baseline updates, release targets, and triage steps.

### Check the Packed Package

Build the package before running the package check:

```bash
pnpm build
pnpm test:package
```

The command packs a temporary version and installs it outside the workspace.
The install uses only the local pnpm store and disables lifecycle scripts.
The check covers entry imports, exports, consumer types, browser bundles,
behavior, and tarball contents. It runs in `test:prod`.

Use `--keep` to retain the temporary consumer for diagnosis:

```bash
pnpm test:package -- --keep
```

See [test/README.md](test/README.md#package-checks) for the complete contract
and current known results.

### Check Case Expectation Changes

Run the guard locally when a change alters existing case expectations:

```bash
pnpm check:changelog-diff
```

The default base is `origin/release-wip/agtree-v6`. Use `--base <ref>` to
select another base. `GITHUB_BASE_REF` also selects the base when `--base` is
absent. The guard needs git history, compares against the working tree, and is
not part of `pnpm test`. CI does not run it.

Added cases are exempt. An existing expectation change needs a diff in
`packages/agtree/CHANGELOG.md`. Internal test architecture changes need no
changelog entry.

### Building for Production

```bash
pnpm --filter @adguard/agtree build
```

Build output goes to `dist/`:

- `dist/index.js` — ESM main entry
- `dist/parser/index.js` — ESM parser entry
- `dist/generator/index.js` — ESM generator entry
- `dist/converter/index.js` — ESM converter entry
- `dist/utils/index.js` — ESM utils entry
- `dist/walker/index.js` — ESM walker entry
- `dist/compat/index.js` — ESM compat entry
- `dist/types/` — TypeScript declarations

## Common Tasks

### Adding a New Parser or Generator Feature

1. Implement the feature in the appropriate `src/` subdirectory (`parser/`,
   `generator/`, `converter/`, etc.).
2. Export public API through the appropriate barrel file (`src/index.ts`,
   `src/parser/index.ts`, etc.).
3. Add tests in `test/` mirroring the source structure.
4. Run `pnpm lint` and `pnpm test`.
5. Run `pnpm test:smoke` to verify exports.

### Updating Compatibility Tables

Compatibility tables in `src/compatibility-tables/` describe which adblocker
syntaxes support which features. To regenerate wiki pages:

```bash
pnpm --filter @adguard/agtree build-compatibility-tables-wiki
```

### Acquiring and Verifying the Differential Corpus

The differential tests read upstream filter lists, so every input is pinned in
`test/differential/corpus.lock.json` (AdGuard Base and platform outputs) and
`test/differential/ubo-differential.lock.json` (uBO parser and lists). Two
package scripts acquire and re-verify those pinned files:

```bash
# Download every locked file into the cache and write its manifest
pnpm corpus:acquire

# Re-check the cache without network access
pnpm corpus:verify
```

Both commands run from the TypeScript sources through `tsx`, so a previous
`pnpm build` is not required; run `pnpm install` at the monorepo root first.
Each command prints a single JSON line and sets the exit code: `0` when the
corpus passed, `1` for a corpus or lock problem, and `2` when the cache or the
network makes the result unavailable. `corpus:verify` needs a cache filled by
a previous `corpus:acquire`, either in this checkout or through a shared
`--cache-root`.

To clear a cache, delete its directory. The default location is
`$XDG_CACHE_HOME/agtree-differential`, or
`packages/agtree/node_modules/.cache/agtree-differential` when
`XDG_CACHE_HOME` is unset. Delete only the cache directory. Keep the lock files
in `test/differential/`. A cold cache needs network access for
`corpus:acquire`. `corpus:verify` never uses the network.

Flags (all of them are optional):

- `--lock <path>` — lock file to read. Defaults to
  `test/differential/corpus.lock.json`.
- `--cache-root <dir>` — cache root. Defaults to
  `$XDG_CACHE_HOME/agtree-differential`, or
  `packages/agtree/node_modules/.cache/agtree-differential` when
  `XDG_CACHE_HOME` is unset. The cache holds one directory per lock, named after
  the SHA-256 of the serialized lock, with the verified files under
  `repositories/`, the acquisition manifest in `manifest.json`, and for a
  candidate lock produced by `--latest` its lock file in `candidate.lock.json`.
  Generated documents are in `generated/<sha256>/`, see
  [Generating Synthetic Inputs](#generating-synthetic-inputs).
- `--latest` — `acquire` only. Resolve each repository `HEAD` and write a
  separate candidate lock in that candidate lock's cache directory
  (`--cache-root/<sha256>/candidate.lock.json`) instead of changing the pinned
  lock. The candidate keeps the pinned files and takes the current
  `! Diff-Path:` header from the downloaded platform reference. Review the
  printed candidate path and diff before promoting it.
- `--revision <repository>=<commit>` — `acquire` only, together with `--latest`.
  Pin an exact commit instead of `HEAD`. A repository key that is not in the
  lock is rejected, so a typo cannot fall back to `HEAD`. Accepts a single
  `repository=commit` pair or a comma-separated list.
- `--offline` — `acquire` only. Never use the network: a warm cache is reused
  and a cold cache exits with `2` straight away. `verify` never uses the network
  in the first place, so the flag is not needed there.

What `corpus:verify` checks depends on the lock: a corpus lock re-checks the
cached bytes and the manifest, then regenerates the AdGuard Base windows output
and compares it byte-for-byte with the pinned reference; a uBO lock re-checks
the cached modules and their static import closure. If an intermediate activates
`!#include`, lock the included file under the same repository without a `role`;
`corpus:verify` passes every roleless file of that repository to the provider as
include text. Included fragments pass through the pinned compiler's conversion,
trust-level and `exclude.txt` exclusions, and validation before platform
cleanup; lock a filter's `exclude.txt` as another roleless file.

### Generating Synthetic Inputs

The seeded generators create inputs that real filter lists rarely contain, such
as very long lines. The same seed and suite always give the same bytes:

```bash
# Generate the small suite into the cache
pnpm corpus:generate

# Check the cached files again without generating them
pnpm corpus:generate --verify
```

Options (all of them are optional):

- `--seed <text>` — generation seed. Defaults to `20261211`.
- `--suite <small|full>` — `small` (default) has the synthetic syntax sets.
  `full` adds the worst-case inputs.
- `--cache-root <dir>` — cache root. It has the same default as `corpus:acquire`.
- `--verify` — check an existing cache. A missing or changed cache fails.

The files are in `<cache-root>/generated/<sha256>/`. The hash covers the seed,
the suite, and the source of the generators, so a generator change never reuses
old files. The command never uses the network. It prints one JSON line and exits
with `0` when it passed or `1` when it failed.

### Minimizing One Difference

`diff:minimize` reduces one rule to the shortest text that still shows the same
unregistered difference:

```bash
pnpm diff:minimize agtree-v5 'example.com##^script:has-text(ads)'
```

The first argument is the reference: `agtree-v4`, `agtree-v5`, `ubo`, or
`corelibs`. The command itself evaluates the released AGTree references. It
compares the canonical fields first, and then the verdict, type, syntax, facts,
generated text, and conversions. `ubo` and `corelibs` need an evaluator that is
passed to `MinimizeCli.main`, and the command line reports them as unavailable.

The registry of the reference is read from
`test/differential/known-differences/<reference>.json`. The command never changes
it, and fails when the file does not exist. It prints one JSON line and sets the exit code:

- `0` — the difference has no registry entry. `minimizedInput` has the result.
- `1` — the rule shows no difference, matches more than one registry entry, or
  the arguments or the registry are not valid.
- `2` — the reference is not available.
- `3` — every difference of the rule has a registry entry.

### Downstream Impact

`@adguard/agtree` is a dependency of `@adguard/tsurlfilter`,
`@adguard/tswebextension`, and `@adguard/dnr-rulesets`. After making breaking
or behavioral changes, verify downstream packages still build and pass tests.

### Differential commands

Build `dist/` before the previous-AGTree, uBO, and CoreLibs commands. Without
it they return `infra-unavailable`. The commands exit with `0` (passed), `1`
(failed), `2` (infra-unavailable), or `3` (skipped). Each command prints one
JSON summary line.

`pnpm test` and CI check the commands themselves on small inputs, with a stub
build and a temporary report directory. They do not run the complete
comparisons.

Reports go to the ignored `.differential/<slot>/` directory. The slot is
`agtree-v5`, `agtree-v4`, `ubo`, `ubo-candidate`, or `corelibs`. A run writes
`report.json`, `report.md`, and `discrepancies.jsonl` into
`.differential/<slot>/generation-<sha256>/`, and `current.json` in the slot
names the current generation. Do not commit these files.

#### Previous-AGTree differential

```bash
pnpm test:differential
pnpm test:differential --limit 15000 --no-minimize
pnpm test:differential --suite fixtures --references agtree-v5 --adapters ast --limit 40
pnpm test:differential --suite conversion
```

This offline command compares current AGTree with exact `agtree-v5` and
`agtree-v4` over the committed real corpus
(`test/fixtures/ag-base.txt`, 164,324 lines, and
`test/fixtures/ubo-filters.txt`, 10,880 lines), deterministic seeded
mutations, deterministic padding variants, and conversion-stress inputs
generated from real cosmetic rules. It uses no network and no corpus cache.
By default it uses both references, the `ast` and `validator` adapters, all
four suites, and minimization of the first unexplained example in each
cluster.

Canonical records are compared first. The `ast` adapter additionally compares
the released `verdict`, `type`, `syntax`, normalized `facts`, regenerated
`text`, and byte-exact `adguard` and `ubo` conversion status, form list, and
form count. The documented `RELEASED_NORMALIZATIONS` mappings are applied
before facts are compared, and the report metadata lists the applied
normalization identifiers. The `validator` adapter compares the validator with
the validator of the released version for the same product: uBlock Origin for
the uBO fixture, AdGuard for the other inputs.

Use `--suite fixtures`, `--suite mutants`, `--suite padding`,
`--suite conversion`, or `--suite all`, `--references agtree-v5,agtree-v4`,
`--adapters ast,validator`, `--limit <n>`, and `--no-minimize` for smoke runs.
The limit counts total lines. Option values are restricted to declared names
and safe values. A corpus document is content-addressed: its registry
count key is `<suite>@<full-sha256>`, so changed fixture content or a changed
generator pin invalidates the old counts instead of silently reusing them. The
key names the complete document, so a run with `--limit` is still checked
against the registered counts.
Committed fixtures are read byte-for-byte; derived suites are generated
deterministically from the same sources.

A failure reports unexplained, stale, drift, or minimization lifecycle issues.
An empty registry can make the command fail with unexplained differences. This
result is correct until the differences have reviewed registry entries.
Minimization is verified: a minimized input must still reproduce the target
cluster, must not be longer than the original input, and a minimizer error is
reported as a failed lifecycle issue instead of silently reusing the original
input. Missing built `dist/` or missing committed corpus fixtures return
`infra-unavailable`; an invalid registry, schema, or report returns `failed`.

Every differential command also checks its committed fixture lists for known
filter-list defects and writes them to the separate `filterListDefects` report
section. Documents that are derived from a fixture and the uAssets lists are
not checked. The detection currently recognizes the
reviewed `scrip-src` CSP typo, `removeheader` in a privacy-oriented list, and
`||<IPv4>^$network` rules (including the two in `ag-base.txt`). Defects never
become registry entries.

#### uBO differential

```bash
pnpm test:differential:ubo
pnpm test:differential:ubo --latest
pnpm test:differential:ubo --suite full --limit 500
```

The default command uses only the verified pinned uBO cache. It never resolves
a remote revision. Acquire the cache first:

```bash
pnpm corpus:acquire --lock test/differential/ubo-differential.lock.json
pnpm corpus:verify --lock test/differential/ubo-differential.lock.json
```

A missing cache returns `infra-unavailable` with exit code `2`. The same
happens without a usable sandbox: macOS needs `/usr/bin/sandbox-exec`, and
Linux needs `unshare` with user namespaces.

The command compares the uAssets lists of the suite, the committed uBO fixture,
and mutants of the fixture. All of them go through the uBO preparser and line
joining first, so rules in an inactive `!#if` block are not compared. `--limit`
counts the active lines that are left.

The registry has exact counts for the pinned lock and the `small` suite.
`--suite full` and a changed `--latest` candidate have no registered counts for
their uAssets lists. Such a run is partial (see
[Register differences](#register-differences)), and the summary names the
lists in `unregisteredRevisions`. Unexplained differences still fail. The
complete `full` suite has some that are not reviewed yet, so it fails.

`--latest` resolves candidate HEAD revisions, acquires the candidate files
into a separate cache directory, and runs the candidate in the same sandbox.
It writes `candidate.lock.json` and `candidate.diff.json` below the ignored
`.differential/ubo-candidate/` directory for review. It never replaces
`test/differential/ubo-differential.lock.json`.

To update the pinned lock, open a separate pull request that changes the lock
file and includes the reviewed candidate lock diff. Never update the lock as a
side effect of a test run.

The pinned GPL-3.0 uBO parser runs only in the existing sandbox. Do not vendor
uBO source, cached files, or reports into the repository. Review the uBO
license and the report before external sharing.

#### CoreLibs differential

```bash
pnpm test:differential:corelibs
```

Set `AGTREE_CORELIBS_ADAPTER` only to an approved external adapter. An absent
or empty variable returns `skipped` with the reason `CoreLibs reference
unavailable` and exit code `3`. A configured adapter that is missing or cannot
start, a missing build, or a missing corpus returns `infra-unavailable` and
exit code `2`. Invalid registry data, invalid adapter records, and failed
minimization return `failed` and exit code `1`.

When an adapter is configured, the command compares every canonical field in the
public adapter envelope: class, subtype, accepted verdict, exception, network
pattern, regex flag, anchors, modifiers, content types, domain lists, cosmetic
domains, separator, body and style, scriptlet name and arguments, HTML body,
response header, and preprocessor fields. Required fields use strict types.
Nested objects and timing summaries use strict schemas. Unknown keys and
unknown values fail the run. The AST candidate does not expose `net.anchors` or
`net.types`, so those reference fields are out-of-contract for that candidate
and remain `not-exposed` in comparison. `cls` and `accepted` always need a real
value. `subtype` and `exception` accept the `not-applicable` and `not-exposed`
sentinels, for example for comments and blank lines.

The command reads the committed AdGuard Base list `test/fixtures/ag-base.txt`
and its mutation and padding variants (`--suite fixtures,mutants,padding`). Add
`--ubo-list` to compare the uBO fixture and its variants too. The registry has
no counts for them, so that run is partial. Use `--limit <n>` for a smoke run.
The documents have the same count keys as in the previous-AGTree differential.
The adapter gets the rules in batches, one process per batch. A batch that
fails or returns a wrong number of records fails the run. The `validator`
adapter checks the modifiers for an AdGuard product.

The comparison covers AdGuard syntax and the syntax that all products share. A
rule that AGTree classifies as uBO or ABP syntax only is out of scope: it does
not reach the adapter and needs no registry entry. The JSON summary and the
report list the number of these lines for each syntax in `excludedLines`. A run
without any rule in scope fails. Network rules stay in
scope whichever modifiers they have. An element hiding rule with
`:matches-path()`, `:matches-media()`, `:style()`, or `:remove()` counts as uBO
syntax and is left out. A rule with another uBO-only pseudo-class, such as
`:others()`, stays in scope.

Minimization is enabled by default. Use `--no-minimize` to disable it.
Minimization re-queries the adapter for each candidate and preserves the
target field, family, and direction. A minimized input that does not reproduce
the target fails the run.

Reports and registry entries use neutral behavior-only wording. Public reports
redact CoreLibs reference records, outputs, signatures, and metadata values.
Keep adapter paths, binary names, revisions, private output, stderr, and private
diagnostics out of public reports and the registry. Do not track or share
CoreLibs binaries, revisions, output, or reports without review. Source-list
defects remain separate from the known-difference registry.

#### Engine-acceptance drift register

```bash
pnpm build
pnpm test:differential:engine-acceptance
```

This offline report-only command generates 4,697 network rules from the
released modifier vocabulary. It compares the AGTree public validator and
compatibility-table validator with the `NetworkRule` constructor of the
released TSUrlFilter `7.0.1` engine with AGTree `5.0.1`, for MV2 and MV3. The
command prints one JSON summary line and sets the exit code: `0` for a valid
report, `1` for a failed check, and `2` when the local infrastructure is
unavailable. Drift rows do not fail the command.

The command writes `.vitest/differential/engine-acceptance/report.json` and
`report.md`. Both files are ignored. Do not commit them. Review the drift rows
with the TSUrlFilter engine owners before you change compatibility data or
validator behavior.

#### Register differences

Registries live in `test/differential/known-differences/<reference>.json`.
Previous-AGTree entries require narrow `match` properties, `class`,
`explanation`, `references`, `justification`, `regressionTest`, exact `count`
values for each content-addressed corpus revision, `owner`, `review.before`,
`match.aspect`, `example`, and an existing `changelog` pointer. Use
`pnpm diff:update-counts <registry.json> <observed-counts.json>` to rewrite
counts only. The second file has the new counts of each changed entry. They are
in the `observed` field of the `drift` issues in the `lifecycle` section of
`report.json`:

```json
{
    "V5-D006": {
        "fixtures@<sha256>": 2,
        "mutants@<sha256>": 1
    }
}
```

Fixture clusters require
exact `input` or narrow `inputPattern` evidence. `match.aspect` is `canonical`
for canonical fields, or the released aspect that produced the difference
(`verdict`, `type`, `syntax`, `facts`, `text`, or `conversion`); use
`match.field` values such as `released.conversion.adg` for aspect-specific
clusters. Count keys are `<suite>@<full-sha256>`; never use hand-written
ordinal keys such as `fixtures@1`. In the uBO registry, `ubo-fixture` and
`ubo-mutants` keys follow the same rule, and `ubo:<lock hash>:<suite>` names the
uAssets lists of a pinned lock.

One entry describes one cause. `match` is one object, or a list of objects when
the cause appears in several clusters. Every match must be used, and one
difference must not match two entries. `regressionTest` is
`<path>.test.ts#<test title>` or `test/cases/<group>.cases.ts#<case id>`. The
test title is the string literal in the source, without `.each` values. For an
AGTree defect use an `it.fails` test or a `known` case with the Jira key of the
fixing issue.

The counts are for a full run. A run with `--limit`, or with a part of the
suites or adapters, cannot check exact counts. The summary and the report mark
it with `partial: true`. It still fails on unexplained clusters and on counts
above the registry, but not on lower counts or unused matches. A document
without a registered count allows no difference. The only exception is a corpus
listed in `unregisteredRevisions`, where only unexplained clusters fail. Run the
full command before you change a registry.

Source-list defects belong in the separate filter-list-defects report section.
They never belong in a registry entry. Do not add fixture files or reports to a
change unless the corpus itself is intentionally reviewed and updated together
with its line counts and content-addressed registry counts.

After a change to tokenization, classification, grammar, modifiers, domains,
dialects, AST construction, errors, storage, or hot paths, run the relevant
differential commands and attach the output summary to the pull request. Run
`pnpm test:differential --limit 15000 --no-minimize` for the canonical and
released aspects, and run the full command when the change can affect the whole
corpus. Run `test:differential:ubo` for syntax or classification changes. Run
`test:differential:corelibs` when an authorized adapter is available. The pull
request must state the exact command, limit, reference, adapter, and resulting
status, and must not commit `.differential` output, candidate locks, or
downloaded corpora.

## Troubleshooting

### Issue: Dependencies fail to install

**Solution**: Clean and reinstall from the monorepo root:

```bash
pnpm ri
```

### Issue: Build fails with workspace dependency errors

**Solution**: Ensure workspace dependencies are built first:

```bash
npx lerna run build --scope @adguard/agtree --include-dependencies
```

### Issue: Smoke tests fail

**Solution**: Ensure the package is built before running smoke tests:

```bash
pnpm --filter @adguard/agtree build
pnpm --filter @adguard/agtree test:smoke
```

## Additional Resources

- [README.md](README.md) — Package overview and API documentation
- [AGENTS.md](AGENTS.md) — AI agent instructions and code guidelines
- [CHANGELOG.md](CHANGELOG.md) — Version history
- [Root DEVELOPMENT.md](../../DEVELOPMENT.md) — Monorepo-wide development guide
