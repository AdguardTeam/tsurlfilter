import { createHash } from 'node:crypto';
import {
    mkdirSync,
    mkdtempSync,
    renameSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { AbCli } from '../../scripts/perf/ab-cli';
import { PerformanceArtifactKind, PerformanceArtifacts } from '../../scripts/perf/artifacts';
import { BaselineArtifactKind, PERFORMANCE_REVISION_BUILD_SCHEMA } from '../../scripts/perf/baseline-manifest';

const COMMIT = 'b'.repeat(40);
const INDEX_BODY = 'export const value = 1;\n';
const OTHER_BODY = 'export const other = 2;\n';
const temporaryDirectories: string[] = [];

const sha256 = (body: string): string => createHash('sha256').update(body).digest('hex');

const writeBuild = (
    packageRoot: string,
    apiKind = BaselineArtifactKind.Current,
): { distSha256: string; artifactSha256: string } => {
    const buildPath = path.join(packageRoot, '.perf', 'builds', COMMIT);
    mkdirSync(path.join(buildPath, 'dist'), { recursive: true });
    writeFileSync(path.join(buildPath, 'dist', 'index.js'), INDEX_BODY);
    writeFileSync(path.join(buildPath, 'dist', 'other.js'), OTHER_BODY);
    const files = [
        { path: 'dist/index.js', sha256: sha256(INDEX_BODY) },
        { path: 'dist/other.js', sha256: sha256(OTHER_BODY) },
    ];
    const distSha256 = files[0].sha256;
    const artifactSha256 = sha256(JSON.stringify(files));
    writeFileSync(path.join(buildPath, 'build.json'), JSON.stringify({
        schema: PERFORMANCE_REVISION_BUILD_SCHEMA,
        revision: 'HEAD',
        commit: COMMIT,
        apiKind,
        sourceMtimeMs: 0,
        distSha256,
        artifactSha256,
        files,
    }));
    return { distSha256, artifactSha256 };
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('performance built revision artifact resolution', () => {
    it('resolves a revision only to its verified isolated build', () => {
        const packageRoot = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-artifact-'));
        temporaryDirectories.push(packageRoot);
        const expected = writeBuild(packageRoot);

        const artifact = PerformanceArtifacts.resolve('HEAD', packageRoot, {
            resolveRevision: () => COMMIT,
        });

        expect(artifact).toEqual({
            spec: 'HEAD',
            entryPath: path.join(packageRoot, '.perf', 'builds', COMMIT, 'dist', 'index.js'),
            kind: PerformanceArtifactKind.Current,
            revision: COMMIT,
            commit: COMMIT,
            distSha256: expected.distSha256,
            artifactSha256: expected.artifactSha256,
        });
    });

    it('resolves an A/B base revision through the same verified build path', () => {
        const packageRoot = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-ab-resolution-'));
        temporaryDirectories.push(packageRoot);
        writeBuild(packageRoot);
        const options = AbCli.parseArgs(['--base', 'HEAD', '--head', 'dist']);

        const base = PerformanceArtifacts.resolve(options.base, packageRoot, {
            resolveRevision: () => COMMIT,
        });

        expect(base.kind).toBe(PerformanceArtifactKind.Current);
        expect(base.commit).toBe(COMMIT);
        expect(base.entryPath).toBe(path.join(packageRoot, '.perf', 'builds', COMMIT, 'dist', 'index.js'));
    });

    it('explains how to measure a revision without a verified build', () => {
        const packageRoot = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-unbuilt-'));
        temporaryDirectories.push(packageRoot);

        expect(() => PerformanceArtifacts.resolve('HEAD', packageRoot, {
            resolveRevision: () => COMMIT,
        })).toThrow(/No verified revision build for HEAD.*perf:baseline HEAD --label/);
    });

    it('refuses a built revision when its artifact bytes changed', () => {
        const packageRoot = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-tampered-'));
        temporaryDirectories.push(packageRoot);
        writeBuild(packageRoot);
        writeFileSync(path.join(packageRoot, '.perf', 'builds', COMMIT, 'dist', 'other.js'), 'changed\n');

        expect(() => PerformanceArtifacts.resolve('HEAD', packageRoot, {
            resolveRevision: () => COMMIT,
        })).toThrow(/sha256|hash|tampered|unavailable/i);
    });

    it('refuses a legacy manifest instead of dispatching it through the current worker', () => {
        const packageRoot = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-legacy-'));
        temporaryDirectories.push(packageRoot);
        writeBuild(packageRoot, BaselineArtifactKind.Legacy);

        expect(() => PerformanceArtifacts.resolve('v5-source', packageRoot, {
            resolveRevision: () => COMMIT,
        })).toThrow(/legacy|old API|unsupported/i);
    });

    it('refuses a symlinked builds parent even when the external build is valid', () => {
        const packageRoot = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-parent-link-'));
        temporaryDirectories.push(packageRoot);
        writeBuild(packageRoot);
        const builds = path.join(packageRoot, '.perf', 'builds');
        const external = path.join(packageRoot, 'external-builds');
        renameSync(builds, external);
        symlinkSync(external, builds, 'dir');

        expect(() => PerformanceArtifacts.resolve('HEAD', packageRoot, {
            resolveRevision: () => COMMIT,
        })).toThrow(/symlink/i);
    });
});
