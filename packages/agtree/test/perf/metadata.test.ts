import { createHash } from 'node:crypto';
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

import { ReportMetadata } from '../../scripts/shared/report-metadata';

const temporaryDirectories: string[] = [];

const makeTemporaryDirectory = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-report-metadata-'));
    temporaryDirectories.push(directory);
    return directory;
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('shared report metadata', () => {
    it('redacts nested CoreLibs values and command-line arguments', () => {
        const value = {
            refs: {
                v5: '5.0.1',
                corelibsRevision: 'private-revision',
                nested: { corelibsBinarySha256: 'private-hash' },
            },
            commandLine: ['node', '--corelibs-revision', 'private-revision', '--rounds', '25'],
            note: 'hash private-hash outside the reference field',
        };

        const redacted = ReportMetadata.redact(value);
        const serialized = JSON.stringify(redacted);

        expect(serialized).not.toContain('private-revision');
        expect(serialized).not.toContain('private-hash');
        expect(redacted.refs.v5).toBe('5.0.1');
        expect(redacted.commandLine).toContain('--rounds');
        expect(redacted.commandLine).toContain('25');
    });

    it('redacts inline and separate secrets without consuming boolean or unrelated arguments', () => {
        const value = {
            corelibsEnabled: false,
            nested: {
                corelibsBinarySha256: 'private-hash',
                corelibsEnabled: true,
            },
            commandLine: [
                '--corelibs-revision=private-inline',
                '--corelibs-revision',
                'private-separate',
                'AGTREE_CORELIBS_ADAPTER=/private/adapter',
                '--corelibs-enabled',
                'unrelated-value',
                '--rounds',
                '25',
            ],
        };

        const redacted = ReportMetadata.redact(value);
        const serialized = JSON.stringify(redacted);

        expect(serialized).not.toContain('private-inline');
        expect(serialized).not.toContain('private-separate');
        expect(serialized).not.toContain('/private/adapter');
        expect(serialized).not.toContain('private-hash');
        expect(redacted.commandLine).toContain('--corelibs-revision=[redacted]');
        expect(redacted.commandLine).toContain('AGTREE_CORELIBS_ADAPTER=[redacted]');
        expect(redacted.commandLine).toContain('unrelated-value');
        expect(redacted.commandLine).toContain('--rounds');
        expect(redacted.commandLine).toContain('25');
        expect(redacted.corelibsEnabled).toBe(false);
        expect(redacted.nested.corelibsEnabled).toBe(true);
    });

    it('preserves boolean literals for boolean CoreLibs options', () => {
        const value = {
            commandLine: [
                '--corelibs-enabled=true',
                '--corelibs-enabled=false',
                'true',
                'false',
                'true-story',
                'falsehood',
            ],
        };

        const redacted = ReportMetadata.redact(value);

        expect(redacted.commandLine).toEqual(value.commandLine);
    });

    it('redacts nested sensitive arrays before recursion and preserves their keys', () => {
        const value = {
            corelibsDiagnostics: [{ message: 'private-diagnostic' }, ['nested-private']],
            CORELIBSREVISIONS: ['private-one', 'private-two'],
            harmless: ['corelibs', 'CORELIBS-D002'],
            commandLine: ['--corelibs-revision', 'private-command'],
        };

        const redacted = ReportMetadata.redact(value);
        const serialized = JSON.stringify(redacted);

        expect(redacted.corelibsDiagnostics).toBe('[redacted]');
        expect(redacted.CORELIBSREVISIONS).toBe('[redacted]');
        expect(redacted.harmless).toEqual(['corelibs', 'CORELIBS-D002']);
        expect(redacted.commandLine).toContain('[redacted]');
        expect(serialized).not.toContain('private-diagnostic');
        expect(serialized).not.toContain('nested-private');
        expect(serialized).not.toContain('private-one');
        expect(serialized).not.toContain('private-two');
        expect(serialized).not.toContain('private-command');
    });

    it('redacts nested CoreLibs values and arrays without leaking their contents', () => {
        const value = {
            refs: { corelibs: { token: 12345 } },
            corelibsDiagnostics: [{ message: 'private-diagnostic' }, ['nested-private']],
            commandLine: ['node', '--corelibs-revision', '--secret'],
        };

        const redacted = ReportMetadata.redact(value);
        const serialized = JSON.stringify(redacted);

        expect(serialized).not.toContain('12345');
        expect(serialized).not.toContain('private-diagnostic');
        expect(serialized).not.toContain('nested-private');
        expect(serialized).not.toContain('--secret');
        expect(redacted.refs.corelibs).toBe('[redacted]');
        expect(redacted.corelibsDiagnostics).toBe('[redacted]');
        expect(redacted.commandLine).toContain('[redacted]');
    });

    it('parses command-line secrets only in commandLine or argv arrays', () => {
        const value = {
            warnings: ['CoreLibs fallback used', 'stale source'],
            note: 'stale source',
            argv: ['node', '--corelibs-revision=private-argv'],
        };

        const redacted = ReportMetadata.redact(value);

        expect(redacted.warnings).toEqual(value.warnings);
        expect(redacted.note).toBe('stale source');
        expect(redacted.argv).toContain('--corelibs-revision=[redacted]');
    });

    it('collects revision, artifact, corpus, runtime, and machine metadata', () => {
        const packageRoot = makeTemporaryDirectory();
        const sourceDirectory = path.join(packageRoot, 'src');
        const distDirectory = path.join(packageRoot, 'dist');
        const distPath = path.join(distDirectory, 'index.js');
        mkdirSync(sourceDirectory);
        mkdirSync(distDirectory);
        writeFileSync(path.join(sourceDirectory, 'index.ts'), 'export const value = 1;\n');
        writeFileSync(distPath, 'export const value = 1;\n');
        const old = new Date('2026-01-01T00:00:00.000Z');
        const newer = new Date('2026-01-02T00:00:00.000Z');
        utimesSync(distPath, old, old);
        utimesSync(path.join(sourceDirectory, 'index.ts'), newer, newer);
        const body = createHash('sha256').update('export const value = 1;\n').digest('hex');
        const revision = 'd'.repeat(40);

        const metadata = ReportMetadata.collectNode({
            packageRoot,
            distPath,
            refs: { base: '5.0.1', corelibsRevision: 'private-revision' },
            corpus: [{ name: 'ag-base', sha256: body, lines: 3 }],
            method: { statistic: 'chunk-minimum', rounds: 25 },
            commandLine: ['node', 'perf:ab'],
            load: { before: [1, 2, 3], after: [4, 5, 6] },
        }, {
            now: () => new Date('2026-12-15T01:02:03.000Z'),
            git: (args) => (args[0] === 'rev-parse' ? revision : ' M src/index.ts\n'),
            environment: {
                nodeVersion: 'v22.23.5',
                v8Version: 'test-v8',
                platform: 'darwin',
                release: 'test-release',
                arch: 'arm64',
                cpuModel: 'Test CPU',
                cores: 8,
                totalMemoryBytes: 16 * 1024 ** 3,
            },
        });

        expect(metadata).toMatchObject({
            agtreeRev: revision,
            dirty: true,
            distSha256: body,
            staleSrc: true,
            corpus: [{ name: 'ag-base', sha256: body, lines: 3 }],
            runtime: { type: 'node', version: 'v22.23.5', v8: 'test-v8' },
            os: { platform: 'darwin', release: 'test-release', arch: 'arm64' },
            cpu: { model: 'Test CPU', cores: 8 },
            memGb: 16,
            load: { before: [1, 2, 3], after: [4, 5, 6] },
            recordedAt: '2026-12-15T01:02:03.000Z',
        });
        expect(metadata.warnings.join(' ')).toMatch(/stale|newer/i);
        expect(JSON.stringify(metadata)).not.toContain('private-revision');
    });
});
