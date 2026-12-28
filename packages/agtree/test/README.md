# AGTree test architecture

This directory holds the behavior cases with their compliance runners, the
documentation matrix, and the corpus, fuzz, complexity, state, and package
checks. Older tests that read parser internals are migrated separately.

Run every command from `packages/agtree/`. Ordinary commands are deterministic
and work offline.

## Layout

| Path | Contents |
| --- | --- |
| `cases/` | Literal behavior cases and their schema. |
| `compliance/` | Seven runners over the shared cases. |
| `golden/` | Literal full-AST and fact fixtures. |
| `unit/` | Unit tests and architecture self-tests. |
| `api/` | Public export, type, misuse, and error tests, and checks of `contract/`. |
| `vocabulary/` | Checks of modifiers, compared with the validator. |
| `converter/` | Conversion tests. |
| `validator/` | Validation tests. |
| `compatibility-tables/` | Compatibility-data tests. |
| `e2e/` | End-to-end parser scenarios. |
| `package/` | Packed-tarball checks. |
| `state/` | Instance-state checks. |
| `invariants/` | Shared parser invariants. |
| `fuzz/` | Fixed-seed fuzz and regressions. |
| `grammar/` | Generated grammar families and signatures. |
| `complexity/` | Instrumented complexity checks. |
| `perf/` | Work and allocation checks. |

`cases/network/`, `cases/cosmetic/`, `cases/comment/`, and `cases/errors/`
contain seed cases. `cases/upstream/matrix.cases.ts` contains generated
name-level cases. `cases/upstream/docs.cases.ts` contains generated
edge cases. Run `pnpm tsx scripts/build-syntax-matrix.ts` to update both files.
The `corelibs-derived.cases.ts` group must never contain CoreLibs material.
Each future case in that file needs a confidentiality review.

`unit/structural/` is the only permitted home for internal buffer assertions.
The global placement lint is not enabled yet. Existing coupled tests
remain in place until their family slices.

## Case format

Use `defineCases` and `satisfies Case`. `defineCaseCatalog` checks all groups.
Import a new case file in `cases/index.ts` and add it to the catalog there.
Otherwise its cases do not run.

```ts
const cases = [{
    id: 'cos-scriptlet-ubo-001',
    input: 'example.com##+js(set-constant, a, 1)',
    spec: ['SCRG-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        domains: ['example.com'],
        args: ['set-constant', 'a', '1'],
    },
    loc: { 'args[2]': ['1', -1] },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js(set-constant, a, 1)',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}] satisfies Case[];

export default defineCases('cosmetic/scriptlet', cases);
```

Fields have these rules:

- `id` uses `<family>-<topic>-NNN`.
- `input` is unique in the catalog.
- `spec` contains matrix ids or documentation anchors. It can be empty only
  for a regression case with `known`, `refs`, or `origin`.
- Exactly one of `facts` and `error` is required.
- `error` contains `{ code, at }`. `at` must occur in `input`. An optional
  `occurrence` selects a later match. Positive occurrences start at one, and
  negative occurrences count from the end.
- `loc` contains `[substring, occurrence]`. Positive occurrences start at one.
  Negative occurrences count from the end. Numeric offsets are forbidden.
- `roundTrip` is `exact`, `whitespace`, `normalized`, or `none`. The default is
  `exact`. Use `whitespace` when only whitespace changes, and `normalized` when
  the generator rewrites the rule, e.g. `script:inject(a)` to `+js(a)`.
- `roundTripOutput` is the exact generated text. It is required for `whitespace`
  and `normalized`, and rejected for `exact` and `none`.
- `dialects` contains only configurations with different expectations. Other
  configurations inherit the base expectation.
- `known` names the issue behind a known failure. It marks every layer.
  `factsKnown` marks AST, cursor, list, and dialect layers. `roundTripKnown`
  marks only generation. A passing known test fails and prints
  ``remove `known` `` in its title.
