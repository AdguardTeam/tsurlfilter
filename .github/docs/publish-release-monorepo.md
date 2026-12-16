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
3. **Publish** — publishes the `.tgz` to npm with OIDC trusted publishing,
   under the computed dist-tag. With the `publish_target: ak` input the npm
   leg is skipped and the `.tgz` goes to the internal Artifact Keeper npm
   registry instead (used for dnr-rulesets releases, whose public npm package
   is fed by the weekly `latest`-line snapshot of
   `publish-stable-dnr-rulesets.yml`).
4. **Tag** — creates the `<package>-v<version>` tag on the target ref **only
   after the publish leg has succeeded** (npm or Artifact Keeper;
   `force: false`, the shared `git-tag.yml` default, so an existing tag is never
   silently moved — a re-run of an already-released version fails instead of
   rewriting history).
5. **Release legs (parallel)** — two sibling jobs with the same guard:
   **private release** creates the GitHub Release of record in this
   repository, and **mirror and release** mirrors refs to the public repo and
   creates the public GitHub Release. Both attach the same changelog and
   package. The private leg is forward-only: versions released before it
   existed are not backfilled.
6. **Changelog publication date** — after the private release of record
   exists and `mirror-and-release` has finished, the `stamp-changelog-date`
   job reads its `published_at` from the
   private repository (`GET /repos/AdGuardSoftwareLimited/ext-tsurlfilter/releases/{id}`),
   requires a published release (not a draft) with a valid timestamp, and
   writes the UTC publication date into the undated `## [<version>]` heading of
   `packages/<package>/CHANGELOG.md` in `master` through `protected-push` with
   `expected-sha`. The job requests only `contents: read` (for the private
   release `GET`) and `id-token: write` (Octopass OIDC for `protected-push`).
   The private release remains the release of record; the public mirror
   release and the tag archive stay unchanged with the undated heading. The
   prepare workflow's finalizer emits the undated heading.
7. **Notify** — posts a Slack success message after both release legs and the
   changelog stamp succeeded; a separate job alerts the channel when any leg
   of the unattended release fails, including the stamp.

## Changelog publication date and reruns

The package changelog heading stays undated during prepare
(`## [<version>]`). The release check uses the private GitHub Release of
record: `stamp-changelog-date` requires `draft == false` and a non-empty,
parseable `published_at`, and stamps `## [<version>] - YYYY-MM-DD` using its
UTC date. The public mirror release is unchanged, and the tag archive keeps
the undated heading.

A stamp failure does not cancel the release or move the tag. Fix the cause and
use **Re-run failed jobs**: a rerun on the same date is idempotent and creates
no second commit. Successful `parse` and `gh-release` jobs are not rerun and
keep their outputs (`version`, `release-id`) for the stamp job; a successful
`mirror-and-release` job is not rerun either. The stamp waits for
`mirror-and-release` only to run after both release legs finish:
`mirror-and-release` pushes to the public `target_repo`, while the stamp
pushes to `master` of this repository, so there is no race on `master`. If
`mirror-and-release` fails, the stamp still runs after it: the guard only
requires a successful `gh-release`. `contents:
read` covers the private release `GET` because `RELEASE_REPO` is this
repository (`AdGuardSoftwareLimited/ext-tsurlfilter`), not the public mirror
`target_repo`; `protected-push` authenticates with Octopass via
`id-token: write`. A `GITHUB_TOKEN`-created release emits `release.published`,
but events created with `GITHUB_TOKEN` do not start new workflow runs; a
future draft flow that calls stamp after manual publication is a
coordination gate only and is not implemented in this workflow.

## Inputs

