import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { GeneratedCorpusCacheState } from '../../scripts/shared/generator-cache';
import { GeneratorCli } from '../../scripts/shared/generator-cli';
import { GENERATOR_SOURCE, GeneratorSuite, SeededGenerators } from '../../scripts/shared/generators';
import { OperationStatus } from '../../scripts/shared/status';

const temporaryDirectories: string[] = [];

const cacheRoot = async (name: string): Promise<string> => {
    const directory = path.join(tmpdir(), `agtree-cli-${name}-${process.pid}-${temporaryDirectories.length}`);
    temporaryDirectories.push(directory);
    await rm(directory, { recursive: true, force: true });
    return directory;
};

const mainWithOutput = async (argv: string[]): Promise<{
    exitCode: number;
    report: {
        status: OperationStatus;
        state?: GeneratedCorpusCacheState;
        files?: number;
        lines?: number;
        bytes?: number;
        offline: boolean;
        error?: string;
    };
}> => {
    let output = '';
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
        output += String(chunk);
        return true;
    });
    try {
        const exitCode = await GeneratorCli.main(argv, {});
        return { exitCode, report: JSON.parse(output) };
    } finally {
        spy.mockRestore();
    }
};

afterEach(async () => {
    vi.restoreAllMocks();
    const removals = temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }));
    await Promise.all(removals);
});

describe('offline generator CLI', () => {
    it('runs cold, warm, and explicit verification for the small suite', async () => {
        const root = await cacheRoot('small');
        const argv = ['--suite', GeneratorSuite.Small, '--seed', 'cli-small', '--cache-root', root];

        const cold = await GeneratorCli.run(argv, {});
        const warm = await GeneratorCli.run(argv, {});
        const verified = await GeneratorCli.run([...argv, '--verify'], {});

        expect(cold.state).toBe(GeneratedCorpusCacheState.Cold);
        expect(warm.state).toBe(GeneratedCorpusCacheState.Warm);
        expect(verified.state).toBe(GeneratedCorpusCacheState.Warm);
        expect(verified.manifest).toEqual(cold.manifest);
        expect(cold.manifest.sources).toEqual([{
            id: `${GENERATOR_SOURCE}/${GeneratorSuite.Small}`,
            revision: SeededGenerators.revision(),
        }]);
        expect(cold.manifest.files).toHaveLength(11);
        expect(cold.manifest.files.reduce((total, file) => total + file.lines, 0)).toBe(48);
    });

    it('runs the full suite with exact output totals', async () => {
        const root = await cacheRoot('full');
        const result = await GeneratorCli.run([
            '--suite', GeneratorSuite.Full,
            '--seed', 'cli-full',
            '--cache-root', root,
        ], {});

        expect(result.manifest.files).toHaveLength(29);
        expect(result.manifest.files.reduce((total, file) => total + file.lines, 0)).toBe(66);
        expect(result.manifest.files.reduce((total, file) => total + file.bytes, 0)).toBe(2_446_583);
    });

    it('prints main success totals for cold and warm verification runs', async () => {
        const root = await cacheRoot('main-success');
        const argv = ['--suite', GeneratorSuite.Small, '--seed', 'cli-main', '--cache-root', root];

        const cold = await mainWithOutput(argv);
        const warm = await mainWithOutput([...argv, '--verify']);

        expect(cold.exitCode).toBe(0);
        expect(cold.report).toMatchObject({
            status: OperationStatus.Passed,
            state: GeneratedCorpusCacheState.Cold,
            files: 11,
            lines: 48,
            bytes: 1822,
            offline: true,
        });
        expect(warm.exitCode).toBe(0);
        expect(warm.report).toMatchObject({
            status: OperationStatus.Passed,
            state: GeneratedCorpusCacheState.Warm,
            files: 11,
            lines: 48,
            bytes: 1822,
            offline: true,
        });
    });

    it.each([
        [['--unknown'], /unknown option/i],
        [['--seed'], /argument missing/i],
        [['--seed', ''], /requires a value/i],
        [['--seed', '--verify'], /requires a value/i],
        [['--suite', 'giant'], /argument 'giant' is invalid.*small, full/i],
        [['--see', 'x'], /unknown option/i],
        [['extra'], /too many arguments/i],
    ])('rejects invalid run flags %j', async (argv, expectedError) => {
        await expect(GeneratorCli.run(argv, {})).rejects.toThrow(expectedError);
    });

    it('returns a failure exit code and JSON for invalid flags', async () => {
        const result = await mainWithOutput(['--unknown']);

        expect(result.exitCode).toBe(1);
        expect(result.report).toMatchObject({
            status: OperationStatus.Failed,
            offline: true,
        });
        expect(result.report.error).toMatch(/unknown option/i);
    });

    it('returns a failure exit code when offline verification has no cache', async () => {
        const root = await cacheRoot('missing');
        const result = await mainWithOutput([
            '--suite', GeneratorSuite.Small,
            '--seed', 'missing',
            '--cache-root', root,
            '--verify',
        ]);

        expect(result.exitCode).toBe(1);
        expect(result.report.status).toBe(OperationStatus.Failed);
        expect(result.report.offline).toBe(true);
    });
});