- `options` uses the planned test vocabulary. Helpers map it to current APIs.
- `refs` contains related known issues or Jira keys. `origin` records
  regression provenance.
- `validation` contains rule, modifier, scriptlet, or redirect expectations.
  Rule expectations support `ok`, `warning`, and `error` verdicts. `ok` also
  means that there are no warnings. An optional `message` checks a diagnostic
  substring. Rule expectations are rejected for rule types without a semantic
  check. Only network and scriptlet rules have one.
- `conversion` contains an AdGuard output array or an expected error. The
  optional `isConverted` field checks the conversion flag. Every returned rule
  is parsed again as AdGuard syntax.

A new fact key needs at least two cases. Otherwise, register its golden test
with `goldenFactKeys`. `defineCaseCatalog` checks every `spec` reference
against the matrix ids.

Current production errors have no codes. Target-coded seeds therefore remain
known failures with `KnownIssue.V6Architecture`, which adds the codes. These
cases add no production error taxonomy.

Current `SyntaxFlags` values map to `Common`, `AdGuard`, `UblockOrigin`, and
`AdblockPlus` only in `cases/_facts.ts` and test helpers. Production vocabulary
is unchanged.

## Known issues

A known wrong result stays in the tests as an expected failure. Its marker says
why the result is wrong. The `KnownIssue` enum in `known-issues.ts` has all
names, with a description of each. `known-issue-keys.json` maps every name to its
Jira key. No other file contains these keys.

TypeScript files use the enum member, such as `KnownIssue.LibraryDefect`. JSON
files and test titles use its value, such as `library-defect`. A wrong name in
TypeScript is a type error. The code that reads a JSON file rejects a wrong
name in it.

To add a marker:

1. Choose the name that describes the reason.
2. Add it where the failing check reads it:
   - `known`, `factsKnown`, or `roundTripKnown` of the case for a parser or
     generator check. These mark every configuration.
   - The same fields of the entry in `dialects` for a parser or generator check
     that fails only in some configurations. A marker of the case would also mark
     the configurations that pass, and those would fail.
   - `known` of the entry in `validation` for a validation check.
   - `conversion.known` for a conversion check.
   - For a test without a case, use `it.fails` and start the title with the name
     in brackets.
3. For a case under `cases/upstream/`, change the input of
   `scripts/build-syntax-matrix.ts` and run the script.

To remove a marker, fix the defect. The marked test then fails, and its title
asks to remove the marker. Delete the marker in the same PR. For a recorded
count, change or delete the entry in the JSON file.

Add a new name only for a reason that no existing name describes. Add the enum
member with a description, and its key to `known-issue-keys.json`.

If one Jira issue replaces another, change only `known-issue-keys.json`. If an
issue is split, add a name for every new issue and update the markers of the
defects that moved, because different defects can share a name.

## Compliance runners

The parsing runners run every case under seven configurations:

- `default`
- `adguard`
- `ubo`
- `abp`
- `adguard+ubo`
- `adguard+abp`
- `ubo+abp`

| Runner | Checks |
| --- | --- |
| `ast.test.ts` | Facts or coded errors through the AST API. |
| `cursor.test.ts` | Facts or errors through the structural-reader adapter. |
| `list.test.ts` | A rule alone and between two list items. |
| `roundtrip.test.ts` | Exact input or explicit whitespace output, or only a string return from generation. |
| `dialects.test.ts` | Declared overrides differ from the default; unlisted configurations inherit it. |
| `locations.test.ts` | Root ranges, fact ranges, and unlocated equivalence. |
| `semantics.test.ts` | Compatibility data, rule validation, and conversion. |

The current API cannot disable AdGuard. The `ubo` and `ubo+abp` adapters keep
AdGuard enabled. They disable only the available uBO or ABP options. Target
differences must use a known failure with `KnownIssue.V6Architecture`.

