import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchmarkFamily, BenchmarkList, PerformanceDatasets } from './datasets';
import type { DownstreamGraphEvidence, DownstreamMemoryProcessResult, DownstreamProcessResult } from './downstream';
import { DownstreamBenchmark } from './downstream';
import { BuiltDownstreamAdapter, type DownstreamEngineLoadOptions } from './downstream-engine';
import { DownstreamMemory } from './downstream-memory';
import { ImplementationRole } from './method';
import { PerformanceCommandStatus } from './status';

/**
 * Dedicated worker operation.
 */
export enum DownstreamWorkerMode {
    Timing = 'timing',
    Memory = 'memory',
}

/**
 * Serializable downstream worker configuration.
 */
export interface DownstreamWorkerConfiguration extends Omit<DownstreamEngineLoadOptions, 'role' | 'processIndex'> {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Independent process index.
     */
    processIndex: number;

    /**
     * Rotating rounds for timing mode.
     */
    rounds: number;

    /**
     * Optional positive smoke input limit.
     */
    maxLines?: number;

    /**
     * Timing or dedicated memory operation.
     */
    mode: DownstreamWorkerMode;

    /**
     * Implementation measured in memory mode.
     */
    memoryRole?: ImplementationRole;
}

/**
 * Timing worker output.
 */
export interface DownstreamTimingWorkerOutput {
    /**
     * Timing mode discriminator.
     */
    mode: DownstreamWorkerMode.Timing;

    /**
     * Measured stages and parser counts.
     */
    result: DownstreamProcessResult;
}

/**
 * Fields of every memory worker output.
 */
interface DownstreamMemoryWorkerIdentity {
    /**
     * Memory mode discriminator.
     */
    mode: DownstreamWorkerMode.Memory;

    /**
     * Measured implementation role.
     */
    impl: ImplementationRole;
}

/**
 * Memory worker output with a numeric sample.
 */
interface DownstreamMemorySampleOutput extends DownstreamMemoryWorkerIdentity {
    /**
     * Numeric memory sample.
     */
    result: DownstreamMemoryProcessResult;

    /**
     * Measured graph fingerprint and redirect evidence.
     */
    graph: DownstreamGraphEvidence;

    /**
     * Absent, because the sample is available.
     */
    unavailableNote?: undefined;
}

/**
 * Memory worker output without a sample.
 */
interface DownstreamMemoryUnavailableOutput extends DownstreamMemoryWorkerIdentity {
    /**
     * Absent, because nothing was measured.
     */
    result?: undefined;

    /**
     * Absent, because nothing was measured.
     */
    graph?: undefined;

    /**
     * Explicit API or garbage-collection unavailability reason.
     */
    unavailableNote: string;
}

/**
 * Memory worker output.
 */
export type DownstreamMemoryWorkerOutput = DownstreamMemorySampleOutput | DownstreamMemoryUnavailableOutput;

/**
 * Runs one independent downstream worker.
 */
export class DownstreamWorker {
    /**
     * Executes timing or memory work from a serialized configuration.
     *
     * @param configuration Worker configuration.
     *
     * @returns Machine-readable worker output.
     */
    public static async run(
        configuration: DownstreamWorkerConfiguration,
    ): Promise<DownstreamTimingWorkerOutput | DownstreamMemoryWorkerOutput> {
        const { lines } = PerformanceDatasets.load(BenchmarkList.AdGuardBase, configuration.packageRoot);
        const selectedLines = lines.slice(0, configuration.maxLines);
        if (configuration.mode === DownstreamWorkerMode.Memory) {
            const role = configuration.memoryRole;
            if (!role) {
                throw new Error('Memory mode requires an implementation role');
            }
            return DownstreamWorker.measureMemory(configuration, role, selectedLines);
        }
        const base = await DownstreamWorker.loadImplementation(configuration, ImplementationRole.Base);
        const head = await DownstreamWorker.loadImplementation(configuration, ImplementationRole.Head);
        const result = DownstreamBenchmark.measure({
            lines: selectedLines,
            rounds: configuration.rounds,
            implementations: [base, head],
            now: process.hrtime.bigint,
        });
        const graphs = [base, head].flatMap((item) => (
            item.adapter ? [item.adapter.graphEvidence] : []
        ));
        return { mode: DownstreamWorkerMode.Timing, result: { ...result, graphs } };
    }

