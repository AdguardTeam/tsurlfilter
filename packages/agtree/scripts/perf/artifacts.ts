import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
     *
     * @returns Resolved and hashed built artifact.
     */
    public static resolve(spec: string, packageRoot: string): PerformanceArtifact {
        let entryPath: string;
        let kind: PerformanceArtifactKind;
        let revision: string;
        if (spec === 'v4' || spec === '5.0.1') {
            entryPath = fileURLToPath(import.meta.resolve(spec === 'v4' ? 'agtree-v4' : 'agtree-v5'));
            kind = spec === 'v4' ? PerformanceArtifactKind.V4 : PerformanceArtifactKind.V5;
            revision = spec === 'v4' ? '4.2.1' : '5.0.1';
        } else {
            const resolved = path.resolve(packageRoot, spec);
            try {
                entryPath = statSync(resolved).isDirectory() ? path.join(resolved, 'index.js') : resolved;
                if (!statSync(entryPath).isFile() || path.extname(entryPath) !== '.js') {
                    throw new Error('Not a built JavaScript entry point');
                }
            } catch {
                throw new PerformanceUnavailableError(
                    `Artifact ${spec} is unavailable. Use v4, 5.0.1, or an existing dist path`,
                );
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
}
