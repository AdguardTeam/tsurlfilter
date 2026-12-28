# AGENTS.md

## Project Overview

`@adguard/agtree` is a universal adblock filter list parser that produces a
detailed Abstract Syntax Tree (AST). It supports parsing, generating,
converting, and validating filter rules across multiple adblocker syntaxes
(AdGuard, uBlock Origin, ABP, etc.). It also includes compatibility tables
and a rule converter for translating rules between syntaxes.

## Technical Context

- **Language/Version**: TypeScript (ESM-only output), Node.js (see the root
  `engines.node`)
- **Primary Dependencies**: `zod` (schema validation), `tldts` (domain
  parsing), `is-ip`, `sprintf-js`, `camelcase-keys`, `clone-deep`,
  `glob-to-regexp`. `@adguard/css-tokenizer` is a devDependency only: the
  package ships its own CSS tokenizer, and the external one is only used by a
  unit test.
- **Build Toolchain**: Rollup (with `@rollup/plugin-swc`), `tsc` + custom
  `transform-dts.ts` script for type declarations
- **Testing**: Vitest (with `@vitest/coverage-istanbul`)
- **Linting**: ESLint (airbnb-typescript base), `eslint-plugin-jsdoc`,
  markdownlint
- **Output Format**: ESM only (`dist/index.js`), type declarations
  (`dist/types/`)
- **Target Platform**: Node.js and browser environments
- **Project Type**: Package inside the `tsurlfilter` pnpm monorepo
- **Multiple export paths**: `.` (main), `./parser`, `./generator`,
  `./converter`, `./utils`, `./walker`, `./compat` (the deprecated v4 shim;
  `./parser` re-exports it as well for consumers of the legacy parser API)

## Project Structure

```text
packages/agtree/
├── contract/                   # Declarations of the 6.0.0 API, not implemented or exported yet
├── src/
│   ├── index.ts                # Main public API barrel
│   ├── limits.ts               # Hard limits of the parser buffers
│   ├── version.ts              # Package version constant
│   ├── ast/                    # Schema of the 6.0.0 AST (not built yet), predicates and logical expressions
│   ├── ast-builder/            # Creates AST nodes from the offsets of the structural parser
│   ├── ast-utils/              # AST manipulation utilities
│   ├── compat/                 # Parser API of version 4
│   ├── compatibility-tables/   # Adblock syntax compatibility data
│   ├── converter/              # Rule converter (between syntaxes)
│   ├── cursor/                 # Scanner of filter lists without an AST
│   ├── errors/                 # Error types
│   ├── filter-list/            # Barrel of the filter list scanner and parser
│   ├── generator/              # AST-to-string code generator
│   ├── nodes/                  # AST node type definitions
│   ├── options/                # Parse options
│   ├── parser/                 # Filter list parser, parsers of rule fragments, public parser barrel
│   ├── shared/                 # Helpers without knowledge of filter rules
│   ├── structural/             # Structural parsers, which write offsets
│   ├── tokenizer/              # Tokenizer utilities
│   ├── testing/                # Test-only access, excluded from builds
│   ├── utils/                  # Public utility barrel (`index.ts`, not for imports in `src/`) and helpers
│   ├── validator/              # Rule validator
│   ├── vocabulary/             # Names and markers of the syntaxes, products, checks of modifiers
│   │   └── generated/          # Data from the compatibility tables, written by a script
│   └── walker/                 # AST traversal
├── test/                       # Cases, compliance, goldens, unit, API and e2e tests
├── scripts/                    # Build scripts (transform-dts, compatibility-tables-wiki, etc.)
│   └── vocabulary/             # Generator of `src/vocabulary/generated/`
├── typings/                    # Custom type declarations
├── dist/                       # Build output (gitignored)
├── rollup.config.ts            # Rollup build config
├── rollup.plugins.ts           # Shared Rollup plugin helpers
├── vitest.config.ts            # Vitest config
├── .eslintrc.cjs               # ESLint config
├── .markdownlint.json          # Markdownlint config
├── tsconfig*.json              # TypeScript configs (base, bench, build, contract, main, mjs)
└── package.json
```

## Build And Test Commands

- `pnpm build` — full build: clean, build metadata, build compatibility tables
  wiki, bundle via Rollup, emit types
- `pnpm test` — run all Vitest projects offline (no cache, no build needed)
- `pnpm test:unit` — run unit-level test directories
- `pnpm test:integration` — run all test directories except unit and end-to-end tests
- `pnpm test:e2e` — run end-to-end parser tests
- `pnpm test:regression` — run tests with `[regression]` in the title from
  `test/compliance` and `test/fuzz/regressions`
- `pnpm test:corpus` — check committed corpus samples, mutants, and padding
- `pnpm test:fuzz` — run 20,000 fixed-seed mutation cases
- `pnpm test:grammar` — run 5,000 generated cases per grammar family
- `pnpm test:dist:safety` — build and run public-API safety checks on `dist`
- `pnpm test:packed:safety` — run public-API safety checks on an unpacked tarball
- `pnpm test:coverage` — run the default project with Istanbul coverage
- `pnpm test:smoke` — run smoke tests (ESM import + exports validation + build stripping)
- `pnpm test:api` — build, then compare the exports with the committed snapshot
  and run the `tsd` type tests
- `pnpm test:api:update` — build, then update the export snapshot after an
  intended change
- `pnpm test:package` — check the packed tarball in an isolated offline consumer
- `pnpm generate:vocabulary` — write `src/vocabulary/generated/` from the
  compatibility tables
