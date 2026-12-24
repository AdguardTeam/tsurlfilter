# AGENTS.md

## Project Overview

This monorepo contains a collection of TypeScript libraries used in AdGuard
browser extensions and other projects. It provides a full stack for content
blocking — from filter list parsing (`agtree`) and rule matching
(`tsurlfilter`) to browser extension integration (`tswebextension`) and
high-level extension APIs (`adguard-api`, `adguard-api-mv3`).

## Technical Context

- **Language/Version**: TypeScript, Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`
- **Package Manager**: pnpm v12.26.0 with workspaces and
  [catalogs](https://pnpm.io/catalogs) (`pnpm-workspace.yaml`)
- **Orchestration**: Lerna 8 (independent versioning) + Nx (cacheable builds)
- **Testing**: Vitest (root config delegates to per-package configs)
- **Linting**: ESLint (per-package configs), markdownlint in some packages
- **Target Platform**: Node.js, browser extensions (MV2 and MV3)
- **Project Type**: Monorepo

## Project Structure

```text
.
├── packages/
│   ├── logger/                      # @adguard/logger — logging library
│   ├── css-tokenizer/               # @adguard/css-tokenizer — CSS tokenizer
│   ├── agtree/                      # @adguard/agtree — filter list parser & AST
│   ├── tsurlfilter/                 # @adguard/tsurlfilter — blocking rules engine
│   ├── dnr-converter/               # @adguard/dnr-converter — DNR rule converter (CLI + lib)
│   ├── tswebextension/              # @adguard/tswebextension — web extension API wrapper
│   ├── dnr-rulesets/                # @adguard/dnr-rulesets — DNR ruleset builder (CLI + lib)
│   ├── adguard-api/                 # @adguard/api — high-level extension API (MV2)
│   ├── adguard-api-mv3/            # @adguard/api-mv3 — high-level extension API (MV3)
│   ├── eslint-plugin-logger-context/ # @adguard/eslint-plugin-logger-context
│   ├── examples/                    # Sample browser extensions
│   │   ├── adguard-api/             # Example using @adguard/api
│   │   ├── adguard-api-mv3/        # Example using @adguard/api-mv3
│   │   ├── tswebextension-mv2/     # Example using tswebextension (MV2)
│   │   └── tswebextension-mv3/     # Example using tswebextension (MV3)
│   └── benchmarks/                  # Benchmark documentation (benchmarks are
│       co-located in packages as test/**/*.bench.ts)
├── scripts/                         # Cleanup, version injection, and CI helpers
├── package.json                     # Root package config
├── pnpm-workspace.yaml              # Workspace and catalog definitions
├── lerna.json                       # Lerna config (independent versioning)
├── nx.json                          # Nx task runner config
├── Dockerfile                       # Multi-stage Docker CI build
├── .dockerignore                    # Docker build context exclusions
└── vitest.config.ts                 # Root Vitest config (delegates to packages)
```

### Dependency Tree

```mermaid
graph TD
    css-tokenizer --> agtree
    css-tokenizer --> tsurlfilter
    agtree --> tsurlfilter
    agtree --> tswebextension
    agtree --> dnr-converter
    tsurlfilter --> tswebextension
    logger --> tswebextension
    logger --> dnr-rulesets
    logger --> dnr-converter
    dnr-converter --> tswebextension
    dnr-converter --> dnr-rulesets
    tswebextension --> api
    tswebextension --> api-mv3
