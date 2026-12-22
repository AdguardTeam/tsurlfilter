# Development

This guide covers the development workflow for benchmarks, which are now
**co-located** inside the libraries they measure as `test/**/*.bench.ts`.

## Prerequisites

- **Node.js**: see the root `engines.node`
- **pnpm**: v10 (managed via the monorepo root)
- **Playwright**: required for browser benchmarks (`pnpm bench:browser`),
  Chromium and Firefox

## Getting Started

### Clone the Repository

The benchmarks live inside the `tsurlfilter` monorepo:

```bash
git clone https://github.com/AdguardTeam/tsurlfilter.git
cd tsurlfilter
```

### Install Dependencies

From the **monorepo root**:

```bash
pnpm install
```

## Available Benchmarks

| Package | Benchmark file(s) | What it measures |
|---------|-------------------|------------------|
| `agtree` | `test/parser.bench.ts`, `test/converter.bench.ts` | AGTree parse/convert vs `agtree-v4` and `agtree-v5`, over a small inline rule set (Node + Chromium/Firefox) |
| `agtree` | `test/parse-fixture.bench.ts` | Full filter-list parse vs `agtree-v4` over `test/fixtures/ag-base.txt` |
| `agtree` | `test/converter-fixture.bench.ts` | Whole-list and per-rule conversion vs `agtree-v4` over `test/fixtures/ubo-filters.txt` (Node + Chromium/Firefox) |
| `agtree` | `test/families.bench.ts` | Opt-in parse, location, generation, and structural matrix over frozen family datasets (Node only) |
| `css-tokenizer` | `test/tokenizer.bench.ts` | Tokenizer vs `css-tree`, `@csstools/*`, `parse-css`, `csslex` |
| `tsurlfilter` | `test/engine/*.bench.ts` | Engine startup (network/cosmetic/engine) vs `tsurlfilter-v3`, engine init vs `tsurlfilter-v6`; request matching over the committed request corpus |

All benchmarks use Vitest 5's `test(({ bench }) => …)` context-fixture API.
An A/B comparison must use the shared `InterleavedBenchmark` helper. The helper
warms every variant, measures rotating rounds by chunk minima, and sends the
measured durations to `bench()` with an observable checksum. AGTree A/B
benchmarks record runtime and method metadata in `task.meta.env`. Do not use
`bench.compare()` means, `rme`, or its verdicts: sequential variants can give a
false winner under load. Legacy benchmarks that still use `bench.compare()` are
migrated when each benchmark is revised.

## Running Benchmarks

From a package directory:

```bash
pnpm bench          # Node
pnpm bench:browser  # Chromium and Firefox (Playwright provider) — where available
```

`pnpm bench:browser` requires a browser project: `agtree` and `css-tokenizer`
have one, `tsurlfilter` does not (its benches import `node:fs`).

To run every package's benchmarks from the monorepo root:

```bash
npx lerna run bench
```

Results are printed to the console and written as JSON under `.vitest/bench/`.
The AGTree family matrix is excluded from `pnpm bench` and `pnpm bench:browser`.
Run it explicitly with `pnpm bench:families` after acquiring its frozen corpus.
The AGTree A/B command writes separate JSON and Markdown reports under
`packages/agtree/.perf/results/`.

### Build Before Benchmarking

The AGTree and tsurlfilter comparative benchmarks import the **current**
package through its built `dist/` bundle via the package `exports` map, so they
measure the built code and not the TypeScript sources (Vite serves `src/`
module-by-module, which deoptimizes cross-module calls and inflates the current
leg 1.7–11×). This applies to `agtree`'s `parser.bench.ts`, `converter.bench.ts`,
`parse-fixture.bench.ts` and `converter-fixture.bench.ts`, and to all
`tsurlfilter` engine benches. The css-tokenizer competitor benchmark imports
`../src` instead. Build the package under test before running the AGTree or
tsurlfilter benchmarks:

```bash
cd packages/<package>
pnpm build
```

Package manifests are versionless in source, so a local build also needs
temporary version injection first (do not commit the injected fields):

```bash
node scripts/inject-package-versions.mjs
```

