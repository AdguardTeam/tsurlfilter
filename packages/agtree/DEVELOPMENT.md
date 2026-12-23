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
