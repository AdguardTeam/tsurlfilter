#!/usr/bin/env node
/**
 * @file Release-time check that a packed package works with the oldest
 * versions of the `@adguard/*` dependencies it declares, not with the
 * workspace copies it was built and tested against.
 *
 * Why: `workspace:^` is rewritten at pack time to `^<latest changelog version
 * of the dependency>` — the *floor* of the range. A consumer that imports an
 * API added after that dependency's last release still passes every workspace
 * test, and the "version exists on npm" check, yet fails for the first user
 * whose resolver picks the floor (a tsurlfilter that imports
 * `collectRegexValueRegions` from an `@adguard/agtree` release that predates
 * it). The dependency must be released first, and the consumer must be
 * published from a commit that contains that release.
 *
 * How: install the packed tarball into an empty project with the `@adguard/*`
 * packages of its `dependencies` and `peerDependencies` at their exact floors,
 * then bundle every JavaScript file of the package with esbuild and throw the
 * result away. esbuild fails when a file imports a name, a subpath or a module
 * that the installed `@adguard/*` packages do not have. It never runs the files,
 * so it does not matter whether they need a browser.
 *
 * "Publishing order" in DEPLOYMENT.md lists the known limits of this check.
 *
 * Usage: check-dependency-floors.mjs <tarball> [--source <name>=<spec>]...
 *   <tarball>  Packed package (`pnpm pack`), entries under a `package/` prefix.
 *   --source   Install `<name>` from `<spec>` (a tarball path or an npm spec
 *              without `=`) instead of `<name>@<floor>` from the registry. Used
 *              by the regression tests.
 *
 * Exit codes:
 *   0  the package can be bundled with its dependency floors, or it has none.
 *   1  it cannot be bundled with them, or the check itself failed.
 *   2  usage error.
 */

import fs from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
    getEnvironmentNumber,
    getFloors,
    getNpmFailure,
    INSTALLED_GROUPS,
    runNpmWithRetry,
    SCOPE,
} from './dependency-floors-lib.mjs';
import { readPackedManifest } from './packed-manifest.mjs';
import { fail, usageError } from './std-errors.mjs';

const USAGE = 'check-dependency-floors.mjs <tarball> [--source <name>=<spec>]...';

/**
 * Bundler. The version is pinned, so a new release cannot change the result. Any
 * version works that knows the syntax of the packages.
 */
const ESBUILD = 'esbuild@0.25.2';

/**
 * Parser that finds the export names of a CommonJS file. Node 22 uses it, too. Newer
 * versions of Node have another parser, which almost always finds the same names.
 */
const CJS_LEXER = 'cjs-module-lexer@2.3.0';

/**
 * Total timeout for installing the tarball and all of its dependency floors,
 * including retries.
 */
const INSTALL_TIMEOUT_MS = getEnvironmentNumber('DEPENDENCY_FLOORS_INSTALL_TIMEOUT_MS', 15 * 60_000);

/**
 * esbuild plugin that does not follow packages of another scope. This check is
 * not about them, so a problem in one of them must not stop our release.
 *
 * @type {import('esbuild').Plugin}
 */
