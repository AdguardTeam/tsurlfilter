import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CoreLibsRunMode, CoreLibsRunner, type CoreLibsTimingSummary } from '../shared/corelibs-runner';
import { LineSplitter } from '../shared/lines';
import { LockFile } from '../shared/lock';
import { OperationStatus } from '../shared/status';
import { UboSandboxRunner, UboTimingLevel, UboTimingWorkload } from '../shared/ubo-sandbox';

import {
    ComparativeBenchmark,
    ComparativeImplementation,
    type ComparativeProcessResult,
    type ComparativeTimingSample,
    ComparativeWorkload,
} from './comparative';
import { BuiltAgTreeAdapter } from './comparative-agtree';
import { BenchmarkFamily } from './datasets';
import { ComparisonLevel } from './external-report';
import { MINIMUM_WARMUP_NS, MINIMUM_WARMUP_PASSES, NODE_CHUNK_TARGET_NS } from './measurement';
import { PerformanceCellStatus } from './report';
import { PerformanceCommandStatus } from './status';

const LEVEL_WORKLOADS = [
    [ComparisonLevel.ParserOnly, ComparativeWorkload.ParserOnly],
    [ComparisonLevel.Extraction, ComparativeWorkload.Extraction],
    [ComparisonLevel.Validation, ComparativeWorkload.Validation],
    [ComparisonLevel.EndToEnd, ComparativeWorkload.EndToEnd],
] as const;

/**
 * One frozen family input shared by every implementation.
 */
export interface ComparativeInputDescriptor {
    /**
     * Rule family.
     */
    family: BenchmarkFamily;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Ignored prepared input path.
     */
    filePath: string;

    /**
     * Lines before common acceptance filtering.
     */
    linesTotal: number;

    /**
     * SHA-256 of the prepared input text.
     */
    sha256: string;

    /**
     * Neutral uBO preparation status, when unavailable.
     */
    uboNote?: string;

    /**
     * Neutral CoreLibs preparation status, when unavailable.
     */
    corelibsNote?: string;
}

/**
 * Serializable JavaScript or native worker configuration.
 */
export interface ComparativeWorkerConfiguration {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Selected built AGTree root entry.
     */
    headEntryPath: string;

    /**
     * Frozen family inputs.
     */
    inputs: ComparativeInputDescriptor[];

    /**
     * Validated uBO lock path.
     */
    lockPath: string;

    /**
     * Shared corpus cache root.
     */
    cacheRoot: string;

    /**
     * Rotating rounds in each process.
     */
    rounds: number;

    /**
     * Alternation index.
     */
    processIndex: number;

    /**
     * Runtime category.
     */
    kind: 'javascript' | 'native';
}

/**
 * Runs AGTree, sandboxed uBO, or optional native CoreLibs timing.
 */
export class ComparativeWorker {
    /**
     * Runs one configured process.
     *
     * @param configuration Worker configuration.
     *
     * @returns Process cells with explicit statuses.
     */
    public static async run(configuration: ComparativeWorkerConfiguration): Promise<ComparativeProcessResult> {
        const inputs = configuration.inputs.map((input) => ComparativeWorker.loadInput(input));
        const cells = configuration.kind === 'javascript'
            ? await ComparativeWorker.runJavascript(configuration, inputs)
            : await ComparativeWorker.runNative(configuration, inputs);
        return { kind: configuration.kind, processIndex: configuration.processIndex, cells };
    }

    /**
     * Runs the worker entry point.
     *
     * @param argv Serialized configuration argument.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const configuration = JSON.parse(argv[0]) as ComparativeWorkerConfiguration;
            const result = await ComparativeWorker.run(configuration);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }

    /**
     * Runs AGTree and uBO in their respective JavaScript module graphs.
     *
     * @param configuration Worker configuration.
     * @param inputs Verified family inputs.
     *
     * @returns JavaScript cells.
     */
    private static async runJavascript(
        configuration: ComparativeWorkerConfiguration,
        inputs: Array<{ descriptor: ComparativeInputDescriptor; text: string; lines: string[] }>,
    ): Promise<ComparativeTimingSample[]> {
        const adapter = await BuiltAgTreeAdapter.load(configuration.headEntryPath);
        const lock = await LockFile.readUbo(configuration.lockPath);
        const cells: ComparativeTimingSample[] = [];
        for (const input of inputs) {
            const { descriptor, text, lines } = input;
            cells.push(...adapter.measure(
                descriptor.family,
                descriptor.list,
                lines,
                descriptor.linesTotal,
                configuration.rounds,
            ));
            if (descriptor.uboNote) {
                cells.push(...ComparativeWorker.unavailableReference(
                    descriptor,
                    ComparativeImplementation.Ubo,
                    descriptor.uboNote,
                ));
                continue;
            }
            // eslint-disable-next-line no-await-in-loop
            const result = await UboSandboxRunner.runComparativeTiming({
                lock,
                cacheRoot: configuration.cacheRoot,
                inputText: text,
                rounds: configuration.rounds,
                warmupPasses: MINIMUM_WARMUP_PASSES,
                warmupNs: MINIMUM_WARMUP_NS,
                chunkTargetNs: NODE_CHUNK_TARGET_NS,
            });
            if (result.status !== OperationStatus.Passed) {
                cells.push(...ComparativeWorker.unavailableReference(
                    descriptor,
                    ComparativeImplementation.Ubo,
                    `${result.status}: ${result.error ?? 'uBO timing unavailable'}`,
                ));
                continue;
            }
            if (result.samples.some((sample) => (
                sample.linesTotal !== lines.length || sample.linesUsed !== lines.length
            ))) {
                cells.push(...ComparativeWorker.unavailableReference(
                    descriptor,
                    ComparativeImplementation.Ubo,
                    'failed: uBO timing line counts differ from the prepared input',
                ));
                continue;
            }
            cells.push(...ComparativeWorker.uboCells(descriptor, lines.length, result.samples));
        }
        return cells;
    }

