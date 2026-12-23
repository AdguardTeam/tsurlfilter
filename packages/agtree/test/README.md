# AGTree test architecture

The behavior cases, the compliance runners, and the documentation matrix
describe the expected syntax. The older tests stay next to them until they are
migrated. Rows marked as planned below have no tests yet.

Run every command from `packages/agtree/`. Ordinary commands are deterministic
and work offline.

## Layout

| Path | Contents |
| --- | --- |
| `cases/` | Literal behavior cases and their schema. |
| `compliance/` | Seven runners over the shared cases. |
| `golden/` | Literal full-AST and fact fixtures. |
| `unit/` | Unit tests and architecture self-tests. |
| `api/` | Planned public API, type, misuse, and error tests. |
| `converter/` | Conversion tests. |
| `validator/` | Validation tests. |
| `compatibility-tables/` | Compatibility-data tests. |
| `e2e/` | End-to-end parser scenarios. |
| `package/` | Package checks (planned). |
| `state/` | Instance-state checks (planned). |
| `invariants/` | Invariants (planned). |
| `fuzz/` | Fixed-seed fuzz and regressions (planned). |
| `complexity/` | Instrumented complexity checks (planned). |
| `perf/` | Work and allocation checks (planned). |

`cases/network/`, `cases/cosmetic/`, `cases/comment/`, and `cases/errors/`
contain seed cases. `cases/upstream/matrix.cases.ts` contains generated
name-level cases. `cases/upstream/docs.cases.ts` contains generated edge cases.
Run `pnpm tsx scripts/build-syntax-matrix.ts` to update both files. The
`corelibs-derived.cases.ts` group must never contain CoreLibs material. Each
future case in that file needs a confidentiality review.

`unit/structural/` is the only permitted home for internal buffer assertions.
The global placement lint is not enabled yet. Existing coupled tests remain in
place until they are migrated.

## Case format

Use `defineCases` and `satisfies Case`. `defineCaseCatalog` checks all groups.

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
            known: 'AG-63806',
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
- `known` contains the Jira key of the fixing issue. It marks every layer.
  `factsKnown` marks AST, cursor, list, and dialect layers. `roundTripKnown`
  marks only generation. A passing known test fails and prints
  ``remove `known` `` in its title.
- `options` uses the planned test vocabulary. Helpers map it to current APIs.
- `refs` contains related Jira keys. `origin` records regression provenance.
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
known failures tied to `AG-63806`.

Current `SyntaxFlags` values map to `Common`, `AdGuard`, `UblockOrigin`, and
`AdblockPlus` only in `cases/_facts.ts` and test helpers. Production vocabulary
is unchanged.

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
differences must use a known failure tied to `AG-63806`.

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

Every node type with a producer has golden coverage. `ConfigNode`,
`ConfigCommentRule`, and `UboSelector` have no producer in this tree. They are
the only excluded type discriminators. `Unknown` is not a produced node type.

Do not write snapshots outside `golden/`. Do not edit these fixtures to hide a
behavior change. Use the changelog guard for existing case expectations.

## Vitest projects

`default` runs tests in parallel. It contains no timing assertions.

`serial` runs these existing files in one fork with `--expose-gc`:

- `test/memory/`
- `test/resources/selector-complexity.test.ts`
- `test/filter-list/pipeline.test.ts`

The serial project never runs under coverage.

`complexity` is reserved for a step counter, which does not exist yet. Empty
categories use `passWithNoTests` at the root until they get tests.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run all projects. |
| `pnpm test:unit` | Run unit-level test directories. |
| `pnpm test:integration` | Run contract-level test directories. |
| `pnpm test:e2e` | Run `test/e2e`. |
| `pnpm test:regression` | Select `[regression]` titles in `test/compliance`. |
| `pnpm docs:drift` | Compare committed examples with the latest upstream documents. |
| `pnpm test:coverage` | Run `default` with Istanbul coverage. |
| `pnpm test:smoke` | Check package imports, exports, types, and test-code stripping. |
| `pnpm check:changelog-diff` | Check existing expectation changes against the PR base. |

`pnpm test:unit` runs `test/unit`, `test/ast-builder`, `test/ast-utils`,
`test/css`, `test/tokenizer`, `test/utils`, `test/errors`, `test/helpers`, and
`test/buffer-growth.test.ts`.

`pnpm test:integration` runs `test/compliance`, `test/converter`,
`test/validator`, `test/compatibility-tables`, `test/generator`,
`test/walker`, `test/golden`, `test/parser`, `test/filter-list`,
`test/memory`, `test/resources`, and `test/differential`.

The unit, integration and e2e commands together cover every test directory, so
they add up to `pnpm test`.

Coverage includes `src/**/*.ts`. It excludes declarations and `src/testing/**`.
Reporters are `text-summary`, `json-summary`, `json`, and `html`.
`reportOnFailure` is enabled. No thresholds are set.

The documentation checks add no CI workflow or Docker stage.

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
a `packages/agtree/CHANGELOG.md` diff. Metadata-only changes to `known`,
`refs`, and `origin` are exempt.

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

Keep issue keys in `known` or `refs`. A direct `it.fails` contract may use the
`[<key>]` form.

## Test-only access

`src/testing/index.ts` provides `poison` and
independent minimal capacity overrides. Later owning tasks add module-specific
`TestAccess` objects. Do not split singleton modules before those tasks.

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
4. Keep a current defect as a known failure with its fixing Jira key.
5. Remove `known` in the same change that fixes the defect.
6. Run `pnpm check:changelog-diff` before submitting a case change.
7. Run `pnpm lint` and `pnpm test` before submitting the PR.

Do not weaken an expectation to make a test pass.
