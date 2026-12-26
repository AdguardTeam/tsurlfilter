import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { builtinModules } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as yaml from 'js-yaml';

import snapshot from '../../test/api/export-surface.json';
import { KnownIssues } from '../../test/known-issues';
import config from '../../test/package/package-check.json';
import { runCommand, withTemporaryVersion } from '../run-smoke';

/**
 * Status of one check.
 */
enum CheckStatus {
    Pass = 'PASS',
    Fail = 'FAIL',
    Known = 'KNOWN',
}

/**
 * Package manifest fields used by the checks.
 */
interface PackageManifest {
    /**
     * Package name.
     */
    name: string;

    /**
     * Package version.
     */
    version: string;

    /**
     * Entry conditions keyed by subpath.
     */
    exports: Record<string, unknown>;

    /**
     * Supported engines.
     */
    engines?: Record<string, string>;

    /**
     * Executables.
     */
    bin?: unknown;

    /**
     * Optional dependencies.
     */
    optionalDependencies?: Record<string, string>;
}

/**
 * Fields of the workspace lockfile that the consumer lockfile reuses.
 */
interface Lockfile {
    /**
     * Lockfile settings.
     */
    settings: unknown;

    /**
     * Resolved dependencies keyed by workspace package.
     */
    importers: Record<string, { dependencies: Record<string, { version: string }> }>;

    /**
     * Package entries.
     */
    packages: Record<string, unknown>;

    /**
     * Resolved dependency trees.
     */
    snapshots: Record<string, unknown>;
}

/**
 * Result of requiring one entry in the isolated project.
 */
interface RequireOutcome {
    /**
     * Whether the entry loaded.
     */
    ok: boolean;

    /**
     * Runtime export surface.
     */
    surface?: Record<string, unknown>;

    /**
     * Error code.
     */
    code?: string;

    /**
     * Error message.
     */
    message?: string;
}

const packageDirectory = fileURLToPath(new URL('../../', import.meta.url));
const repositoryRoot = resolve(packageDirectory, '../..');
const knownRequireFailures = new Map(Object.entries(
    KnownIssues.checkRecords(config.knownRequireFailures),
));
const runtimeSnapshot: Record<string, unknown> = snapshot.runtime;
const results: { name: string; status: CheckStatus; detail: string }[] = [];
const sizes: Record<string, number> = {};

/**
 * Runs a command and returns its result.
 *
 * @param command Executable name.
 * @param args Command arguments.
 * @param cwd Working directory.
 *
 * @returns Completed process result.
 */
function run(command: string, args: string[], cwd: string): SpawnSyncReturns<string> {
    const result = spawnSync(command, args, {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, CI: '1' },
    });
    if (result.status !== 0) {
        const output = `${result.stderr || ''}\n${result.stdout || ''}`.trim();
        throw new Error(`${command} ${args.join(' ')} failed in ${cwd}: ${output}`);
    }
    return result;
}

/**
 * Records one completed check.
 *
 * @param name Check name.
 * @param status Check status.
 * @param detail Check detail.
 */
function record(name: string, status: CheckStatus, detail = ''): void {
    results.push({ name, status, detail });
    console.log(`${status.padEnd(5)} ${name}${detail ? ` -- ${detail}` : ''}`);
}

/**
 * Reads the message of a caught value.
 *
 * @param error Caught value.
 *
 * @returns Error message.
 */
function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/**
 * Runs one required check.
 *
 * @param name Check name.
 * @param action Check action.
 */
function step(name: string, action: () => string): void {
    try {
        record(name, CheckStatus.Pass, action());
    } catch (error) {
        record(name, CheckStatus.Fail, errorMessage(error).split('\n').slice(0, 4).join(' | '));
    }
}

/**
 * Reads an installed development dependency version.
 *
 * @param name Dependency name.
 *
 * @returns Exact installed version.
 */
function installedVersion(name: string): string {
    const manifest = JSON.parse(readFileSync(
        join(packageDirectory, 'node_modules', name, 'package.json'),
        'utf8',
    )) as PackageManifest;
    return manifest.version;
}

