# Publish release — monorepo package

This document describes the publish pipeline for a **single package** of a
pnpm/Lerna monorepo (e.g. the `ext-tsurlfilter` workspace). For single-package
libraries, the org-level [`deploy-to-npm.yml`](https://github.com/AdGuardSoftwareLimited/actions/blob/master/.github/workflows/deploy-to-npm.yml)
workflow is used instead; this workflow exists because monorepo packages tag
as `<package>-v<version>` and each package has its own Docker
`build-<package>-output` / `test-<package>-output` targets.

This workflow is consumed by this repository's own `publish-release.yml`;
`DEPLOYMENT.md` documents the repo-specific parameters and per-package
topological publish order.

## Overview

`_publish-release-monorepo.yml` publishes one monorepo package:

1. **Parse** — reads `packages/<package>/CHANGELOG.md`, extracts the released
   version, and computes the tag `<package>-v<version>` and npm dist-tag
   (`latest`, or the prerelease channel like `alpha`/`beta`).
2. **Test and build** — injects temporary versions into all publishable
   manifests, runs the package's Docker `test-<package>-output` and
   `build-<package>-output` targets, verifies the produced `.tgz`, posts the
   release-contents annotations and job summary via the shared
   [`show-release-contents`] action, and uploads the `.tgz` as an Actions
   artifact. The reviewer reads them in this job on the run page before
   approving the environment gate; the approval dialog does not show them.
3. **Check dependency floors** — checks the uploaded `.tgz` against the lowest
   allowed versions of its `@adguard/*` dependencies, in a job without secrets.
   [`DEPLOYMENT.md`](../../DEPLOYMENT.md#publishing-order) describes the checks.
   Nothing is published when this job does not succeed.
4. **Publish** — publishes the `.tgz` to npm with OIDC trusted publishing,
   under the computed dist-tag. With the `publish_target: ak` input the npm
   leg is skipped and the `.tgz` goes to the internal Artifact Keeper npm
   registry instead (used for dnr-rulesets releases, whose public npm package
   is fed by the weekly `latest`-line snapshot of
   `publish-stable-dnr-rulesets.yml`).
5. **Tag** — creates the `<package>-v<version>` annotated tag on the target
   ref **only after the publish leg has succeeded** (npm or Artifact Keeper)
   through the shared
   [`create-git-tag@master`](https://github.com/AdGuardSoftwareLimited/ext-shared-actions/tree/master/.github/actions/create-git-tag)
   action, with `tag` and `tag-message` set to the tag. The action creates and
   pushes a missing tag without force, succeeds without a push when the
   existing tag points at the same peeled commit, and fails without moving the
   tag when it points at another commit (`tag after build, never move a tag`).
6. **Release legs (parallel)** — two sibling jobs with the same guard:
   **private release** creates the GitHub Release of record in this
   repository, and **mirror and release** mirrors refs to the public repo and
   creates the public GitHub Release. Both attach the same changelog and
   package. The private leg is forward-only: versions released before it
   existed are not backfilled.
7. **Notify** — the caller (`publish-release.yml`) owns the single `notify`
   job. It posts one release summary on success (identity rows and, for
   `publish_target: ak`, the Artifact Keeper install hint) or one failure
   alert listing the failed jobs and steps through the shared `alert` action.
   The summary resolves the alert state; repeats post in the alert thread and
   there is no separate recovery message. A successful `dry_run` release
   stays silent — no summary, no alert and no state write — while a failed
   dry-run still posts one failure alert.

## Inputs

| Input | Type | Default | Description |
| --- | --- | --- | --- |
| `package` | string | *required* | Package directory name under `packages/`; also the tag prefix and `.tgz` base name (e.g. `agtree`) |
| `npm_package_name` | string | *required* | npm package name for the release summary (e.g. `@adguard/agtree`) |
| `target_repo` | string | *required* | Public mirror repo (e.g. `AdguardTeam/tsurlfilter`) |
| `ref` | string | `''` | Ref to publish (merge commit SHA) — pin to the release PR merge commit; an empty ref checks out the commit that started the run, for a manual run the tip of the selected branch. |
| `team` | string | `extensions` | Team label for runner selection |
| `environment` | string | `npm` | GitHub environment for npm publish protection rules |
| `dry_run` | boolean | `false` | Run `npm publish` with `--dry-run`: nothing is published, but npm still contacts the registry and fails if a non-deprecated stable version is already published; a published prerelease or deprecated version still passes. For CI testing. |
| `publish_target` | string | `npm` | Registry to publish to: `npm` (default) or `ak` (internal Artifact Keeper npm registry) |

## Outputs

| Output | Description |
| --- | --- |
| `tag` | Release tag `<package>-v<version>` |
| `version` | Version parsed from the package changelog |
| `dist-tag` | npm dist-tag the release published under |
| `release-url-private` | URL of the private GitHub Release |
| `release-url-public` | URL of the public GitHub Release |

## Tag convention

Monorepo packages are tagged `<package>-v<version>`, **not** `v<version>`
(e.g. `agtree-v4.2.1`, `tsurlfilter-v6.0.2`). Each package keeps the history
of its own tags; the `parse-changelog` building block's hardcoded `v<version>`
tag output is ignored — the caller composes `<package>-v<version>` and only
uses `parse-changelog`'s `version`/`changelog`/prerelease outputs.

## Version injection

Publishable package manifests intentionally do not store versions. Before the
Docker build, the workflow runs the consumer repository's
`scripts/inject-package-versions.mjs`: the selected package receives the
version parsed from its changelog, while dependencies receive the latest
released versions from their own changelogs. The workflow verifies the packed
manifest version before uploading the tarball.

## Publishing order (monorepo packages)

`workspace:^` dependencies are rewritten to the injected changelog versions by
`pnpm pack`, so packages must be published **in topological order** so that
dependencies are always already on the registry. The order for
`ext-tsurlfilter` is documented in
[`DEPLOYMENT.md`](../../DEPLOYMENT.md#publishing-order) (single source of truth —
keep the diagram there, not duplicated here, so it cannot rot).

## GitHub Environment

The `publish` job uses the **`npm`** GitHub environment (input `environment`).
With `publish_target: ak`, the `publish-ak` job runs with **no environment**
(`environment: ''`) — the AK publish authenticates with the
`ARTIFACT_KEEPER_API_KEY` secret instead of npm OIDC and stays ungated (no
approval), like the stable line's AK publish. The environment gate applies to
the job regardless of `dry_run`, so an npm dry-run also needs approval from a
second reviewer (`prevent_self_review`).

| Setting | Value |
| --- | --- |
| **Environment name** | `npm` |
| **Protection rules** | Prevent self-review; reviewers: `extensions` team |
| **Purpose** | Restricts who can publish to npm |

The environment must exist in the consumer repo **before** the first publish
runs — an environment auto-created by a first workflow run has no protection
rules. Provision it via `terraform-github` (`team_extensions.tf`, `npm`
environment with the `extensions` team as reviewer).

## Notifications

The caller's `notify` job posts through the shared `alert` action
(`AdGuardSoftwareLimited/ext-shared-actions/.github/actions/alert@master`) to
`#adguard-extension-vcs`. A successful release posts one summary; a failed
release posts one alert listing the failed jobs and steps. A successful
`dry_run` release posts nothing and writes no state, while a failed dry-run
still posts the failure alert. A merged release PR
mentions its merger or actor, and a dispatch mentions the run starter (the
duty group `extensions-duty` replaces a bot login); repeats post in the alert
thread and the summary resolves the alert state, with no mention on repeats or
the summary. For Artifact Keeper publishes, the summary
includes install instructions for the internal AK registry: a project-scoped
`npm config set @adguard:registry … --location=project` (a global entry in
`~/.npmrc` would redirect every `@adguard` install to the VPN-only AK host, so
the cleanup step is included too) plus `pnpm add`. The message intentionally
carries no re-run command — how to re-run a release manually is documented in
`DEPLOYMENT.md` ("Re-running a release manually"). Notification failures are
non-blocking. Cancelled release runs are reported by
`publish-release-cancelled.yml`.

## Troubleshooting

### "No released version found in CHANGELOG.md"

A publishable package has no normalized release heading. The script checks the
changelog of every package, also of the ones that the released package does not
depend on. Every publishable changelog must use bracket version headings
(`## [X.Y.Z] - date`). A `v` prefix (`## [v6.0.2]`) is not supported.

### npm publish fails with a duplicate-version error

For a non-deprecated stable version, npm rejects a duplicate client-side with
`You cannot publish over the previously published versions: <version>.` (no
HTTP 409). A re-publish of a prerelease passes this check and is then rejected
by the registry with `E403`.

- **Partial publish** (npm publish succeeded but the tag, the private release,
  or the mirror leg failed transiently): do **not** bump the version. Re-run
  the failed jobs on the original run so the tag, private release, and public
  release complete for the already published version — a fresh dispatch would
  rebuild and fail at the publish step without ever re-attempting the
  tag/release.
- **This release did not publish it** (the version was on npm before): bump the
  version via the prepare workflow and release the new version.

### Tag already exists

The tag `<package>-v<version>` already exists on origin. It is created only
**after** the publish leg succeeds, through the shared
`AdGuardSoftwareLimited/ext-shared-actions/.github/actions/create-git-tag@master`
action, and the action never moves or rewrites a tag.

- **Same commit** — when the existing tag points at the same peeled commit as
  the checked-out release commit, the tag job succeeds without a push and the
  tag stays unchanged. A partially completed run on the same commit can still
  be completed by re-running failed jobs.
- **Partial publish** — the version is already on the registry but the tag or
  one of the GitHub Release legs failed: do **not** bump the version and do not
  re-dispatch. Re-run the failed jobs of the original run; the tag job
  succeeds without a push on the same commit and the release legs complete.
  The tag does not prove both GitHub Releases exist — it is pushed before
  either release job starts and stays when one of them fails, and versions
  from before this change have no private release.
- **Another commit** — when the tag points at a different commit, the tag job
  fails with an error naming both commits and does not move the tag. To ship
  the same change again, bump the version via the prepare workflow instead of
  rewriting the existing one. The workflow releases only the prepared
  `<package>-v<version>` version; its dispatch takes `package`, `ref` and
  `dry_run`.

A `dry_run` re-run never reaches this: under `dry_run` the tag, gh-release, and
mirror-and-release jobs are skipped. A published non-deprecated stable version
fails earlier at the publish step, since `--dry-run` still contacts the
registry.

### Re-running a failed publish

Go to **Actions → Publish release → Run workflow** and trigger the caller with
`package` and the `ref` pinned to the merge commit SHA of the release PR. Do
not leave `ref` empty: it publishes whatever the changelog says at the tip of
the branch selected for the run, and that may already be a newer version. The
workflow file comes from the git ref the run is dispatched from, not from the
`ref` input: dispatch from the branch that carries the fix (for example
`master` after the fix is merged), and pass the release commit (the merge
commit SHA of the release PR) in the `ref` input. For failures after something
has already been published, re-dispatching is not safe — see
["Re-running a release manually"](../../DEPLOYMENT.md#re-running-a-release-manually)
in `DEPLOYMENT.md` for the right recovery path.

- **Nothing was published** (e.g. a genuine pre-publish failure): for a
  transient failure do **not** bump the version; re-dispatch the publish
  pinned to the release commit (the merge commit SHA of the release PR). An
  identical pinned re-dispatch only helps with transient failures; a
  deterministic build or test failure needs a fix and a new release (bump the
  version via the prepare workflow).

Optionally set `dry_run: true` to validate the pipeline: it does not publish,
tag, or release, but `--dry-run` still contacts the registry and fails if a
non-deprecated stable version is already published; a published prerelease or
deprecated version still passes. In the normal post-release state,
non-deprecated stable versions on the `master` tip (empty `ref`) are already
published, so a dry-run of such a version against the `master` tip fails at
the publish step; a version left unpublished by a failed pre-publish release
can also pass. An npm dry-run also still needs approval in the `npm`
environment; the Artifact Keeper publish is ungated.

[`show-release-contents`]: https://github.com/AdGuardSoftwareLimited/ext-shared-actions/tree/master/.github/actions/show-release-contents