    /**
     * Runs optional CoreLibs timing without exposing adapter data.
     *
     * @param configuration Worker configuration.
     * @param inputs Verified family inputs.
     *
     * @returns Native cells.
     */
    private static async runNative(
        configuration: ComparativeWorkerConfiguration,
        inputs: Array<{ descriptor: ComparativeInputDescriptor; lines: string[] }>,
    ): Promise<ComparativeTimingSample[]> {
        const cells: ComparativeTimingSample[] = [];
        for (const { descriptor, lines } of inputs) {
            if (descriptor.family !== BenchmarkFamily.NetworkPlain) {
                cells.push(...ComparativeWorker.unavailableReference(
                    descriptor,
                    ComparativeImplementation.CoreLibs,
                    'not-comparable: CoreLibs exposes only a separate network parse stage for this command',
                    PerformanceCellStatus.NotComparable,
                ));
                continue;
            }
            if (descriptor.corelibsNote) {
                cells.push(...ComparativeWorker.unavailableReference(
                    descriptor,
                    ComparativeImplementation.CoreLibs,
                    descriptor.corelibsNote,
                ));
                continue;
            }
            // eslint-disable-next-line no-await-in-loop
            const result = await CoreLibsRunner.run({
                rules: lines,
                environment: process.env,
                mode: CoreLibsRunMode.Timing,
                timing: { sampleMs: CoreLibsRunner.minimumTimingSampleMs, rounds: configuration.rounds },
            });
            if (result.status !== OperationStatus.Passed) {
                cells.push(...ComparativeWorker.unavailableReference(
                    descriptor,
                    ComparativeImplementation.CoreLibs,
                    `failed: ${result.message}`,
                ));
                continue;
            }
            cells.push(...ComparativeWorker.coreLibsCells(descriptor, lines.length, result.timings));
        }
        return cells;
    }

    /**
     * Converts sandbox timing samples into comparative cells.
     *
     * @param descriptor Family input descriptor.
     * @param linesUsed Common accepted lines.
     * @param samples Sandboxed timing samples.
     *
     * @returns UBO cells.
     */
    private static uboCells(
        descriptor: ComparativeInputDescriptor,
        linesUsed: number,
        samples: Array<{
            level: UboTimingLevel;
            workload: UboTimingWorkload;
            nsPerLine: number;
            warmupPasses: number;
        }>,
    ): ComparativeTimingSample[] {
        const status = linesUsed < descriptor.linesTotal * 0.95
            ? PerformanceCellStatus.Partial
            : PerformanceCellStatus.Ok;
        const cells = samples.map((sample): ComparativeTimingSample => ({
            family: descriptor.family,
            list: descriptor.list,
            workload: sample.workload === UboTimingWorkload.ParserOnly
                ? ComparativeWorkload.ParserOnly
                : ComparativeWorkload.Extraction,
            level: sample.level === UboTimingLevel.ParserOnly
                ? ComparisonLevel.ParserOnly
                : ComparisonLevel.Extraction,
            impl: ComparativeImplementation.Ubo,
            linesTotal: descriptor.linesTotal,
            linesUsed,
            nsPerLine: sample.nsPerLine,
            warmupPasses: sample.warmupPasses,
            referenceImpl: ComparativeImplementation.AGTreeAst,
            referenceLevel: sample.level === UboTimingLevel.ParserOnly
                ? ComparisonLevel.ParserOnly
                : ComparisonLevel.Extraction,
            status,
            note: `common accepted lines ${linesUsed}/${descriptor.linesTotal}`,
        }));
        cells.push(
            ComparativeBenchmark.unavailable({
                family: descriptor.family,
                list: descriptor.list,
                workload: ComparativeWorkload.Validation,
                level: ComparisonLevel.Validation,
                impl: ComparativeImplementation.Ubo,
                linesTotal: descriptor.linesTotal,
                status: PerformanceCellStatus.NotComparable,
                note: 'uBO validation is already included in parser-only work and has no separate timing',
            }),
            ComparativeBenchmark.unavailable({
                family: descriptor.family,
                list: descriptor.list,
                workload: ComparativeWorkload.EndToEnd,
                level: ComparisonLevel.EndToEnd,
                impl: ComparativeImplementation.Ubo,
                linesTotal: descriptor.linesTotal,
                status: PerformanceCellStatus.Unsupported,
                note: 'The sandboxed AstFilterParser does not expose an end-to-end list compiler',
            }),
        );
        return cells;
    }

