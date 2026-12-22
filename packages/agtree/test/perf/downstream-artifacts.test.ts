import { execFileSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    utimesSync,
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

import { DownstreamArtifacts } from '../../scripts/perf/downstream-artifacts';

const directories: string[] = [];

const makeLayout = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-downstream-artifacts-'));
    directories.push(directory);
    const packageRoot = path.join(directory, 'packages', 'agtree');
    const engineRoot = path.join(directory, 'packages', 'tsurlfilter', 'dist', 'es');
    mkdirSync(engineRoot, { recursive: true });
    writeFileSync(path.join(engineRoot, 'index.js'), 'export {};\n');
    for (const subpath of ['index.js', 'parser/index.js', 'generator/index.js', 'utils/index.js']) {
        const entry = path.join(packageRoot, 'dist', subpath);
        mkdirSync(path.dirname(entry), { recursive: true });
        writeFileSync(entry, 'export {};\n');
    }
    return packageRoot;
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('downstream artifact layout', () => {
    it('validates every head entry and hashes the measured multi-entry graph', () => {
        const packageRoot = makeLayout();

        const resolved = DownstreamArtifacts.resolveHead(packageRoot, 'dist');

        expect(resolved.engineEntryPath).toContain(path.join('tsurlfilter', 'dist', 'es', 'index.js'));
        expect(resolved.graphSha256).toMatch(/^[a-f0-9]{64}$/);
        writeFileSync(path.join(packageRoot, 'dist', 'parser', 'index.js'), 'export const changed = true;\n');
        expect(DownstreamArtifacts.resolveHead(packageRoot, 'dist').graphSha256).not.toBe(resolved.graphSha256);
    });

    it('hashes identical bytes independently of the workspace root', () => {
        const first = DownstreamArtifacts.resolveHead(makeLayout(), 'dist');
        const second = DownstreamArtifacts.resolveHead(makeLayout(), 'dist');

        expect(first.graphSha256).toBe(second.graphSha256);
    });

    it('includes every engine and AGTree chunk in the graph hash', () => {
        const packageRoot = makeLayout();
        const resolved = DownstreamArtifacts.resolveHead(packageRoot, 'dist');
        const hashes = new Set([resolved.graphSha256]);
        for (const directory of [path.dirname(resolved.engineEntryPath), path.join(packageRoot, 'dist')]) {
            writeFileSync(path.join(directory, 'child-chunk.js'), 'export const child = true;\n');
            hashes.add(DownstreamArtifacts.resolveHead(packageRoot, 'dist').graphSha256);
        }

        expect(hashes.size).toBe(3);
    });

    it('warns about uncommitted changes in workspace TSUrlFilter', () => {
        const packageRoot = makeLayout();
        const repository = path.resolve(packageRoot, '..', '..');
        execFileSync('git', ['init', '--quiet'], { cwd: repository });

        expect(DownstreamArtifacts.resolveHead(packageRoot, 'dist').warnings.join('\n'))
            .toMatch(/uncommitted changes/);

        writeFileSync(path.join(repository, '.gitignore'), 'dist/\n');
        expect(DownstreamArtifacts.resolveHead(packageRoot, 'dist').warnings).toEqual([]);
    });

    it('warns when workspace TSUrlFilter source is newer than its build', () => {
        const packageRoot = makeLayout();
        const engineRoot = path.resolve(packageRoot, '..', 'tsurlfilter');
        const source = path.join(engineRoot, 'src', 'index.ts');
        mkdirSync(path.dirname(source), { recursive: true });
        writeFileSync(source, 'export {};\n');
        const old = new Date('2000-01-01T00:00:00.000Z');
        utimesSync(path.join(engineRoot, 'dist', 'es', 'index.js'), old, old);

        const resolved = DownstreamArtifacts.resolveHead(packageRoot, 'dist');

        expect(resolved.warnings.join('\n')).toMatch(/stale|newer/i);
    });

    it('fails before process creation when any head entry is missing', () => {
        const packageRoot = makeLayout();
        rmSync(path.join(packageRoot, 'dist', 'parser'), { recursive: true });

        expect(() => DownstreamArtifacts.resolveHead(packageRoot, 'dist')).toThrow(/parser|layout|unavailable/i);
    });
});
