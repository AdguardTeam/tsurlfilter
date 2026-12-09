# AGENTS.md

## Project Overview

`@adguard/tswebextension` wraps the browser web extension API to integrate
AdGuard's content blocking engine (`@adguard/tsurlfilter`) into browser
extensions. It provides separate implementations for Manifest
V2 and Manifest V3 extensions, handling request blocking, cosmetic rule
injection, scriptlet execution, and filtering log management. It also ships
content scripts and a CLI for build-time tasks.

## Technical Context

- **Language/Version**: TypeScript (ESM output plus one minified IIFE script
  asset), Node.js (see the root `engines.node`)
- **Primary Dependencies**: `@adguard/tsurlfilter` (blocking engine),
  `@adguard/dnr-converter` (DNR rule conversion), `@adguard/agtree` (rule
  parsing), `@adguard/logger` (logging), `@adguard/scriptlets`,
  `@adguard/assistant`, `@adguard/extended-css`, `webextension-polyfill`,
  `zod` (schema validation), `lodash-es`, `lru-cache`, `idb` (IndexedDB
  wrapper), `superjson`, `bowser`, `tldts`
- **Build Toolchain**: Rollup (with `@rollup/plugin-swc`, and
  `@rollup/plugin-terser` for the IIFE asset), `rollup-plugin-dts`
  (type bundling), `tsc` + custom `transform-dts.ts`
- **Testing**: Vitest (multi-project config: `mv2`, `mv3`, `common`,
  `browser`, `canvas-native`), with `@vitest/coverage-v8`, `fake-indexeddb`,
  `sinon-chrome` and `@vitest/browser-playwright`
- **Linting**: ESLint (airbnb-typescript base), `eslint-plugin-jsdoc`,
  `@vitest/eslint-plugin`
- **Output Format**: ESM bundles + content scripts + one minified IIFE asset
  (`dist/extcss-inject.js`, listed in `sideEffects`), type declarations
  (`dist/types/`)
- **Target Platform**: Browser extensions (MV2 and MV3)
- **Project Type**: Package inside the `tsurlfilter` pnpm monorepo

## Project Structure

```text
packages/tswebextension/
├── src/
│   ├── cli/                    # CLI entry point (build-time tasks)
│   └── lib/
│       ├── index.ts            # MV2 public API barrel
│       ├── common/             # Shared code (request handling, rules, storage)
│       ├── mv2/                # MV2-specific implementation
│       │   ├── background/     # Background script modules
│       │   ├── common/         # MV2 shared utilities
│       │   └── content-script/ # MV2 content scripts
│       └── mv3/                # MV3-specific implementation
│           ├── background/     # Background script modules
│           ├── content-script/ # MV3 content scripts
│           ├── tabs/           # Tab management
│           ├── utils/          # MV3 utilities
│           └── errors/         # MV3-specific errors
├── test/                       # Tests (mv2/, mv3/, common/) + smoke tests
├── tasks/                      # Build scripts (transform-dts, update-companiesdb, etc.)
├── dist/                       # Build output (gitignored)
├── rollup.config.ts            # Rollup build config
├── vitest.config.ts            # Vitest multi-project config
├── vitest.setup.ts             # Vitest setup (mocks, globals)
├── .eslintrc.cjs               # ESLint config
├── tsconfig*.json              # TypeScript configs (base, build, main)
└── package.json
```

## Build And Test Commands

- `pnpm build` — full build: clean dist, emit types, bundle via Rollup, build
  metadata. **Note:** this does NOT rebuild upstream dependencies
  (`@adguard/tsurlfilter`, `@adguard/agtree`, etc.). If you get stale-artifact
  type errors, rebuild from the repo root:
  `npx lerna run build --scope=@adguard/tswebextension --include-dependencies`
