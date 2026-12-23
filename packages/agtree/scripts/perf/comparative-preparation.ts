/* eslint-disable no-await-in-loop -- Each family derives from the previous acceptance result. */

import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { CoreLibsRunner } from '../shared/corelibs-runner';
import { LockFile } from '../shared/lock';
import type { CorpusMetadata } from '../shared/report-metadata';
import { OperationStatus } from '../shared/status';
import { UboSandboxRunner } from '../shared/ubo-sandbox';

import { BuiltAgTreeAdapter } from './comparative-agtree';
import type { ComparativeInputDescriptor } from './comparative-worker';
import { BenchmarkFamily, BenchmarkList, PerformanceDatasets } from './datasets';
import { PerformanceUnavailableError } from './errors';

/**
 * Comparative preparation inputs.
 */
export interface ComparativePreparationOptions {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Selected built AGTree root entry.
     */
    headEntryPath: string;

    /**
     * Requested frozen families.
     */
    families: BenchmarkFamily[];

    /**
     * Optional positive smoke input limit per family.
     */
    maxLines?: number;

    /**
     * Validated uBO lock path.
     */
    lockPath: string;

    /**
     * Shared corpus cache root.
     */
    cacheRoot: string;

    /**
     * Environment containing the optional CoreLibs adapter.
     */
    environment: NodeJS.ProcessEnv;
}

/**
 * Frozen inputs and reference states produced before measurement.
 */
export interface PreparedComparativeInputs {
    /**
     * Prepared family descriptors.
     */
    inputs: ComparativeInputDescriptor[];

    /**
     * Shared corpus metadata for every prepared family file.
     */
    corpus: CorpusMetadata[];

    /**
     * Public reference identities.
     */
    refs: Record<string, string>;

    /**
     * Whether a native adapter is configured.
     */
    corelibsConfigured: boolean;

}

/**
 * Prepares common accepted inputs before any measured process starts.
 */
export class ComparativePreparation {
    /**
     * Loads frozen fixtures and applies acceptance filters outside timing.
     *
     * @param options Built artifact, families, lock, cache, and environment.
     *
     * @returns Prepared input descriptors and public metadata.
     */
    public static async prepare(options: ComparativePreparationOptions): Promise<PreparedComparativeInputs> {
        const loaded = PerformanceDatasets.load(BenchmarkList.AdGuardBase, options.packageRoot);
        const adapter = await BuiltAgTreeAdapter.load(options.headEntryPath);
        const lock = await LockFile.readUbo(options.lockPath);
        const outputDirectory = path.join(options.packageRoot, '.perf', 'inputs');
        await mkdir(outputDirectory, { recursive: true });
        const corelibsConfigured = CoreLibsRunner.adapterExecutable(options.environment) !== undefined;
        const inputs: ComparativeInputDescriptor[] = [];
        const corpus: CorpusMetadata[] = [];
        for (const family of options.families) {
            const selected = PerformanceDatasets.select(loaded.lines, family).slice(0, options.maxLines);
            const linesTotal = selected.length;
            let lines = adapter.accept(selected);
            let uboNote: string | undefined;
            const ubo = await UboSandboxRunner.prepareComparative({
                lock,
                cacheRoot: options.cacheRoot,
                inputText: lines.join('\n'),
            });
            if (ubo.status === OperationStatus.Passed) {
                lines = ubo.lines;
            } else {
                uboNote = `${ubo.status}: ${ubo.error ?? 'uBO preparation unavailable'}`;
            }
            let corelibsNote = corelibsConfigured ? undefined : 'skipped: CoreLibs reference unavailable';
            if (corelibsConfigured && family === BenchmarkFamily.NetworkPlain) {
                const preflight = await CoreLibsRunner.run({ rules: lines, environment: options.environment });
                if (preflight.status === OperationStatus.Passed) {
                    lines = lines.filter((_, index) => preflight.records[index]?.accepted);
                } else {
                    corelibsNote = `failed: ${preflight.message}`;
                }
            }
            if (lines.length === 0) {
                throw new PerformanceUnavailableError(`No commonly accepted lines remain for ${family}`);
            }
            const text = lines.join('\n');
            const sha256 = createHash('sha256').update(text).digest('hex');
            const filePath = path.join(outputDirectory, `comparative-${family}-${sha256.slice(0, 16)}.txt`);
            await writeFile(filePath, text);
            inputs.push({
                family,
                list: BenchmarkList.AdGuardBase,
                filePath,
                linesTotal,
                sha256,
                uboNote,
                corelibsNote,
            });
            corpus.push({
                name: `${BenchmarkList.AdGuardBase}/${family}`,
                sha256,
                lines: lines.length,
            });
        }
        return {
            inputs,
            corpus,
            refs: {
                agBaseFixtureSha256: loaded.metadata.sha256,
                ubo: lock.repositories.uBO.commit,
                uAssets: lock.repositories.uAssets.commit,
                nativeAdapter: corelibsConfigured ? 'configured' : 'unavailable',
            },
            corelibsConfigured,
        };
    }
}
