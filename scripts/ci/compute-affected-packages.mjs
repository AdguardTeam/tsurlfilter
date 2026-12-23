#!/usr/bin/env node
/**
 * @file Computes the CI test targets affected by the current change and writes
 * the resulting matrix to $GITHUB_OUTPUT as
 * `matrix={"include":[{"target":...}]}`.
 *
 * Change policy comes from `resolveChangedFilesPlan` in
 * `affected-classifier.mjs`:
 * - pull requests diff against the base branch (`origin/<base>...HEAD`);
 * - pushes to master diff `github.event.before` against `HEAD`, so only the
 *   affected closure runs;
 * - every other event (release branches, schedule, workflow_dispatch) tests all
 *   targets.
 *
 * A package is affected when its own directory or any of its transitive
 * `@adguard/*` workspace dependencies changed. A change limited to the tests,
 * Markdown, ESLint config or Vitest config of a package affects only that
 * package, not its dependents. A change limited to a package-root CHANGELOG.md
 * does not count: release PRs touch only that file, and the version is
 * injected at publish time.
 *
 * Benign changes (root *.md, LICENSE, the root .gitignore, docs/**,
 * .github/*.md, .github/docs/**, Markdown in packages/benchmarks/ and
 * .github/workflows/** except build.yml and devex-bridge.yml, which shape the
 * test jobs and always force the full matrix) do not start any test job; every
 * other change outside the packages forces the full matrix — see
 * `affected-classifier.mjs` for the exact rules.
 *
 * NOTE on a Lerna-based alternative (review thread #47): `lerna list --since
 * --include-dependents` yields the plain changed-plus-dependents closure
 * without the rules above. It also needs an installed workspace (lerna builds
 * its project graph from node_modules), and the self-hosted team-extensions
 * runners have no pnpm on PATH in this first, install-less job. The matcher is
 * therefore kept dependency-free (pure git + fs) so the job stays fast and
 * never depends on a registry fetch or a package-manager preinstall.
 *
 * Environment:
 *   BASE_REF      - PR base branch (github.base_ref); only used for PRs.
 *   EVENT_NAME    - github.event_name (e.g. 'pull_request', 'push',
 *                   'schedule', 'workflow_dispatch').
 *   GITHUB_REF    - git ref of the triggering branch or tag.
 *   BEFORE_SHA    - github.event.before; the previous tip on a push.
 *   GITHUB_OUTPUT - step output file provided by the runner.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import process from 'node:process';

import {
    classifyChangedFiles,
    createPackageIndex,
    examplesWatched,
    resolveChangedFilesPlan,
    targets,
} from './affected-classifier.mjs';

/**
 * Checks that a commit exists locally.
 *
 * A full 40-hex SHA is required before git sees it: `execFileSync` avoids a
 * shell, but a value starting with `-` would still be parsed as an option.
 * `github.event.before` is zeroed for a new branch and is not fetched by
 * checkout for a force-pushed commit; both cases must fall back to a full run
 * instead of failing the job.
 *
 * @param {string | undefined} sha Commit SHA from `github.event.before`.
 * @returns {boolean} True when git can resolve it as a commit.
 */
const isReachableCommit = (sha) => {
    if (!sha || !/^[0-9a-f]{40}$/i.test(sha)) return false;
    try {
        execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
};

/**
 * Runs `git diff --name-only --no-renames -z` for the given revision arguments.
 *
 * --no-renames: rename detection reports only the destination path, which
 * would hide the package a file was moved out of. -z: without it git quotes
 * non-ASCII paths ("caf\303\251.ts"), which then match neither `packages/` nor
 * any benign rule and silently over-test; NUL also survives newlines in names.
 *
 * @param {string[]} revisions Revision or range arguments for the diff.
 * @returns {string[]} Changed paths relative to the repository root.
 */
const diffNames = (revisions) => execFileSync(
    'git',
    ['diff', '--name-only', '--no-renames', '-z', ...revisions, '--'],
    { encoding: 'utf8' },
)
    .split('\0')
    .filter(Boolean);

const plan = resolveChangedFilesPlan({
    eventName: process.env.EVENT_NAME,
    ref: process.env.GITHUB_REF,
    baseRef: process.env.BASE_REF,
    beforeSha: process.env.BEFORE_SHA,
});

// `changed === null` means a full run.
let changed = null;
if (plan.mode === 'diff-base') {
    changed = diffNames([`origin/${process.env.BASE_REF}...HEAD`]);
} else if (plan.mode === 'diff-before') {
    const beforeSha = process.env.BEFORE_SHA;
    if (isReachableCommit(beforeSha)) {
        // Two-tree diff: exactly what the push brought in. A three-dot diff
        // would measure against a merge base and miss commits already merged.
        changed = diffNames([beforeSha, 'HEAD']);
    } else {
        console.log(`Previous commit ${beforeSha} is not reachable locally — testing all targets`);
    }
}

const dirByName = createPackageIndex(process.cwd());

// The targets list is the source of truth for CI coverage; every non-examples
// npm name must resolve to a scanned package directory or someone forgot to
// wire the new package up and we'd silently lose coverage for it.
// Drift assertions: fail loudly instead of silently losing coverage.
for (const { target, npm } of targets) {
    if (npm && !dirByName[npm]) {
        throw new Error(`Target '${target}' maps to npm '${npm}' which was not found under packages/ (add it to the scan or fix the target list)`);
    }
}
for (const watched of examplesWatched) {
    if (!dirByName[watched]) {
        throw new Error(`examplesWatched name '${watched}' not found among scanned packages (stale entry?)`);
    }
}

const { include, rootAffected, changelogOnly, affectedTargets } = classifyChangedFiles({
    changed,
    dirByName,
    rootDir: process.cwd(),
});

console.log(`Change plan: ${changed === null ? 'full' : plan.mode}`);
console.log(`Changed files: ${changed === null ? '(full run — all)' : changed.length}`);
if (changelogOnly) {
    console.log('Every changed file is a package CHANGELOG.md — no targets affected.');
}
console.log(`Affected targets: ${affectedTargets.join(', ') || '(none)'}`);
console.log(`Root affected: ${rootAffected}`);
fs.appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify({ include })}\n`);
fs.appendFileSync(process.env.GITHUB_OUTPUT, `root-affected=${rootAffected ? 'true' : 'false'}\n`);