```

## Build And Test Commands

All commands are run from the repository root unless noted otherwise.

- **Install dependencies**: `pnpm install`
- **Lint all packages**: `pnpm lint`
- **Run all tests**: `npx lerna run test`
- **Run all benchmarks**: `npx lerna run bench` (per-package `pnpm bench`;
  browser numbers via `pnpm bench:browser` where available — `agtree` and
  `css-tokenizer` have a browser project, `tsurlfilter` and `tswebextension`
  do not)
- **Build all packages**: `npx lerna run build`
- **Build a specific package**: `npx lerna run build --scope=<package-name>`
  (e.g. `--scope=@adguard/tsurlfilter`; Lerna builds dependencies
  automatically)
- **Clean all `node_modules`**: `pnpm clean`
- **Reinstall from scratch**: `pnpm reinstall` (or `pnpm ri`)
- **Stamp dev versions (CI)**: shared `set-dev-version` action in monorepo
  mode (`package-globs: packages/*/package.json`); release versions are
  injected at pack time by `node scripts/inject-package-versions.mjs
  --package <name> --version <ver>`.
- **Pack release tarballs**: `pnpm tgz` (builds and packs `dnr-rulesets`,
  `api`, `api-mv3` with dependencies)

### CI (Docker)

CI pipelines use `docker buildx build --target <stage> --output type=local,dest=output .`
with the multi-stage `Dockerfile` at the repo root. Each package has dedicated
build/test targets. The `TEST_RUN_ID` build arg busts test-stage caches while
reusing build layers. Per-package `test:ci` scripts produce JUnit XML output.

### GitHub Actions

- `build.yml` — PR/push/nightly CI: finds affected packages (workspace
  dependency closure; benign paths such as root `*.md`, `LICENSE`,
  `.github/docs/` and self-contained `.github/workflows/*` produce an empty
  matrix on purpose, while `build.yml` and `devex-bridge.yml` themselves always
  force the full matrix because they shape the jobs; a change limited to the
  tests, Markdown, ESLint config or Vitest config of a package selects that
  package without its dependents, so a package MUST NOT use these files of
  another package — the rules live in
  `scripts/ci/affected-classifier.mjs`; a PR limited to package-root
  `CHANGELOG.md` files also produces an empty matrix — release PRs carry no
  code, the version is injected at publish time), stamps workspace dev
  versions via the shared `set-dev-version` action, and runs the Docker
  `test-<package>-output` targets in a matrix. Master pushes run the affected
  closure against the previous master commit; release branches (currently
  `release/browser-extension-v5.6`), `workflow_dispatch` and the daily 03:17
  UTC scheduled run test every target. Also runs the `docs` job everywhere
  except master pushes (verifies the regenerated DNR converter docs, gated on
  the dnr-converter closure; a master push only duplicates its green PR run)
  and a `workflows` validation job (script/Node syntax checks, package-list
  drift guard, finalize-changelog, affected-packages classifier regression
  tests, the `all-tests-passed` gate suite, and the shell/Node regression
  suites under `tests/`); an `all-tests-passed` aggregate job (`needs` all
  four) is the single required check — `changes` and `workflows` must succeed,
  while `test` and `docs` may be skipped when `changes` proves nothing was
  affected, and `docs` additionally skips on master pushes (the aggregate job
  treats that skip as legitimate there). A `notify` job reports broken master
  and nightly full-suite runs through the shared `alert` action: one
  deduplicated alert lists the failed jobs and steps, repeats and the first
  green full run's recovery post in the alert thread. Alert state is scoped
  by workflow and ref: master pushes and the nightly share the `master` key,
  so a master push (affected closure only) never resolves a nightly failure —
  only a green schedule or a `workflow_dispatch` from `master` does, and a
  green release-branch push recovers only that branch's alerts. Schedule runs
  mention `@extensions-duty`, push and dispatch runs mention the run starter
  (or the duty group when the actor is a bot), and PR runs stay silent.
- `devex-bridge.yml` — opt-in: on same-repository PRs carrying the `dev-builds`
  label and touching any of the six packages consumed by the browser extension,
  publishes them to the dedicated internal Artifact Keeper dev registry
  (`npm-internal-dev`) as run-scoped `<next-patch>-dev.pr<N>.<run_number>`
  versions (AK is immutable; each workflow run gets a new run number, so every
  run yields fresh builds for all six) and posts a usage comment on the PR.
  Without the label no job runs; adding the label starts a run without a push.
  Same-repo PRs only (publishes use the org AK secret). Requires the org
  variable `ARTIFACT_KEEPER_URL` and secret `ARTIFACT_KEEPER_API_KEY`. Its
  `notify` job posts failures and recoveries through the shared `alert` action
  only for runs whose head branch is a `release-wip/*` integration PR,
  mentioning the run starter (or the duty group when the actor is a bot);
  other PR runs and skipped bridge runs stay silent. See DEVELOPMENT.md for
  the developer workflow.
  Cleanup is delegated to AK rather than CI: `npm-internal-dev` carries a
  lifecycle policy `max_age_days=7`, so every dev build expires 7 days after
  publish. A PR idle for more than 7 days loses its dev builds and needs a
  re-push (or a remove-and-re-add of the `dev-builds` label) to republish
  them.
- `prepare-release.yml` — opens a per-package release PR (thin caller of
  `_prepare-release-monorepo.yml`).
- `_prepare-release-monorepo.yml` — reusable monorepo prepare engine: finalizes
  the package changelog via `.github/actions/finalize-changelog/finalize-changelog.mjs`,
  pushes `release-bump/<package>-v<version>`, opens the release PR.
- `publish-release.yml` — publishes a package after the release PR merges
  (Docker test/build → npm → tag `<package>-v<version>` — created only after
  the publish succeeds → private GitHub Release ∥ mirror + public GitHub
  Release); thin caller of
  `_publish-release-monorepo.yml`. Its `notify` job posts one release summary
  (or one failure alert) per run through the shared `alert` action; a
  successful `dry_run` release stays silent (no summary, no alert, no state
  write), while a failed dry-run still posts one failure alert; a merged
  release PR mentions its merger or actor and a dispatch mentions the run
  starter (the duty group replaces a bot login). dnr-rulesets releases skip
  npm and publish
  to the internal Artifact Keeper instead; its npm package is fed by the weekly
  `latest`-line snapshot of the stable workflow below (AG-59859).
- `publish-release-cancelled.yml` — `workflow_run` observer on `Publish
  release`: sends one direct Slack message to `#adguard-extension-vcs` per
  cancelled release run (outside the shared alert action's dedup, mention and
  thread contract); non-cancelled runs skip the job, and the release
  workflow's `notify` job skips cancelled runs.
- `_publish-release-monorepo.yml` — reusable monorepo publish engine
  (Docker test/build → npm or Artifact Keeper (`publish_target` input; the AK
  leg is ungated, like the stable line) → tag after publish → private GitHub
  Release ∥ mirror + public GitHub Release). It has no Slack steps; it exposes
  tag, version, dist-tag and the private and public GitHub Release URLs as
  `workflow_call` outputs for the caller's `notify` job.
- `publish-stable-dnr-rulesets.yml` — once-daily scheduled build/publish of
  `@adguard/dnr-rulesets` from the `stable/dnr-rulesets-7.0` branch. Lines 5.0,
  6.0, and 6.1 are disabled. Line 7.0 is built with `@adguard/dnr-converter`
  3.x and `metadata.chunk` rules. Its two dist-tags are split by target:
  line 7.0 always publishes to Artifact Keeper under `stable-7.0`, and
  7.0 publishes under `latest` on npm once a week on the Monday round
  (`LATEST_LINE` in the workflow; a dispatch with `publish_npm=true`
  includes npm). A `resolve-lines` job holds the line list
  (`ALL_LINES`, asserted by `scripts/ci/check-package-lists.mjs` against this
  file and `DEPLOYMENT.md`) and skips the line if its branch is absent, or its
  tip lacks the probe files (root `Dockerfile` with
  `dnr-rulesets-auto-build-output`, `scripts/inject-package-versions.mjs`,
  `.github/actions/docker-build`, `scripts/ci` helpers). A branch that exists
  but cannot be fetched fails the round. A manual dispatch with `line`
  publishes that line; an empty `line` publishes all enabled lines (7.0).
  Line 7.0 runs `_publish-stable-dnr-rulesets-line.yml`: checks the branch
  out, stamps a `<line>.<timestamp>` version, builds the Docker target, prints
  the release preview through the shared `show-release-contents` action
  (`ext-shared-actions`, pinned at `master`) before the artifact upload and
  the publish jobs, and publishes the tarball to the internal Artifact Keeper
  npm registry (shared `deploy-to-ak-npm.yml`), where the browser-extension
  auto-build installs rulesets from. A stamped version creates no git tag and
  the line passes no parsed changelog notes, so the preview shows the Artifact
  Keeper dist-tag without a tag (npm `latest` only when `publish_npm` is set)
  and omits the `Release notes` annotation with a non-failing warning. The
  public npm registry gets `latest`, once a week on the Monday round
  (`resolve-lines` computes the `publish_npm` flag; a dispatch can force it
  for the `latest` line). There is no automatic retry — a failed
  publish waits for the next weekly round — and the version check fails closed,
  so a 429/5xx/timeout skips the publish instead of pushing blindly. The
  cadence is a metadata budget: the packument is ~79 MB of npm's 100 MB limit
  (AG-59859). A `notify` job reports failures and recoveries through the
  shared `alert` action, treating npm and AK-only rounds as separate states
  so a green AK round does not recover a failed npm publish. Alert state is
  scoped by workflow and ref too: scheduled rounds use `master`, while a
  `workflow_dispatch` uses the ref it runs from, so recovery must be a green
  run of the same round type from the same ref — a fix-branch dispatch does
  not resolve the scheduled `master` state, and a failure there does not
  repeat in the scheduled thread. Schedule runs mention `@extensions-duty`,
  dispatch runs mention the run starter (or the duty group when the actor is
  a bot), and empty rounds, skipped runs and cancelled runs stay silent.
- `cleanup-merged-branch.yml` — on `pull_request: closed`, deletes the merged
  PR head branch through the shared
  `ext-shared-actions/delete-merged-branch.yml` unless it matches the
  keep-list. The caller keeps `release/`, `release-wip/`, `stable/`, and
  `backup/` paths in addition to `hotfix*` and exactly `master`; one-shot
  `release-bump/*` branches are deleted after their release PR merges.
- `mirror.yml` — syncs master to the public `AdguardTeam/tsurlfilter` mirror.
- `update-companiesdb.yml` — refreshes the tswebextension companies database
  every Tuesday and pushes meaningful changes with Octopass. The push avoids
  `[skip ci]` so the change also reaches the public mirror, and a `notify` job
  reports failures and recoveries through the shared `alert` action: schedule
  runs mention `@extensions-duty`, dispatch runs mention the starter (or the
  duty group when the actor is a bot), and a non-master dispatch stays silent.

Release docs live in [DEPLOYMENT.md](DEPLOYMENT.md) and [.github/docs/](.github/docs/).
Bamboo has been decommissioned; all active CI and automation run in GitHub
Actions.

## Contribution Instructions

You MUST follow the following rules for EVERY task that you perform:

- You MUST verify your changes pass static analysis in every touched package
  before completing a task. Run the package's own `pnpm lint` (which typically
  runs `lint:code` and `lint:types`).

- You MUST run the package's test suite to verify your changes do not break
  existing functionality: `pnpm test` in the package directory.

- For `@adguard/tsurlfilter` and `@adguard/tswebextension`, build first
  (`pnpm build`), then run `pnpm test:prod` which includes lint, smoke tests,
  and the full test suite. For `@adguard/tswebextension`, also run
  `pnpm test:e2e:firefox` (prerequisite: `npx playwright install firefox`);
  `test:prod` does not run the Firefox e2e specs, but CI does.

- You MUST use `workspace:^` for internal monorepo dependencies.

- Shared dependency versions are managed via pnpm catalogs in
  `pnpm-workspace.yaml`. When adding or updating a common dependency, update
  it there using `catalog:` references.

- When the task is finished, update the per-package `CHANGELOG.md` in the
  `Unreleased` section. Add entries to the appropriate subsection (`Added`,
  `Changed`, or `Fixed`); do not create duplicate subsections.

- Do NOT describe internal process or infrastructure changes (CI, build,
  release tooling, repository moves) in public `CHANGELOG.md` files —
  changelogs are user-facing. Only user-visible behavioral changes belong in
  them; describe internal changes in the PR or commit message instead.

- Each `CHANGELOG.md` entry MUST be written for a user: one or two sentences
  about what changes for them, about as long as the neighboring entries, one
  bullet per user-visible effect. Do not narrate the old behavior or what did
  not change, and leave out internal mechanics and follow-up tickets. When an
  example needs a domain, use `example.com` or `example.org`.

- When making changes to a package, consider updating changelogs of dependent
  packages that may be affected.

- Each package may have its own `AGENTS.md` with package-specific rules. Always
  check for and follow those rules when working in that package.

- Do NOT manually edit generated outputs (e.g. `dist/`, auto-generated doc
  sections). Use the appropriate build or generation command instead.

## Code Guidelines

### I. Architecture

1. **Monorepo with independent releases.** Each package is published
  independently. Versions live in package changelogs and are injected at
  build time; cross-package references use `workspace:^`.

   **Rationale**: Allows packages to evolve at different rates while sharing
   build infrastructure.

2. **Each package is self-contained.** Every package has its own `package.json`,
   `tsconfig.json`, build config (Rollup), lint config, and test config
   (Vitest). Packages define their own `build`, `test`, and `lint` scripts.

   **Rationale**: Enables independent development, testing, and publishing.

3. **Build order follows the dependency tree.** Nx caches `build` targets and
   Lerna respects `dependsOn: ["^build"]` so that dependencies are always built
   before dependents.

   **Rationale**: Prevents stale build artifacts from breaking downstream
   packages.

### II. Code Quality Standards

1. **TypeScript strict mode** is enabled across all packages. Code MUST compile
   cleanly under `pnpm lint:types`.

2. **ESLint** is configured per-package (airbnb-typescript base in most
   packages). Code MUST pass `pnpm lint:code`.

3. **JSDoc** is required in most packages (enforced by `eslint-plugin-jsdoc`).
   Keep it short — one sentence per tag when possible. Do not repeat what's
   already obvious from the parameter/method name, don't restate the
   implementation, and don't add usage examples or rationale unless the
   behavior is genuinely non-obvious. Long descriptions don't get read.

4. **Consistent `zod` version** across all packages is mandatory to avoid
   schema incompatibility. The version is pinned in `pnpm-workspace.yaml`
   catalogs.

5. **Do not split logger calls.** Keep the entire log message in a single
   expression (e.g. a template literal) rather than splitting it across
   multiple lines with string concatenation. This makes log messages easier
   to grep for in the codebase.

6. **Function docs use the standard JSDoc style everywhere, `scripts/`
   included.** Document every non-trivial function with a `/** ... */` block
   carrying `@param`/`@returns` tags — the same JSDoc style enforced in
   packages via `eslint-plugin-jsdoc` — rather than a `//`-style comment above
   the definition. This applies to standalone ESM CLI helpers such as
   `scripts/ci/*.mjs` and their workflow callers, not just packaged sources.

   **Rationale**: keeps function contracts greppable and consistent with our
   usual JSDoc style across both packages and tooling scripts.

