import { z } from 'zod';

import { STALE_SOURCE_WARNING } from '../shared/report-metadata';
import { RuntimeKind } from '../shared/runtime-kind';

import { PerformanceArtifacts } from './artifacts';
import { type BaselineGitAdapter, NodeBaselineGitAdapter } from './baseline-git';
import { BASELINE_RELEASE_WARNING, type BaselineReleaseDependencies, BaselineReleases } from './baseline-release';
import {
    type BaselineCell,
    BaselineCellCategory,
    BaselineCellStatus,
    BaselineCommand,
    type BaselineInput,
    baselineInputSchema,
    PERFORMANCE_BASELINE_INPUT_SCHEMA,
} from './baseline-result';

const runtimeMetricSchema = z.object({
    min: z.number().nonnegative(),
    median: z.number().nonnegative(),
    max: z.number().nonnegative(),
    samples: z.array(z.number().nonnegative()).min(1),
}).strict();

type RuntimeMetric = z.infer<typeof runtimeMetricSchema>;

/**
 * Numeric range that must agree with its source samples.
 */
interface RuntimeRange {
    /**
     * Smallest reported value.
     */
    min: number;

    /**
     * Median reported value.
     */
    median: number;

    /**
     * Largest reported value.
     */
    max: number;
}

const runtimeCellSchema = z.object({
    family: z.string().min(1),
    list: z.string().min(1),
    workload: z.string().min(1),
    impl: z.string().min(1),
    linesTotal: z.number().int().nonnegative(),
    linesUsed: z.number().int().nonnegative(),
    nsPerLine: z.object({
        min: z.number().nonnegative(),
        median: z.number().nonnegative(),
        max: z.number().nonnegative().optional(),
        procMin: z.array(z.number().nonnegative()).min(1),
    }).strict(),
    ratioTo: z.object({
        impl: z.string().min(1),
        median: z.number().positive(),
        min: z.number().positive(),
        max: z.number().positive(),
        procRatios: z.array(z.number().positive()).min(1).optional(),
    }).strict().optional(),
    allocation: z.object({
        bytesPerLine: runtimeMetricSchema,
        retainedBytesPerLine: runtimeMetricSchema.optional(),
    }).passthrough().optional(),
    status: z.nativeEnum(BaselineCellStatus),
    note: z.string().min(1),
}).passthrough();

/**
 * Shared runtime report schema accepted without importing runtime command internals.
 */
export const baselineRuntimeReportSchema = z.object({
    schema: z.literal('agtree-performance/1'),
    meta: z.object({
        agtreeRev: z.string().min(1),
        distSha256: z.string().regex(/^[0-9a-f]{64}$/),
        referenceDistSha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
        refs: z.record(z.string(), z.string()),
        corpus: z.array(z.object({
            name: z.string().min(1),
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
            lines: z.number().int().nonnegative(),
        }).strict()),
        runtime: z.object({
            type: z.nativeEnum(RuntimeKind),
            version: z.string().min(1),
            v8: z.string().optional(),
            browser: z.string().nullable(),
            playwrightRevision: z.string().nullable(),
        }).strict(),
        os: z.object({
            platform: z.string().min(1),
            release: z.string().min(1),
            arch: z.string().min(1),
        }).strict(),
        cpu: z.object({
            model: z.string().min(1),
            cores: z.number().int().positive(),
        }).strict(),
        memGb: z.number().positive(),
        load: z.object({
            before: z.array(z.number().nonnegative()).length(3),
            after: z.array(z.number().nonnegative()).length(3),
        }).strict(),
        method: z.object({
            statistic: z.string().min(1),
            processes: z.number().int().positive(),
            rounds: z.number().int().positive(),
            warmupMs: z.number().nonnegative(),
            chunkTargetMs: z.number().positive().nullable(),
        }).passthrough(),
        recordedAt: z.string().datetime(),
        warnings: z.array(z.string()),
    }).passthrough(),
    cells: z.array(runtimeCellSchema).min(1),
}).passthrough();

