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
import { NODE_PROJECT } from '../../vitest.bench.config';
import { FAMILIES_PROJECT } from '../../vitest.families.bench.config';

import { writeFrozenFixture } from './frozen-fixture';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const temporaryDirectories: string[] = [];

/**
 * Collects the benchmark files of one project without running them.
 *
 * The dependency optimizer is left out because it needs a built package, and
 * tests must work before `dist` exists.
 *
 * @param project Test options of one benchmark project.
 *
 * @returns Sorted package-relative file paths.
 */
const collectBenchmarks = async (
    project: typeof NODE_PROJECT.test | typeof FAMILIES_PROJECT.test,
): Promise<string[]> => {
    const { name, include, benchmark } = project;
    const runner = await createVitest({
        config: false,
        root: PACKAGE_ROOT,
        run: true,
        watch: false,
        name,
        include,
        benchmark: { ...benchmark, enabled: true },
    });
    try {
        const specifications = await runner.globTestSpecifications();
        return specifications.map(({ moduleId }) => path.relative(PACKAGE_ROOT, moduleId)).sort();
    } finally {
        await runner.close();
    }
};

afterEach(async () => {
    await Promise.all(temporaryDirectories.splice(0).map((directory) => (
        rm(directory, { recursive: true, force: true })
    )));
});

describe('family benchmark command and configuration', () => {
    it('collects the family matrix only through its own configuration', async () => {
        const defaultFiles = await collectBenchmarks(NODE_PROJECT.test);
        const familyFiles = await collectBenchmarks(FAMILIES_PROJECT.test);

        expect(defaultFiles).toContain('test/parser.bench.ts');
        expect(defaultFiles).not.toContain('test/families.bench.ts');
        expect(familyFiles).toEqual(['test/families.bench.ts']);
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