    /**
     * Converts neutral CoreLibs timing summaries into cells.
     *
     * @param descriptor Family input descriptor.
     * @param inputLines Common accepted input count.
     * @param timings Neutral adapter timing summaries.
     *
     * @returns CoreLibs cells.
     */
    private static coreLibsCells(
        descriptor: ComparativeInputDescriptor,
        inputLines: number,
        timings: CoreLibsTimingSummary[],
    ): ComparativeTimingSample[] {
        const cells: ComparativeTimingSample[] = [];
        for (const [level, workload] of LEVEL_WORKLOADS.slice(0, 3)) {
            const timing = timings.find((sample) => String(sample.level) === level && sample.workload === workload);
            if (!timing) {
                cells.push(ComparativeBenchmark.unavailable({
                    family: descriptor.family,
                    list: descriptor.list,
                    workload,
                    level,
                    impl: ComparativeImplementation.CoreLibs,
                    linesTotal: descriptor.linesTotal,
                    status: PerformanceCellStatus.Unsupported,
                    note: `Configured CoreLibs adapter returned no ${level} timing summary`,
                }));
                continue;
            }
            cells.push({
                family: descriptor.family,
                list: descriptor.list,
                workload,
                level,
                impl: ComparativeImplementation.CoreLibs,
                linesTotal: descriptor.linesTotal,
                linesUsed: timing.linesUsed,
                nsPerLine: timing.nsPerLine,
                warmupPasses: 0,
                referenceImpl: ComparativeImplementation.AGTreeAst,
                referenceLevel: level,
                status: timing.linesUsed < inputLines ? PerformanceCellStatus.Partial : PerformanceCellStatus.Ok,
                note: `native adapter samples ${timing.sampleMs} ms; warm-up count unavailable`,
            });
        }
        cells.push(ComparativeBenchmark.unavailable({
            family: descriptor.family,
            list: descriptor.list,
            workload: ComparativeWorkload.EndToEnd,
            level: ComparisonLevel.EndToEnd,
            impl: ComparativeImplementation.CoreLibs,
            linesTotal: descriptor.linesTotal,
            status: PerformanceCellStatus.NotComparable,
            note: 'CoreLibs end-to-end ingestion is not like-for-like with AGTree parsing',
        }));
        return cells;
    }

    /**
     * Creates all four explicit cells for an unavailable reference.
     *
     * @param descriptor Family input descriptor.
     * @param impl Reference implementation.
     * @param note Neutral unavailable reason.
     * @param status Explicit status.
     *
     * @returns Four unavailable cells.
     */
    private static unavailableReference(
        descriptor: ComparativeInputDescriptor,
        impl: ComparativeImplementation,
        note: string,
        status = PerformanceCellStatus.Unavailable,
    ): ComparativeTimingSample[] {
        return LEVEL_WORKLOADS.map(([level, workload]) => ComparativeBenchmark.unavailable({
            family: descriptor.family,
            list: descriptor.list,
            workload,
            level,
            impl,
            linesTotal: descriptor.linesTotal,
            status,
            note,
        }));
    }

    /**
     * Loads and verifies one prepared family input.
     *
     * @param descriptor Input descriptor.
     *
     * @returns Verified text and split lines.
     */
    private static loadInput(
        descriptor: ComparativeInputDescriptor,
    ): { descriptor: ComparativeInputDescriptor; text: string; lines: string[] } {
        const body = readFileSync(descriptor.filePath);
        const sha256 = createHash('sha256').update(body).digest('hex');
        if (sha256 !== descriptor.sha256) {
            throw new Error(`Prepared comparative input failed integrity verification: ${descriptor.family}`);
        }
        const text = body.toString('utf8');
        const lines = LineSplitter.split(text);
        if (lines.length === 0) {
            throw new Error(`Prepared comparative input is empty: ${descriptor.family}`);
        }
        return { descriptor, text, lines };
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await ComparativeWorker.main(process.argv.slice(2));
}