/**
 * Validated shared runtime report.
 */
export type BaselineRuntimeReport = z.infer<typeof baselineRuntimeReportSchema>;

/**
 * Runtime report conversion options.
 */
export interface BaselineRuntimeOptions {
    /**
     * Caller AGTree package root.
     */
    packageRoot: string;

    /**
     * Measurement command represented by the report.
     */
    command: BaselineCommand;

    /**
     * Git adapter used to verify the measured revision build.
     */
    git?: BaselineGitAdapter;

    /**
     * Resolves an installed release alias to its built entry point.
     */
    resolveAlias?: BaselineReleaseDependencies['resolveAlias'];
}

/**
 * Converts shared runtime reports into normalized baseline inputs.
 */
export class BaselineRuntimeResults {
    /**
     * Validates a report and its artifact before converting real samples.
     *
     * @param reportInput Unknown shared runtime report data.
     * @param options Package root, command, and Git adapter.
     *
     * @returns Validated normalized baseline input.
     */
    public static fromReport(reportInput: unknown, options: BaselineRuntimeOptions): BaselineInput {
        const report = baselineRuntimeReportSchema.parse(reportInput);
        const git = options.git ?? new NodeBaselineGitAdapter();
        const measuredRevision = options.command === BaselineCommand.Ab
            ? report.meta.refs.head ?? report.meta.agtreeRev
            : report.meta.refs.current ?? report.meta.agtreeRev;
        const release = BaselineReleases.resolve(measuredRevision, options.packageRoot, {
            git,
            resolveAlias: options.resolveAlias,
        });
        const artifact = release ?? PerformanceArtifacts.resolve(measuredRevision, options.packageRoot, {
            resolveRevision: (spec, packageRoot) => git.resolveRevision(packageRoot, spec),
        });
        if (artifact.distSha256 !== report.meta.distSha256) {
            throw new Error(
                'Runtime report dist SHA-256 does not match the verified revision build or installed release',
            );
        }
        if (!artifact.commit || !artifact.artifactSha256) {
            throw new Error('Runtime report requires a verified isolated revision build or an installed release');
        }
        for (const cell of report.cells) {
            if (cell.status !== BaselineCellStatus.Unavailable
                && cell.nsPerLine.procMin.length !== report.meta.method.processes) {
                throw new Error('Runtime cell process samples do not match the method process count');
            }
            if (cell.ratioTo?.procRatios
                && cell.ratioTo.procRatios.length !== cell.nsPerLine.procMin.length) {
                throw new Error('Runtime ratio samples do not match absolute process samples');
            }
            if (cell.status !== BaselineCellStatus.Unavailable) {
                // A failed row has zero placeholders. A baseline must not record them as costs.
                if (report.meta.method.statistic !== 'gc-free-heap-delta' && cell.nsPerLine.min === 0) {
                    throw new Error(
                        `Runtime cell ${cell.family} ${cell.workload} has no measured cost. Repeat the measurement`,
                    );
                }
                BaselineRuntimeResults.assertRange({
                    min: cell.nsPerLine.min,
                    median: cell.nsPerLine.median,
                    max: cell.nsPerLine.max ?? Math.max(...cell.nsPerLine.procMin),
                }, cell.nsPerLine.procMin, 'absolute runtime');
            }
        }
        // The report compares the artifact with the caller source, which a verified build does not use.
        const warnings = report.meta.warnings.filter((warning) => warning !== STALE_SOURCE_WARNING);
        const cells = report.cells.flatMap((cell) => BaselineRuntimeResults.convertCell(
            cell,
            options.command,
            report.meta.method.statistic,
        ));
        return baselineInputSchema.parse({
            schema: PERFORMANCE_BASELINE_INPUT_SCHEMA,
            command: options.command,
            revision: measuredRevision,
            commit: artifact.commit,
            distSha256: report.meta.distSha256,
            artifactSha256: artifact.artifactSha256,
            referenceArtifactHashes: report.meta.referenceDistSha256
                ? { reference: report.meta.referenceDistSha256 }
                : {},
            refs: report.meta.refs,
            corpus: report.meta.corpus,
            runtime: report.meta.runtime,
            os: report.meta.os,
            cpu: report.meta.cpu,
            memGb: report.meta.memGb,
            load: report.meta.load,
            method: {
                procs: report.meta.method.processes,
                rounds: report.meta.method.rounds,
                sampleMs: report.meta.method.chunkTargetMs,
                warmupMs: report.meta.method.warmupMs,
                statistic: report.meta.method.statistic,
            },
            recordedAt: report.meta.recordedAt,
            warnings: BaselineRuntimeResults.convertWarnings(
                release ? [BASELINE_RELEASE_WARNING, ...warnings] : warnings,
            ),
            cells,
        });
    }

