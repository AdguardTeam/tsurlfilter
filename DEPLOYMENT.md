# Deployment

This repository publishes **10 npm packages** from a pnpm/Lerna monorepo. The
release pipeline is implemented in this repository's own monorepo workflows
(`_prepare-release-monorepo.yml`, `_publish-release-monorepo.yml`) and their
thin callers; this page documents the repo-specific parameters.

## Release workflow docs

- [Prepare release (monorepo package)](.github/docs/prepare-release-monorepo.md)
- [Publish release (monorepo package)](.github/docs/publish-release-monorepo.md)

## Packages

Each package is a separate directory under `packages/`, published
independently as its own npm package and tagged `<tag prefix>-v<version>`.

| Directory | npm package | tgz | Tag prefix |
| --------- | ----------- | --- | ---------- |
| `packages/logger` | `@adguard/logger` | `logger.tgz` | `logger` |
| `packages/css-tokenizer` | `@adguard/css-tokenizer` | `css-tokenizer.tgz` | `css-tokenizer` |
| `packages/agtree` | `@adguard/agtree` | `agtree.tgz` | `agtree` |
| `packages/tsurlfilter` | `@adguard/tsurlfilter` | `tsurlfilter.tgz` | `tsurlfilter` |
| `packages/dnr-converter` | `@adguard/dnr-converter` | `dnr-converter.tgz` | `dnr-converter` |
| `packages/dnr-rulesets` | `@adguard/dnr-rulesets` | `dnr-rulesets.tgz` | `dnr-rulesets` |
| `packages/tswebextension` | `@adguard/tswebextension` | `tswebextension.tgz` | `tswebextension` |
| `packages/adguard-api` | `@adguard/api` | `adguard-api.tgz` | `adguard-api` |
| `packages/adguard-api-mv3` | `@adguard/api-mv3` | `adguard-api-mv3.tgz` | `adguard-api-mv3` |
| `packages/eslint-plugin-logger-context` | `@adguard/eslint-plugin-logger-context` | `eslint-plugin-logger-context.tgz` | `eslint-plugin-logger-context` |

Package manifests intentionally have no `version` field. Each version is
derived from the package changelog and injected temporarily by
`scripts/inject-package-versions.mjs` before testing and packing.

## Release process

1. **Prepare**: dispatch `prepare-release.yml` with the package name and required
   `version` input — a release version **with** the `v` prefix, e.g. `v5.0.4`
   (matching the org-wide `create-release-pr` schema; a bare `5.0.4` is also
   accepted). It finalizes the package's `CHANGELOG.md`, pushes
   `release-bump/<package>-v<version>` and opens the release PR. The Actions
   run list shows the requested package and version, for example
   `Prepare release tsurlfilter v4.2.0`.