Tests registered through `registerComplianceTest` use
`[id] <configuration> <JSON input>` titles. Regression titles also contain
`[regression]`. A known title asks to remove the `known` marker.

`dialects.test.ts` is the exception: it registers one contract test per case
titled `[<id>] declares only overrides that differ from the default`, without a
configuration, JSON input, or `[regression]` marker. Its failures use plain
assertion messages instead of the full case diagnostics and reproduction
command, and `pnpm test:regression` does not select it.

Within the case and compliance code, only `helpers/parse.ts` and
`helpers/ranges.ts` touch the parser API. The other case helpers and all
runners go through those two modules.

## Matchers and diagnostics

Use these matchers:

- `toHaveFacts(expected)` compares a fact subset.
- `toThrowSyntaxError(input, { code, at })` checks a code and exact range.
- `toConvertTo(expected, { target })` compares generated conversion results.

A failure from a test registered through `registerComplianceTest` prints the
case id, layer, configuration, JSON input, and spec anchors. Error failures
also print expected and actual ranges with their substrings. Those failures
print this reproduction command:

```bash
pnpm vitest run test/compliance -t <id>
```

## Golden fixtures

`golden/ast.json` stores complete ASTs with and without locations.
`golden/facts.json` stores AST and cursor facts. `golden/ast.test.ts` and
`golden/facts.test.ts` compare literal values. They do not use snapshots.

Every node type with a producer has golden coverage. `CssAtRule`,
`CssAtRulePrelude`, and `UboSelector` have no producer in this tree. They are
the only excluded type discriminators. `Unknown` is not a produced node type.

Do not write snapshots outside `golden/`. Do not edit these fixtures to hide a
behavior change. Use the changelog guard for existing case expectations.

## Vitest projects

`default` runs ordinary tests in parallel. It contains no timing assertions.

`serial` runs these files in one fork with `--expose-gc`:

- `test/memory/`
- `test/resources/selector-complexity.test.ts`
- `test/filter-list/pipeline.test.ts`

The serial project never runs under coverage. `memory/retention.test.ts`
contains the retention checks. Allocation checks run in the `allocation`
project.

`complexity` runs `test/complexity/` and `test/perf/work-counts/`. It is the
only project with the source step counter.

`allocation` runs `test/perf/allocation/` in separate forks. Only this project
uses `--jitless`, a 256 MB semi-space, and a single-threaded GC without
incremental marking. These flags remove JIT-related heap changes and prevent GC
during stable samples.

The `default` and `complexity` projects share an eight-worker limit. Independent
files run in parallel. The serial files run afterward. The `allocation` project
runs last with two workers, because other load disturbs its samples.

An allocation check runs only after ten GC-free samples have identical byte
counts. Only the `default` project runs under coverage. Empty later categories
use `passWithNoTests` at the root until their owners add tests.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run all projects. It needs no build. |
| `pnpm test:unit` | Run unit-level test directories. |
| `pnpm test:integration` | Run contract-level test directories. |
| `pnpm test:e2e` | Run `test/e2e`. |
| `pnpm test:regression` | Select `[regression]` titles and fuzz regressions. |
| `pnpm test:coverage` | Run `default` with Istanbul coverage. |
| `pnpm test:api` | Build, then compare the exports with the snapshot and run the `tsd` type tests. |
| `pnpm test:api:update` | Build, then update the export snapshot after an intended change. |
| `pnpm test:corpus` | Check committed corpus samples, mutants, and padding. |
| `pnpm test:fuzz` | Run 20,000 fixed-seed mutation cases. |
| `pnpm test:grammar` | Run 5,000 generated cases per grammar family. |
| `pnpm test:dist:safety` | Build and run public-API safety checks on `dist`. |
| `pnpm test:packed:safety` | Run public-API safety checks on an unpacked tarball. |
| `pnpm test:smoke` | Check package imports, exports, types, and test-code stripping. |
| `pnpm test:package` | Check the packed tarball in an isolated offline consumer. |
| `pnpm lint:structure` | Run structure self-tests, baseline checks, and the orphan scan. |
| `pnpm lint:vocabulary` | Check that the generated vocabulary matches the compatibility tables. |
| `pnpm docs:drift` | Compare committed examples with the latest upstream documents. |
| `pnpm check:changelog-diff` | Check existing expectation changes against the PR base. |