- `pnpm docs:drift` — compare committed documentation examples with the latest
  upstream documents. Use `--pinned` for pinned revisions.
  Use `--fail-on-added` to reject unreviewed additions
- `pnpm check:changelog-diff` — check existing case expectation changes against the PR base
- `pnpm lint` — run ESLint, TypeScript type checking (including benchmarks),
  structure checks, vocabulary check, and markdownlint
- `pnpm lint:code` — run ESLint only
- `pnpm lint:types` — run TypeScript type checking only
- `pnpm lint:types:mjs` — type-check the plain `.mjs` modules through their JSDoc
- `pnpm lint:structure` — check imports between source directories and find
  unused source files
- `pnpm lint:vocabulary` — check that `src/vocabulary/generated/` matches the
  compatibility tables
- `pnpm lint:md` — run markdownlint only

## Contribution Instructions

You MUST follow the following rules for EVERY task that you perform:

- You MUST verify your changes pass `pnpm lint` (ESLint + type checking +
  structure checks + vocabulary check + markdownlint) before completing a task.

- You MUST run `pnpm test` to verify your changes do not break existing
  functionality.

- Run `pnpm generate:vocabulary` after a change in
  `src/compatibility-tables/modifiers/` and commit the result. Do not edit
  `src/vocabulary/generated/` by hand.

- Run `pnpm check:changelog-diff` when a PR changes existing case
  expectations or `test/cases/dialects/_sets.ts`. Such changes need a
  `CHANGELOG.md` diff, unless the behavior of the package stays the same: see
  [Changelog guard](test/README.md#changelog-guard). The default base is
  `origin/release-wip/agtree-v6`.
  Nothing in CI runs this guard, so it is a local check against the working
  tree rather than an enforced gate.

- For user-visible changes, update `CHANGELOG.md` in the `Unreleased` section.
  Add entries to the appropriate subsection (`Added`, `Changed`, or `Fixed`);
  do not create duplicate subsections. Internal test architecture changes need
  no changelog entry.

- Since `@adguard/agtree` is a dependency of `@adguard/tsurlfilter`,
  `@adguard/tswebextension`, and `@adguard/dnr-rulesets`, consider updating
  their changelogs when making breaking or behavioral changes.

## Code Guidelines

### I. Architecture

1. **Multiple export paths.** The package exposes subpath exports for `parser`,
   `generator`, `converter`, `utils`, `walker`, and `compat` in addition to the
   main entry point. `./compat` is the home of the v4 compat shim (deprecated;
   also re-exported from the package root and from `./parser` for consumers of
   the legacy parser API). New public API MUST be exported through the
   appropriate barrel file.

   **Rationale**: Allows consumers to import only the functionality they need,
   enabling tree-shaking.

2. **Compatibility tables are data-driven.** The `src/compatibility-tables/`
   directory contains structured data describing which adblocker syntaxes
   support which features. This data is used by the converter and validator.

   **Rationale**: Centralizes syntax compatibility knowledge for consistent
   rule conversion and validation.

3. **Parser → AST → Generator round-trip.** The parser produces an AST that
   the generator can serialize back to a string. Round-trip fidelity is a
   design goal.

   **Rationale**: Enables lossless rule transformations and conversions.

### II. Code Quality Standards

1. **JSDoc is required** on all exported functions, classes, and types.
   Interface properties in `src/` MUST have JSDoc comments. Tests and tooling
   scripts document interface properties only where the description adds
   information.

   **Rationale**: Enforced for source code by `eslint-plugin-jsdoc`; tests and
   tooling scripts keep the same JSDoc requirements except for interface
   properties.

2. **TypeScript strict mode** is enabled. Code MUST compile cleanly under
   `pnpm lint:types`.

3. **Markdown files** MUST pass markdownlint checks (`pnpm lint:md`).

### III. Testing Discipline

1. **Smoke tests** validate that the published package can be imported as ESM
   and that all declared exports resolve correctly. Located in `test/smoke/`.
   They also verify that `src/testing/` is absent from `dist`.

   **Rationale**: Catches packaging regressions before publishing.

2. **Coverage** uses `@vitest/coverage-istanbul`. Run `pnpm test:coverage`.
   Only the `default` project runs under coverage. The `serial` project never
   runs under coverage.

3. **Vitest projects** separate parallel and serial work. `default` contains no
   timing assertions. `serial` runs `test/memory/`,
   `test/resources/selector-complexity.test.ts`, and
   `test/filter-list/pipeline.test.ts` in one fork with `--expose-gc`.
   `complexity` is the only project with the source step counter.

4. **Behavior cases** live under `test/cases/` and use `defineCases`.
   Compliance runners live under `test/compliance/`. Within that code, only
   `test/helpers/parse.ts` and `test/helpers/ranges.ts` touch the parser API.
   Read [test/README.md](test/README.md) before changing the case format.

5. **Test placement** keeps internal buffer assertions in
   `test/unit/structural/`. The global internal-buffer lint is not enabled
   until the remaining coupled tests are migrated.

6. **Test-only access** lives in `src/testing/`. Production files must not
   import it. The build excludes it and strips internal declarations. Do not
   split module singletons before their owning tasks.

7. **Ordinary safety-net checks** must stay offline and deterministic. Long
   fuzz and grammar modes are explicit commands. Run dist and packed-tarball
   checks for release verification. Follow [test/README.md](test/README.md)
   for seed replay, baselines, release targets, and triage.