/**
 * Lists all files below a directory.
 *
 * @param directory Directory to walk.
 *
 * @returns Absolute file paths in stable order.
 */
function listFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true })
        .flatMap((entry) => {
            const path = join(directory, entry.name);
            return entry.isDirectory() ? listFiles(path) : [path];
        })
        .sort();
}

/**
 * Asserts that a built tree has no test-only code.
 *
 * @param directory Distribution directory.
 * @param label Tree label for diagnostics.
 */
function assertNoTestingCode(directory: string, label: string): void {
    const testingDirectories = [
        join(directory, 'testing'),
        join(directory, 'types', 'testing'),
    ];
    for (const path of testingDirectories) {
        if (existsSync(path)) {
            throw new Error(`${label} contains ${path}`);
        }
    }
    for (const path of listFiles(directory)) {
        if (/\.tsbuildinfo$/.test(path)) {
            throw new Error(`${label} contains ${path}`);
        }
        if (!/\.(?:js|d\.ts|map)$/.test(path)) {
            continue;
        }
        const content = readFileSync(path, 'utf8');
        if (content.includes('TestAccess') || content.includes('src/testing')) {
            throw new Error(`${label} contains test-only code in ${path}`);
        }
    }
}

/**
 * Packs one installed development tool.
 *
 * @param name Dependency name.
 * @param tarball Tarball destination.
 */
function packDependency(name: string, tarball: string): void {
    // TypeScript declares npm as its package manager, and pnpm would refuse to pack it.
    run('pnpm', ['pack', '--pm-on-fail=ignore', '--out', tarball], join(packageDirectory, 'node_modules', name));
}

/**
 * Computes the pnpm integrity value for a local tarball.
 *
 * @param tarball Tarball path.
 *
 * @returns SHA-512 integrity value.
 */
function tarballIntegrity(tarball: string): string {
    return `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`;
}

/**
 * Creates a package entry for a local tarball.
 *
 * @param manifest Packed package manifest.
 * @param tarball Tarball path.
 * @param reference Relative tarball reference.
 *
 * @returns Lockfile package entry.
 */
function localPackageEntry(manifest: PackageManifest, tarball: string, reference: string): Record<string, unknown> {
    return {
        resolution: {
            integrity: tarballIntegrity(tarball),
            tarball: reference,
        },
        version: manifest.version,
        ...(manifest.engines ? { engines: manifest.engines } : {}),
        ...(manifest.bin ? { hasBin: true } : {}),
    };
}

/**
 * Writes a consumer lockfile from resolved workspace dependencies.
 *
 * @param consumerDirectory Isolated consumer directory.
 * @param temporaryRoot Temporary check directory.
 * @param agtreeManifest Packed AGTree manifest.
 */