Run only the deterministic resource checks with these commands:

```bash
pnpm vitest run --no-cache --project complexity
pnpm vitest run --no-cache --project allocation
```

`pnpm test:unit` runs the unit-level directories, such as `test/unit`,
`test/ast-utils`, `test/utils` and `test/api`. `package.json` has the full list.

`pnpm test:integration` runs the contract-level directories, such as
`test/compliance`, `test/converter`, `test/corpus` and `test/fuzz`.
`package.json` has the full list.

The unit, integration and e2e commands together cover every test directory, so
they add up to `pnpm test`.

Coverage includes `src/**/*.ts`. It excludes declarations and `src/testing/**`.
Reporters are `text-summary`, `json-summary`, `json`, and `html`.
`reportOnFailure` is enabled. No thresholds are set.

These commands add no CI workflow or Docker stage. `test:prod` runs
`test:package` after the existing smoke checks.

## State and equivalence checks

The checks compare fresh results. They never treat a corrupted result as the
expected value. Exact current counts live in `known-violations.json` beside
each suite. A higher or lower count fails. Change a count only in the PR that
fixes or reintroduces its defect.

| Suite | Checks |
| --- | --- |
| `state/capacity.test.ts` | Small capacities against the default ones, with and without growth. |
| `state/reuse.test.ts` | Order of the inputs, poisoning inputs and re-entrancy with a reused parser. |
| `memory/retention.test.ts` | Weak references and independent heap snapshots of retained text. |
| `equivalence/dialects.test.ts` | Results that depend on the accepted dialects, and those that do not. |
| `equivalence/list-errors.test.ts` | Error ranges of the rules of a list against those of single rules. |
| `equivalence/structural.test.ts` | Complete cosmetic cursor and materialization checks. |
| `equivalence/domain-modifiers.test.ts` | Values of the modifiers that take a list of domains. |
| `equivalence/list.test.ts` | A list against its lines parsed alone, with every line break and a byte order mark. |
| `equivalence/plain-network.test.ts` | Rules and lists with and without the fast path of plain network rules. |
| `converter/consistency.test.ts` | Converter: target, invariant, idempotence, adapter, list, and no-op checks. |
| `api/` | `tsd` types, misuse cases and error-code inputs. |

The retention test measures each scenario before the next parser call.

Run focused checks with these commands:

```bash
pnpm vitest run --project default test/state test/equivalence
pnpm vitest run --project default test/converter/consistency.test.ts
pnpm vitest run --project default test/api
pnpm vitest run --project serial test/memory/retention.test.ts
pnpm test:api
```

The export snapshot `test/api/export-surface.json` and the `tsd` tests check the
built package, so `pnpm test` does not include them. `pnpm test:api` always
builds first. `pnpm test:api:check` skips the build; `test:ci` uses it, because
CI builds in an earlier step. After an intended change of the exports run
`pnpm test:api:update` and review the diff.

The serial project never runs under coverage. Retention tests construct marker
strings from fragments. They join each marker only after reading the heap
snapshot, so the test itself does not retain the marker. `WeakRef` holds parser
objects and buffers, never strings.

## Package checks

Build before checking the tarball:

```bash
pnpm build
pnpm test:package
```

The command packs the package into a temporary directory. The tarball has the
version of `package.json`, or `0.0.0` if there is none. The lockfile of the
isolated consumer has the packages of the workspace lockfile that the tarballs
need. The consumer installs them with
`--ignore-scripts --offline --frozen-lockfile --trust-lockfile`.
The check covers these contracts:

