import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CorpusAcquisition } from '../shared/acquisition';

import { PerformanceUnavailableError } from './artifacts';
import { BENCHMARK_CORPUS_ACQUIRE } from './dataset-constants';
import { BENCHMARK_DATASET_FAMILIES } from './families';
import { FrozenDatasetStore } from './frozen-store';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Cache-preflight launcher for the opt-in family matrix.
 */
export class FamiliesCli {
    /**
     * Verifies every frozen input before Vitest starts.
     *
     * @param packageRoot AGTree package root.
     * @param cacheRoot Shared verified cache root.
     */
    public static preflight(packageRoot: string, cacheRoot: string): void {
        try {
            const store = new FrozenDatasetStore(packageRoot, cacheRoot);
            store.suite('comprehensive');
            for (const family of BENCHMARK_DATASET_FAMILIES) {
                store.family(family);
            }
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            const guidance = detail.includes(BENCHMARK_CORPUS_ACQUIRE)
                ? ''
                : `Run ${BENCHMARK_CORPUS_ACQUIRE} before pnpm bench:families. `;
            throw new PerformanceUnavailableError(`Frozen family cache is unavailable. ${guidance}${detail}`);
        }
    }

    /**
     * Runs the family matrix after a successful cache preflight.
     *
     * @param environment Process environment.
     *
     * @returns Vitest exit code, or two for unavailable frozen inputs.
     */
    public static async main(environment: NodeJS.ProcessEnv = process.env): Promise<number> {
        try {
            FamiliesCli.preflight(PACKAGE_ROOT, CorpusAcquisition.defaultCacheRoot(environment));
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Unavailable,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 2;
        }
        const vitest = path.join(PACKAGE_ROOT, 'node_modules', 'vitest', 'vitest.mjs');
        const args = [
            vitest,
            'bench',
            '--run',
            '--config',
            'vitest.families.bench.config.ts',
            '--project',
            'node*',
            'test/families.bench.ts',
            '--reporter=default',
            '--reporter=json',
            '--outputFile.json=.vitest/bench/agtree-families.json',
        ];
        return new Promise<number>((resolve, reject) => {
            const child = spawn(process.execPath, args, {
                cwd: PACKAGE_ROOT,
                env: environment,
                stdio: 'inherit',
            });
            child.once('error', reject);
            child.once('exit', (code) => resolve(code ?? 1));
        });
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await FamiliesCli.main();
}
