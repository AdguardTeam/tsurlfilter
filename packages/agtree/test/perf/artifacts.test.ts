import { createHash } from 'node:crypto';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import {
    PerformanceArtifactKind,
    PerformanceArtifacts,
    PerformanceUnavailableError,
} from '../../scripts/perf/artifacts';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const temporaryDirectories: string[] = [];

const readAliasVersion = (alias: string): string => {
    const manifestPath = fileURLToPath(new URL(`../../node_modules/${alias}/package.json`, import.meta.url));
    return (JSON.parse(readFileSync(manifestPath, 'utf8')) as { version: string }).version;
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('performance artifact resolution', () => {
    it('resolves exact released aliases as built artifacts', () => {
        const v4 = PerformanceArtifacts.resolve('v4', PACKAGE_ROOT);
        const v5 = PerformanceArtifacts.resolve('5.0.1', PACKAGE_ROOT);

        expect(v4).toMatchObject({ kind: PerformanceArtifactKind.V4, revision: readAliasVersion('agtree-v4') });
        expect(v5).toMatchObject({ kind: PerformanceArtifactKind.V5, revision: readAliasVersion('agtree-v5') });
        expect(v4.entryPath).toMatch(/dist\/index\.js$/);
        expect(v5.entryPath).toMatch(/dist\/index\.js$/);
    });

    it('accepts an explicit dist directory and hashes its entry point', () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-perf-artifact-'));
        temporaryDirectories.push(directory);
        const dist = path.join(directory, 'dist');
        mkdirSync(dist);
        const body = 'export const value = 1;\n';
        writeFileSync(path.join(dist, 'index.js'), body);

        const artifact = PerformanceArtifacts.resolve(dist, PACKAGE_ROOT);

        expect(artifact).toMatchObject({
            kind: PerformanceArtifactKind.Current,
            revision: 'unverified-dist/unknown',
            entryPath: path.join(dist, 'index.js'),
            distSha256: createHash('sha256').update(body).digest('hex'),
        });
    });

    it('reports other revisions as unavailable instead of measuring a substitute', () => {
        expect(() => PerformanceArtifacts.resolve('18c18314ce76', PACKAGE_ROOT))
            .toThrow(PerformanceUnavailableError);
        expect(() => PerformanceArtifacts.resolve('18c18314ce76', PACKAGE_ROOT))
            .toThrow(/unavailable/i);
    });

    it('reports an unresolvable released alias as unavailable', () => {
        const dependencies = {
            resolveAlias: (): string => {
                throw new Error('Cannot find package agtree-v4');
            },
        };

        expect(() => PerformanceArtifacts.resolve('v4', PACKAGE_ROOT, dependencies))
            .toThrow(PerformanceUnavailableError);
        expect(() => PerformanceArtifacts.resolve('v4', PACKAGE_ROOT, dependencies))
            .toThrow(/Artifact v4 is unavailable: Cannot find package agtree-v4/);
    });
});