    /**
     * Converts one shared cell and a possible retained-memory companion cell.
     *
     * @param cell Shared runtime cell.
     * @param command Measurement command.
     * @param statistic Measurement statistic.
     *
     * @returns One or two normalized cells.
     */
    private static convertCell(
        cell: BaselineRuntimeReport['cells'][number],
        command: BaselineCommand,
        statistic: string,
    ): BaselineCell[] {
        const unavailable = cell.status === BaselineCellStatus.Unavailable;
        const category = BaselineRuntimeResults.category(command, cell.workload);
        const ratio = !unavailable && cell.ratioTo
            ? BaselineRuntimeResults.convertRatio(cell.ratioTo)
            : null;
        const nsPerLine = unavailable || statistic === 'gc-free-heap-delta'
            ? null
            : {
                min: cell.nsPerLine.min,
                median: cell.nsPerLine.median,
                max: cell.nsPerLine.max ?? Math.max(...cell.nsPerLine.procMin),
                samples: cell.nsPerLine.procMin.length,
            };
        const bytesPerLine = !unavailable && category !== BaselineCellCategory.Retained && cell.allocation
            ? BaselineRuntimeResults.convertMetric(cell.allocation.bytesPerLine)
            : null;
        const retainedBytesPerLine = !unavailable && category === BaselineCellCategory.Retained
            && cell.allocation?.retainedBytesPerLine
            ? BaselineRuntimeResults.convertMetric(cell.allocation.retainedBytesPerLine)
            : null;
        const converted: BaselineCell = {
            category,
            family: cell.family,
            list: cell.list,
            workload: cell.workload,
            impl: cell.impl,
            baselineImpl: ratio && cell.ratioTo ? cell.ratioTo.impl : null,
            ratio,
            nsPerLine,
            bytesPerLine,
            retainedBytesPerLine,
            linesTotal: cell.linesTotal,
            linesUsed: cell.linesUsed,
            status: cell.status,
            note: BaselineRuntimeResults.sanitizeText(cell.note),
        };
        const cells = [converted];
        const supportsRetained = command === BaselineCommand.Alloc
            || command === BaselineCommand.Pipeline
            || command === BaselineCommand.Downstream
            || command === BaselineCommand.Consumer;
        if (!unavailable && supportsRetained
            && category !== BaselineCellCategory.Retained && cell.allocation?.retainedBytesPerLine) {
            cells.push({
                ...converted,
                category: BaselineCellCategory.Retained,
                baselineImpl: null,
                ratio: null,
                nsPerLine: null,
                bytesPerLine: null,
                retainedBytesPerLine: BaselineRuntimeResults.convertMetric(cell.allocation.retainedBytesPerLine),
            });
        }
        return cells;
    }