const onlyScopedPackages = {
    name: 'only-scoped-packages',
    setup: ({ onResolve }) => {
        // A package or a Node module, not a relative path, an absolute path or an `#internal` import
        onResolve({ filter: /^[^./#]/ }, ({ path: specifier }) => (
            specifier.startsWith(SCOPE) ? undefined : { external: true }
        ));
    },
};

/**
 * Parses the command line.
 *
 * @param {string[]} args Arguments after the script name.
 *
 * @returns {{ tarball: string, sources: Map<string, string> }} Tarball path and the install source overrides.
 */
const parseArgs = (args) => {
    const sources = new Map();
    let tarball = '';

    for (let i = 0; i < args.length; i += 1) {
        if (args[i] === '--source') {
            const [name, spec] = (args[i + 1] ?? '').split('=');
            if (!name || !spec) {
                usageError(USAGE);
            }
            sources.set(name, spec);
            i += 1;
        } else if (!tarball) {
            tarball = args[i];
        } else {
            usageError(USAGE);
        }
    }

    if (!tarball) {
        usageError(USAGE);
    }

    return { tarball, sources };
};

const { tarball, sources } = parseArgs(process.argv.slice(2));

const manifest = readPackedManifest(tarball);
const floors = getFloors(manifest, INSTALLED_GROUPS);

if (floors.length === 0) {
    console.log(`${manifest.name} has no @adguard/* dependencies; nothing to check`);
    process.exit(0);
}

const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-floors-'));

// `fail()` exits the process, which skips `finally` blocks, so clean up on exit
process.on('exit', () => fs.rmSync(projectDir, { recursive: true, force: true }));

// Without a manifest here, npm would install into a parent folder that has a `node_modules`
const projectManifest = path.join(projectDir, 'package.json');
fs.writeFileSync(projectManifest, '{}');

// An exact version here also satisfies the `^floor` range of the tarball, so npm installs no other copy
const specs = floors.map(([name, floor]) => sources.get(name) ?? `${name}@${floor}`);

console.log(`Installing ${manifest.name}@${manifest.version} with its dependency floors: ${specs.join(', ')}`);

const install = runNpmWithRetry(
    [
        'install',
        '--no-audit',
        '--no-fund',
        '--ignore-scripts',
        '--loglevel=error',
        ...specs,
        path.resolve(tarball),
        ESBUILD,
        CJS_LEXER,
    ],
    { cwd: projectDir, timeoutMs: INSTALL_TIMEOUT_MS },
);

if (install.status !== 0) {
    fail(`npm install failed for ${manifest.name} with its dependency floors:\n${getNpmFailure(install)}`);
}

const packageDir = path.join(projectDir, 'node_modules', manifest.name);
const files = fs.readdirSync(packageDir, { recursive: true })
    .filter((file) => /\.[cm]?js$/.test(file) && !file.startsWith(`node_modules${path.sep}`))
    // The name of a directory can end with `.js`, too
    .filter((file) => fs.statSync(path.join(packageDir, file)).isFile());

if (files.length === 0) {
    fail(`${manifest.name} has no JavaScript file to check`);
}

const require = createRequire(projectManifest);
const { build } = require('esbuild');
const { parse } = require('cjs-module-lexer');

/**
 * esbuild plugin that checks the names imported from a `.cjs` file, which
 * esbuild itself does not do. Such a file is made for Node, which finds its names
 * in the same way. The file is replaced by an ES module that has these names.
 *
 * A CommonJS file with the extension `.js` is not replaced. It can be made for
 * bundlers, which let a module import more names than this parser finds.
 *
 * @type {import('esbuild').Plugin}
 */
const commonJsNames = {
    name: 'commonjs-names',
    setup: ({ onLoad }) => {
        onLoad({ filter: /\.cjs$/ }, ({ path: file, suffix }) => {
            // The original, which the replacement below requires
            if (suffix) {
                return undefined;
            }

            let names = [];
            let reexports = [];
            try {
                ({ exports: names, reexports } = parse(fs.readFileSync(file, 'utf8')));
            } catch {
                // Node ignores this error, too, and finds no names then
            }

            // The names of another file are not known here. Node adds no names for its built-in modules.
            if (!reexports.every(isBuiltin)) {
                return undefined;
            }

            const exported = [...new Set(['default', ...names])].map((name) => `value as ${JSON.stringify(name)}`);
            return {
                contents: [
                    // Keeps the original in the bundle, so the modules that it requires are checked, too
                    `require(${JSON.stringify(`./${path.basename(file)}?original`)});`,
                    'const value = undefined;',
                    `export { ${exported.join(', ')} };`,
                ].join('\n'),
            };
        });
    },
};

// One entry that reaches every file. With one entry per file, esbuild would print
// the errors of a module again for every entry that reaches it. It is `export *`,
// because a plain `import` of a file without side effects draws a warning.
const entry = files.map((file) => `export * from ${JSON.stringify(`./${file}`)};`).join('\n');

// If the process of esbuild stops, Node could exit before esbuild reports it
const keepAlive = setInterval(() => {}, 1000);

try {
    // esbuild prints the errors itself, with the file and the line of each import
    await build({
        stdin: { contents: entry, resolveDir: packageDir },
        absWorkingDir: projectDir,
        write: false,
        bundle: true,
        format: 'esm',
        plugins: [onlyScopedPackages, commonJsNames],
        // A missing name that is read from `import * as` is only a warning by default
        logOverride: { 'import-is-undefined': 'error' },
    });
} catch (error) {
    if (!error.errors) {
        fail(`esbuild itself did not work: ${error.message}`);
    }

    const floorList = floors.map(([name, floor]) => `${name}@${floor}`).join(', ');
    fail(
        `${manifest.name}@${manifest.version} cannot be bundled with its dependency floors (${floorList}), `
        + 'see the errors above. "Publishing order" in DEPLOYMENT.md describes what to do.',
    );
}

clearInterval(keepAlive);
console.log(`All ${files.length} JavaScript files of ${manifest.name} can be bundled with its dependency floors`);