- Tarball export targets, declarations, LICENSE, and forbidden files.
- No `src/testing`, `TestAccess`, test code, or `tsbuildinfo` in `dist`.
- ESM imports and CommonJS `require()` for every entry, compared with the full
  API snapshot. The comparison includes inherited static and prototype members,
  except those of native classes, which depend on the Node.js version.
  The seven current `require()` failures print as `KNOWN`.
- TypeScript 5.0.4 and the catalog compiler under `node16` and `bundler`, with
  `skipLibCheck: false`.
- Browser bundles for every entry. Node imports fail. Sizes are reports, not
  gates.
- Parse, generate, convert, walk, and clone behavior through the installed
  package.

Keep the temporary directory for diagnosis:

```bash
pnpm test:package -- --keep
```

The command uses only the local pnpm store. It does not use the network.

## Complexity and allocation checks

The complexity project checks linear shapes at 3,000, 6,000, and 12,000
repetitions. Every shape of one rule runs through the rule and list parsers, the
validator, the consumers of the AST, and `findNetworkRuleSeparatorIndex()`. A
shape of a list runs only through the list parser. Two consecutive `log2` ratios
must stay below `1.3`. `rule-ranges.test.ts` checks that `parseRange()` does not
read the other rules of a list. Each shape and parser entry also requires ten
identical counts at 3,000 repetitions. These checks do not read a clock. Only
`large-css-blocks.test.ts` measures time, because the counters do not see the work
inside a regular expression.

Record the counts and exponents without skipping any assertion:

```bash
rm -f /tmp/agtree-complexity.jsonl
AGTREE_COMPLEXITY_REPORT=1 \
AGTREE_COMPLEXITY_REPORT_FILE=/tmp/agtree-complexity.jsonl \
pnpm vitest run --no-cache --project complexity test/complexity/
```

Scriptlet arguments with many escaped quotes are copied in native string code,
so `test/perf/allocation/native-*.test.ts` checks their heap growth. Cursor read-path
allocation checks use `cursor-allocations` until cursor reads stop allocating.

The cursor workloads cover every string or array reader. They include present
and missing modifier values, empty domains, non-scriptlet bodies, and
multi-call scriptlet bodies. Reader spy tests check that the measured callbacks
call every required method.

Five interim datasets contain 10,000 rules each. They come from the committed
AdGuard Base and uBO fixtures. A mixed 10,000-rule dataset samples all five
families for the cursor and AST allocation checks. The comparison and benchmark
tools will supply the final frozen datasets. The baseline file also stores each dataset digest.

Work counts have a +2% budget. Cursor and AST allocation totals have a +5%
budget. Both gates require ten identical runs. A report-only run keeps those
determinism checks but skips the baseline comparisons.

Create a work-count report with:

```bash
rm -f /tmp/agtree-work.jsonl
AGTREE_PERF_REPORT=1 \
AGTREE_PERF_REPORT_FILE=/tmp/agtree-work.jsonl \
pnpm vitest run --no-cache --project complexity test/perf/work-counts/
```

Create an allocation report with:

```bash
rm -f /tmp/agtree-allocation.jsonl
AGTREE_PERF_REPORT=1 \
AGTREE_PERF_REPORT_FILE=/tmp/agtree-allocation.jsonl \
pnpm vitest run --no-cache --project allocation
```

Review the JSONL records before updating `perf/perf-baselines.json`. Include a
reason for an increased baseline in the change description. Do not update a
baseline to hide a regression.

## Structure check triage

`scripts/structure-config.ts` defines the target import matrix and entry closures.
`structure-path-map.json` assigns every current source file to its target path,
action, and owning issue. `structure-baseline.json` contains only current
violations. Each baseline violation has an owning issue. Both files use the
names from `test/known-issues.ts`.

The output has these categories:

- `KNOWN` reports a baseline violation without failing.
- `NEW` fails for a violation outside the baseline. Fix the import or structure.
  Do not add a new baseline entry in report mode.
