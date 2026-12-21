# AGTree test architecture

Stage A defines behavior cases, compliance runners, and test projects. It does
not migrate the existing tests. Stage B adds the documentation matrix and
corpus. Stage C adds the safety-net checks. Stage D migrates the old tests.

Run every command from `packages/agtree/`. Ordinary commands are deterministic
and work offline.

## Layout

| Path | Contents |
| --- | --- |
| `cases/` | Literal behavior cases and their schema. |
| `compliance/` | Six runners over the shared cases. |
| `golden/` | Literal full-AST and fact fixtures. |
| `unit/` | Unit tests and architecture self-tests. |
| `api/` | Planned public API, type, misuse, and error tests. |
| `converter/` | Conversion tests. |
| `validator/` | Validation tests. |
| `compatibility-tables/` | Compatibility-data tests. |
| `e2e/` | End-to-end parser scenarios. |
| `package/` | Stage C package checks. |
| `state/` | Stage C instance-state checks. |
| `invariants/` | Stage C invariants. |
| `fuzz/` | Stage C fixed-seed fuzz and regressions. |
| `complexity/` | Stage C5 instrumented complexity checks. |
| `perf/` | Stage C5 work and allocation checks. |

`cases/network/`, `cases/cosmetic/`, `cases/comment/`, and `cases/errors/`
contain seed cases. `cases/upstream/` contains empty Stage B groups. Its
`corelibs-derived.cases.ts` group must never contain CoreLibs material. Each
future case in that file needs a confidentiality review.

`unit/structural/` is the only permitted home for internal buffer assertions.
The global placement lint belongs to Stage D. Stage A does not enable it.
Existing coupled tests remain in place until Stage D.

## Case format

Use `defineCases` and `satisfies Case`. `defineCaseCatalog` checks all groups.

```ts
const cases = [{
    id: 'cos-scriptlet-ubo-001',
    input: 'example.com##+js(set-constant, a, 1)',
    spec: ['ubo:scriptlet-injection'],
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
- `error` contains `{ code, at }`. `at` must occur in `input`.
- `loc` contains `[substring, occurrence]`. Positive occurrences start at one.
  Negative occurrences count from the end. Numeric offsets are forbidden.
- `roundTrip` is `exact`, `whitespace`, or `none`. The default is `exact`.
- `roundTripOutput` is required for `whitespace` and rejected for `exact` or
  `none`. It encodes permitted separator changes without normalizing quoted
  arguments, regular expressions, metadata, or other literal contents.
- `dialects` contains only configurations with different expectations. Other
  configurations inherit the base expectation.
- `known` contains the Jira key of the fixing issue. It is allowed on a case or
  a dialect override. A passing known test fails and its title asks to remove
  the `known` marker.
- `options` uses the planned test vocabulary. Helpers map it to current APIs.
- `refs` contains related Jira keys. `origin` records regression provenance.

A new fact key needs at least two cases. Otherwise, register its golden test
with `goldenFactKeys`. Matrix reference checks activate when Stage B supplies
`specIds`.

Current production errors have no codes. Target-coded seeds therefore remain
known failures tied to `AG-63806`. Stage A adds no production error taxonomy.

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

Use these Stage A matchers:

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

The serial project never runs under coverage. Stage C will add retention and
allocation checks there.

`complexity` is the only project reserved for the Stage C5 step counter. No
step counter exists in Stage A. Empty later categories use `passWithNoTests`
at the root until their owners add tests.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run all projects. |
| `pnpm test:unit` | Run unit-level test directories. |
| `pnpm test:integration` | Run contract-level test directories. |
| `pnpm test:e2e` | Run `test/e2e`. |
| `pnpm test:regression` | Select `[regression]` titles in `test/compliance`. |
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

Stage B and Stage C will add corpus, fuzz, package, browser, and drift
commands. Stage A does not add those commands. It also adds no CI workflow or
Docker stage.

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
`refs`, and `origin` are exempt. This internal Stage A work needs no changelog
entry.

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
`[<key>]` form. Stage D owns migration of old issue keys and coupled tests.

## Test-only access

`src/testing/index.ts` contains the Stage A scaffold. It provides `poison` and
independent minimal capacity overrides. Later owning tasks add module-specific
`TestAccess` objects. Do not split singleton modules before those tasks.

Production files under `src/` cannot import `**/testing`. ESLint enforces this
rule. `tsconfig.build.json` excludes `src/testing/**` and enables
`stripInternal`. Smoke tests check that no testing output reaches `dist`.
Poisoning, re-entrancy, and retention tests run on `src` only.

## Initial end-to-end scenarios

`e2e/parsing.test.ts` covers list generation from parsed rules, a scanner
compile loop, and fresh one-shot parsing from a scanner callback.

## Triage

1. Run the documented command for the failing layer.
2. Use the case id with `pnpm vitest run test/compliance -t <id>`.
3. Read the configuration, input, spec anchors, and source ranges.
4. Keep a current defect as a known failure with its fixing Jira key.
5. Remove `known` in the same change that fixes the defect.
6. Run `pnpm check:changelog-diff` before submitting a case change.
7. Run `pnpm lint` and `pnpm test` before submitting the PR.

Do not weaken an expectation to make a test pass. Stage B owns exhaustive
syntax cases. Stage C owns corpus, fuzz, state, complexity, and package checks.
Stage D owns migration and global internal-buffer lint enforcement.
