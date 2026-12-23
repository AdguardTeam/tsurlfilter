import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { NodeBaselineGitAdapter } from './baseline-git';
import { BaselineArtifactKind, RevisionBuilds } from './baseline-manifest';
import { BaselineRevisions } from './baseline-revision';
import { ConfinedFiles } from './confined-files';
import { PerformanceUnavailableError } from './errors';

export { PerformanceUnavailableError } from './errors';

/**
 * Parser API used by a built artifact.
 */
export enum PerformanceArtifactKind {
    Current = 'current',
    V4 = 'v4',
    V5 = 'v5',
}

/**
 * Resolved built artifact.
 */
export interface PerformanceArtifact {
    /**
     * Original command-line specifier.
     */
    spec: string;

    /**
     * Built JavaScript entry point.
     */
    entryPath: string;

    /**
     * Parser API kind.
     */
    kind: PerformanceArtifactKind;

    /**
     * Released or explicit artifact revision label.
     */
    revision: string;

    /**
     * SHA-256 of the built entry point.
     */
    distSha256: string;

    /**
     * Full commit for an isolated revision build.
     */
    commit?: string;

    /**
     * SHA-256 of the isolated JavaScript module graph identities.
     */
    artifactSha256?: string;
}

/**
 * Injectable dependencies for artifact resolution.
 */
export interface PerformanceArtifactResolutionDependencies {
    /**
     * Resolves an explicit revision to a full commit.
     *
     * @param spec Explicit revision expression.
     * @param packageRoot AGTree package root.
     *
     * @returns Full commit identifier.
     */
    resolveRevision?: (spec: string, packageRoot: string) => string;

    /**
     * Resolves a released alias to its built entry point path.
     *
     * @param alias Alias package name.
     *
     * @returns Resolved built entry point path.
     */
    resolveAlias?: (alias: string) => string;
}

/**
 * Resolves released aliases and explicit built artifacts.
 */
export class PerformanceArtifacts {
    /**
     * Resolves one artifact without building or downloading source revisions.
     *
     * @param spec Alias, revision, dist directory, or built entry point.
     * @param packageRoot AGTree package root.
     * @param dependencies Injectable revision and alias resolver.
     *
     * @returns Resolved and hashed built artifact.
     */
    public static resolve(
        spec: string,
        packageRoot: string,
        dependencies: PerformanceArtifactResolutionDependencies = {},
    ): PerformanceArtifact {
        let entryPath: string;
        let kind: PerformanceArtifactKind;
        let revision: string;
        if (spec === 'v4' || spec === '5.0.1') {
            const alias = spec === 'v4' ? 'agtree-v4' : 'agtree-v5';
            try {
                const resolveAlias = dependencies.resolveAlias
                    ?? ((name: string): string => fileURLToPath(import.meta.resolve(name)));
                entryPath = resolveAlias(alias);
                revision = PerformanceArtifacts.readPackageVersion(entryPath);
            } catch (error) {
                const detail = error instanceof Error ? `: ${error.message}` : '';
                throw new PerformanceUnavailableError(`Artifact ${spec} is unavailable${detail}`);
            }
            kind = spec === 'v4' ? PerformanceArtifactKind.V4 : PerformanceArtifactKind.V5;
        } else {
            const resolved = path.resolve(packageRoot, spec);
            try {
                entryPath = statSync(resolved).isDirectory() ? path.join(resolved, 'index.js') : resolved;
                if (!statSync(entryPath).isFile() || path.extname(entryPath) !== '.js') {
                    throw new Error('Not a built JavaScript entry point');
                }
            } catch {
                return PerformanceArtifacts.resolveRevision(spec, packageRoot, dependencies);
            }
            kind = PerformanceArtifactKind.Current;
            revision = 'unverified-dist/unknown';
        }
        return {
            spec,
            entryPath,
            kind,
            revision,
            distSha256: createHash('sha256').update(readFileSync(entryPath)).digest('hex'),
        };
    }

    /**
     * Resolves a Git revision to an existing verified package-local build.
     *
     * @param spec Explicit revision expression.
     * @param packageRoot AGTree package root.
     * @param dependencies Injectable revision resolver.
     *
     * @returns Verified revision artifact.
     */
    private static resolveRevision(
        spec: string,
        packageRoot: string,
        dependencies: PerformanceArtifactResolutionDependencies,
    ): PerformanceArtifact {
        try {
            BaselineRevisions.validateRevision(spec);
            const resolveRevision = dependencies.resolveRevision ?? ((revision: string, root: string): string => (
                new NodeBaselineGitAdapter().resolveRevision(root, revision)
            ));
            const commit = resolveRevision(spec, packageRoot);
            BaselineRevisions.validateCommit(commit);
            const perfRoot = path.join(packageRoot, '.perf');
            ConfinedFiles.assertDirectory(perfRoot);
            const buildsRoot = path.join(perfRoot, 'builds');
            ConfinedFiles.assertDirectory(buildsRoot);
            const buildPath = path.join(buildsRoot, commit);
            const manifest = RevisionBuilds.verify(buildPath);
            if (manifest.commit !== commit) {
                throw new Error('Built revision commit differs from its manifest');
            }
            if (manifest.apiKind !== BaselineArtifactKind.Current) {
                throw new Error('Unsupported legacy revision build API. Use a released v4 or 5.0.1 artifact instead');
            }
            return {
                spec,
                entryPath: path.join(buildPath, 'dist', 'index.js'),
                kind: PerformanceArtifactKind.Current,
                revision: commit,
                commit,
                distSha256: manifest.distSha256,
                artifactSha256: manifest.artifactSha256,
            };
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
                throw new PerformanceUnavailableError(
                    `No verified revision build for ${spec}. The artifact is unavailable. `
                    + `Run pnpm perf:baseline ${spec} --label <label> first`,
                );
            }
            const detail = error instanceof Error ? `: ${error.message}` : '';
            throw new PerformanceUnavailableError(
                `Artifact ${spec} is unavailable. Use v4, 5.0.1, an existing dist path, `
                + `or a verified revision build${detail}`,
            );
        }
    }

    /**
     * Reads the resolved package version above an artifact entry point.
     *
     * @param entryPath Built JavaScript entry point.
     *
     * @returns Package version from the nearest package manifest.
     */
    private static readPackageVersion(entryPath: string): string {
        let directory = path.dirname(entryPath);
        while (true) {
            const manifestPath = path.join(directory, 'package.json');
            try {
                const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { version?: unknown };
                if (typeof manifest.version === 'string' && manifest.version.length > 0) {
                    return manifest.version;
                }
            } catch {
                // Continue upward until a readable package manifest is found.
            }
            const parent = path.dirname(directory);
            if (parent === directory) {
                throw new Error(`No package manifest with a version found for ${entryPath}`);
            }
            directory = parent;
        }
    }
}