    /**
     * Converts per-process ratio evidence without inventing sample counts.
     *
     * @param ratio Shared ratio evidence.
     *
     * @returns Normalized ratio and sample count.
     */
    private static convertRatio(
        ratio: NonNullable<BaselineRuntimeReport['cells'][number]['ratioTo']>,
    ): BaselineCell['ratio'] {
        if (!ratio.procRatios) {
            throw new Error('Comparative ratios require per-process ratio samples');
        }
        BaselineRuntimeResults.assertRange(ratio, ratio.procRatios, 'ratio');
        return {
            min: ratio.min,
            median: ratio.median,
            max: ratio.max,
            samples: ratio.procRatios.length,
        };
    }

    /**
     * Converts an absolute runtime metric and its real sample count.
     *
     * @param metric Runtime metric samples.
     *
     * @returns Normalized metric summary.
     */
    private static convertMetric(metric: RuntimeMetric): BaselineCell['bytesPerLine'] {
        BaselineRuntimeResults.assertRange(metric, metric.samples, 'allocation');
        return {
            min: metric.min,
            median: metric.median,
            max: metric.max,
            samples: metric.samples.length,
        };
    }

    /**
     * Checks that a reported range is derived from its exact samples.
     *
     * @param range Reported minimum, median, and maximum.
     * @param samples Source samples.
     * @param label Metric name used in the validation error.
     */
    private static assertRange(range: RuntimeRange, samples: number[], label: string): void {
        if (range.min !== Math.min(...samples)
            || range.median !== BaselineRuntimeResults.median(samples)
            || range.max !== Math.max(...samples)) {
            throw new Error(`Runtime ${label} range does not match its samples`);
        }
    }

    /**
     * Computes the median used by the shared runtime statistics.
     *
     * @param samples Source samples.
     *
     * @returns Median sample.
     */
    private static median(samples: number[]): number {
        const sorted = [...samples].sort((left, right) => left - right);
        return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
    }

    /**
     * Sanitizes report warnings and bounds their count before input validation.
     *
     * @param warnings Shared report warnings.
     *
     * @returns At most 16 safe warnings with an omission summary.
     */
    private static convertWarnings(warnings: string[]): string[] {
        const converted = warnings.map((warning) => BaselineRuntimeResults.sanitizeText(warning));
        if (converted.length <= 16) {
            return converted;
        }
        return [
            ...converted.slice(0, 15),
            `Omitted ${converted.length - 15} additional report warnings beyond the 16-warning limit`,
        ];
    }

    /**
     * Flattens, neutralizes, and truncates non-identity report text.
     *
     * @param text Shared report note or warning.
     *
     * @returns Safe bounded text for a normalized input.
     */
    private static sanitizeText(text: string): string {
        const flattened = text.replace(/\s+/g, ' ').trim();
        const neutralized = flattened
            .replace(/\|\|/g, 'host pattern ')
            .replace(/##/g, 'cosmetic rule ')
            .replace(/^(?:[-*+]\s+|[|!]\s*)/, 'Report: ');
        return (neutralized || 'Empty report text').slice(0, 240).trimEnd();
    }

    /**
     * Selects the normalized category for one command and workload.
     *
     * @param command Measurement command.
     * @param workload Workload identifier.
     *
     * @returns Normalized cell category.
     */
    private static category(command: BaselineCommand, workload: string): BaselineCellCategory {
        if (command === BaselineCommand.Alloc) {
            return /retained/i.test(workload) ? BaselineCellCategory.Retained : BaselineCellCategory.Allocation;
        }
        const categories: Record<Exclude<BaselineCommand, BaselineCommand.Alloc>, BaselineCellCategory> = {
            [BaselineCommand.Ab]: BaselineCellCategory.Runtime,
            [BaselineCommand.Cold]: BaselineCellCategory.Cold,
            [BaselineCommand.Pipeline]: BaselineCellCategory.Layer,
            [BaselineCommand.Downstream]: BaselineCellCategory.Downstream,
            [BaselineCommand.Consumer]: BaselineCellCategory.Consumer,
        };
        return categories[command];
    }
}
