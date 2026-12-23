import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { PerformanceUnavailableError } from '../../scripts/perf/artifacts';
import { BenchmarkList } from '../../scripts/perf/datasets';
import { FamiliesCli } from '../../scripts/perf/families-cli';
import { FamilyBenchmarkCompletion } from '../../scripts/perf/family-completion';
import { PerformanceWorkload } from '../../scripts/perf/method';

import { BenchmarkPackage } from './benchmark-package';
import { writeFrozenFixture } from './frozen-fixture';

const temporaryDirectories: string[] = [];

afterEach(async () => {
    await Promise.all(temporaryDirectories.splice(0).map((directory) => BenchmarkPackage.remove(directory)));
});

describe('family benchmark command and configuration', () => {
    it('collects the family matrix only through its own configuration', async () => {
        const root = await BenchmarkPackage.create(true);
        temporaryDirectories.push(root);

        const [node] = await BenchmarkPackage.collect(root, await BenchmarkPackage.command('bench'));
        const [families] = await BenchmarkPackage.collect(root, {
            config: 'vitest.families.bench.config.ts',
            project: 'node*',
        });

        expect(node.project).toBe('node (bench)');
        expect(node.files).toContain('test/parser.bench.ts');
        expect(node.files).not.toContain('test/families.bench.ts');
        expect(families.project).toBe('node-families (bench)');
        expect(families.files).toEqual(['test/families.bench.ts']);
    }, 120_000);

    it('checks the frozen cache and prints acquisition guidance before Vitest starts', async () => {
        const packageRoot = await mkdtemp(path.join(tmpdir(), 'agtree-families-cli-'));
        temporaryDirectories.push(packageRoot);
        const fixture = await writeFrozenFixture(packageRoot);

        expect(() => FamiliesCli.preflight(fixture.packageRoot, fixture.cacheRoot)).not.toThrow();
        let failure: unknown;
        try {
            FamiliesCli.preflight(fixture.packageRoot, path.join(packageRoot, 'missing-cache'));
        } catch (error) {
            failure = error;
        }
        expect(failure).toBeInstanceOf(PerformanceUnavailableError);
        const message = failure instanceof Error ? failure.message : '';
        expect(message).toContain('corpus:acquire');
        expect(message.match(/pnpm corpus:acquire/g)).toHaveLength(1);
    });

    it('fails the actual completion path before writing partial reports', async () => {
        const writeReports = vi.fn(async () => {});

        await expect(FamilyBenchmarkCompletion.finish(11, 12, writeReports)).rejects.toThrow(/incomplete/i);
        expect(writeReports).not.toHaveBeenCalled();
        await expect(FamilyBenchmarkCompletion.finish(12, 12, writeReports)).resolves.toBeUndefined();
        expect(writeReports).toHaveBeenCalledOnce();
    });

    it('uses named values for the matrix method and frozen list', () => {
        expect(PerformanceWorkload.FamilyMatrix).toBe('family-matrix');
        expect(BenchmarkList.Frozen).toBe('frozen');
    });
});