2. **Merge**: review and merge the release PR into `master`.
3. **Publish**: `publish-release.yml` auto-fires on the merged
   `release-bump/<package>-v<version>` PR — Docker test + build → check of the
   dependency floors (see [Publishing order](#publishing-order)) → npm publish
   (`@adguard/dnr-rulesets` releases publish to the internal Artifact Keeper
   instead of npm; its npm package is fed by the weekly `latest`-line snapshot
   of `publish-stable-dnr-rulesets.yml`, see AG-59859) → tag
   `<package>-v<version>` (created only after the publish
   succeeds) → private GitHub Release in this repository and, in parallel,
   mirror to `AdguardTeam/tsurlfilter` + public GitHub Release → Slack.

There is no version-increment workflow. Start the next release by dispatching
`prepare-release.yml` with the next version.

For a dry-run of the publish pipeline, dispatch `publish-release.yml` with
`dry_run: true`. It does not publish, tag, or release, but `--dry-run` still
contacts the registry and fails if a non-deprecated stable version is already
published; a published prerelease or deprecated version still passes. An npm
dry-run also still needs approval in the `npm` environment (Artifact Keeper
publish is ungated).

### Re-running a release manually

The Slack notification intentionally carries no re-run command — see this
section instead.

- **Transient failure before anything was published** (e.g. the npm 429
  throttle or a registry hiccup): re-dispatch the publish pinned to the release
  commit. The changelog at `master` tip may already describe a newer version,
  so always pass the merge commit SHA of the release PR:

  ```bash
  gh workflow run publish-release.yml \
    -f package=<package> \
    -f ref=<merge-commit-sha-of-the-release-pr>
  ```

- **Partial publish** (the version is already on the registry, but a later leg
  failed — e.g. tag or mirror): do **not** re-dispatch — the publish would be
  rejected (409) and the later legs are gated on a successful publish. Re-run
  the failed jobs of the original run instead, so the tag and both GitHub
  Releases (private and public) complete for the already-published version:

  ```bash
  gh run rerun <run-id> --failed
  ```

  If the publish leg itself succeeded but the downstream jobs were *skipped*
  (rather than failed — e.g. the pre-fix skip propagation in AG-59411):
  re-running does not help. A run with no failures still offers *Re-run all
  jobs* (`gh run rerun <run-id>`), which re-runs skipped jobs too, but a
  re-run replays the original workflow revision and commit SHA — the pre-fix
  `if` conditions would skip the same jobs again — and re-running the publish
  leg would hit the 409 anyway. Re-dispatch with the pinned `ref` above only
  if the version is not yet on the registry, otherwise complete the
  tag, private-release, and mirror legs manually.

## Scheduled automation

- `build.yml` runs a nightly full CI matrix (all `test-<package>-output`
   targets) daily at 03:17 UTC on `master`; regular master pushes run only the
   affected closure against the previous master commit. Two accepted gaps are
   backstopped by the nightly: a semantic merge conflict between two
   individually-green merges, and a *pending* push run replaced by a newer
   push (GitHub keeps one pending run per concurrency group), whose range
   waits for the nightly. Nightly failures are
   reported to Slack (`#adguard-extension-vcs`) and are owned by the
   Extensions on-call.
- `update-companiesdb.yml` regenerates the tswebextension companies database
   every Tuesday at 11:00 UTC and pushes meaningful changes to `master` through
   Octopass `protected-push` (the commit avoids `[skip ci]` so `mirror.yml`
   still syncs the update to the public repo). Failures are reported to Slack.
- `publish-stable-dnr-rulesets.yml` builds and publishes `@adguard/dnr-rulesets`
   once daily (00:17 UTC) from the `stable/dnr-rulesets-5.0`,
   `stable/dnr-rulesets-6.0`, `stable/dnr-rulesets-6.1` and
   `stable/dnr-rulesets-7.0` branches; the older stable lines are no longer
   published. The lines do not share a ruleset format: 5.0 is built with
   `@adguard/dnr-converter` 1.x, while 6.0, 6.1 (2.x) and 7.0 (3.x) split the
   metadata into `metadata.chunk` rules, so a 5.0 reader loads none of them. On
   top of that, each line is pinned by its own dist-tag, so a consumer stays on
   the converter major its rulesets were produced with. Each line therefore
   has its own dist-tag:

   | Line | Branch | Dist-tag |
   | --- | --- | --- |
   | 5.0 | `stable/dnr-rulesets-5.0` | `latest` |
   | 6.0 | `stable/dnr-rulesets-6.0` | `stable-6.0` |
   | 6.1 | `stable/dnr-rulesets-6.1` | `stable-6.1` |
   | 7.0 | `stable/dnr-rulesets-7.0` | `stable-7.0` |

   `latest` stays on 5.0 until consumers read the 6.0 format; to move it,
   change `LATEST_LINE` in the workflow, this table and `AGENTS.md`
   (`scripts/ci/check-package-lists.mjs` fails on a mismatch). 6.0 stays in
   the list while `stable/v5.5`, which pins a 6.0 version, is still supported.
   Versions use `<major>.<minor>.<UTC timestamp>` and are injected only for
   that build.
   Each line runs `_publish-stable-dnr-rulesets-line.yml` and publishes its
   tarball to the internal Artifact Keeper npm registry (shared
   `deploy-to-ak-npm.yml`), where the browser-extension auto-build installs
   rulesets from. The public npm registry receives the `latest` line only,
   once a week — on the Monday round; `resolve-lines` computes the per-line
   `publish_npm` flag, and a manual dispatch can force it with
   `publish_npm: true` for the `latest` line (a dispatch that asks for npm on
   another line fails). Other lines stay Artifact-Keeper-only: their npm tags
   never existed, so nothing can depend on them. The npm leg is an
   idempotency check with `scripts/ci/check-npm-version.sh` followed by the
   publish; the check fails closed, so a 429, 5xx or timeout skips the publish
   instead of pushing blindly, and there is no automatic retry (a failed
   publish waits for the next weekly round, AG-59859). A manual dispatch with
   `line` set publishes one line; an empty `line` publishes all of them.
   Failures are reported to Slack.
  - **npm metadata budget**: the packument
    (`https://registry.npmjs.org/@adguard%2Fdnr-rulesets`) is ~79 MB of the
    registry's 100 MB limit, from 22 000+ versions at ~4 KB each, and it only
    grows — published versions cannot be removed. The weekly `latest` line adds
    ~0.2 MB a year; daily publishing of every line (four today, at the same
    ~4 KB per version) adds ~6 MB a year and leaves under 3.5 years on the
    remaining ~21 MB, after which npm rejects every publish with
    `E406 ... metadata is too large`. Check the size before raising the cadence — a one-byte range request answers with the total in
    `content-range`, without downloading the 79 MB document:

    ```bash
    curl -sS -r 0-0 -D - -o /dev/null \
      https://registry.npmjs.org/@adguard%2Fdnr-rulesets | grep -i '^content-range'
    ```

    Above ~85 MB, treat it as a project (a new package name or another
    registry), not a routine publish. npm support asked for this lower cadence
    after lifting the 429 throttle (AG-58867, AG-59859).
  - **Prerequisite — the branch must be on the current CI** (root
    `Dockerfile` with a `dnr-rulesets-auto-build-output` target,
    `scripts/inject-package-versions.mjs`, `.github/actions/docker-build`
    and the `scripts/ci` helpers in the branch tip). The `resolve-lines`
    job skips a scheduled line whose branch is absent, or whose tip lacks
    these files, so the runs neither fail nor spam Slack during a backport
    window; a manual dispatch of such a line fails. A branch that exists
    but cannot be fetched fails the round instead of being skipped.
  - **Adding a line**: create `stable/dnr-rulesets-<line>` from the
    release commit of that version, add the line to `ALL_LINES` in the
    workflow and to this list and `AGENTS.md`
    (`scripts/ci/check-package-lists.mjs` fails on a mismatch).
  - **Branch protection required**: the pipeline publishes straight from
    the tip of each stable branch, and its only environment,
    `npm-stable-dnr-rulesets`, restricts the workflow ref (limited to
    `master`), not the stable branch it builds, so push access to
    `stable/dnr-rulesets-*` is effectively publish access (bypassing the
    `npm` environment review that gates normal releases). These branches
    are covered only by the organization-wide rulesets (no force push,
    committer email, no bare issue references); the terraform-github
    repository rulesets (`strict-master`, `require-ci-before-merge`)
    protect only `master` and `release/**`. Provision a ruleset for
    `stable/dnr-rulesets-*` in terraform-github to restrict pushes and
    deletion.

## Publishing order

`workspace:^` dependencies are rewritten to real versions by `pnpm pack`, so
packages must be published in **topological order**:

```text
logger, css-tokenizer, agtree, eslint-plugin-logger-context
  -> tsurlfilter
    -> dnr-converter
      -> dnr-rulesets, tswebextension
        -> adguard-api, adguard-api-mv3
```

The order is enforced at release time. A packed `workspace:^` dependency is
rewritten to `^<its latest changelog version>`, the *floor* of the range, and
the workspace tests never run against that floor. Before it publishes, the
workflow therefore runs two checks on the packed tarball. They cover the
`@adguard/*` packages in its manifest, also the ones from other repositories:

1. `scripts/ci/check-dependency-floor-versions.mjs` checks that each floor
   version of `dependencies`, `peerDependencies` and `devDependencies` exists on
   npm.
2. `scripts/ci/check-dependency-floors.mjs` installs the tarball with
   `dependencies` and `peerDependencies` at their exact floors and bundles every
   JavaScript file of the package with esbuild. A package that imports a name, a
   subpath or a module that the floor of a dependency does not have fails here. No
   code of the packages runs, so files that need a browser are checked as well.

The second check only finds what a bundler can know without running the code.
These problems are known to pass:

- a missing name of a CommonJS file with the extension `.js`, such as the one of
  `@adguard/assistant`, or of a `.cjs` file that re-exports another file. The
  names of other `.cjs` files, such as `@adguard/dnr-converter/cli`, are checked
- a missing name of a dependency that has `export *` from such a file, or from a
  package of another scope
- a name that is missing only in the file for Node. When a package has several files
  for the same import, esbuild takes the one for browsers or bundlers
- a missing property of a value, such as a default import or the result of
  `import()` or `require()`. The value of `import * as dep` is only checked where
  the code reads `dep.name`, not in `const { name } = dep`
- a missing file that the code looks up itself, such as the redirects that the
  CLI of `@adguard/tswebextension` copies from `@adguard/scriptlets`
- an import that Node cannot resolve but a bundler can, such as a file without
  its extension
- an import of an `@adguard/*` package that is not declared, if a dependency
  brings it along
- an entry point of the package itself that is not in the tarball
- a missing type, because `.d.ts` files are not checked

It can also fail when no floor is too low:

- the code reads a name from `import * as` only to find out if the dependency has
  it, or a CommonJS file has code that an ES module does not allow, such as a
  `with` statement or `delete name`. Both work in Node
- a new release of a package breaks one of the dependencies. The packages that
  only a dependency declares are installed in their newest allowed version, as for
  a user

When the first check prints `Not on npm`, release that dependency, then start the
publishing again for the same commit. When it prints `Could not be checked on
npm`, npm itself failed, for example because the registry did not answer. Then run
the job again.

When the second check fails because a floor does not have what is imported, the
floor must be raised:

1. Look for a release of that dependency that has it. If there is none, release a
   new version of the dependency first.
2. Raise the floor to that release, in the `package.json` of the package or in the
   catalog of `pnpm-workspace.yaml`. Only the floor of a `workspace:^` dependency
   cannot be raised by hand, because it is the latest version in the changelog of
   the dependency.
3. Publish the package from a later commit that has the new floor (`ref`).

`@adguard/dnr-converter` also has a peer dependency on the external
`@adguard/re2-wasm` (published from `ext-re2-wasm`, Wave 4A/4B) — consumed from
the npm registry at install time, not built in this repo.

`@adguard/agtree` is the rule parser of `@adguard/scriptlets`, which is
published from the separate `ext-scriptlets` repository and consumed here
through the pnpm catalog. Scriptlets is therefore an external step of the same
order:

```text
agtree (this repository)
  -> scriptlets (ext-scriptlets)
    -> tsurlfilter, dnr-converter, tswebextension
```

Release `@adguard/scriptlets` right after `@adguard/agtree`, bump its catalog
pin here, and only then release the packages that depend on it — as patch
versions, since only a dependency pin changes. The published tarballs of
`tsurlfilter`, `dnr-converter` and `tswebextension` pin the scriptlets version
exactly, while the browser extension depends on scriptlets directly, so
differing pins leave it with two copies of every shared dependency. That is how
the `@adguard/agtree` 5.0.0 release left a duplicate `@adguard/agtree` in the
extension's tree, and its bundle-size gate rejects duplicate package versions.

## GitHub Environment

The `npm` environment (protects npm publishing with the `extensions` team as
reviewer) is provisioned via `terraform-github`. GitHub npm OIDC trusted
publishing matches the **caller workflow** identity, so register each package's
publisher for the workflow that actually invokes `deploy-to-npm.yml`:

- **Nine normal packages** — register the trusted publisher for this repo's
  `publish-release.yml` (which calls the monorepo publish engine) and restrict
  it to the `npm` environment.
- **`@adguard/dnr-rulesets`** — the stable line is the only npm publisher:
  `publish-stable-dnr-rulesets.yml` publishes the `latest` line once a week
  (see "Scheduled automation"). Its OIDC trusted publisher must be registered
  against a dedicated environment, `npm-stable-dnr-rulesets` — the value
  `_publish-stable-dnr-rulesets-line.yml` passes as `environment` — with:
  - **no** required reviewers: the round is unattended and must not wait on
    approval;
  - **deployment branches limited to `master`**.

  An environment does not have to mean approval. Without the branch
  restriction npm accepts a publish from any branch, so anyone who can push a
  branch could dispatch the workflow from it and put that build on `latest`.
  Do not reuse the `npm` environment: its `extensions` reviewer would block the
  unattended round. Provision the environment in `terraform-github`. Normal
  releases keep `publish_target: ak` and skip `deploy-to-npm.yml`. The AK
  publish runs without a GitHub environment (no approval gate), like the
  stable line.

## External setup checklist

The repository configuration alone does not make publishing and mirroring
operational. Before enabling the workflows, verify:

- **Approve outside-collaborator / fork PR runs** in repository Settings >
  Actions > fork pull request workflows ("Require approval for all outside
  collaborators", or the stricter variant): the PR CI runs PR-controlled
  Docker builds and PR-modified steps of `build.yml` on the persistent
  self-hosted team-extensions runners, so requiring approval on fork PRs is a
  hard trust-boundary prerequisite (see the `build.yml` header).
- Octopass grants cover `_prepare-release-monorepo.yml`,
  `_publish-release-monorepo.yml`, `mirror.yml`, and `protected-push` from this
  repository.
- The nine normal npm packages trust `AdGuardSoftwareLimited/ext-tsurlfilter`,
  workflow `publish-release.yml`, with the `npm` environment restriction.
  `@adguard/dnr-rulesets` trusts workflow `publish-stable-dnr-rulesets.yml`
  with the `npm-stable-dnr-rulesets` environment — no required reviewers,
  deployment branches limited to `master` (weekly `latest`-line publish — see
  "GitHub Environment" above).
- `AdguardTeam/tsurlfilter` exists as the public mirror, its workflows are
  disabled by the shared mirror action, and the previous Bitbucket mirror is
  disabled.
- The org secret `ARTIFACT_KEEPER_API_KEY` and the org variable
  `ARTIFACT_KEEPER_URL` are visible to this repository (required by the AK
  publish job, which calls the shared `deploy-to-ak-npm.yml` with
  `secrets: inherit` — the called workflow does not declare a
  `workflow_call.secrets` block, so passing a named secret would fail the run
  at startup; `inherit` is the pattern used by every other AK consumer).
- One push to `master` successfully mirrors branches, tags, and notes to the
  public repository.