- `STALE` fails when a fix makes a baseline entry obsolete. Remove that entry
  in the same change.
- `NOVEL-ORPHAN` fails for an unreachable file without an owning later issue.
  Delete the file or correct its mapping and entry references.

Rule L4 reports import cycles. A file cycle is one violation. For directories
every import that belongs to a cycle of any length is its own violation, for
example `directory cycle edge: parser -> utils`. A new import into an existing
cycle is therefore `NEW`.

An unmapped file fails rule L1. Add its current path, target path, action, and
owning issue to the path map. A stale path-map entry also fails. The self-test
covers every rule, baseline lifecycle, and orphan classification.

## Corpus and fuzz safety net

Ordinary corpus, mutation, and grammar commands are deterministic and offline.
`pnpm test` runs the same checks on `src`. None of these checks measures time.

Use these commands for focused checks:

```bash
pnpm test:corpus
pnpm test:corpus --limit 20
pnpm test:fuzz
pnpm test:fuzz --seed 1 --case 0
pnpm test:grammar --family lenient --seed 1 --case 0
```

The corpus command checks six option sets. It covers the committed fixtures,
5,000-line stratified samples, 13 edits per sample, and padding variants. Its
expected rejections include a source hash. A changed error or source hash needs
review. A run with `--limit` reports only new problems. It cannot find stale
expectations.

The selected parser currently ignores `raws`. Raw-source preservation is not a
passing feature. The raw-list oracle checks the case contract and records
exact known failures under `RAW-MISSING` and `RAW-GENERATION`.

The mutation command uses seed 1 and 20,000 cases by default. Case `i` uses
`hash(seed, i)`, so a reported seed and case reproduce the input. Single-case
replay also restores earlier parser state without reporting earlier cases.
`--long` reports new signatures and AGTree 4.2.1 differences. A trailing-`\r`
difference is intentional. Treat BOM and leading-whitespace differences as
regressions.

The grammar command covers seven families: network, cosmetic, comment, host,
large-body, lenient, and cross-family. Ordinary mode runs 5,000 cases per
family. It checks 12 network patterns, 75 modifier forms, 23 cosmetic forms,
and 11 comment forms. The large-body family exceeds 1,024 tokens. The lenient
family uses `fast-check` only for regex values and regex shrinking.

Long modes are explicit commands:

```bash
pnpm test:fuzz --long --seed 20261215
pnpm test:fuzz --long --minutes 30 --seed 20261215
pnpm test:grammar --long --seed 20261215
```

Long mutation mode defaults to five minutes and includes the long grammar run.
Long grammar mode runs 200,000 cases per family. Use `--cases <n>` for a finite
long-mode smoke run. The previous-release comparison is report-only.

## Built-package safety

Run `pnpm test:dist:safety` to build `dist` and compare every public per-input
oracle against source. After a build, use these focused targets:

```bash
pnpm test:dist:corpus
pnpm test:dist:fuzz
pnpm test:dist:grammar
```

Run `pnpm test:packed:safety` to pack AGTree, unpack the tarball, and run the
same targets against the packed files. Each target runs source and built
checks in separate processes. It compares keyed outcome hashes for verdicts,
errors, ASTs, facts, generated text, violations, and subparser outcomes.

Corpus checks cover all six option sets, including raw-list checks. Mutation
checks cover 20,000 cases and 30 zero-width probes. Grammar checks cover
30,000 cases in six public families. The source-only forced-builder
cross-family check remains in `pnpm test` and `pnpm test:grammar`.

Before release, run the built-package checks and a 30-minute long run:

```bash
pnpm build
pnpm test:prod
pnpm tgz
tar -tf agtree.tgz
pnpm test:dist:safety
pnpm test:packed:safety
pnpm test:fuzz --long --minutes 30 --seed <yyyymmdd>
```

