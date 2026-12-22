import { randomUUID } from 'node:crypto';
import {
    mkdir,
    rename,
    rm,
    writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';

import { CorpusAcquisition } from '../shared/acquisition';
import { AcquisitionError } from '../shared/acquisition-error';
import { CliOptions } from '../shared/cli-options';
import { OperationStatus } from '../shared/status';

import { PerformanceUnavailableError } from './artifacts';
import { BENCHMARK_CORPUS_ACQUIRE, UBO_CORPUS_ACQUIRE } from './dataset-constants';
import { FrozenDatasetGenerator } from './dataset-generator';
import { DatasetManifest } from './dataset-manifest';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MANIFEST_PATH = path.join(PACKAGE_ROOT, 'test', 'benchmarks', 'datasets.manifest.json');

/**
 * Content-free dataset generation summary.
 */
interface DatasetCliSummary {
    /**
     * Output manifest path.
     */
    manifest: string;

    /**
     * Combined corpus SHA-256.
     */
    corpusSha256: string;

    /**
     * Real classified lines.
     */
    population: number;

    /**
     * Disputed real lines excluded from every dataset.
     */
    disputed: number;

    /**
     * Overlay disagreements excluded from overlay datasets.
     */
    overlayDisputed: number;

    /**
     * Rare primary families and overlays.
     */
    rare: string[];

    /**
     * Suite list and line counts.
     */
    suites: Record<string, { lists: number; lines: number; bytes: number }>;
}

/**
 * Explicit frozen dataset generation command.
 */
export class DatasetsCli {
    /**
     * Regenerates the committed manifest from verified cached lists.
     *
     * @param argv Arguments after perf:datasets.
     * @param environment Process environment.
     *
     * @returns Zero for success, one for failure, or two for unavailable cache data.
     */
    public static async main(argv: string[], environment: NodeJS.ProcessEnv = process.env): Promise<number> {
        try {
            const cacheRoot = DatasetsCli.cacheRoot(argv, environment);
            const manifest = await FrozenDatasetGenerator.generate({
                packageRoot: PACKAGE_ROOT,
                cacheRoot,
            });
            const serialized = DatasetManifest.stringify(manifest);
            await DatasetsCli.writeManifest(MANIFEST_PATH, serialized);
            const summary: DatasetCliSummary = {
                manifest: MANIFEST_PATH,
                corpusSha256: manifest.corpus.sha256,
                population: manifest.classification.population,
                disputed: manifest.classification.disputed,
                overlayDisputed: manifest.classification.overlayDisputed,
                rare: Object.entries(manifest.datasets)
                    .filter(([, dataset]) => dataset.rare)
                    .map(([family]) => family),
                suites: Object.fromEntries(Object.entries(manifest.suites).map(([name, suite]) => [name, {
                    lists: suite.lists.length,
                    lines: suite.lines,
                    bytes: suite.bytes,
                }])),
            };
            process.stdout.write(`${JSON.stringify(summary)}\n`);
            return 0;
        } catch (error) {
            const unavailable = error instanceof PerformanceUnavailableError
                || (error instanceof AcquisitionError && error.status === OperationStatus.InfraUnavailable);
            const detail = error instanceof Error ? error.message : String(error);
            const guidance = unavailable
                ? ` If cached inputs are missing, run ${BENCHMARK_CORPUS_ACQUIRE} and ${UBO_CORPUS_ACQUIRE}.`
                : '';
            process.stderr.write(`${JSON.stringify({
                status: unavailable ? PerformanceCommandStatus.Unavailable : PerformanceCommandStatus.Failed,
                error: `${detail}${guidance}`,
            })}\n`);
            return unavailable ? 2 : 1;
        }
    }

    /**
     * Writes serialized manifest content through a unique temporary file and rename.
     *
     * @param manifestPath Destination manifest path.
     * @param serialized Complete serialized manifest.
     */
    public static async writeManifest(manifestPath: string, serialized: string): Promise<void> {
        await mkdir(path.dirname(manifestPath), { recursive: true });
        const temporary = `${manifestPath}.${process.pid}.${randomUUID()}.partial`;
        try {
            await writeFile(temporary, serialized);
            await rename(temporary, manifestPath);
        } finally {
            await rm(temporary, { force: true });
        }
    }

    /**
     * Parses the optional verified cache root.
     *
     * @param argv Command arguments.
     * @param environment Process environment.
     *
     * @returns Absolute cache root.
     */
    private static cacheRoot(argv: string[], environment: NodeJS.ProcessEnv): string {
        const command = new Command().option('--cache-root <directory>', 'Verified cache root');
        CliOptions.parse(command, argv);
        const { cacheRoot } = command.opts<{ cacheRoot?: string }>();
        return cacheRoot === undefined
            ? CorpusAcquisition.defaultCacheRoot(environment)
            : path.resolve(cacheRoot);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await DatasetsCli.main(process.argv.slice(2));
}
