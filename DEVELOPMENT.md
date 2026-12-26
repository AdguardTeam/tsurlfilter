# Development

This guide covers the development workflow, environment setup, and common tasks
for contributing to the `tsurlfilter` monorepo.

## Prerequisites

- **Node.js**: `^22.23.5 || ^24.22.1 || >=26.12.1` (the root `engines.node`
  range; use [nvm](https://github.com/nvm-sh/nvm) to manage versions)
- **pnpm**: v12.26.0 (see [pnpm installation](https://pnpm.io/installation))
- **Git**: latest stable version
- **OS**: macOS or Linux (some commands may not work on Windows without WSL)

## Getting Started

### Clone the Repository

The canonical development repository is private. The public repository is a
read-only mirror.

```bash
git clone https://github.com/AdGuardSoftwareLimited/ext-tsurlfilter.git
cd ext-tsurlfilter
```

### Install Dependencies

```bash
pnpm install
```

This installs dependencies for all packages in the monorepo. Shared dependency
versions are managed via [pnpm catalogs](https://pnpm.io/catalogs) in
`pnpm-workspace.yaml`.

### Building Packages

Package manifests are versionless in source. Before local builds, inject
temporary versions derived from each package's latest changelog heading:

```bash
node scripts/inject-package-versions.mjs
```

(There is no `--dev` flag: the script stamps every package from its own
`CHANGELOG.md` when called with no arguments, and a specific package with
`--package <name> --version <version>` for release builds. CI uses the shared
`set-dev-version` action for the same per-package dev stamping.)

Do not commit the injected `version` fields.

`@adguard/agtree` falls back to a `0.0.0-dev` version placeholder when the
injection step is skipped, so its local builds work without it; run the
injection for accurate version output.

There are two ways to build:

**1. Via Lerna (from the monorepo root)** — builds the package and all its
workspace dependencies automatically:

```bash
# Build all packages
npx lerna run build

# Build a specific package with its dependencies
npx lerna run build --scope=@adguard/dnr-converter
```

Lerna + Nx respect the dependency tree and cache build outputs.

**2. From the package directory** — builds only that package (dependencies must
already be built):

```bash
pnpm build
```

## Testing Unmerged Changes in the Browser Extension

Publishing is opt-in. A `release-wip/*` bridge run reports failures and
recoveries to `#adguard-extension-vcs`, mentioning the run starter (or the duty
group when the actor is a bot); other PR runs and skipped bridge runs stay
silent.

A **same-repository** PR that touches one of the six
browser-extension-consumed packages (the same `BRIDGED_PACKAGES` set the bridge
workflows publish, see `devex-bridge.yml`) is published to the internal
Artifact Keeper npm registry by the `devex-bridge.yml` workflow only when the PR
carries the `dev-builds` label, with run-scoped versions
`<next-patch>-dev.pr<N>.<run_number>`. The label is read when a run is created:
without it the workflow starts no jobs. Add the label to start a run without a
push:

```bash
gh pr edit <N> --add-label dev-builds
```

Fork PRs get no builds (the publish job is gated to same-repo PRs). A labeled
PR gets a comment with the exact versions once publishing finishes. Removing
the label stops later runs; a run that is already queued or in flight is not
interrupted.

To build the browser extension against them:

1. Create your branch in `AdGuardSoftwareLimited/browser-extension` as usual
   (e.g. `feature/AG-12345-…`) with whatever changes you need — CHANGELOG
   entries, source adaptations, etc.
2. In the browser-extension checkout, pin the dev builds with the
   consumer-side tool that lives there (`tools/ci/use-dev-builds.ts` — the
   TypeScript port of the tool that used to live in this repo):

   ```bash
   pnpm tsx tools/ci/use-dev-builds.ts --pr <N> --run <run-number> --extension . --with-dnr-converter --with-css-tokenizer --with-agtree --with-tsurlfilter --with-dnr-rulesets --with-tswebextension
   ```

   The registry is fixed — dev builds are only published to the internal
   Artifact Keeper npm registry. This points the six packages at the AK
   tarballs via `pnpm.overrides` (dependencies stay untouched) and refreshes
   `pnpm-lock.yaml`.
3. Commit `package.json` and `pnpm-lock.yaml`. The extension's regular CI
   builds the branch — installable builds are in the CI run's Artifacts
   (`dev-builds`, `chrome-dev-crx`).

After every push to a labeled tsurlfilter PR, and after a run triggered by the
`dev-builds` label, the dev builds are republished under a new run-scoped
version, so re-run the same command with the new run number from the comment
and commit the refreshed `package.json` / `pnpm-lock.yaml`.
The tool selects the highest published run number across all six packages and
requires the complete set for that run: if any package's build for the selected
run is missing on AK (the publish run failed), it fails loudly instead of falling
back to an older run or mixing builds from different runs. Head-scoped legacy
versions are ignored, so a PR whose builds predate the run-number change needs
a new push before it can be pinned.

A branch pinned to dev builds must never be merged. Before marking the
extension PR ready (once the real versions are released, or if testing is
abandoned), restore registry dependencies:

```bash
pnpm tsx tools/ci/use-dev-builds.ts --remove --extension .
```

Dev builds are published to the dedicated `npm-internal-dev` AK registry and
expire automatically 7 days after publish (AK lifecycle policy
`max_age_days=7`). There is no CI-side cleanup: a pinned branch stops resolving
once its dev versions expire (or are otherwise removed from AK). A PR left idle
for more than 7 days therefore loses its dev builds — with the label in place,
re-push (a trivial commit) or remove and re-add the `dev-builds` label to
republish them. A workflow re-run keeps the run number, so it does not publish
a different set.

### Requirements

The DevEx bridge workflow (`devex-bridge.yml`) requires the org-scoped
`ARTIFACT_KEEPER_URL` variable (base URL of the Artifact Keeper instance, e.g.
`https://ak.int.agrd.dev`) and the `ARTIFACT_KEEPER_API_KEY` secret — the same
pair the shared `deploy-to-ak-npm.yml` workflow uses. The npm registry URL is
derived as `${ARTIFACT_KEEPER_URL}/npm/npm-internal-dev`. If the URL variable
is unset it resolves to an empty string and every job fails loudly rather than
publishing to an empty registry URL.

On the **developer side**, running the pin tool (`tools/ci/use-dev-builds.ts`
in the browser-extension repo, or any `npm view` against the AK registry) needs
the same registry reachability: the AK host is internal, so you must be on the
internal network (VPN) and, if AK enforces read auth, have an npm token
acceptable to AK. A cold run against an unroutable host fails with
`ENOTFOUND`/`E401` — that is expected.

### If Something Goes Wrong

The recovery paths below are the documented ways to converge after a bridge
failure. The Slack failure alert names the failed job and step and links the
run; these are the documented commands (the alert message no longer carries
the retry hint):

- **A bridge run failed** (the dev-build set may be incomplete, or only the
  usage comment may be missing): with the label in place, push again, or
  *Re-run all jobs* on the failing run. Re-running only
  the failed jobs more
  than a day later trips the `retention-days: 1` artifact expiry (the
  version-record / tarball artifacts the `publish`/`comment` jobs download are
  gone), so
  prefer **Re-run all jobs** or a new push.
- **Dev pins stop resolving in the extension** (e.g. the PR was idle past the
  7-day TTL and the builds expired on AK): with the `dev-builds` label in
  place, re-push to the tsurlfilter PR or remove and re-add the label to
  publish fresh run-scoped versions, then re-pin in the browser-extension
  checkout with `pnpm tsx tools/ci/use-dev-builds.ts --run <run-number> --extension .`.
  There is nothing to unpublish by hand — AK's lifecycle policy reclaims
  expired builds on its own, and a removed build is gone for good (repeating
  its SHA will not restore it).

## Development Workflow

### Branch Strategy

- Create feature branches from `master`
- Use branch names with the pattern: `feature/AG-1234`, `fix/AG-1234`,
  `enhance/AG-1234` — where `AG-XXX` is the task number
- Open a pull request when ready for review

### Code Style

Each package has its own ESLint configuration (most use `airbnb-typescript`
base). See per-package linter configs for specific formatting rules.

### Linting

```bash
# Lint all packages
pnpm lint

# Lint a specific package (from its directory)
pnpm lint:code   # ESLint only
pnpm lint:types  # TypeScript type checking only
```

### Running Tests

```bash
# Run tests in all packages
npx lerna run test

# Run tests in a specific package (from its directory)
pnpm test
```

For `@adguard/tsurlfilter` and `@adguard/tswebextension`, build first, then
run the full validation:

```bash
pnpm build
pnpm test:prod   # lint + smoke tests + full test suite (no cache)
```

### Checking AGTree Documentation Drift

Run this command from `packages/agtree` before each release:

```bash
pnpm docs:drift
```

This networked command compares the committed examples with the latest upstream
documents. It reports added, removed, changed, and moved examples. Added examples
need review. Use `--fail-on-added` to reject them:

```bash
pnpm docs:drift -- --fail-on-added
```

Use `--source <id>` to check one source. Use `--pinned` to verify pinned
revisions. Add `--source-dir <directory>` to read local normalized `<id>.md`
files without network access. See `packages/agtree/test/README.md` for fixture
regeneration and drift triage.

## CI Checks and `test:prod`

Every package that is published or tested in CI exposes a `test:prod` script
that is the single entry point for verifying a package is healthy. It runs the
same ordered set of checks regardless of the package:

```text
lint → test:smoke (where applicable) → test:ci
```

- **`lint`** — runs `lint:code` (ESLint) and `lint:types` (TypeScript) and,
  where configured, `lint:md` (markdownlint).
- **`test:smoke`** — imports the built package from ESM, CJS, and TypeScript
  to verify that the published exports resolve correctly.
- **`test:ci`** — runs the full Vitest suite and writes JUnit XML output for
  CI reporting.

Not every package needs all three steps — packages with no unit tests (e.g.
`@adguard/api`, `@adguard/eslint-plugin-logger-context`) define `test:prod` as
`pnpm lint` only. The key rule is: **every package must have `test:prod`**, and
its Dockerfile stage must call it.

Each package's Docker test stage invokes `pnpm test:prod`. The `build.yml`
matrix computes affected packages through a **transitive** walk of `workspace:`
dependencies, so a change in `@adguard/agtree` automatically triggers the
`test-tsurlfilter` job without extra workflow conditions.

A change limited to the tests, Markdown, ESLint config or Vitest config of a
package triggers only the job of that package. A change limited to the root
`CHANGELOG.md` of a package triggers none. Do not use these files in another
package: when only they change, neither the pull request nor the push to
`master` runs the job of that other package. A failure would show up only in a
later run that includes this job, such as the nightly run on `master` or an
unrelated pull request.

## Common Tasks

### Adding or Updating a Shared Dependency

Shared dependency versions are managed via pnpm catalogs in
`pnpm-workspace.yaml`. To update a common dependency:

1. Edit the version in the `catalog:` section of `pnpm-workspace.yaml`.
2. Run `pnpm install` to update the lockfile.
3. Verify affected packages still build and pass tests.

### Adding a New Internal Dependency

Use `workspace:^` for cross-package references:

```json
{
  "dependencies": {
    "@adguard/agtree": "workspace:^"
  }
}
```

### Releasing a Package

Package versions live in changelogs, not manifests. Local builds use
`scripts/inject-package-versions.mjs` (no args — stamps every package from its
changelog); CI and release builds pass the selected package and an explicit
release version. See [DEPLOYMENT.md](DEPLOYMENT.md) for the release process.

### Clean Reinstall

```bash
# Remove all node_modules across the monorepo
pnpm clean

# Or clean and reinstall in one step
pnpm reinstall   # (alias: pnpm ri)
```

### Working with Sample Extensions

Source code is in `packages/examples/`. Build them with:

```bash
npx lerna run build --scope tswebextension-mv2
npx lerna run build --scope tswebextension-mv3
npx lerna run build --scope adguard-api-example
npx lerna run build --scope adguard-api-mv3-example
```

Built extensions are output to each example's `build/` directory and can be
loaded as unpacked extensions in the browser. Use
[test pages](https://testcases.agrd.dev) to validate filtering.

### Running Benchmarks

See [`packages/benchmarks/DEVELOPMENT.md`](packages/benchmarks/DEVELOPMENT.md)
for the benchmark workflow: per-package `pnpm bench` / `pnpm bench:browser` and
the `npx lerna run bench` aggregator.

### IDE Setup (VS Code)

Create a `tsurlfilter.code-workspace` file in the monorepo root:

```json
{
    "folders": [
        { "path": "packages/logger" },
        { "path": "packages/css-tokenizer" },
        { "path": "packages/agtree" },
        { "path": "packages/tsurlfilter" },
        { "path": "packages/dnr-converter" },
        { "path": "packages/tswebextension" },
        { "path": "packages/dnr-rulesets" },
        { "path": "packages/adguard-api" },
        { "path": "packages/adguard-api-mv3" },
        { "path": "packages/examples/adguard-api" },
        { "path": "packages/examples/adguard-api-mv3" },
        { "path": "packages/examples/tswebextension-mv2" },
        { "path": "packages/examples/tswebextension-mv3" }
    ]
}
```

Recommended extensions are listed in `.vscode/extensions.json`.

## Troubleshooting

### Issue: Dependencies fail to install

**Solution**: Clean and reinstall from the monorepo root:

```bash
pnpm ri
```

### Issue: Build fails with workspace dependency errors

**Solution**: Ensure workspace dependencies are built first. Use Lerna to build
a package with its dependencies:

```bash
npx lerna run build --scope=<package-name> --include-dependencies
```

### Issue: Mismatched `zod` versions inflate bundle size

**Solution**: All packages must use the same `zod` version, managed via pnpm
catalogs in `pnpm-workspace.yaml`. Do not pin a different version in individual
packages. Duplicate versions get bundled separately, increasing the final bundle
size.

### Issue: Git pre-commit hook modifies `package.json`

This is expected. The pre-commit hook strips the `packageManager` field from
`package.json` before committing and restores it afterward.

### Issue: Linking packages to non-pnpm projects

**Solution**: Use `--shamefully-hoist` to create a flat `node_modules`
structure compatible with other package managers:

```bash
pnpm install --shamefully-hoist
```

For pnpm-based projects, use [`pnpm link`](https://pnpm.io/cli/link).

## Docker CI

CI builds and tests run inside Docker using a multi-stage `Dockerfile` at the
repo root. Each package has a dedicated `--target` stage for builds and tests.

### Local Verification

```bash
docker buildx build --build-arg TEST_RUN_ID=local-$(date +%s) \
  --target test-tswebextension-output --output type=local,dest=output .
```

### How It Works

- **Layer caching**: the `deps` stage is cached until `package.json` /
  `pnpm-lock.yaml` change; the `source` stage is cached until source code
  changes.
- **`TEST_RUN_ID`**: a build arg that busts only test-stage caches so CI always
  re-runs tests while reusing build layers.
- **`test:ci` scripts**: per-package scripts that produce JUnit XML output for
  CI reporting.

## Additional Resources

- [README.md](README.md) — Project overview and package listing
- [AGENTS.md](AGENTS.md) — AI agent instructions and code guidelines
- [Lerna Commands](https://lerna.js.org/docs/api-reference/commands) — Lerna CLI
  reference
- [pnpm Catalogs](https://pnpm.io/catalogs) — Shared dependency version
  management