| Input | Type | Default | Description |
| --- | --- | --- | --- |
| `package` | string | *required* | Package directory name under `packages/`; also the tag prefix and `.tgz` base name (e.g. `agtree`) |
| `npm_package_name` | string | *required* | npm package name for the Slack notification (e.g. `@adguard/agtree`) |
| `target_repo` | string | *required* | Public mirror repo (e.g. `AdguardTeam/tsurlfilter`) |
| `ref` | string | `''` | Ref to publish (merge commit SHA) — pin to the release PR merge commit; an empty ref checks out the current `master` tip. |
| `team` | string | `extensions` | Team label for runner selection |
| `environment` | string | `npm` | GitHub environment for npm publish protection rules |
| `slack_channel` | string | `#adguard-extension-vcs` | Slack channel for release notifications |
| `dry_run` | boolean | `false` | Run `npm publish` with `--dry-run` (no registry contact). For CI testing. |
| `publish_target` | string | `npm` | Registry to publish to: `npm` (default) or `ak` (internal Artifact Keeper npm registry) |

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
approval), like the stable line's AK publish.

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

On success, a Slack notification is posted via the shared `slack` action from
the [`actions`](https://github.com/AdGuardSoftwareLimited/actions) repo,
controlled by the `slack_channel` input. For Artifact Keeper publishes, the
message includes install instructions for the internal AK registry: a
project-scoped `npm config set @adguard:registry … --location=project` (a
global entry in `~/.npmrc` would redirect every `@adguard` install to the
VPN-only AK host, so the cleanup step is included too) plus `pnpm add`. The
message intentionally carries no re-run command — how to re-run a release
manually is documented in `DEPLOYMENT.md` ("Re-running a release manually").
Notification failures are non-blocking.

## Troubleshooting

### "No released version found in CHANGELOG.md"

The selected package or one of its workspace dependencies has no normalized
release heading. Every publishable changelog must use bracket version headings
(`## [X.Y.Z]` or `## [X.Y.Z] - date`). A `v` prefix (`## [v6.0.2]`) is not supported.

### npm publish fails with a 409

The version is already fully published and npm rejects re-publishing it. The
right recovery depends on what completed before the failure:

- **Partial publish** (npm publish succeeded but the tag, the private release,
  or the mirror leg failed transiently): do **not** bump the version. Re-run the failed jobs on the
  original run so the tag, private release, and public release complete for the
  already published version — a fresh dispatch would rebuild and die at this 409 without ever
  re-attempting the tag/release.
- **Nothing was published** (e.g. a genuine pre-publish failure): bump the
  version via the prepare workflow and release the new version.

### Tag already exists (git-tag fails)

The tag `<package>-v<version>` already points at the published commit. Tags are
created with `force: false` (never silently moved) and only **after** the npm
publish succeeds, so a re-run of an already-completed release fails at the tag
step instead of rewriting history. This is expected: the version is already on
the registry and the tag exists. The tag does not prove both GitHub Releases
exist — it is pushed before either release job starts and stays when one of
them fails, and versions from before this change have no private release.
Check both release jobs of the original run and re-run the failed ones. To
ship the same change again, bump the version via the prepare workflow. A
`dry_run` re-run never hits this — under
`dry_run` the tag, gh-release, and mirror-and-release jobs are skipped entirely.

### Re-running a failed publish

Go to **Actions → Publish release → Run workflow** and trigger the caller with
`package` and the `ref` pinned to the merge commit SHA of the release PR. Do
not leave `ref` empty: the changelog at the current `master` tip may already
describe a newer version, and an empty `ref` publishes whatever it says. The
workflow file comes from the git ref the run is dispatched from, not from the
`ref` input: dispatch from the branch that carries the fix (for example
`master` after the fix is merged), and pass the release commit (the merge
commit SHA of the release PR) in the `ref` input. For failures after something
has already been published, re-dispatching is not safe — see
["Re-running a release manually"](../../DEPLOYMENT.md#re-running-a-release-manually)
in `DEPLOYMENT.md` for the right recovery path. Optionally set `dry_run: true`
to validate the pipeline without touching the registry.

[`show-release-contents`]: https://github.com/AdGuardSoftwareLimited/ext-shared-actions/tree/master/.github/actions/show-release-contents
