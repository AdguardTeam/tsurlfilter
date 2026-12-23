/**
 * @file Pure classification logic for the CI affected-packages computation.
 *
 * The entry point `compute-affected-packages.mjs` reads the environment, calls
 * git and writes $GITHUB_OUTPUT; everything that turns a list of changed files
 * into a test-target matrix lives here, so it can be unit-tested without git,
 * network access or GitHub Actions environment variables.
 *
 * The logic is dependency-free (pure fs + path): the self-hosted CI runner has
 * no pnpm installed when this runs, so the workspace graph is read straight
 * from each package.json.
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * The git ref of the main development branch.
 */
export const masterRef = 'refs/heads/master';

/**
 * Decides how the changed-file list is produced for the current CI event.
 *
 * Event policy:
 * - `pull_request` compares the merge base with the base branch (`diff-base`).
 * - a push to master compares `github.event.before` with `HEAD` (`diff-before`),
 *   unless the SHA is missing or all-zero (new branch) — then it falls back to
 *   `full`.
 * - every other event (pushes to release or any other branch, `schedule`,
 *   `workflow_dispatch`) tests every target (`full`).
 *
 * Only the decision is pure. The CLI checks that the `diff-before` commit is
 * reachable locally and downgrades to `full` when it is not: `github.event.before`
 * is zeroed for a new branch, and on a force-push it is a real SHA that the
 * checkout simply does not fetch — the reachability probe is the actual
 * fallback, so the overstatement to a full run equals the old push behavior
 * and can never lose coverage.
 *
 * The CLI must run every diff with `--no-renames`: since git 2.9 the
 * `diff.renames` default is on, so a file moved across packages reports only
 * its new path and the source package would silently miss the change.
 *
 * @param {object} params Event context.
 * @param {string | undefined} params.eventName `github.event_name`.
 * @param {string | undefined} params.ref `GITHUB_REF`.
 * @param {string | undefined} params.baseRef `github.base_ref` (PRs only).
 * @param {string | undefined} params.beforeSha `github.event.before`.
 * @returns {{ mode: 'diff-base' | 'diff-before' | 'full' }} How to build the
 * changed-file list.
 * @throws {Error} When a pull request event carries no base branch.
 */
export const resolveChangedFilesPlan = ({
    eventName,
    ref,
    baseRef,
    beforeSha,
}) => {
    if (eventName === 'pull_request') {
        if (!baseRef) {
            throw new Error('Missing BASE_REF for pull_request event');
        }
        return { mode: 'diff-base' };
    }

    if (eventName === 'push') {
        if (ref !== masterRef) return { mode: 'full' };
        // All-zero: a brand-new branch, there is no previous commit to diff.
        if (!beforeSha || /^0+$/.test(beforeSha)) return { mode: 'full' };
        return { mode: 'diff-before' };
    }

    return { mode: 'full' };
};

/**
 * All CI test targets and the npm package they belong to.
 */
export const targets = [
    { target: 'logger', npm: '@adguard/logger' },
    { target: 'css-tokenizer', npm: '@adguard/css-tokenizer' },
    { target: 'eslint-plugin-logger-context', npm: '@adguard/eslint-plugin-logger-context' },
    { target: 'agtree', npm: '@adguard/agtree' },
    { target: 'tsurlfilter', npm: '@adguard/tsurlfilter' },
    { target: 'dnr-converter', npm: '@adguard/dnr-converter' },
    { target: 'dnr-rulesets', npm: '@adguard/dnr-rulesets' },
    { target: 'tswebextension', npm: '@adguard/tswebextension' },
    { target: 'adguard-api', npm: '@adguard/api' },
    { target: 'adguard-api-mv3', npm: '@adguard/api-mv3' },
    { target: 'examples', npm: null },
];

/**
 * Names of the packages watched for the `examples` target: the example apps
 * themselves and the APIs they build on.
 */
export const examplesWatched = [
    '@adguard/tswebextension',
    '@adguard/api',
    '@adguard/api-mv3',
    'adguard-api-example',
    'adguard-api-mv3-example',
    'tswebextension-mv2',
    'tswebextension-mv3',
];