`test:prod` includes lint, smoke tests, type checks, and all Vitest projects.
The smoke tests run against `dist`. Confirm that the tarball contains every
published entry and declaration target. Confirm that it contains no `src/`,
`test/`, or `testing/` code. Remove `agtree.tgz` after the inspection.

The documentation matrix and the explicit networked `docs:drift` command add no CI workflow or Docker stage.

## Safety-net follow-up

`test:corpus --full` is a separate mode for pinned downloaded corpora. The
comparison tools will add its cache integration. It currently reports
`infra-unavailable` and makes no network request.

## Triage a safety-net failure

1. Read the family, seed, case index, option set, and JSON input in the report.
2. Replay mutation cases with `pnpm test:fuzz --seed <seed> --case <index>`.
3. Replay grammar cases with `pnpm test:grammar --family <family> --seed <seed>
   --case <index>`.
4. Use `--shrink` in a long run to retain the same signature with less input.
5. Add a self-contained record under `fuzz/regressions/` for a fixed defect.
6. Add parser-semantic findings to `cases/` with `origin` and the known
   issue.
7. Keep current defects in `invariants/known-violations.json`. Higher and lower
   counts both fail.
8. Review `known-signatures.json` changes. A new signature needs triage and an
   owning issue.
9. Run `pnpm lint` and `pnpm test` after the change.

Update baselines only after reviewing the changed behavior:

```bash
pnpm test:corpus --write-baselines
pnpm test:fuzz --write-baselines
pnpm test:grammar --write-baselines
```

Baseline writers require the complete ordinary run. They reject limited and
long runs. Do not edit expected errors or known counts to hide a new defect.

## Changelog guard

Run the guard locally on a case PR when existing expectations change:

```bash
pnpm check:changelog-diff
```

The default base is `origin/release-wip/agtree-v6`. Use another base when
needed:

```bash
pnpm check:changelog-diff -- --base <ref>
```

`GITHUB_BASE_REF` supplies the base when `--base` is absent. The command needs
git history and compares the merge base with the working tree, so uncommitted
edits are checked too. It is a local, PR-only command; nothing in CI runs it
and it does not run in the Docker test stage.

Added cases are exempt. Removed cases and changed existing expectations need
a `packages/agtree/CHANGELOG.md` diff. So does a change of the code of an
existing `test/cases/dialects/_sets.ts`, whose functions create expectations.
Metadata-only changes to `known`, `refs`, and `origin` are exempt.

There is one exception. Do not add a changelog entry if the behavior of the
package stays the same. For example:

- only a wrong expectation is corrected,
- a duplicate case is removed, or
- `_sets.ts` gets a new helper and no expectation changes.

The guard still fails and lists the changes. Name them in the PR description,
with the reason.

## Placement rules

Use these destinations for new tests:

- Meaning of one input: a case under `cases/`.
- Property of every input: an invariant under `invariants/`.
- Tokenizer or fragment behavior: `unit/`.
- Internal buffer layout: `unit/structural/` only.
- Instance state and limits: `state/`.
- Exports, types, misuse, and errors: `api/`.
- Conversion and validation: their respective directories.
- Work and allocation: `complexity/` or `perf/`.
- New node type: `golden/`.

Do not add tests only to increase coverage. Do not duplicate one input across
unrelated layers. Shared compliance cases are the intended exception.

Keep known-issue names in `known` or `refs`. A direct `it.fails` contract may
use the `[<name>]` form, such as `[library-defect]`.

## Test-only access

`src/testing/index.ts` provides `poison`, independent capacity overrides, and
module-specific `TestAccess` objects. Each object has an `@internal` export in
a non-entry production module. The build strips these exports. Do not split
singleton modules before their owning tasks.

Production files under `src/` cannot import `**/testing`. ESLint enforces this
rule. `tsconfig.build.json` excludes `src/testing/**` and enables
`stripInternal`. Smoke tests check that no testing output reaches `dist`.
Poisoning, re-entrancy, and retention tests run on `src` only.