function writeConsumerLockfile(
    consumerDirectory: string,
    temporaryRoot: string,
    agtreeManifest: PackageManifest,
): void {
    const rootLock = yaml.load(readFileSync(join(repositoryRoot, 'pnpm-lock.yaml'), 'utf8')) as Lockfile;
    const rootImporter = rootLock.importers['packages/agtree'];
    const toolManifests = Object.fromEntries(['typescript-legacy', 'typescript', 'esbuild'].map((name) => [
        name,
        JSON.parse(readFileSync(
            join(packageDirectory, 'node_modules', name, 'package.json'),
            'utf8',
        )) as PackageManifest,
    ]));
    const files: Record<string, string> = {
        agtree: 'agtree.tgz',
        esbuild: 'esbuild.tgz',
        typescript: 'typescript.tgz',
        'typescript-legacy': 'typescript-legacy.tgz',
    };
    const reference = (name: string): string => `file:../${files[name]}`;
    const path = (name: string): string => join(temporaryRoot, files[name]);
    const packages: Record<string, unknown> = { ...rootLock.packages };
    const snapshots: Record<string, unknown> = { ...rootLock.snapshots };
    packages['@adguard/agtree@file:../agtree.tgz'] = localPackageEntry(
        agtreeManifest,
        path('agtree'),
        reference('agtree'),
    );
    snapshots['@adguard/agtree@file:../agtree.tgz'] = {
        dependencies: Object.fromEntries(Object.entries(rootImporter.dependencies).map(([name, value]) => [
            name,
            value.version,
        ])),
    };
    for (const name of ['typescript-legacy', 'typescript', 'esbuild']) {
        const key = `${name === 'typescript-legacy' ? 'typescript' : name}@${reference(name)}`;
        packages[key] = localPackageEntry(toolManifests[name], path(name), reference(name));
        snapshots[key] = name === 'esbuild'
            ? { optionalDependencies: toolManifests[name].optionalDependencies }
            : {};
    }
    const consumerLock = {
        lockfileVersion: '9.0',
        settings: rootLock.settings,
        importers: {
            '.': {
                dependencies: {
                    '@adguard/agtree': {
                        specifier: reference('agtree'),
                        version: reference('agtree'),
                    },
                    esbuild: {
                        specifier: reference('esbuild'),
                        version: reference('esbuild'),
                    },
                    typescript: {
                        specifier: reference('typescript'),
                        version: reference('typescript'),
                    },
                    'typescript-legacy': {
                        specifier: reference('typescript-legacy'),
                        version: `typescript@${reference('typescript-legacy')}`,
                    },
                },
            },
        },
        packages,
        snapshots,
    };
    writeFileSync(join(consumerDirectory, 'pnpm-lock.yaml'), yaml.dump(consumerLock, {
        lineWidth: -1,
        noRefs: true,
    }));
}

/**
 * Collects file targets from nested export conditions.
 *
 * @param value Export condition value.
 *
 * @returns File target strings.
 */
function exportTargets(value: unknown): string[] {
    if (typeof value === 'string') {
        return [value];
    }
    if (value && typeof value === 'object') {
        return Object.values(value).flatMap(exportTargets);
    }
    return [];
}

/**
 * Returns an entry's package specifier.
 *
 * @param packageName Package name.
 * @param subpath Entry subpath.
 *
 * @returns Package specifier.
 */
function entrySpecifier(packageName: string, subpath: string): string {
    return subpath === '.' ? packageName : `${packageName}/${subpath.slice(2)}`;
}

/**
 * Reads JSON printed by a child Node process.
 *
 * @param script Script source.
 * @param cwd Working directory.
 *
 * @returns Parsed JSON value.
 */
function nodeJson(script: string, cwd: string): unknown {
    return JSON.parse(run(process.execPath, ['--input-type=module', '-e', script], cwd).stdout.trim());
}

/**
 * Checks a TypeScript consumer with one compiler and resolution mode.
 *
 * @param consumerDirectory Isolated consumer directory.
 * @param dependency TypeScript dependency name.
 * @param resolution Module resolution mode.
 */
function checkTypes(consumerDirectory: string, dependency: string, resolution: string): void {
    const compiler = join(consumerDirectory, 'node_modules', dependency, 'bin', 'tsc');
    const node16 = resolution === 'node16';
    writeFileSync(join(consumerDirectory, 'tsconfig.json'), JSON.stringify({
        compilerOptions: {
            target: 'es2022',
            module: node16 ? 'node16' : 'esnext',
            moduleResolution: node16 ? 'node16' : 'bundler',
            strict: true,
            noEmit: true,
            skipLibCheck: false,
            types: [],
        },
        files: ['consumer.ts'],
    }, null, 2));
    run(process.execPath, [compiler, '-p', 'tsconfig.json'], consumerDirectory);
}

/**
 * Checks one browser bundle and records its size.
 *
 * @param consumerDirectory Isolated consumer directory.
 * @param specifier Package entry specifier.
 */