See [Building Packages](../../DEVELOPMENT.md#building-packages) for details.
When the agtree build is missing, `packages/agtree/vitest.bench.config.ts` stops
the run with a pointer to this section before Vite's dependency optimizer
resolves the package to its built entry.

### Run Frozen Family Benchmarks

From `packages/agtree`, acquire the locked corpus before the first family run:

```bash
pnpm corpus:acquire --lock test/benchmarks/corpus.lock.json
pnpm bench:families
```

The family command verifies every cached list and generated input before it
starts Vitest. A missing or invalid cache exits with status 2 and prints the
acquisition command. The command does not download corpus data.

Set `XDG_CACHE_HOME` for both commands to use a custom shared cache. The corpus
is stored below `agtree-differential` in that directory:

```bash
XDG_CACHE_HOME=/path/to/cache pnpm corpus:acquire --lock test/benchmarks/corpus.lock.json
XDG_CACHE_HOME=/path/to/cache pnpm bench:families
```

For a short functional run, select families and reduce the rotating rounds:

```bash
AGTREE_BENCH_FAMILIES=comment,config-comment AGTREE_BENCH_ROUNDS=1 pnpm bench:families
```

Smoke runs validate execution and report writing. Do not use them for
performance claims.

### Regenerate Frozen Dataset Metadata

The committed manifest contains source references, counts, and hashes. It does
not contain filter-list text. Build AGTree and acquire both locked corpora
before regeneration:

```bash
cd packages/agtree
pnpm build
pnpm corpus:acquire --lock test/benchmarks/corpus.lock.json
pnpm corpus:acquire --lock test/differential/ubo-differential.lock.json
pnpm perf:datasets
```

Run `perf:datasets` again after generation and confirm that the manifest does
not change. Do not edit `test/benchmarks/datasets.manifest.json` manually.

## Development Workflow

### Linting

Benchmark files are covered by each package's own lint setup (ESLint,
TypeScript type checking, and markdownlint):

```bash
cd packages/<package>
pnpm lint
```

### Version Aliases

Benchmarks compare the current version of a package against older published
versions using npm-alias dev dependencies:

- `agtree-v4` — published 4.2.1 `@adguard/agtree` release (parse and conversion benches)
- `agtree-v5` — published 5.0.1 `@adguard/agtree` release (parse and conversion benches)
- `tsurlfilter-v3` — older `@adguard/tsurlfilter` release (legacy engine benches)
- `tsurlfilter-v6` — last published 6.x `@adguard/tsurlfilter` release (engine-init bench)

Keep these aliases up to date when new major versions are released. The
published baselines (`agtree-v4`, `agtree-v5`, `tsurlfilter-v6`) are pinned
exactly (`4.2.1`, `5.0.1`, `6.0.3`) so comparisons stay stable across
dependency updates.

## Common Tasks

### Adding a New Benchmark

1. Add a `*.bench.ts` file under the package's `test/**` tree, authored with
   the Vitest 5 context-fixture API.
2. Ensure it is picked up by the package's `test.benchmark.include` glob
   (`test/**/*.bench.ts`).
3. If it imports fixtures via `node:fs`, or uses a baseline alias that is not
   browser-safe, it is Node-only and must be excluded from the browser project —
   add it to that project's `test.benchmark.exclude`; otherwise
   `pnpm bench:browser` collects it and dies on the import in Chromium/Firefox.
   Prefer Vite's `?raw` fixture imports (with the ambient
   `declare module '*?raw'` typing in `typings/`) when the benchmark should also
   run in the browser.
4. Measure the current implementation as its BUILT bundle, not as source: import
   the package by its own name (`@adguard/agtree`) so its `exports` map resolves
   to `dist/`, and list the package and each baseline in that project's
   dependency optimizer — `deps.optimizer.ssr` for Node, Vite's
   `optimizeDeps.include` for the browser (Vitest 5 has no
   `deps.optimizer.web`). Set `force: true` in both so a rebuilt `dist` is
   re-bundled on every run instead of being measured from the optimizer cache.
   Serving the current code from `src` while the baseline runs as an optimized
   published bundle deoptimizes cross-module calls and inflates the current
   timings by roughly 10x. Build before benching: `pnpm build`.
5. Use `InterleavedBenchmark.compare` from
   `packages/agtree/scripts/perf/interleave.ts` for new AGTree A/B benchmarks.
   Record the runtime and method metadata in `task.meta.env` as
   `packages/agtree/test/parser.bench.ts` does. Legacy benchmarks can continue
   to use `bench.compare` until they are revised.

### Updating Results