## Initial end-to-end scenarios

`e2e/parsing.test.ts` covers list generation from parsed rules, a scanner
compile loop, and fresh one-shot parsing from a scanner callback.

## Documentation matrix and drift

`fixtures/doc-examples.json` stores reviewed rule examples and source metadata.
`compliance/sources.json` stores pinned revisions, text hashes, and headings.
`compliance/syntax-matrix.json` links each documented construct to real case
ids. Its `supported-defective` rows have known cases and individual release
notes. A `supported-missing-test` row has no case for the documented behavior,
and its `missingCoverage` field names what is missing.

The following commands fetch the pinned sources and regenerate their outputs:

```bash
pnpm tsx scripts/extract-doc-examples.ts
pnpm tsx scripts/build-syntax-matrix.ts
```

Do not edit generated files directly. Run extraction twice and compare the
outputs before committing. The builder also regenerates `upstream/docs` and
`upstream/matrix` cases from the reviewed manifests in `scripts/`. It fails when
two cases with the same input expect different things.

### Example review

`scripts/doc-example-reviewed-roles.json` lists the reviewed examples by source
and id, with their role. An example that is new, or whose role changed, is
`unreviewed`, and `compliance/doc-examples.test.ts` fails until it is added to
the list. The extraction command prints the ids to review. The initial list
accepts the examples of the first import together. It is not a record of a
separate review of each one.

`scripts/doc-example-known-defects.ts` names the checks that fail for an example:
`parse`, `type`, `roundTrip`, or `validator`. Only these checks are known
failures. Every other check of the example must pass.

### Pinned sources

Documents from Git are pinned to a commit. The two Adblock Plus pages `ABP` and
`ABPS` are pinned to a Wayback Machine copy with the same normalized text. The
archive often refuses requests from scripts. The command then reads the live
page, and the stored hash still has to match. If the live page has changed, save
the archived page as `<id>.html` and pass its directory with `--source-dir`.

No archived copy matches the pinned text of `ABPO`, so its pin is the live page
and the stored hash. If that page changes, the pinned commands fail for `ABPO`
until its text is reviewed and the hash is updated.

Pinned commands load `compliance/sources.json` before reading source content.
They reject revision mismatches and normalized text hash mismatches. HTML is
normalized before its hash check. Use `--registry <path>` to select another
registry. Extraction also accepts `--source <id>`. Targeted extraction requires
explicit `--output` and `--sources-output` paths. Both output paths must refer
to different files.

Run this networked command before each release:

```bash
pnpm docs:drift
```

The drift command compares exact rule texts with the latest upstream documents.
It reports `added`, `removed`, `changed`, and `moved` examples. Changed pairs
use Levenshtein similarity of at least 0.6 within one anchor. Additions need
review. Other drift types do not change the exit code by default.

Use these options when needed:

```bash
# Reject unreviewed additions.
pnpm docs:drift -- --fail-on-added

# Check one source.
pnpm docs:drift -- --source KB

# Verify pinned documents with local normalized Markdown files.
pnpm docs:drift -- --pinned --source-dir <directory>
```

A source directory contains one `<id>.md` file per selected source, or a saved
`<id>.html` page for `ABP`, `ABPS`, and `ABPO`. Local files
make the command offline. Ordinary tests never fetch documents.

## Triage

1. Run the documented command for the failing layer.
2. Use the case id with `pnpm vitest run test/compliance -t <id>`.
3. Read the configuration, input, spec anchors, and source ranges.
4. Keep a current defect as a known failure, see [Known issues](#known-issues).
5. Remove `known` in the same change that fixes the defect.
6. Run `pnpm check:changelog-diff` before submitting a case change.
7. Run `pnpm lint` and `pnpm test` before submitting the PR.

Do not weaken an expectation to make a test pass. Put syntax expectations in
`cases/`, not in the corpus or fuzz baselines.