function checkBrowserBundle(consumerDirectory: string, specifier: string): void {
    const safeName = specifier.replace(/[@/]/g, '_');
    const output = `bundle-${safeName}.js`;
    const metafile = `bundle-${safeName}.json`;
    writeFileSync(join(consumerDirectory, 'entry.js'), `export * from ${JSON.stringify(specifier)};`);
    run(join(consumerDirectory, 'node_modules', '.bin', 'esbuild'), [
        'entry.js',
        '--bundle',
        '--format=esm',
        '--platform=browser',
        '--minify',
        `--outfile=${output}`,
        `--metafile=${metafile}`,
        '--log-level=error',
    ], consumerDirectory);
    const metadata = JSON.parse(readFileSync(join(consumerDirectory, metafile), 'utf8')) as {
        inputs: Record<string, unknown>;
    };
    const nodeInputs = Object.keys(metadata.inputs).filter((input) => (
        input.startsWith('node:') || builtinModules.includes(input)
    ));
    if (nodeInputs.length > 0) {
        throw new Error(`browser bundle includes Node imports: ${nodeInputs.join(', ')}`);
    }
    sizes[specifier] = statSync(join(consumerDirectory, output)).size;
}

/**
 * Writes the TypeScript consumer source.
 *
 * @param consumerDirectory Isolated consumer directory.
 * @param packageName Package name.
 */
function writeConsumerSource(consumerDirectory: string, packageName: string): void {
    writeFileSync(join(consumerDirectory, 'consumer.ts'), `
import { RuleParserPipeline, RuleGenerator, type AnyRule, type NetworkRule } from ${JSON.stringify(packageName)};
import { RuleParser } from ${JSON.stringify(`${packageName}/compat`)};
import { NetworkRuleDataReader } from ${JSON.stringify(`${packageName}/parser`)};
import { CosmeticRuleGenerator } from ${JSON.stringify(`${packageName}/generator`)};
import { RuleConverter } from ${JSON.stringify(`${packageName}/converter`)};
import { cloneRule } from ${JSON.stringify(`${packageName}/utils`)};
import { walk, type WalkOptions } from ${JSON.stringify(`${packageName}/walker`)};
const rule: AnyRule = new RuleParserPipeline().parse('||example.com^');
const text: string = RuleGenerator.generate(rule);
const network = rule as NetworkRule;
const options: WalkOptions = { enter: () => undefined };
walk(rule, options);
export { text, network, RuleParser, NetworkRuleDataReader, CosmeticRuleGenerator, RuleConverter, cloneRule };
`);
}

/**
 * Writes and runs the installed-package behavior smoke test.
 *
 * @param consumerDirectory Isolated consumer directory.
 * @param packageName Package name.
 *
 * @returns Success message of the smoke script.
 */
function checkBehavior(consumerDirectory: string, packageName: string): string {
    const { behavior } = config;
    writeFileSync(join(consumerDirectory, 'smoke.mjs'), `
import assert from 'node:assert/strict';
import { RuleParserPipeline, FilterListPipeline, RuleGenerator } from ${JSON.stringify(packageName)};
import { RawRuleConverter } from ${JSON.stringify(`${packageName}/converter`)};
import { walk } from ${JSON.stringify(`${packageName}/walker`)};
import { cloneRule } from ${JSON.stringify(`${packageName}/utils`)};
const node = new RuleParserPipeline().parse(${JSON.stringify(behavior.parseInput)});
assert.equal(RuleGenerator.generate(node), ${JSON.stringify(behavior.parseInput)});
assert.equal(new FilterListPipeline().parse(${JSON.stringify(behavior.listInput)}).children.length, 2);
const converted = RawRuleConverter.convertToAdg(${JSON.stringify(behavior.convertInput)}).result;
assert.equal(converted[0], ${JSON.stringify(behavior.convertOutput)});
let count = 0;
walk(node, { enter: () => { count += 1; } });
assert.ok(count >= 5);
assert.equal(RuleGenerator.generate(cloneRule(node)), RuleGenerator.generate(node));
console.log('parse, generate, convert, walk, and clone passed');
`);
    return run(process.execPath, ['smoke.mjs'], consumerDirectory).stdout.trim();
}