Ordinary benchmark output comes from Vitest's built-in reporters: the console
and JSON under `.vitest/bench/`. These files are temporary measurements, not
baselines.

Condensed baselines belong in
`packages/agtree/test/benchmarks/baselines/<label>.json`. Only
`pnpm perf:baseline <rev>` writes them, on a quiet machine, when the issue,
release, or measurement method requires a new baseline. Each baseline contains
the method, environment, corpus references, and one row per cell. It contains
no list content and no per-process arrays. Do not edit a baseline by hand.

Large full reports are attached to the performance issue. They are not
committed. The AGTree A/B command writes untracked JSON and Markdown reports
under `packages/agtree/.perf/results/`.

### Compare Built Artifacts and Saved Reports

From `packages/agtree`, compare a built current artifact with a released
baseline:

```bash
pnpm perf:ab --base 5.0.1 --head dist/index.js \
  --families comment,net.plain --lists ag-base
```

Use `--lists frozen` to measure the frozen corpus. Acquire its cache first.
Use `--merge-base` only when the base artifact is the merge base. The full-list
`all` workload is opt-in. Add `all` to `--families` when it is required.
Family-only selections do not load the comprehensive frozen suite.

Compare two saved JSON reports through the integrated comparison command. Use
the paths printed by the A/B runs:

```bash
pnpm perf:compare path/to/reference.json path/to/head.json --format md
```

Omit `--format md` to write JSON to standard output. The comparison preserves
both reports' reproducibility metadata. It omits ratios for unavailable,
invalid, and partial cells.

The shared `method.mode` field accepts any non-empty string.
`PerformanceWorkload` names `parse`, `family-matrix`, `comparative`,
`downstream`, `allocation`, `cold`, and `pipeline`. Reports from all these
sibling workloads remain valid.

Comparison rows always contain `ratio` and `ratioSource`. Both values are
`null` when no ratio evidence exists. Sibling consumers must check for `null`
before they read or mutate `ratio.median`. Replace optional-property and
`undefined` assertions with nullable-property and `toBeNull` assertions.

### Compare AGTree Artifacts and Reports

Run the AGTree A/B command from `packages/agtree`:

```bash
pnpm perf:ab --base 5.0.1 --head dist/index.js \
  --families comment,net.plain --lists ag-base
```

`--base` and `--head` accept `v4` (`agtree-v4`), `5.0.1` (`agtree-v5`), or a
path to a built dist directory or JavaScript entry point. Both are required.
`--families` accepts `comment` and `net.plain`, and `--lists` accepts
`ag-base`. `--processes` and `--rounds` set the sample counts. Use
`--merge-base` when the base artifact is the merge base.

The command writes untracked JSON and Markdown reports under
`packages/agtree/.perf/results/` and prints both paths to standard error.
Build the current AGTree package before you use its `dist` path.

Compare two saved reports from `packages/agtree`:

```bash
pnpm perf:compare path/to/reference.json path/to/head.json --format md
```

The command writes JSON to standard output without `--format md`. Use
`--merge-base` when the reference report is the merge base. The comparison
preserves both reports' metadata. A `same-process` ratio uses the verified
paired process samples. An `absolute-unpaired` ratio compares the medians and
makes no claim. Read `ratio median [min, max]`, `verdict`, `valid`, `reported`,
and `flagged` for each row.

### Compare AGTree Artifacts and Reports

Run the AGTree A/B command from `packages/agtree`:

```bash
pnpm perf:ab --base 5.0.1 --head dist/index.js \
  --families comment,net.plain --lists ag-base
```

`--base` and `--head` accept `v4` (`agtree-v4`), `5.0.1` (`agtree-v5`), or a
path to a built dist directory or JavaScript entry point. Both are required.
`--families` accepts `comment` and `net.plain`, and `--lists` accepts
`ag-base`. `--processes` and `--rounds` set the sample counts. Use
`--merge-base` when the base artifact is the merge base.

The command writes untracked JSON and Markdown reports under
`packages/agtree/.perf/results/` and prints both paths to standard error.
Build the current AGTree package before you use its `dist` path.

Compare two saved reports from `packages/agtree`:

```bash
pnpm perf:compare path/to/reference.json path/to/head.json --format md
```

The command writes JSON to standard output without `--format md`. Use
`--merge-base` when the reference report is the merge base. The comparison
preserves both reports' metadata. A `same-process` ratio uses the verified
paired process samples. An `absolute-unpaired` ratio compares the medians and
makes no claim. Read `ratio median [min, max]`, `verdict`, `valid`, `reported`,
and `flagged` for each row.

