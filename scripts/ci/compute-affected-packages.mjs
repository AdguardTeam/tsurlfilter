#!/usr/bin/env node
/**
 * @file Computes the CI test targets affected by the current change and writes
 * the resulting matrix to $GITHUB_OUTPUT as
 * `matrix={"include":[{"target":...}]}`.
 *
 * On pull requests, a package is affected when its own directory or any of its
 * transitive @adguard/* workspace dependencies changed. A change limited to a
 * package-root CHANGELOG.md does not count: release PRs touch only that file,
 * and the version is injected at publish time. On any other event (e.g. pushes
 * to master) every target is tested.
 *
 * Benign root changes (root *.md, LICENSE, docs/**, .github/*.md and
 * .github/workflows/** except build.yml and devex-bridge.yml, which shape the
 * test jobs and always force the full matrix) do not force the full matrix;
 * every other root change still does — see `affected-classifier.mjs` for the
 * exact rules.
 *
 * NOTE on a Lerna-based alternative (review thread #47): `lerna list --since
 * --include-dependents` yields the same changed-plus-dependents closure, but
 * it needs an installed workspace (lerna builds its project graph from
 * node_modules), and the self-hosted team-extensions runners have no pnpm on
 * PATH in this first, install-less job. The matcher is therefore kept
 * dependency-free (pure git + fs) so the job stays fast and never depends on a
 * registry fetch or a package-manager preinstall.
 *
 * Environment:
 *   BASE_REF     - PR base branch (github.base_ref); only used for PRs.
 *   EVENT_NAME   - github.event_name ('pull_request' or 'push').
 *   GITHUB_OUTPUT - step output file provided by the runner.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import process from 'node:process';

import {
    classifyChangedFiles,
    createPackageIndex,
    examplesWatched,
    targets,
} from './affected-classifier.mjs';

// On pushes to master everything is tested.
let changed = null;
if (process.env.EVENT_NAME === 'pull_request') {
    if (!process.env.BASE_REF) {
        throw new Error('Missing BASE_REF for pull_request event');
    }
    // execFileSync avoids a shell, so the base ref can never be interpreted as
    // shell metacharacters / options (command-injection hardening).
    // --no-renames: rename detection reports only the destination path, which
    // would hide the package a file was moved out of.
    // -z: without it git quotes non-ASCII paths ("caf\303\251.ts"), which then
    // matches neither packages/ nor any benign rule and silently over-tests;
    // NUL is also the only separator that survives newlines in file names.
    changed = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `origin/${process.env.BASE_REF}...HEAD`, '--'], { encoding: 'utf8' })
        .split('\0')
        .filter(Boolean);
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

console.log(`Changed files: ${changed === null ? '(push to master — all)' : changed.length}`);
if (changelogOnly) {
    console.log('Every changed file is a package CHANGELOG.md — no targets affected.');
}
console.log(`Affected targets: ${affectedTargets.join(', ') || '(none)'}`);
console.log(`Root affected: ${rootAffected}`);
fs.appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify({ include })}\n`);
fs.appendFileSync(process.env.GITHUB_OUTPUT, `root-affected=${rootAffected ? 'true' : 'false'}\n`);