    /**
     * Runs the worker command entry point.
     *
     * @param argv Serialized configuration argument.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const configuration = JSON.parse(argv[0]) as DownstreamWorkerConfiguration;
            const output = await DownstreamWorker.run(configuration);
            process.stdout.write(`${JSON.stringify(output)}\n`);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: DownstreamWorker.errorMessage(error),
            })}\n`);
            return 1;
        }
    }

    /**
     * Loads one implementation and preserves an explicit incompatibility note.
     *
     * @param configuration Worker configuration.
     * @param role Base or head role.
     *
     * @returns Available adapter or unavailable implementation.
     */
    private static async loadImplementation(
        configuration: DownstreamWorkerConfiguration,
        role: ImplementationRole,
    ): Promise<{ name: string; adapter?: BuiltDownstreamAdapter; unavailableNote?: string }> {
        try {
            const adapter = await BuiltDownstreamAdapter.load({
                ...DownstreamWorker.artifactOptions(configuration),
                role,
                processIndex: configuration.processIndex,
            });
            return { name: role, adapter };
        } catch (error) {
            return { name: role, unavailableNote: DownstreamWorker.errorMessage(error) };
        }
    }

    /**
     * Measures one implementation in a dedicated garbage-collection process.
     *
     * @param configuration Worker configuration.
     * @param role Base or head role.
     * @param lines Selected input lines.
     *
     * @returns Memory sample or explicit unavailable note.
     */
    private static async measureMemory(
        configuration: DownstreamWorkerConfiguration,
        role: ImplementationRole,
        lines: readonly string[],
    ): Promise<DownstreamMemoryWorkerOutput> {
        try {
            const collect = globalThis.gc;
            if (typeof collect !== 'function') {
                throw new Error('Memory measurement requires --expose-gc');
            }
            const adapter = await BuiltDownstreamAdapter.load({
                ...DownstreamWorker.artifactOptions(configuration),
                role,
                processIndex: configuration.processIndex,
            });
            const runtimeMemory = process.memoryUsage() as NodeJS.MemoryUsage & { allocatedBytes?: number };
            const allocationCounter = typeof runtimeMemory.allocatedBytes === 'number'
                ? () => (process.memoryUsage() as NodeJS.MemoryUsage & { allocatedBytes: number }).allocatedBytes
                : undefined;
            const sample = DownstreamMemory.measure(adapter, lines.join('\n'), {
                collect,
                heapUsed: () => process.memoryUsage().heapUsed,
                allocatedBytes: allocationCounter,
            });
            return {
                mode: DownstreamWorkerMode.Memory,
                impl: role,
                result: {
                    impl: role,
                    family: BenchmarkFamily.All,
                    list: BenchmarkList.AdGuardBase,
                    linesTotal: lines.length,
                    linesUsed: lines.length,
                    ...sample,
                },
                graph: adapter.graphEvidence,
            };
        } catch (error) {
            return {
                mode: DownstreamWorkerMode.Memory,
                impl: role,
                unavailableNote: DownstreamWorker.errorMessage(error),
            };
        }
    }

    /**
     * Selects built artifact fields from a worker configuration.
     *
     * @param configuration Worker configuration.
     *
     * @returns Artifact fields without worker-only values.
     */
    private static artifactOptions(
        configuration: DownstreamWorkerConfiguration,
    ): Omit<DownstreamEngineLoadOptions, 'role' | 'processIndex'> {
        return {
            headEngineFacadePath: configuration.headEngineFacadePath,
            baseEngineFacadePath: configuration.baseEngineFacadePath,
            headEngineEntryPath: configuration.headEngineEntryPath,
            baseEngineEntryPath: configuration.baseEngineEntryPath,
            headRootEntryPath: configuration.headRootEntryPath,
            headParserEntryPath: configuration.headParserEntryPath,
            headGeneratorEntryPath: configuration.headGeneratorEntryPath,
            headUtilsEntryPath: configuration.headUtilsEntryPath,
            baseRootEntryPath: configuration.baseRootEntryPath,
            baseParserEntryPath: configuration.baseParserEntryPath,
            baseGeneratorEntryPath: configuration.baseGeneratorEntryPath,
            baseUtilsEntryPath: configuration.baseUtilsEntryPath,
        };
    }

    /**
     * Converts an unknown exception to a concise compatibility note.
     *
     * @param error Unknown exception.
     *
     * @returns Error message.
     */
    private static errorMessage(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await DownstreamWorker.main(process.argv.slice(2));
}