/**
 * Runs every packed-package check.
 *
 * @returns Resolves after all checks and the cleanup.
 */
async function main(): Promise<void> {
    const keep = process.argv.includes('--keep');
    const temporaryRoot = mkdtempSync(join(tmpdir(), 'agtree-package-check-'));
    const tarball = join(temporaryRoot, 'agtree.tgz');
    const packedDirectory = join(temporaryRoot, 'packed');
    const consumerDirectory = join(temporaryRoot, 'consumer');
    try {
        await withTemporaryVersion(packageDirectory, () => (
            runCommand('pnpm', ['pack', '--out', tarball], { cwd: packageDirectory, stdio: 'inherit' })
        ));
        step('pack with an injected version', () => `${statSync(tarball).size} bytes`);
        mkdirSync(packedDirectory, { recursive: true });
        run('tar', ['-xzf', tarball, '-C', packedDirectory], temporaryRoot);
        const manifest = JSON.parse(
            readFileSync(join(packedDirectory, 'package', 'package.json'), 'utf8'),
        ) as PackageManifest;
        const entries = Object.keys(manifest.exports);

        step('tarball files and test-code stripping', () => {
            const files = listFiles(join(packedDirectory, 'package'));
            const relative = files.map((file) => file.slice(join(packedDirectory, 'package').length + 1));
            const missing = entries
                .flatMap((subpath) => exportTargets(manifest.exports[subpath]))
                .filter((target) => !relative.includes(target.replace(/^\.\//, '')));
            if (missing.length > 0) {
                throw new Error(`missing export targets: ${missing.join(', ')}`);
            }
            const stray = relative.filter((file) => (
                /^(?:src|test|scripts|node_modules)\//.test(file)
                || /(?:^|\/)testing(?:\/|$)/.test(file)
                || file.includes('TestAccess')
                || /\.tsbuildinfo$/.test(file)
            ));
            if (stray.length > 0) {
                throw new Error(`unexpected files: ${stray.slice(0, 8).join(', ')}`);
            }
            if (!relative.some((file) => /^LICEN[SC]E/.test(file))) {
                throw new Error('LICENSE is missing');
            }
            assertNoTestingCode(join(packedDirectory, 'package', 'dist'), 'tarball');
            assertNoTestingCode(join(packageDirectory, 'dist'), 'dist');
            return `${relative.length} files, version ${manifest.version}`;
        });

        step('offline isolated install with scripts disabled', () => {
            mkdirSync(consumerDirectory, { recursive: true });
            const catalogVersion = installedVersion('typescript');
            const legacyVersion = installedVersion('typescript-legacy');
            const esbuildVersion = installedVersion('esbuild');
            if (legacyVersion !== '5.0.4') {
                throw new Error(`Expected TypeScript 5.0.4, found ${legacyVersion}`);
            }
            for (const name of ['typescript-legacy', 'typescript', 'esbuild']) {
                packDependency(name, join(temporaryRoot, `${name}.tgz`));
            }
            writeFileSync(join(consumerDirectory, 'package.json'), JSON.stringify({
                name: 'agtree-package-check-consumer',
                private: true,
                version: '0.0.0',
                type: 'module',
                dependencies: {
                    '@adguard/agtree': 'file:../agtree.tgz',
                    esbuild: 'file:../esbuild.tgz',
                    typescript: 'file:../typescript.tgz',
                    'typescript-legacy': 'file:../typescript-legacy.tgz',
                },
            }, null, 2));
            writeConsumerLockfile(consumerDirectory, temporaryRoot, manifest);
            // The versions come from the verified workspace lockfile. Without `--trust-lockfile`, pnpm would
            // request their release dates from the registry.
            run('pnpm', [
                'install',
                '--ignore-scripts',
                '--offline',
                '--frozen-lockfile',
                '--trust-lockfile',
            ], consumerDirectory);
            return `TypeScript ${legacyVersion} and ${catalogVersion}, esbuild ${esbuildVersion}`;
        });
        if (!existsSync(join(consumerDirectory, 'node_modules', manifest.name))) {
            throw new Error('Cannot continue without the isolated install');
        }

        writeFileSync(
            join(consumerDirectory, 'runtime-export-surface.ts'),
            readFileSync(join(packageDirectory, 'scripts/ci/runtime-export-surface.ts'), 'utf8'),
        );
        for (const subpath of entries) {
            const specifier = entrySpecifier(manifest.name, subpath);
            step(`import ${specifier}`, () => {
                const surface = nodeJson(`
import { collectRuntimeEntry } from './runtime-export-surface.ts';
const m = await import(${JSON.stringify(specifier)});
console.log(JSON.stringify(collectRuntimeEntry(m)));
`, consumerDirectory) as Record<string, unknown>;
                const expected = runtimeSnapshot[subpath];
                if (JSON.stringify(surface) !== JSON.stringify(expected)) {
                    throw new Error('import export surface differs from the snapshot');
                }
                return `${Object.keys(surface).length} export surfaces match the snapshot`;
            });
            const knownFailure = knownRequireFailures.get(subpath);
            const outcome = nodeJson(`
import { createRequire } from 'node:module';
import { collectRuntimeEntry } from './runtime-export-surface.ts';
const require = createRequire(import.meta.url);
try {
    const m = require(${JSON.stringify(specifier)});
    console.log(JSON.stringify({ ok: true, surface: collectRuntimeEntry(m) }));
} catch (error) {
    console.log(JSON.stringify({ ok: false, code: error.code, message: error.message }));
}
`, consumerDirectory) as RequireOutcome;
            if (!outcome.ok && knownFailure && outcome.code === knownFailure.errorCode) {
                record(`require ${specifier}`, CheckStatus.Known, `${outcome.code} (${knownFailure.issue})`);
                continue;
            }
            step(`require ${specifier}`, () => {
                if (!outcome.ok) {
                    throw new Error(outcome.message);
                }
                if (knownFailure) {
                    throw new Error(
                        `require() works now (${knownFailure.issue}): remove "${subpath}" from knownRequireFailures`,
                    );
                }
                if (JSON.stringify(outcome.surface) !== JSON.stringify(runtimeSnapshot[subpath])) {
                    throw new Error('require export surface differs from the snapshot');
                }
                return `${Object.keys(outcome.surface ?? {}).length} export surfaces match the snapshot`;
            });
        }

        writeConsumerSource(consumerDirectory, manifest.name);
        for (const dependency of ['typescript-legacy', 'typescript']) {
            for (const resolution of ['node16', 'bundler']) {
                step(`type-check ${dependency} with ${resolution}, skipLibCheck false`, () => {
                    checkTypes(consumerDirectory, dependency, resolution);
                    return 'consumer types passed';
                });
            }
        }

        step('installed-package behavior smoke', () => checkBehavior(consumerDirectory, manifest.name));

        for (const subpath of entries) {
            const specifier = entrySpecifier(manifest.name, subpath);
            step(`browser bundle ${specifier}`, () => {
                checkBrowserBundle(consumerDirectory, specifier);
                return `${sizes[specifier]} bytes`;
            });
        }
    } catch (error) {
        record('package check', CheckStatus.Fail, errorMessage(error));
    } finally {
        const failed = results.filter((result) => result.status === CheckStatus.Fail).length;
        const knownCount = results.filter((result) => result.status === CheckStatus.Known).length;
        console.log(`Bundle sizes: ${JSON.stringify(sizes)}`);
        console.log(`${results.length - failed - knownCount} passed, ${knownCount} known, ${failed} failed`);
        if (keep || failed > 0) {
            console.log(`Package check directory: ${temporaryRoot}`);
        } else {
            rmSync(temporaryRoot, { recursive: true, force: true });
        }
        if (failed > 0) {
            process.exitCode = 1;
        }
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