## Scope notes

- **Engine startup vs request matching.** The co-located `tsurlfilter` benches
  measure both engine construction (`Engine.createSync`/`createAsync`,
  `NetworkEngine`, `CosmeticEngine`) and the request-matching hot path
  (`matchRequest`/`match` over the committed 27,969-request corpus, in
  `engine-match.bench.ts`). Corpus loading and engine construction happen
  outside the timed region, so only the match calls are measured. The
  correctness counts (4667/8776/1754) are still asserted in
  `packages/tsurlfilter/test/engine/start-engine.test.ts`.

- **Prior-version A/B aliases.** `tsurlfilter-v3` resolves against the published
  `@adguard/agtree` 3.x (via the root `pnpm.overrides` entry
  `"@adguard/tsurlfilter@3>@adguard/agtree"`), not the workspace agtree v5, so
  its `./serializer`/`./deserializer` imports keep working.

- **Built-package imports for AGTree and tsurlfilter.** Their benchmarks import
  the current package from its **built** `dist/` bundle via the package
  `exports` map, so all compared legs run as optimized bundles — build first
  (see "Build Before Benchmarking"). The css-tokenizer competitor
  benchmark imports `../src`. Type-only imports may still point at `src/`; they
  are erased at runtime and keep declaration identity with the shared test
  helpers.
  Baseline v4/v5 options must be spread over the matching defaults
  (`{ ...defaultParserOptions, ...overrides }`): `RuleParser.parse` replaces
  the defaults instead of merging with them, so passing only `includeRaws` and
  `isLocIncluded` silently disables uBO/ABP parsing in the released leg.

- **Node-only benches and the browser project.** `tsurlfilter` has no browser
  project because its benches import `node:fs`. The default `agtree` benches
  import built packages and use inline rules or `?raw` fixtures, so they run in
  Node, Chromium and Firefox. The opt-in family matrix reads frozen corpus
  files through `node:fs` and runs only in Node.

- **Forced dependency optimization.** The `agtree` benchmark projects set
  `force: true` (node `deps.optimizer.ssr` and the browser `optimizeDeps`), so a
  rebuilt `dist` is never measured stale: Vite re-pre-bundles `@adguard/agtree`,
  `agtree-v4` and `agtree-v5` on every bench run instead of trusting its
  optimizer cache.

- **Bounded iterations.** Engine builds take ~200-400 ms each. The legacy
  engine benches cap their `bench.compare` `iterations` and
  `warmupIterations` (tinybench defaults to 64 + 16) to keep each test under
  the bench-mode 60-second timeout. A migrated interleaved benchmark controls
  its cost with rotating rounds and chunk minima.

- **Inline fixtures vs real corpora.** The legacy `agtree` and `css-tokenizer`
  benches run a small inline corpus (8 representative rules / a repeated CSS
  sample) chosen to cover the main syntax classes (comments, network/exception
  rules, element hiding, extended CSS, scriptlets, CSS injection,
  `$removeparam`). The full-list A/B benches use real committed corpora
  instead: the AdGuard Base filter list snapshot at
  `packages/agtree/test/fixtures/ag-base.txt` (mirrored at
  `packages/tsurlfilter/test/resources/ag-base.txt`), which the parser bench
  feeds line-by-line (164,325 lines) and the engine bench indexes (143,149
  rules), and the uBO list at `packages/agtree/test/fixtures/ubo-filters.txt`
  (~10.9k lines — ~2k blank, ~2.7k comments/directives, ~6.1k filtering rules,
  of which ~3.8k are converted), because conversion cost is dominated by rules
  that need rewriting rather than by line count. The larger CSS/request corpora
  of the deleted standalone packages remain a follow-up.

## Troubleshooting

### Issue: Dependencies fail to install

**Solution**: Clean and reinstall from the monorepo root:

```bash
pnpm ri
```

### Issue: Playwright not installed

**Solution**: Install the Chromium and Firefox browsers:

```bash
pnpm exec playwright install chromium firefox
```

## Additional Resources

- [AGENTS.md](AGENTS.md) — AI agent instructions for benchmarks
- [Root DEVELOPMENT.md](../../DEVELOPMENT.md) — Monorepo-wide development guide