/**
 * The example apps: the watched packages without a target of their own. The
 * `examples` job builds and lints them.
 */
const exampleApps = examplesWatched.filter((name) => !targets.some(({ npm }) => npm === name));

/**
 * Scans `packages/` and `packages/examples/` for package.json files and builds
 * an npm-name -> directory map (paths relative to `rootDir`, POSIX style).
 *
 * @param {string} rootDir Repository root to scan from.
 * @returns {Record<string, string>} Map of npm package name to package directory.
 */
export const createPackageIndex = (rootDir) => {
    /** @type {Record<string, string>} */
    const dirByName = {};
    /**
     * Adds every direct child directory of `dir` that has a package.json.
     *
     * @param {string} dir Directory relative to `rootDir`.
     * @returns {void}
     */
    const scan = (dir) => {
        for (const entry of fs.readdirSync(path.join(rootDir, dir), { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const rel = path.posix.join(dir, entry.name);
            const pj = path.join(rootDir, rel, 'package.json');
            if (fs.existsSync(pj)) {
                const name = JSON.parse(fs.readFileSync(pj, 'utf8')).name;
                if (name) dirByName[name] = rel;
            }
        }
    };
    scan('packages');
    scan('packages/examples');
    return dirByName;
};

/**
 * Checks whether a changed path is benign: it cannot influence any package
 * build or test, so it must not start any test job.
 *
 * Benign: root-level `*.md`, `LICENSE`, the root `.gitignore`, `docs/**`,
 * `.github/*.md` (direct children only), `.github/docs/**`, Markdown in
 * `packages/benchmarks/` and Markdown directly in `packages/examples/`. A root
 * `docs/` directory does not exist today — the repo keeps documentation in
 * `.github/docs/`, `AGENTS.md` and `DEPLOYMENT.md` — the rule is carried over
 * from the AG-63603 ticket so a future documentation tree does not silently
 * start forcing the full matrix; if such a directory ever gains build inputs,
 * this rule must be revisited.
 *
 * `packages/benchmarks/` holds only the benchmark guide, and the files directly
 * in `packages/examples/` describe the example apps as a group: neither belongs
 * to a workspace package. The rule names both explicitly: any other unknown
 * directory in `packages/` or `packages/examples/` can be a new package, so
 * even its Markdown forces the full matrix.
 *
 * `.github/workflows/**` is benign EXCEPT the two workflows that shape the
 * test jobs themselves: `build.yml` defines every package job and the Docker
 * targets it runs, and `devex-bridge.yml` defines the bridge pack/publish
 * jobs. A change to either forces the full matrix, so a semantic edit (a wrong
 * Docker target, a broken job) fails on the PR run instead of surfacing only
 * after the merge. The remaining workflows (mirror, companiesdb, release
 * plumbing) do not run package jobs on pull requests — the release plumbing
 * builds the same test targets, but only on release branches after the merge.
 * The always-on `workflows` job validates the repo scripts and the package-list
 * drift guard on every PR — not the changed workflow file itself — and each
 * of these workflows exercises its own behavior when it triggers. Everything
 * else at the root keeps forcing the full matrix (fail-closed):
 * `.github/actions/**` runs inside every package's build/test stages, and
 * `Dockerfile`, `scripts/**`, `pnpm-workspace.yaml` etc. also shape all
 * builds.
 *
 * @param {string} file Path relative to the repository root, POSIX separators.
 * @returns {boolean} True when the path is a benign change.
 */
export const isBenignPath = (file) => {
    if (file === 'LICENSE' || file === '.gitignore') return true;
    // Root-level Markdown only: no directory component (e.g. CHANGELOG.md).
    if (!file.includes('/') && file.endsWith('.md')) return true;
    // A root docs/ directory does not exist today; kept per the AG-63603
    // ticket for a future documentation tree (see the docstring caveat).
    if (file.startsWith('docs/')) return true;
    if (file.startsWith('.github/docs/')) return true;
    // Direct .github children only, so .github/actions/** keeps forcing.
    if (/^\.github\/[^/]+\.md$/.test(file)) return true;
    // build.yml and devex-bridge.yml shape the test jobs themselves — an edit
    // there must be caught by the PR run, not only by the nightly.
    if (file === '.github/workflows/build.yml' || file === '.github/workflows/devex-bridge.yml') return false;
    if (file.startsWith('.github/workflows/')) return true;
    // Direct children only: a subdirectory of packages/examples is an app.
    if (/^packages\/examples\/[^/]+\.md$/.test(file)) return true;
    return file.startsWith('packages/benchmarks/') && file.endsWith('.md');
};

/**
 * Checks whether a changed file inside a package matters only to the job of
 * that package: tests, Markdown, ESLint config and Vitest config.
 *
 * The job of a package lints and tests the package itself. The dependents use
 * its build output, which none of these files can change, and they never read
 * the files directly; if a package ever starts to, this rule must be
 * revisited. Everything else in a package still selects the dependents
 * (fail-closed): sources, `package.json`, `tsconfig*.json`, build config and
 * scripts can all shape the build output.
 *
 * @param {string} packagePath Path relative to the package directory, POSIX
 * separators.
 * @returns {boolean} True when the change cannot affect the dependents.
 */
const isPackageOnlyPath = (packagePath) => {
    // A test fixture can be a workspace project of its own: `pnpm install` in
    // the jobs of the dependents checks its manifest against the lockfile.
    if (path.posix.basename(packagePath) === 'package.json') return false;
    // Top-level test directories only: a nested one belongs to the sources.
    if (/^(test|tests|e2e)\//.test(packagePath)) return true;
    if (packagePath.endsWith('.md')) return true;
    // Subdirectories such as scripts/ can have an .eslintrc.* of their own. A
    // flat eslint.config.* is expected only in the package root.
    if (/(^|\/)\.eslint(rc\.[^/]+|ignore)$|^eslint\.config\.[^/]+$/.test(packagePath)) return true;
    // Besides vitest.config.*, this covers vitest.setup.* and extra configs
    // such as vitest.bench.config.*.
    return /^vitest\.[^/]+$/.test(packagePath);
};

/**
 * Lists the `@adguard/*` workspace dependencies of a package.
 *
 * @param {Record<string, string>} dirByName Map of npm package name to directory
 * relative to `rootDir`.
 * @param {string} name npm name of the package whose dependencies to read.
 * @param {string} rootDir Repository root the directory paths are relative to.
 * @returns {string[]} Dependency names that resolve to a known package directory.
 */
const workspaceDeps = (dirByName, name, rootDir) => {
    const pj = JSON.parse(fs.readFileSync(path.join(rootDir, dirByName[name], 'package.json'), 'utf8'));
    return Object.entries({ ...pj.dependencies, ...pj.devDependencies })
        .filter(([dep, range]) => dep.startsWith('@adguard/') && String(range).startsWith('workspace'))
        .map(([dep]) => dep)
        .filter((dep) => dirByName[dep]);
};

/**
 * Checks whether a package or any of its transitive `@adguard/*` workspace
 * dependencies is in `exposedNames`.
 *
 * No memoization: the result depends on the caller's `seen` set (cycle
 * pruning), so caching by name could reuse a `false` computed on a DFS path
 * where the only path to a package in `exposedNames` was pruned. The graph is
 * small (<~30 nodes), so recomputing is cheap and correct.
 *
 * @param {Record<string, string>} dirByName Map of npm package name to directory.
 * @param {Set<string>} exposedNames npm names of the packages whose change
 * reaches their dependents.
 * @param {string} name npm name of the package to check.
 * @param {string} rootDir Repository root the directory paths are relative to.
 * @param {Set<string>} [seen] Names already visited on this DFS path.
 * @returns {boolean} True when the package or a transitive dependency is in
 * `exposedNames`.
 */
const reachesExposed = (dirByName, exposedNames, name, rootDir, seen = new Set()) => {
    if (seen.has(name)) return false;
    seen.add(name);
    return exposedNames.has(name)
        || workspaceDeps(dirByName, name, rootDir)
            .some((dep) => reachesExposed(dirByName, exposedNames, dep, rootDir, seen));
};

/**
 * Attributes a changed file to a known package directory.
 *
 * @param {Record<string, string>} dirByName Map of npm package name to directory.
 * @param {string} file Path relative to the repository root.
 * @returns {string | undefined} npm package name owning the file, if any.
 */
const packageOfFile = (dirByName, file) => Object.keys(dirByName)
    .find((name) => file.startsWith(`${dirByName[name]}/`));

/**
 * Turns a changed-file list into the CI test-target matrix.
 *
 * `changed === null` means the run carries no change list (full suite, e.g.
 * schedule, release branch or an unresolvable push base), so every target is
 * tested. Otherwise benign paths from {@link isBenignPath} are ignored, and any
 * other path outside the known package directories forces the full matrix —
 * coverage is never silently pared down. A change inside a package selects the
 * package and its transitive dependents, or the package alone when only files
 * from {@link isPackageOnlyPath} changed. A package-root CHANGELOG.md selects
 * nothing.
 *
 * @param {object} params Classification input.
 * @param {string[] | null} params.changed Changed paths, or null for "all".
 * @param {Record<string, string>} params.dirByName npm name -> package directory.
 * @param {string} params.rootDir Repository root the directory paths are
 * relative to; workspace dependency manifests are read against it, not the
 * process working directory.
 * @returns {{ include: Array<{ target: string }>, rootAffected: boolean, changelogOnly: boolean, affectedTargets: string[], withoutDependents: string[] }}
 * Matrix include list, the root-affected flag, whether every changed file was
 * a package CHANGELOG.md (the release-PR fast path), the affected target names
 * and the changed targets with at least one dependent left out.
 */
export const classifyChangedFiles = ({ changed, dirByName, rootDir }) => {
    // A release PR changes only packages/<pkg>/CHANGELOG.md. The package
    // version is injected at publish time, so that file carries no code to
    // test: neither the package nor its dependents need a CI run (the publish
    // pipeline re-runs the tests on the merge commit). Only a package-root
    // CHANGELOG.md is ignored; any other file in the directory still counts
    // as a change (AG-63644).
    const packageChangelogs = new Set(Object.values(dirByName).map((dir) => `${dir}/CHANGELOG.md`));
    const codeChanged = changed === null ? null : changed.filter((f) => !packageChangelogs.has(f));
    const changelogOnly = changed !== null && changed.length > 0 && codeChanged.length === 0;

    let rootAffected = codeChanged === null;
    // Every changed package runs its own job. Only the packages in
    // `exposedNames` also bring in the jobs of their dependents.
    const changedNames = new Set();
    const exposedNames = new Set();
    for (const file of codeChanged || []) {
        if (isBenignPath(file)) continue;
        const name = packageOfFile(dirByName, file);
        if (!name) {
            rootAffected = true;
            continue;
        }
        changedNames.add(name);
        if (!isPackageOnlyPath(path.posix.relative(dirByName[name], file))) exposedNames.add(name);
    }

    // `examples` is the only target without an npm name of its own.
    const isReached = (npm, exposed) => (npm ? [npm] : examplesWatched)
        .some((name) => reachesExposed(dirByName, exposed, name, rootDir));

    const include = targets
        .filter(({ npm }) => rootAffected
            || (npm ? [npm] : exampleApps).some((name) => changedNames.has(name))
            || isReached(npm, exposedNames))
        .map(({ target }) => ({ target }));
    const affectedTargets = include.map(({ target }) => target);

    // A changed package is reported only when the job of a dependent is left out.
    const leftOut = targets.filter(({ target }) => !affectedTargets.includes(target));
    const withoutDependents = targets
        .filter(({ npm }) => changedNames.has(npm) && leftOut.some((other) => isReached(other.npm, new Set([npm]))))
        .map(({ target }) => target);

    return {
        include, rootAffected, changelogOnly, affectedTargets, withoutDependents,
    };
};
