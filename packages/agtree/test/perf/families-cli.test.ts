import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { createVitest } from 'vitest/node';

import { PerformanceUnavailableError } from '../../scripts/perf/artifacts';
import { BenchmarkList } from '../../scripts/perf/datasets';
import { FamiliesCli } from '../../scripts/perf/families-cli';
import { FamilyBenchmarkCompletion } from '../../scripts/perf/family-completion';
import { PerformanceWorkload } from '../../scripts/perf/method';

import { writeFrozenFixture } from './frozen-fixture';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const temporaryDirectories: string[] = [];

afterEach(async () => {
    await Promise.all(temporaryDirectories.splice(0).map((directory) => (
        rm(directory, { recursive: true, force: true })
    )));
});

describe('family benchmark command and configuration', () => {
    it('separates default and explicit family benchmark collection', async () => {
        const defaultRunner = await createVitest({
            config: path.join(PACKAGE_ROOT, 'vitest.bench.config.ts'),
            root: PACKAGE_ROOT,
            run: true,
            watch: false,
            project: ['node'],
        });
        const familyRunner = await createVitest({
            config: path.join(PACKAGE_ROOT, 'vitest.families.bench.config.ts'),
            root: PACKAGE_ROOT,
            run: true,
            watch: false,
            project: ['node-families'],
        });
        try {
            expect(defaultRunner.projects).toHaveLength(1);
            expect(defaultRunner.projects[0].config.benchmark.include).toContain('test/**/*.bench.ts');
            expect(defaultRunner.projects[0].config.benchmark.exclude).toContain('test/families.bench.ts');
            expect(familyRunner.projects).toHaveLength(1);
            expect(familyRunner.projects[0].config.benchmark.include).toEqual(['test/families.bench.ts']);
        } finally {
            await Promise.all([defaultRunner.close(), familyRunner.close()]);
        }
    });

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
