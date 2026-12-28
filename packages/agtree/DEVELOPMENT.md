# Development

This guide covers the development workflow for `@adguard/agtree`.

## Prerequisites

- **Node.js**: see the root `engines.node`
- **pnpm**: v12.26.0 (managed via the monorepo root)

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
| `pnpm test:unit` | Run unit-level test directories. |
| `pnpm test:integration` | Run all test directories except unit and end-to-end tests. |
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

See [test/README.md](test/README.md#changelog-guard) for the changes that need
a diff in `packages/agtree/CHANGELOG.md`.

### Running Browser Benchmarks

Build the package before running browser benchmarks. Then install the pinned
Playwright browsers and run the benchmarks:

```bash
pnpm build
pnpm bench:browser:install
pnpm bench:browser
```

The install command installs Chromium 1243, Firefox 1543, and WebKit 2359.
Set `PLAYWRIGHT_BROWSERS_PATH` before the install and benchmark commands if you
use a custom browser cache. On Linux, install the system dependencies with the
browsers:

```bash
pnpm bench:browser:install -- --with-deps
```

Browser installation runs only through the explicit install command.
`pnpm test` and `pnpm bench:browser` do not download browsers. The browser
setup asserts cross-origin isolation in every browser before benchmarks.
Results go to the git-ignored `.vitest/bench/agtree-browser.json` file.

The run includes the rows of [Consumer Scenarios](#consumer-scenarios), with
the inputs of the `small` profile. To run only these rows, use
`pnpm bench:browser test/consumer.bench.ts`. A row whose APIs are not published
is skipped, and its `meta.env` in the JSON file has the `unavailable` status and
the missing APIs. Memory is `not available`, because no heap counter is exact
in every browser. `pnpm bench` does not run these rows. Use `pnpm perf:consumer`
for Node.

### Node Runtime Measurements

Build `dist/` before running these commands. They use built artifacts and run
only when invoked. Ordinary tests and CI do not run them or access the network.
Use Node.js 22.23.5 for a development record on that runtime.

```bash
pnpm perf:alloc --max-lines 10000 --passes 5 --probe-bytes 4096
pnpm perf:cold --samples 5
pnpm perf:pipeline --max-lines 10000 --processes 5 --rounds 25 --chunk-size 256
```

`perf:alloc` measures allocated bytes per rule for the cursor and AST paths. By
default it measures the `comment` and `net.plain` families of the AdGuard Base
fixture. Use `--families all,comment,net.plain` to add the full list.
`--max-lines` limits the lines of each family, 10000 by default. The command
also measures retained AST bytes per line. Cursor retention is unavailable because cursor
results borrow reused buffers. The command rejects every allocation pass that
contains GC and checks a known allocation within plus or minus 7 bytes. This
check uses at least five passes, even with a smaller `--passes`. The package
script supplies `--expose-gc` and 1024 MiB minimum and maximum
semi-spaces.

`perf:cold` measures module import, the first 1000 rules, and the first 10000
rules. Each sample and workload uses a new process. Reports contain absolute
values and ranges without paired ratios.

`perf:pipeline` measures tokenization, structural parsing, AST parsing with
and without locations, AST construction from a hot record, list scanning,
list parsing, a data-reader compile proxy, and conversion. It reports
allocation, GC counts, and characters tokenized per line. Timing uses at
least eight warm-up passes, 300 ms of warm-up, and rotating chunk minima.
Allocation uses the same 1024 MiB semi-space configuration as `perf:alloc`.
The GC counts describe that configuration, not the default V8 heap. Use
`--allocation-passes` and `--gc-passes` to change their sample counts.
Five fresh worker processes are the default. Development claims require at
least five processes and 25 rounds. Release rows require nine processes.
Smaller samples remain `partial` and `inconclusive`. Stored structural-record
restoration remains an explicit unavailable cell.

These three commands measure `dist/`. Use `--head <path>` to measure another
built `dist` directory, or `--head <rev>` to measure a revision build of
`perf:baseline`. A baseline accepts only reports of such a build. A missing
artifact gives the status `unavailable` and exit code `2`. Any other failure
gives `failed` and exit code `1`.

`perf:compare` emits unavailable cells without costs or ratios. Allocation-only
reports are `not-comparable`: their zero timing placeholders and byte values
do not produce timing ratios.

The measurement commands write JSON and Markdown below `.perf/results/`. This
directory is ignored. `perf:compare` writes only to standard output. Reports include
the artifact hash, corpus hash, runtime, command, machine, and load metadata. Do
not make baseline, release, or comparative claims from a smoke run or a machine
with high load.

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

### Marking or Fixing a Known Wrong Result

Tests mark a known wrong result as an expected failure with a name from the
`KnownIssue` enum in `test/known-issues.ts`. The Jira key of each name is only
in `test/known-issue-keys.json`. When you fix a defect, its marked test fails until
you remove the marker. See "Known issues" in
[test/README.md](test/README.md#known-issues) for the steps.

### Updating Compatibility Tables

Compatibility tables in `src/compatibility-tables/` describe which adblocker
syntaxes support which features. To regenerate wiki pages:

```bash
pnpm --filter @adguard/agtree build-compatibility-tables-wiki
```

The checks of modifiers in `src/vocabulary/` read data that is generated from
the tables of the modifiers. After a change in
`src/compatibility-tables/modifiers/`, write it again and commit it:

```bash
pnpm --filter @adguard/agtree generate:vocabulary
```

`pnpm lint` fails if the data does not match the tables.

### Acquiring and Verifying the Differential Corpus

The differential tests read upstream filter lists, so every input is pinned in
`test/differential/corpus.lock.json` (AdGuard Base and platform outputs) and
`test/differential/ubo-differential.lock.json` (uBO parser and lists). The
[public filter lists](#public-filter-lists) have a third lock,
`test/differential/filter-lists.lock.json`. Two package scripts acquire and
re-verify those pinned files:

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
  `! Diff-Path:` header from the downloaded platform reference. For
  `filter-lists.lock.json` the candidate has every list of the candidate
  commits, so new and removed lists change the lock too. Review the printed
  candidate path and diff before promoting it.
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
the cached modules and their static import closure; the lock of the public
filter lists re-checks only the cached bytes and the manifest. If an
intermediate activates `!#include`, lock the included file under the same
repository without a `role`; `corpus:verify` passes every roleless file of that
repository to the provider as include text. Included fragments pass through the
pinned compiler's conversion, trust-level and `exclude.txt` exclusions, and
validation before platform cleanup; lock a filter's `exclude.txt` as another
roleless file.

### Consumer Scenarios

`perf:consumer` measures AGTree the way an engine or a converter uses it. It
reads only published package entries of the built artifact. Build `dist/`
before the run.

```bash
pnpm perf:consumer
pnpm perf:consumer --profile full
pnpm perf:consumer --head 5.0.1 --scenarios A,F
```

The default `small` profile uses up to 2,000 lines per input and five
processes, and takes about a minute. The `full` profile uses up to 20,000 lines
and nine processes. `--max-lines`, `--processes`, `--rounds`, and `--passes`
override a profile. `--head` takes the same artifact names as `perf:ab`. A
revision build uses the export map of the workspace `package.json`.

| Scenario | Measures | Unit |
|---|---|---|
| A | Scan with rule kind, exception, pattern span, modifier ids, `checkModifierAt`, and value spans | rule |
| B | A and `ValueReader` on `$replace` and `$removeparam` values | value |
| C | A and `ValueListReader` on `$domain`, `$denyallow`, `$from`, and `$to` values | value |
| D | Compilation of each rule into a numeric record | rule |
| E | `SelectorReader.read()` on cosmetic rules, with its share of D | rule |
| F | Structural conversion, text generation, and reading of a `ListConversion` | line |
| G | A reused scanner over 1, 10, 100, and 1,000 changed lines of a 100,000-line list | line |

Every input line has exactly one unit, so the per-line report columns are also
costs per rule or per value. Comments and empty lines count as rules in A and
D, because a consumer scans them too. Scenario F uses AdGuard Base (almost no line
converts), the uBO list, and a list of HTML-filtering and CSS-injection rules.

Rows without a suffix use the v6 contract API. A row with a suffix, such as
`scan-kind/callback-scan`, uses the API of current development builds. It is a
different workload, so do not compare it with the row without the suffix as if
only the speed changed.

Retained memory is what stays alive after one pass: the reused instances and
the results that a consumer keeps. In rows that keep no result it is the
instance size divided by the number of lines, so it is large in Scenario G.
Zero means that the value is below the heap noise. Allocated and retained bytes
include array buffers.

An `unavailable` row names the public APIs that the artifact does not have. The
command checks this on every run, so the row starts to measure when the APIs
are published. Cursor members can be checked only after the pull scanner
exists, so they appear in the list later. An `invalid` row has all its APIs, but
the measurement failed, and the command returns exit code 1.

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

## Benchmarks

Benchmarks and performance commands are development tools. They do not run in
`pnpm test` or CI. Use a quiet machine for any baseline, release, or
comparative claim. A machine with load above the core count gives unreliable
results. A smoke run is not a valid basis for a claim.

- `pnpm bench` runs the Node Vitest benchmarks and writes
  `.vitest/bench/agtree.json`.
- `pnpm bench:browser` runs Chromium, Firefox, and WebKit benchmarks and writes
  `.vitest/bench/agtree-browser.json`.
- `pnpm bench:families` runs the opt-in frozen family matrix.
- `pnpm perf:ab`, `pnpm perf:alloc`, `pnpm perf:cold`, `pnpm perf:pipeline`,
  `pnpm perf:consumer`, and `pnpm perf:downstream` run the command-based
  measurements and write `.perf/results/`.
- `pnpm perf:compare` compares two saved reports and prints JSON or Markdown to
  standard output.
- `pnpm perf:baseline <rev>` writes a condensed baseline.

Timed cells use 0.4 ms chunk minima, at least eight warm-up passes, 300 ms of
warm-up, and 25 rotating rounds by default. Reports include artifact hashes,
corpus hashes, runtime, command, machine, and load metadata. Do not commit
`.vitest/` or `.perf/` output.

Build an exact revision and write a condensed baseline with an explicit label:

```bash
pnpm perf:baseline HEAD --label rewrite-start
```

The output path is `test/benchmarks/baselines/rewrite-start.json`. Labels allow
letters, digits, dots, underscores, and hyphens. Existing files are refused
unless `--force` is present.

Without `--label`, the command uses
`git describe --always --tags --match 'agtree-v*'`. Unrelated package tags are
excluded. Caller changes do not add a dirty suffix because the measured
artifact comes from an isolated commit.

Builds use `.perf/worktrees/` and `.perf/builds/`. The worktree and its
`node_modules` are removed after the build. Missing worktree directories are
pruned from Git before a retry. The isolated build injects `0.0.0-perf.0` for
Rollup and restores every package manifest. Generated wiki files are compared
byte for byte and restored if they change.

A verified build is reused by default. Its commit, source freshness,
JavaScript hashes, and exported parser API are checked before reuse. Use
`--no-reuse-build` to refuse an existing build instead. `perf:ab --base <rev>`
resolves the same verified build but does not build or download a revision.

### Prime and Measure Revisions

Prime both A/B artifacts before measuring them. The priming commands also write
baselines with unavailable measurement cells:

```bash
pnpm perf:baseline <base-rev> --label base-prime
pnpm perf:baseline <head-rev> --label measured-revision
pnpm perf:ab --base <base-rev> --head <head-rev> [options]
```

Convert the report and replace the head priming baseline with measured rows:

```bash
pnpm perf:baseline:input .perf/results/<report>.json --command ab
pnpm perf:baseline <head-rev> --label measured-revision \
    --input .perf/inputs/ab-<commit>.json --force
```

The `--force` option is required when measured rows replace an existing
priming baseline. Repeat `--input` to combine different command reports.

Released versions need no priming. Use `v4` or `5.0.1` as the revision:

```bash
pnpm perf:ab --base v4 --head 5.0.1 [options]
pnpm perf:baseline:input .perf/results/<report>.json --command ab
pnpm perf:baseline 5.0.1 --label v5.0.1 --input .perf/inputs/ab-<commit>.json
```

The baseline hashes the JavaScript files of the installed release, and its `commit` is the commit
of the release tag. The tag must exist in the local clone. Only `ab` and
`consumer` reports can measure a release. The other commands need the parser
API of version 6, so their cells stay `unavailable`.

### Convert Runtime Reports

The producer supports existing `ab`, `alloc`, `cold`, `pipeline`, and
`consumer` reports. It verifies the measured build and checks ranges against
their samples. It does not execute a measurement, invent missing values, or
create a verdict. Missing command inputs remain explicit `unavailable` cells.
`perf:downstream` reports are not supported yet. They have another cell format,
and the producer rejects them.

An `unavailable` row is kept with `null` metrics and its note, so a baseline
shows which consumer APIs did not exist. A report with a row that failed and
has no measured cost is rejected. Repeat that measurement.

Report notes and warnings are flattened, neutralized for list-like and
filter-like markers, and truncated to 240 characters. Each input keeps at most
16 warnings with an omission summary. CoreLibs content, unsafe identities, and
unsafe references are still rejected. Review every baseline before committing
it.

### Baseline Metadata and Output

The top-level `revision` is the requested Git expression. The top-level
`commit` and `meta.agtreeRev` identify the exact built commit for baseline and
runtime-report readers. Each `meta.sources` entry records the report command,
its selected revision expression, and its recording time.

`meta.method` contains the A/B method. Its fields are null when no A/B input is
selected. `meta.methods` contains the method for every selected command.

Measured inputs supply the output runtime, operating system, processor, and
memory metadata. The output load range spans the chronological inputs. The
writing machine is always load-checked, but its metadata is used only when no
input is selected.

Input warnings are sorted, deduplicated, and capped at 16. Build-date and high
load warnings are retained, and an omission summary records dropped entries.
Rollup embeds the build date in `dist`, so identical source revisions can
produce different hashes. Baselines record the hashes of the measured build.

Writes use a staging file and an atomic rename. Readers see complete old or new
JSON, never partial JSON. The commands do not call `fsync`, so atomic
visibility does not guarantee durability after power loss.

### Recover an Interrupted Command

Stop active builds, report producers, and baseline writers. Then run:

```bash
pnpm perf:baseline --cleanup
```

Cleanup removes the generated worktrees, locks, and staging files of every
revision from the build, input, and writer directories. It preserves verified builds, normalized
inputs, and completed baselines. Lock errors name the stale path and this
remedy.

### External benchmark commands

Build `dist/` before either command. These commands are explicit developer
tools. They do not run during `pnpm test` or CI.

Reports use the schema `agtree-external-performance/1` and the shared
metadata. `pnpm perf:compare` refuses them, because their cells differ. Timed cells use
0.4 ms chunk minima, at least eight warm-up passes, 300 ms warm-up, and 25
rounds by default. Absolute values include process ranges. Unavailable cells
use `null` metrics and an explicit status. They never use a blank or a
substitute zero.

#### Downstream engine benchmark

```bash
pnpm perf:downstream
```

This command compares the released TSUrlFilter 7.0.1 and AGTree 5.0.1 stack
against workspace TSUrlFilter with current AGTree `dist/`. Build workspace
TSUrlFilter before the run. Node `module.registerHooks` redirects
`@adguard/agtree`, `./parser`, `./generator`, and `./utils` independently in
each engine graph. Redirect evidence requires actual engine importers. Facade
imports are not evidence. A parser redirect is not required when the engine
does not import the parser entry. Each measuring process hashes every built
JavaScript file of the engine and of AGTree after it loads them, so a rebuild
during the run is detected. Uncommitted changes in workspace TSUrlFilter add a
warning. No engine source is changed.

The report includes `FilterList`, engine creation from text and converted
lists, forced materialization, request replay, parser counts, and memory.
Request replay sends 100 different requests to one engine of the complete list
and reports the time per request. The engine's result cache is cleared before
every pass, and so is its cache of materialized rules before every
materialization pass. All other stages report the time per line.
Preparation stays outside timed regions. Chunk sizing uses run-only warm-up
durations. Parser counters are disabled outside the count phase.
Each memory sample uses a fresh process with `--expose-gc`. Cumulative
allocated bytes are measured when the active runtime exposes a counter.
Otherwise, their cells are `unavailable` with the runtime version. A missing
implementation or memory sample adds a warning and returns `unavailable`.

Use `--head <dist>`, `--processes <n>`, `--rounds <n>`, or `--max-lines <n>`.
Use `--release` to select nine processes. Use `--allow-unavailable <reason>`
only to accept unavailable implementation cells for an explicit investigation.
The line limit is for smoke runs only. Claims require at least five processes
and 25 rounds. Release claims require nine processes and 25 rounds. Do not use
limited or loaded-machine runs for baselines or release claims.

#### Comparative parser benchmark

Acquire the pinned uBO cache before the first run:

```bash
pnpm corpus:acquire --lock test/differential/ubo-differential.lock.json
pnpm corpus:verify --lock test/differential/ubo-differential.lock.json
pnpm bench:comparative
```

Acquisition includes the license and every locked module. Verification checks
all locked byte counts and SHA-256 hashes. Later runs use the verified offline
cache. Do not commit downloaded files.

AGTree runs from `dist/`. The pinned GPL-3.0 uBO parser runs only in the
existing sandbox with `interactive: false`. Input acceptance, file I/O, JSON,
and sandbox startup stay outside timing. JavaScript and native processes
alternate five times by default.

Levels are parser-only (`L0`), extraction (`L1`), validation (`L1v`), and end
to end (`L2`). Ratios use the same family, workload, level, and process index.
The command never mixes levels. Unsupported, partial, not-comparable,
unavailable, skipped, and infrastructure states remain explicit. Reference
states come from actual worker cells. A required uBO preparation or timing
failure adds a warning and returns a non-OK status.

CoreLibs is optional. Set `AGTREE_CORELIBS_ADAPTER` only to an approved
external adapter. The adapter must keep setup and I/O outside its native
timed loop. Each sample must last at least 200 ms. Without the variable,
network cells report `skipped: CoreLibs reference unavailable`. Configuring
CoreLibs without `net.plain` adds a skip warning. Do not track or share
CoreLibs binaries, revisions, output, or reports without review.

Use `--families all,comment,net.plain`, `--processes <n>`, `--rounds <n>`, and
`--max-lines <n>` when needed. Use `--release` to select nine processes. The
command reuses frozen fixtures. It does not generate datasets.

Both commands write `report.json` and `report.md` into one new per-run
directory below the ignored `.perf/results/` directory. A unique staging
directory prevents collisions with stale partial output. The directory rename
publishes the pair together. Prepared comparative inputs and downstream import
facades stay below `.perf/inputs/`. Do not commit these outputs.

### Differential commands

Build `dist/` before the previous-AGTree, uBO, CoreLibs, and public list
commands. Without it they return `infra-unavailable`. The commands exit with
`0` (passed), `1` (failed), `2` (infra-unavailable), or `3` (skipped). Each
command prints one JSON summary line.

`pnpm test` and CI check the commands themselves on small inputs, with a stub
build and a temporary report directory. They do not run the complete
comparisons.

Reports go to the ignored `.differential/<slot>/` directory. The slot is
`agtree-v5`, `agtree-v4`, `ubo`, `ubo-candidate`, `corelibs`, or
`lists-<reference>`. A run writes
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

The previous-AGTree, uBO, and CoreLibs commands also check their committed
fixture lists for known filter-list defects and write them to the separate
`filterListDefects` report section. Documents that are derived from a fixture
and the uAssets lists are not checked. The [public list
run](#public-filter-lists) checks every selected list instead, uAssets
included. The detection currently recognizes the reviewed `scrip-src` CSP typo,
`removeheader` in a privacy-oriented list, and `||<IPv4>^$network` rules
(including the two in `ag-base.txt`). Defects never become registry entries.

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

#### Public filter lists

`pnpm test:differential:lists` compares every unique line of a large set of
public lists: the compiled lists of FiltersRegistry, the sections of
AdguardFilters, and the uAssets lists. It is exploratory and is started by
hand. Nothing else runs it, and it needs the two locks in the cache:

```bash
pnpm build
pnpm corpus:acquire --lock test/differential/filter-lists.lock.json
pnpm corpus:acquire --lock test/differential/ubo-differential.lock.json
pnpm test:differential:lists
```

The lists are about 110 MB with 1.4 million unique lines. The complete run
takes a few minutes with eight processes. Smoke runs:

```bash
pnpm test:differential:lists --limit 5000 --no-minimize
pnpm test:differential:lists --references ubo --lists easylist,filters/filters
```

- `--references <names>` — `agtree-v5`, `agtree-v4`, `ubo`, and `corelibs`. The
  default is all of them. `corelibs` is `skipped` without
  `AGTREE_CORELIBS_ADAPTER`, and the summary says so.
- `--lists <parts>` — only the lists whose `<repository>/<path>` name contains
  one of the parts. A part that matches no list is an error.
- `--limit <n>` — at most this many unique lines per reference, up to 100000,
  taken evenly from all selected lists.
- `--adapters <names>` and `--no-minimize` — as in the other commands.
- `--jobs <n>` — number of parallel child processes, up to 64. The default is
  the number of available processors, but at most eight. Each process compares
  one shard and returns only counts and a few examples, so the default heap of
  Node.js is enough.

Equal lines are compared once. The report keeps the first source of a line and
the number of its occurrences. A line that several lists have gets the
validator product of its first list: AdGuard for Windows for the AdGuard lists,
and uBlock Origin for Firefox for uAssets. The CoreLibs comparison always uses
AdGuard for Windows. The uBO reference gets only the uAssets lines that its
preparser keeps.

The exit code is `0` only when registry entries explain every difference. Real
lists change all the time, so expect `1` and a list of unexplained clusters.
The summary gives their number of rules and clusters. Do not add registry
entries only to get a green run: find the cause first, and add an entry with a
test when the behavior is intended or has an issue. This run never reports
count drift or unused entries.

An entry for a difference that only the public lists have gets the count
`"lists": <affected rules>`. No command checks this number, because the lists
change all the time. The other commands accept that they do not find the
difference. When they do find it, the entry also needs the exact count of their
corpus. With a `lists` count, they do not report unused matches of the entry.

The run fails without a report when a process fails, when a shard has another
hash or line count than the parent wrote, or when the compared and excluded
lines do not add up to the selected ones. The accounting tables of the report
show where every source line went.

Reports are in `.differential/lists-<reference>/`. `report.md` has the
unexplained clusters with the most rules first, at most 300 of them, each with
a source, an example, and its minimized form. `report.json` has all clusters
and the entry that explains each of them. Known list errors have their own
section.

To move the pins, create a candidate, review its diff, and copy the file from
`candidateLockPath` over the lock in a separate pull request:

```bash
pnpm corpus:acquire --lock test/differential/filter-lists.lock.json --latest
```

`--revision <repository>=<commit>` pins an exact commit instead of `HEAD`. The
lists themselves stay in the ignored cache. Never commit them.

#### CoreLibs differential

```bash
pnpm test:differential:corelibs
```

The script starts Node.js with a larger heap, because the canonical records of
both sides stay in memory for every compared line until the report is written.
The default suites need about 4 GB, which is close to the default limit.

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

Both sides get the same text: `CoreLibsScope.rule` trims every line once, before
the adapter and AGTree read it. The order of domains has no meaning, so
cosmetic domains and the domain lists of network modifiers are compared as
sets. A domain and its negation stay different.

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

This offline report-only command generates 5,323 network rules from the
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
uAssets lists of a pinned lock. The only other key is `lists`, see
[Public filter lists](#public-filter-lists).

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

### Performance-Sensitive Changes

For a change to tokenization, parsing, AST construction, storage, generation,
conversion, or another hot path:

1. Build `dist/` before the measurement.
2. Run a same-artifact A/A check and confirm that every workload is within the
   accepted range.
3. Run `pnpm perf:ab --base <base-rev> --head <head-rev>` for paired evidence.
   Build both revisions with `pnpm perf:baseline` first, or use the paths of two
   built `dist` directories.
4. Run `pnpm perf:compare` when you need to compare saved reports.
5. Run `pnpm perf:alloc`, `pnpm perf:cold`, or `pnpm perf:pipeline` when the
   change affects memory, startup, or pipeline layers.
6. Attach the report summary to the pull request. State the command, options,
   process count, round count, and machine load.
7. Update a baseline only with `pnpm perf:baseline` on a quiet machine when the
   issue, release, or measurement method requires it. Do not edit a baseline by
   hand.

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
