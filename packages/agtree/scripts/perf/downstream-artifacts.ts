import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    mkdirSync,
    readdirSync,
    readFileSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { PerformanceArtifacts, PerformanceUnavailableError } from './artifacts';
import { ImplementationRole } from './method';

/**
 * Four AGTree entry points used by the downstream engine graph.
 */
export interface DownstreamAgTreeEntries {
    /**
     * Root parser and converter exports.
     */
    '@adguard/agtree': string;

    /**
     * Legacy and current parser exports.
     */
    '@adguard/agtree/parser': string;

    /**
     * Rule generator exports.
     */
    '@adguard/agtree/generator': string;

    /**
     * Rule utility exports.
     */
    '@adguard/agtree/utils': string;
}

/**
 * Resolved engine and AGTree module graph.
 */
export interface DownstreamArtifactGraph {
    /**
     * Actual built engine entry point.
     */
    engineEntryPath: string;

    /**
     * Harness facade that imports every required AGTree entry point.
     */
    engineFacadePath: string;

    /**
     * Selected AGTree entry points.
     */
    entries: DownstreamAgTreeEntries;

    /**
     * SHA-256 over a sorted content manifest of the engine and AGTree builds.
     */
    graphSha256: string;

    /**
     * Workspace build warnings that belong in report metadata.
     */
    warnings: string[];
}

/**
 * Validates and identifies the two independent downstream module graphs.
 */
export class DownstreamArtifacts {
    /**
     * Resolves the workspace TSUrlFilter engine with the selected current AGTree build.
     *
     * @param packageRoot AGTree package root.
     * @param headSpec Selected AGTree dist directory or entry point.
     *
     * @returns Validated current-compatible head graph.
     */
    public static resolveHead(packageRoot: string, headSpec: string): DownstreamArtifactGraph {
        const head = PerformanceArtifacts.resolve(headSpec, packageRoot);
        const distDirectory = path.dirname(head.entryPath);
        const entries: DownstreamAgTreeEntries = {
            '@adguard/agtree': head.entryPath,
            '@adguard/agtree/parser': path.join(distDirectory, 'parser', 'index.js'),
            '@adguard/agtree/generator': path.join(distDirectory, 'generator', 'index.js'),
            '@adguard/agtree/utils': path.join(distDirectory, 'utils', 'index.js'),
        };
        const engineEntryPath = path.resolve(packageRoot, '..', 'tsurlfilter', 'dist', 'es', 'index.js');
        return DownstreamArtifacts.resolveGraph(packageRoot, ImplementationRole.Head, engineEntryPath, entries);
    }

    /**
     * Resolves the released TSUrlFilter and AGTree stack without head redirection.
     *
     * @param packageRoot AGTree package root.
     *
     * @returns Validated released base graph.
     */
    public static resolveBase(packageRoot: string): DownstreamArtifactGraph {
        const entries: DownstreamAgTreeEntries = {
            '@adguard/agtree': fileURLToPath(import.meta.resolve('agtree-v5')),
            '@adguard/agtree/parser': fileURLToPath(import.meta.resolve('agtree-v5/parser')),
            '@adguard/agtree/generator': fileURLToPath(import.meta.resolve('agtree-v5/generator')),
            '@adguard/agtree/utils': fileURLToPath(import.meta.resolve('agtree-v5/utils')),
        };
        const engineEntryPath = fileURLToPath(import.meta.resolve('tsurlfilter-v7'));
        return DownstreamArtifacts.resolveGraph(packageRoot, ImplementationRole.Base, engineEntryPath, entries);
    }