7. **Prefer named exports over `export *`.** List the re-exported names
   explicitly (`export { a, type B } from './module'`), barrel files included.
   Use `export *` only where a named list is impractical.

   **Rationale**: the public surface of a module stays visible in one place,
   and a new symbol never becomes public by accident.

8. **Use enums instead of magic strings.** A fixed set of values (statuses,
   types, operation names, keys) is a string `enum`, and code compares and
   assigns its members, not string literals. A zod schema reads it with
   `zod.nativeEnum()` or `zod.literal(Enum.Member)`.

   **Rationale**: this is the project convention; a typo becomes a type
   error, and every use of a value can be found by its member.

9. **Group related functions in a class with static methods.** Do not export
   loose module-level helper functions where the surrounding code uses a
   class as a namespace. An exception is code bundled into pages, where size
   matters: terser renames and drops unused module-level functions, but keeps
   method names. Such a module says so in a comment.

   **Rationale**: matches the existing code and keeps related helpers under
   one name.

### III. Testing Discipline

1. **Vitest** is the test runner for all packages. Each package has its own
   `vitest.config.ts`.

2. **Smoke tests** are available in several packages to validate that published
   exports resolve correctly (ESM, CJS, TypeScript).

3. **Coverage** is tracked per-package via `@vitest/coverage-v8` where
   configured.

### IV. Other

1. **Shared dependency versions must be identical** across all packages for
   libraries that cross package boundaries. This applies to `zod` (schema
   compatibility), all `@adguard/*` packages (internal workspace refs use
   `workspace:^`), and any other dependency managed via pnpm catalogs in
   `pnpm-workspace.yaml`. Mismatched versions can cause subtle runtime
   errors when objects or schemas are passed between packages.

2. **macOS and Linux** are the supported development platforms. Some commands
   may not work on Windows without WSL.
