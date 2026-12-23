import {
    lstatSync,
    readdirSync,
    readFileSync,
    statSync,
} from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { type BaselineArtifactFile, BaselineHashes } from './baseline-hashes';

/**
 * Schema identifier for an isolated revision build.
 */
export const PERFORMANCE_REVISION_BUILD_SCHEMA = 'agtree-performance-revision-build/1';

/**
 * Parser API family exposed by an isolated revision build.
 */
export enum BaselineArtifactKind {
    Current = 'current',
    Legacy = 'legacy',
}

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

const artifactFileSchema = z.object({
    path: z.string().regex(/^dist\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.js$/),
    sha256: sha256Schema,
}).strict();

/**
 * Isolated revision build manifest schema.
 */
export const revisionBuildManifestSchema = z.object({
    schema: z.literal(PERFORMANCE_REVISION_BUILD_SCHEMA),
    revision: z.string().min(1),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    apiKind: z.nativeEnum(BaselineArtifactKind),
    sourceMtimeMs: z.number().nonnegative(),
    distSha256: sha256Schema,
    artifactSha256: sha256Schema,
    files: z.array(artifactFileSchema).min(1),
}).strict().superRefine((manifest, context) => {
    if (!manifest.files.some((file) => file.path === 'dist/index.js')) {
        context.addIssue({ code: 'custom', message: 'Build manifest must contain dist/index.js' });
    }
    const paths = manifest.files.map((file) => file.path);
    if (new Set(paths).size !== paths.length) {
        context.addIssue({ code: 'custom', message: 'Build manifest contains duplicate artifact paths' });
    }
    const sorted = [...paths].sort();
    if (paths.some((value, index) => value !== sorted[index])) {
        context.addIssue({ code: 'custom', message: 'Build manifest artifact paths must be sorted' });
    }
    if (BaselineHashes.fileList(manifest.files) !== manifest.artifactSha256) {
        context.addIssue({ code: 'custom', message: 'Build manifest module graph hash differs' });
    }
});

/**
 * Verified isolated build metadata.
 */
export type RevisionBuildManifest = z.infer<typeof revisionBuildManifestSchema>;

/**
 * Collects and verifies JavaScript files in an isolated revision build.
 */
export class RevisionBuilds {
    /**
     * Collects every JavaScript file below a built dist directory.
     *
     * @param distPath Built dist directory.
     *
     * @returns Sorted relative paths and content hashes.
     */
    public static collect(distPath: string): BaselineArtifactFile[] {
        RevisionBuilds.assertDirectory(distPath);
        const files: BaselineArtifactFile[] = [];
        const visit = (directory: string): void => {
            const entries = readdirSync(directory, { withFileTypes: true })
                .sort((left, right) => left.name.localeCompare(right.name));
            for (const entry of entries) {
                const entryPath = path.join(directory, entry.name);
                const metadata = lstatSync(entryPath);
                if (metadata.isSymbolicLink()) {
                    throw new Error(`Built artifact contains a symlink: ${entryPath}`);
                }
                if (metadata.isDirectory()) {
                    visit(entryPath);
                } else if (metadata.isFile() && path.extname(entry.name) === '.js') {
                    const relative = path.relative(path.dirname(distPath), entryPath).split(path.sep).join('/');
                    files.push({ path: relative, sha256: BaselineHashes.file(entryPath) });
                } else if (!metadata.isFile()) {
                    throw new Error(`Built artifact is not a regular file or directory: ${entryPath}`);
                }
            }
        };
        visit(distPath);
        return files.sort((left, right) => left.path.localeCompare(right.path));
    }

    /**
     * Verifies a build manifest and every recorded JavaScript artifact.
     *
     * @param buildPath Isolated build directory.
     *
     * @returns Verified build metadata.
     */
    public static verify(buildPath: string): RevisionBuildManifest {
        RevisionBuilds.assertDirectory(buildPath);
        const manifestPath = path.join(buildPath, 'build.json');
        RevisionBuilds.assertFile(manifestPath);
        const manifest = revisionBuildManifestSchema.parse(JSON.parse(readFileSync(manifestPath, 'utf8')));
        const actualFiles = RevisionBuilds.collect(path.join(buildPath, 'dist'));
        if (JSON.stringify(actualFiles) !== JSON.stringify(manifest.files)) {
            throw new Error('Built revision artifact SHA-256 metadata does not match the dist files');
        }
        const entry = manifest.files.find((file) => file.path === 'dist/index.js');
        if (!entry || entry.sha256 !== manifest.distSha256) {
            throw new Error('Built revision entry point SHA-256 differs from its manifest');
        }
        if (statSync(path.join(buildPath, 'dist', 'index.js')).mtimeMs < manifest.sourceMtimeMs) {
            throw new Error('Built revision is stale because its entry point predates the recorded source');
        }
        return manifest;
    }

    /**
     * Requires an existing directory that is not a symlink.
     *
     * @param directoryPath Directory to inspect.
     */
    public static assertDirectory(directoryPath: string): void {
        const metadata = lstatSync(directoryPath);
        if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a real directory without symlinks: ${directoryPath}`);
        }
    }

    /**
     * Requires an existing regular file that is not a symlink.
     *
     * @param filePath File to inspect.
     */
    public static assertFile(filePath: string): void {
        const metadata = lstatSync(filePath);
        if (!metadata.isFile() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a regular file without symlinks: ${filePath}`);
        }
    }
}
