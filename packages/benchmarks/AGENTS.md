# AGENTS.md

## Project Overview

Benchmarks are **co-located inside the libraries they measure** as
`test/**/*.bench.ts` files. This directory no longer contains standalone
benchmark packages; it only holds the benchmark development guide
(`DEVELOPMENT.md`).

## Technical Context

- **Language/Version**: TypeScript, Node.js (see the root `engines.node`)
- **Benchmark Framework**: Vitest 5 (`test(({ bench }) => …)` context fixture,
  Tinybench provider) — the only benchmark toolchain in the repository.
  AGTree also has the `InterleavedBenchmark` helper and the `perf:ab` and
  `perf:compare` commands for A/B measurements.
- **Runner**: `vitest bench` (per-package `pnpm bench` script), plus
  `pnpm bench:families` for the opt-in AGTree family matrix and `pnpm perf:ab`
  and `pnpm perf:compare` in `packages/agtree`
- **Linting**: ESLint (airbnb-typescript base), markdownlint
- **Target Platform**: Node.js; browser numbers via a Vitest `browser` project
  (`pnpm bench:browser` via the Playwright provider): Chromium, Firefox, and
  WebKit for `agtree`, Chromium for `css-tokenizer`
- **Not published**: benchmark files are development/measurement tools

## Where benchmarks live

Benchmarks are authored with the Vitest 5 context-fixture API:

```ts
import { test } from 'vitest';

import { InterleavedBenchmark } from '../scripts/perf/interleave';

test('compare implementations', async ({ bench }) => {
    await InterleavedBenchmark.compare(bench, {
        current: { size: 1, run: () => { doWork(); return 1; } },
        previous: { size: 1, run: () => { doWorkPrevious(); return 1; } },
    });
});
```

Key files:

- `packages/agtree/test/parser.bench.ts`, `test/converter.bench.ts` — AGTree
  parse/convert vs `agtree-v4` and `agtree-v5`, importing the current
  implementation from the **built** `@adguard/agtree` bundle. All AGTree A/B
  benchmarks use `InterleavedBenchmark.compare` and write their method metadata
  through `task.meta.env`.
- `packages/agtree/test/parse-fixture.bench.ts` — full filter-list parse vs
  `agtree-v4` over the committed `ag-base` corpus, importing the **built**
  `@adguard/agtree` bundle
- `packages/agtree/test/converter-fixture.bench.ts` — whole-list and per-rule
  conversion vs `agtree-v4` over the committed uBO fixture, importing the
  **built** `@adguard/agtree` bundle (Node + browsers)
- `packages/agtree/test/families.bench.ts` — opt-in frozen family matrix,
  Node only
- `packages/css-tokenizer/test/tokenizer.bench.ts` — tokenizer vs competitors
- `packages/tsurlfilter/test/engine/*.bench.ts` — engine startup and request
  matching vs `tsurlfilter-v3`, and engine init vs `tsurlfilter-v6`, importing
  the current **built** `@adguard/tsurlfilter` bundle; Node only

See `DEVELOPMENT.md` for how to run them and the full workflow.

## Contribution Instructions

- Benchmarks are development/measurement tools, not published packages.

- When making performance-related changes to a core package, run the relevant
  benchmark before and after to quantify the impact.

- A/B comparisons use npm-alias dev dependencies (`agtree-v4`, `agtree-v5`,
  `tsurlfilter-v3`, `tsurlfilter-v6`) and the shared `InterleavedBenchmark`
  helper. The helper measures rotating rounds by chunk minima and rejects a
  variant with no observable result. AGTree A/B benchmarks record runtime
  and method metadata in `task.meta.env`. Do not use `bench.compare()` means,
  `rme`, or verdicts. Legacy benchmarks that still use `bench.compare()` are
  migrated when revised. Keep alias versions up to date and pin published
  baselines exactly for stable A/B runs.

- Run `pnpm corpus:acquire --lock test/benchmarks/corpus.lock.json` before
  `pnpm bench:families` in `packages/agtree`. Regenerate the frozen manifest
  only with `pnpm perf:datasets`.

- `pnpm bench` writes Vitest JSON output under `.vitest/bench/`. The AGTree
  `pnpm perf:ab` command writes JSON and Markdown reports under
  `packages/agtree/.perf/results/`.

- The AGTree and tsurlfilter benchmarks import the current package from its
  **built** `dist/` bundle (via the package `exports` map) so it competes as an
  optimized bundle. The css-tokenizer competitor benchmark imports `../src`.
  Type-only imports may still point at `src/`; they are erased at runtime.
  Build AGTree or tsurlfilter before running their benchmarks.

- Benchmarks are not a CI regression gate; they run manually/locally.

- Node-only benchmarks (those reading fixtures via `node:fs`, or importing
  `tsurlfilter-v3`) are excluded from the browser project via
  `test.benchmark.exclude`; `tsurlfilter` has no browser project at all.