    /**
     * Checks all entries, hashes their bytes, and writes an ignored harness facade.
     *
     * @param packageRoot AGTree package root.
     * @param role Base or head role.
     * @param engineEntryPath Actual built engine entry point.
     * @param entries Selected AGTree entry points.
     *
     * @returns Resolved graph with a four-entry import facade.
     */
    private static resolveGraph(
        packageRoot: string,
        role: ImplementationRole,
        engineEntryPath: string,
        entries: DownstreamAgTreeEntries,
    ): DownstreamArtifactGraph {
        try {
            for (const file of [engineEntryPath, ...Object.values(entries)]) {
                if (!statSync(file).isFile()) {
                    throw new Error('Not a file');
                }
            }
        } catch {
            throw new PerformanceUnavailableError(
                `Downstream ${role} layout is unavailable. Build workspace TSUrlFilter and all four AGTree entries`,
            );
        }
        const graphSha256 = DownstreamArtifacts.graphSha256(engineEntryPath, entries);
        const inputDirectory = path.join(packageRoot, '.perf', 'inputs');
        mkdirSync(inputDirectory, { recursive: true });
        const engineFacadePath = path.join(inputDirectory, `downstream-${role}-${graphSha256.slice(0, 16)}.mjs`);
        const source = [
            ...Object.keys(entries).map((specifier) => `import ${JSON.stringify(specifier)};`),
            `export * from ${JSON.stringify(pathToFileURL(engineEntryPath).href)};`,
            '',
        ].join('\n');
        writeFileSync(engineFacadePath, source);
        return {
            engineEntryPath,
            engineFacadePath,
            entries,
            graphSha256,
            warnings: role === ImplementationRole.Head
                ? DownstreamArtifacts.workspaceWarnings(packageRoot, engineEntryPath)
                : [],
        };
    }

    /**
     * Hashes every JavaScript file of the engine build and of the AGTree build.
     *
     * @param engineEntryPath Built engine entry point.
     * @param entries Selected AGTree entry points.
     *
     * @returns SHA-256 that does not depend on the location of the files.
     */
    public static graphSha256(engineEntryPath: string, entries: DownstreamAgTreeEntries): string {
        const hash = createHash('sha256');
        for (const [label, entry] of [['engine', engineEntryPath], ['agtree', entries['@adguard/agtree']]]) {
            const root = path.dirname(entry);
            for (const file of DownstreamArtifacts.javaScriptFiles(root)) {
                const relative = path.relative(root, file).split(path.sep).join('/');
                const body = readFileSync(file);
                hash.update(`${label}/${relative}\0${body.length}\0`);
                hash.update(body);
            }
        }
        return hash.digest('hex');
    }

    /**
     * Lists every JavaScript file below an engine build directory.
     *
     * @param directory Built engine directory.
     *
     * @returns Files sorted by portable relative path.
     */
    private static javaScriptFiles(directory: string): string[] {
        const files: string[] = [];
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const entryPath = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                files.push(...DownstreamArtifacts.javaScriptFiles(entryPath));
            } else if (entry.isFile() && path.extname(entry.name) === '.js') {
                files.push(entryPath);
            }
        }
        return files.sort((left, right) => (
            path.relative(directory, left).localeCompare(path.relative(directory, right))
        ));
    }

    /**
     * Warns when workspace TSUrlFilter has uncommitted changes or is newer than its built files.
     *
     * @param packageRoot AGTree package root.
     * @param engineEntryPath Built engine entry point.
     *
     * @returns Warnings about the identity of the built engine.
     */
    private static workspaceWarnings(packageRoot: string, engineEntryPath: string): string[] {
        const engineRoot = path.resolve(packageRoot, '..', 'tsurlfilter');
        const warnings: string[] = [];
        let changes: string | undefined;
        try {
            changes = execFileSync('git', ['status', '--porcelain', '--', '.'], {
                cwd: engineRoot,
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'ignore'],
            });
        } catch {
            warnings.push('Git state of workspace TSUrlFilter is unknown; the engine revision is not verified');
        }
        if (changes) {
            warnings.push('Workspace TSUrlFilter has uncommitted changes; headEngineRevision does not identify it');
        }
        let sourceMtime: number;
        try {
            sourceMtime = DownstreamArtifacts.newestMtime(path.join(engineRoot, 'src'));
        } catch {
            return warnings;
        }
        const buildMtime = Math.max(...DownstreamArtifacts.javaScriptFiles(path.dirname(engineEntryPath))
            .map((file) => statSync(file).mtimeMs));
        if (sourceMtime > buildMtime) {
            warnings.push('Workspace TSUrlFilter source is newer than dist/es; rebuild before downstream claims');
        }
        return warnings;
    }

    /**
     * Finds the newest modification time below a source directory.
     *
     * @param directory Source directory.
     *
     * @returns Newest modification time in milliseconds.
     */
    private static newestMtime(directory: string): number {
        let newest = 0;
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const entryPath = path.join(directory, entry.name);
            const mtime = entry.isDirectory()
                ? DownstreamArtifacts.newestMtime(entryPath)
                : statSync(entryPath).mtimeMs;
            newest = Math.max(newest, mtime);
        }
        return newest;
    }
}