- `pnpm test` — run all tests via Vitest (mv2, mv3, common, browser and
  canvas-native projects). The last two need the Playwright browsers, see
  [Running Tests](DEVELOPMENT.md#running-tests).
- `pnpm test:mv2` — run MV2 tests only
- `pnpm test:mv3` — run MV3 tests only
- `pnpm test:common` — run common tests only
- `pnpm test:coverage` — run tests with V8 coverage
- `pnpm test:smoke` — run smoke tests (exports validation + Rollup builder)
- `pnpm test:prod` — **full validation**: lint + smoke tests + full test suite
  (no cache). Run this before submitting changes.
- `pnpm lint` — run ESLint and TypeScript type checking
- `pnpm lint:code` — run ESLint only
- `pnpm lint:types` — run TypeScript type checking only

## Contribution Instructions

You MUST follow the following rules for EVERY task that you perform:

- You MUST build the package first using
  `npx lerna run build --scope=@adguard/tswebextension --include-dependencies`
  (from the repo root). This rebuilds upstream deps (`tsurlfilter`, `agtree`,
  etc.) and avoids stale-artifact type errors. Then run `pnpm test:prod` which
  includes lint, smoke tests, and the full test suite.

- You MUST verify your changes pass `pnpm lint` before completing a task.

- You MUST run `pnpm test` to verify your changes do not break existing
  functionality.

- When the task is finished, update `CHANGELOG.md` in the `Unreleased`
  section. Add entries to the appropriate subsection (`Added`, `Changed`, or
  `Fixed`); do not create duplicate subsections.

- Do NOT add internal task numbers (e.g. `AG-12345`) or links to internal
  websites (e.g. `jira.adguard.com`) in `CHANGELOG.md`. Only public GitHub
  links are allowed as markdown reference links.

- Since `@adguard/tswebextension` is a dependency of `@adguard/api` and
  `@adguard/api-mv3`, consider updating their changelogs when making breaking
  or behavioral changes.

## Code Guidelines

### I. Architecture

1. **`TsWebExtension` is the single entry point.**
   Both MV2 and MV3 implementations expose a `TsWebExtension` class that
   acts as the sole public API for all consumer interaction. Consumers —
   including `@adguard/api`, `@adguard/api-mv3`, and third-party browser
   extensions — MUST only call methods on this class (`start`, `configure`,
   `stop`, `setLocalScriptRules`, `setFilteringEnabled`, `openAssistant`,
   `getMessageHandler`, etc.). Internal services (`EngineApi`,
   `WebRequestApi`, `TabsApi`, `StealthService`, `localScriptRulesService`,
   etc.) MUST NOT be accessed directly by consumers.

   When adding new functionality that consumers need to invoke, expose it
   as a public method on `TsWebExtension` rather than exporting internal
   services or APIs. The class delegates to the appropriate internal
   service, keeping the consumer contract narrow and stable. Both MV2 and
   MV3 implementations conform to the shared `AppInterface` defined in
   `src/lib/common/app.ts`, ensuring a consistent contract across manifest
   versions.

   **Rationale**: Keeping a single entry point simplifies the consumer
   contract, isolates internal refactoring from downstream code, and
   ensures that MV2 and MV3 present a uniform API surface despite their
   fundamentally different internals. Importing an internal service
   directly from a consumer package creates tight coupling and makes
   future refactoring harder.

2. **MV2/MV3 split.** The package maintains separate implementations for
   Manifest V2 (`src/lib/mv2/`) and Manifest V3 (`src/lib/mv3/`). Shared
   code lives in `src/lib/common/`. Each has its own export path (`.` for
   MV2, `./mv3` for MV3).

   **Rationale**: MV2 and MV3 have fundamentally different APIs (blocking
   webRequest vs. declarativeNetRequest). Shared logic is factored into
   `common/` to avoid duplication.

3. **Multiple export paths.** The package exposes subpath exports for MV2,
   MV3, content scripts, CLI, assistant inject, ExtendedCss inject asset, CSS
   hits counter, and filters storage. New public API MUST be exported through
   the appropriate barrel.

   **Rationale**: Consumers import only what they need; content scripts are
   side-effectful and must be separate entry points.

4. **Content scripts are side-effectful.** Files like `content-script.js`,
   `assistant-inject.js`, `extcss-inject.js`, and `gpc.mv3.js` are marked as
   `sideEffects` in `package.json` and execute on injection.

   **Rationale**: These scripts run in the page context and must not be
   tree-shaken.

5. **CLI is a separate entry point.** The `src/cli/` directory provides
   build-time utilities, shipped as a separate export.

   **Rationale**: Keeps CLI/build-time code out of the runtime library bundle.

### II. Code Quality Standards

1. **JSDoc is required** on all exported classes, methods, and functions.

   **Rationale**: Enforced by `eslint-plugin-jsdoc`.

2. **TypeScript strict mode** is enabled. Code MUST compile cleanly under
   `pnpm lint:types`.

3. **Keep background state in the existing storage helpers.** Session state
   goes through `extSessionStorage`: a `SessionStorageKey` and a
   `sessionDecorator` accessor on `AppContext`. Do not call
   `browser.storage.*` directly with your own keys.

   **Rationale**: one place owns the keys, the initialization order and the
   fallback for browsers without `storage.session`.

### III. Testing Discipline

1. **Multi-project Vitest config.** Tests are organized into five Vitest
   projects in `vitest.config.ts`: `mv2`, `mv3` and `common` run in jsdom
   against the corresponding source and test directories; `browser` runs the
   e2e specs in headless Chromium; `canvas-native` runs the canvas protection
   specs in headless Chromium and Firefox.

   **Rationale**: Prevents MV2-specific mocks from interfering with MV3 tests
   and vice versa.

2. **Smoke tests** validate that published exports resolve correctly and the
   package can be bundled via Rollup. Located in `test/smoke/` and
   `test/builders/rollup-ts/`.

   **Rationale**: Catches packaging regressions before publishing.

3. **`test:prod` is the gate.** Always run `pnpm test:prod` before
   considering a change complete.
