import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import { ReportMetadata, type ReportMetadata as ReportMetadataData } from '../shared/report-metadata';
import { RuntimeKind } from '../shared/runtime-kind';

import { InputPreparation, PerformanceStatistic, ProcessModel } from './method';
import {
    MINIMUM_CLAIM_PROCESSES,
    MINIMUM_CLAIM_ROUNDS,
    PerformanceStatistics,
    PerformanceVerdict,
    type RatioSummary,
} from './statistics';

export {
    InputPreparation,
    PerformanceStatistic,
    PerformanceWorkload,
    ProcessModel,
} from './method';

/**
 * Supported performance result schema.
 */
export const PERFORMANCE_RESULT_SCHEMA = 'agtree-performance/1';

/**
 * Measurement state for one result cell.
 */
export enum PerformanceCellStatus {
    Ok = 'ok',
    Partial = 'partial',
    Invalid = 'invalid',
    Unavailable = 'unavailable',
}

/**
 * Comparable performance method metadata.
 */
export const performanceMethodSchema = z.object({
    statistic: z.literal(PerformanceStatistic.ChunkMinimum),
    runtime: z.nativeEnum(RuntimeKind),
    processes: z.number().int().positive(),
    rounds: z.number().int().positive(),
    warmupPasses: z.number().int().min(8),
    warmupMs: z.number().min(300),
    chunkTargetMs: z.number().positive(),
    mode: z.string().min(1),
    parserReuse: z.literal(true),
    inputPreparation: z.literal(InputPreparation.OutsideTiming),
    processModel: z.literal(ProcessModel.Sequential),
}).strict();

/**
 * Performance method data.
 */
export type PerformanceMethod = z.infer<typeof performanceMethodSchema>;

const metadataSchema = z.object({
    measurementId: z.string().min(1).optional(),
    agtreeRev: z.string().min(1),
    dirty: z.boolean(),
    distSha256: z.string().regex(/^[0-9a-f]{64}$/),
    staleSrc: z.boolean(),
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
        platform: z.string(),
        release: z.string(),
        arch: z.string(),
    }).strict(),
    cpu: z.object({
        model: z.string(),
        cores: z.number().int().positive(),
    }).strict(),
    memGb: z.number().positive(),
    load: z.object({
        before: z.array(z.number().nonnegative()).length(3),
        after: z.array(z.number().nonnegative()).length(3),
    }).strict(),
    method: performanceMethodSchema,
    commandLine: z.array(z.string()),
    recordedAt: z.string().datetime(),
    warnings: z.array(z.string()),
}).strict();

const ratioSchema = z.object({
    median: z.number().positive(),
    min: z.number().positive(),
    max: z.number().positive(),
    procRatios: z.array(z.number().positive()).min(1).optional(),
}).strict();

const cellSchema = z.object({
    family: z.string().min(1),
    list: z.string().min(1),
    workload: z.string().min(1),
    impl: z.string().min(1),
    linesTotal: z.number().int().nonnegative(),
    linesUsed: z.number().int().positive(),
    nsPerLine: z.object({
        min: z.number().nonnegative(),
        median: z.number().nonnegative(),
        procMin: z.array(z.number().nonnegative()).min(1),
    }).strict(),
    ratioTo: ratioSchema.extend({ impl: z.string().min(1) }).optional(),
    status: z.nativeEnum(PerformanceCellStatus),
    note: z.string().min(1),
}).strict().superRefine((cell, context) => {
    if (cell.linesUsed > cell.linesTotal) {
        context.addIssue({ code: 'custom', message: 'linesUsed cannot exceed linesTotal' });
    }
});

/**
 * Shared performance result schema.
 */
export const performanceResultSchema = z.object({
    schema: z.string(),
    meta: metadataSchema,
    cells: z.array(cellSchema),
}).strict();

/**
 * One performance result cell.
 */
export type PerformanceCell = z.infer<typeof cellSchema>;

/**
 * Complete performance result.
 */
export type PerformanceResult = z.infer<typeof performanceResultSchema>;

/**
 * Ratio evidence available for a comparison row.
 */
export enum RatioSource {
    SameProcess = 'same-process',
    AbsoluteUnpaired = 'absolute-unpaired',
}

/**
 * Source metadata and command for one comparison.
 */
export interface PerformanceComparisonMetadata {
    /**
     * Metadata from report A.
     */
    reference: PerformanceResult['meta'];

    /**
     * Metadata from report B.
     */
    head: PerformanceResult['meta'];

    /**
     * Exact perf:compare command arguments.
     */
    commandLine: string[];

    /**
     * Comparison creation time in ISO format.
     */
    recordedAt: string;
}

/**
 * One compared workload and implementation.
 */
export interface PerformanceComparisonRow {
    /**
     * Rule family.
     */
    family: string;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Measured operation.
     */
    workload: string;

    /**
     * Implementation label.
     */
    impl: string;

    /**
     * Input lines before common acceptance filtering.
     */
    linesTotal: number;

    /**
     * Lines rejected before timing.
     */
    linesRejected: number;

    /**
     * Lines accepted by both implementations.
     */
    linesUsed: number;

    /**
     * Reference median absolute cost.
     */
    referenceNsPerLine: number;

    /**
     * Head median absolute cost.
     */
    headNsPerLine: number;

    /**
     * Per-process ratio summary.
     */
    ratio: RatioSummary;

    /**
     * Evidence used for the ratio and verdict.
     */
    ratioSource: RatioSource;

    /**
     * Claim outcome.
     */
    verdict: PerformanceVerdict;

    /**
     * Whether the process range is valid.
     */
    valid: boolean;

    /**
     * Whether the median exceeds the reporting threshold.
     */
    reported: boolean;

    /**
     * Whether a merge-base regression must be flagged.
     */
    flagged: boolean;
}

/**
 * Comparison output shared by JSON and Markdown formatters.
 */
export interface PerformanceComparison {
    /**
     * Comparison schema identifier.
     */
    schema: 'agtree-performance-comparison/1';

    /**
     * Source metadata and exact comparison command.
     */
    meta: PerformanceComparisonMetadata;

    /**
     * Compared rows in source report order.
     */
    rows: PerformanceComparisonRow[];
}

/**
 * Optional comparison context.
 */
export interface ComparisonOptions {
    /**
     * Whether report A is the merge-base reference.
     */
    againstMergeBase?: boolean;

    /**
     * Exact perf:compare command arguments.
     */
    commandLine?: string[];

    /**
     * Clock used for the comparison timestamp.
     */
    now?: () => Date;
}

/**
 * Parses, compares, and renders performance reports.
 */
export class PerformanceReport {
    /**
     * Creates a validated report with redacted metadata.
     *
     * @param metadata Shared report metadata.
     * @param cells Measured cells.
     *
     * @returns Validated shared result.
     */
    public static create(metadata: ReportMetadataData, cells: PerformanceCell[]): PerformanceResult {
        const redacted = ReportMetadata.redact(metadata);
        const method = performanceMethodSchema.parse(redacted.method);
        return performanceResultSchema.parse({
            schema: PERFORMANCE_RESULT_SCHEMA,
            meta: { ...redacted, method },
            cells,
        });
    }

    /**
     * Compares report B against report A using paired process minima.
     *
     * @param referenceInput Reference report A.
     * @param headInput Head report B.
     * @param options Comparison context.
     *
     * @returns Comparison rows.
     */
    public static compare(
        referenceInput: unknown,
        headInput: unknown,
        options: ComparisonOptions = {},
    ): PerformanceComparison {
        const reference = performanceResultSchema.parse(referenceInput);
        const head = performanceResultSchema.parse(headInput);
        PerformanceReport.assertCompatible(reference, head);
        const headCells = new Map(head.cells.map((cell) => [PerformanceReport.cellKey(cell), cell]));
        const sameMeasurement = reference.meta.measurementId !== undefined
            && reference.meta.measurementId === head.meta.measurementId;
        const rows: PerformanceComparisonRow[] = [];
        for (const referenceCell of reference.cells) {
            const key = PerformanceReport.cellKey(referenceCell);
            const headCell = headCells.get(key);
            if (!headCell || headCells.size !== reference.cells.length) {
                throw new Error(`Performance comparison refused: missing cell ${key}`);
            }
            const referenceSamples = referenceCell.nsPerLine.procMin;
            const headSamples = headCell.nsPerLine.procMin;
            if (referenceSamples.length !== reference.meta.method.processes
                || headSamples.length !== reference.meta.method.processes) {
                throw new Error(`Performance comparison refused: invalid process samples for ${key}`);
            }
            const pairedRatios = sameMeasurement ? headCell.ratioTo?.procRatios : undefined;
            let ratio: RatioSummary;
            let ratioSource = RatioSource.AbsoluteUnpaired;
            let verdict = PerformanceVerdict.Inconclusive;
            let valid = false;
            let reported = false;
            let flagged = false;
            if (pairedRatios) {
                if (pairedRatios.length !== reference.meta.method.processes) {
                    throw new Error(`Performance comparison refused: unpaired process samples for ${key}`);
                }
                const decision = PerformanceStatistics.ratioVerdict(pairedRatios, {
                    processes: reference.meta.method.processes,
                    rounds: reference.meta.method.rounds,
                    runtime: reference.meta.method.runtime,
                    againstMergeBase: options.againstMergeBase,
                });
                ratio = { median: decision.median, min: decision.min, max: decision.max };
                ratioSource = RatioSource.SameProcess;
                verdict = decision.verdict;
                valid = decision.valid;
                reported = decision.reported;
                flagged = decision.flagged;
            } else {
                const absoluteRatio = headCell.nsPerLine.median / referenceCell.nsPerLine.median;
                ratio = { median: absoluteRatio, min: absoluteRatio, max: absoluteRatio };
            }
            if (referenceCell.status === PerformanceCellStatus.Invalid
                || headCell.status === PerformanceCellStatus.Invalid) {
                verdict = PerformanceVerdict.Invalid;
                valid = false;
                flagged = false;
            } else if (referenceCell.status === PerformanceCellStatus.Partial
                || headCell.status === PerformanceCellStatus.Partial) {
                verdict = PerformanceVerdict.Inconclusive;
                flagged = false;
            }
            rows.push({
                family: referenceCell.family,
                list: referenceCell.list,
                workload: referenceCell.workload,
                impl: referenceCell.impl,
                linesTotal: referenceCell.linesTotal,
                linesRejected: referenceCell.linesTotal - referenceCell.linesUsed,
                linesUsed: referenceCell.linesUsed,
                referenceNsPerLine: referenceCell.nsPerLine.median,
                headNsPerLine: headCell.nsPerLine.median,
                ratio,
                ratioSource,
                verdict,
                valid,
                reported,
                flagged,
            });
        }
        const meta = ReportMetadata.redact({
            reference: reference.meta,
            head: head.meta,
            commandLine: options.commandLine ?? [],
            recordedAt: (options.now?.() ?? new Date()).toISOString(),
        });
        return { schema: 'agtree-performance-comparison/1', meta, rows };
    }

    /**
     * Renders a comparison as Markdown.
     *
     * @param comparison Comparison output.
     *
     * @returns Markdown report.
     */
    public static markdown(comparison: PerformanceComparison): string {
        const header = [
            'Family',
            'List',
            'Workload',
            'Implementation',
            'Lines total',
            'Lines rejected',
            'Lines used',
            'Reference ns/line',
            'Head ns/line',
            'Ratio median [min, max]',
            'Ratio source',
            'Verdict',
            'Valid',
            'Reported',
            'Flagged',
        ];
        const lines = [
            '# Performance comparison',
            '',
            `Comparison command: ${comparison.meta.commandLine.join(' ')}`,
            `Comparison recorded at: ${comparison.meta.recordedAt}`,
            '',
            ...PerformanceReport.metadataLines('Reference metadata', comparison.meta.reference),
            ...PerformanceReport.metadataLines('Head metadata', comparison.meta.head),
            `| ${header.join(' | ')} |`,
            `| ${header.map(() => '---').join(' | ')} |`,
        ];
        for (const row of comparison.rows) {
            const ratio = `${row.ratio.median.toFixed(3)} [${row.ratio.min.toFixed(3)}, ${row.ratio.max.toFixed(3)}]`;
            const columns = [
                PerformanceReport.escape(row.family),
                PerformanceReport.escape(row.list),
                PerformanceReport.escape(row.workload),
                PerformanceReport.escape(row.impl),
                String(row.linesTotal),
                String(row.linesRejected),
                String(row.linesUsed),
                row.referenceNsPerLine.toFixed(3),
                row.headNsPerLine.toFixed(3),
                ratio,
                row.ratioSource,
                row.verdict,
                String(row.valid),
                String(row.reported),
                String(row.flagged),
            ];
            lines.push(`| ${columns.join(' | ')} |`);
        }
        lines.push(
            '',
            `Claims require at least ${MINIMUM_CLAIM_PROCESSES} processes and ${MINIMUM_CLAIM_ROUNDS} rounds.`,
            'A valid range and a median beyond the 3% noise threshold are required.',
            '',
        );
        return lines.join('\n');
    }

    /**
     * Renders a measured A/B result as Markdown.
     *
     * @param result Shared performance result.
     *
     * @returns Markdown report.
     */
    public static markdownResult(result: PerformanceResult): string {
        const header = [
            'Family',
            'List',
            'Workload',
            'Implementation',
            'Lines total',
            'Lines rejected',
            'Lines used',
            'ns/line min',
            'ns/line median',
            'Ratio to base',
            'Status',
            'Note',
        ];
        const lines = [
            '# Performance A/B report',
            '',
            ...PerformanceReport.metadataLines('Report metadata', result.meta),
            `| ${header.join(' | ')} |`,
            `| ${header.map(() => '---').join(' | ')} |`,
        ];
        for (const cell of result.cells) {
            const ratio = cell.ratioTo
                ? `${cell.ratioTo.median.toFixed(3)} [${cell.ratioTo.min.toFixed(3)}, ${cell.ratioTo.max.toFixed(3)}]`
                : 'reference';
            const columns = [
                PerformanceReport.escape(cell.family),
                PerformanceReport.escape(cell.list),
                PerformanceReport.escape(cell.workload),
                PerformanceReport.escape(cell.impl),
                String(cell.linesTotal),
                String(cell.linesTotal - cell.linesUsed),
                String(cell.linesUsed),
                cell.nsPerLine.min.toFixed(3),
                cell.nsPerLine.median.toFixed(3),
                ratio,
                cell.status,
                PerformanceReport.escape(cell.note),
            ];
            lines.push(`| ${columns.join(' | ')} |`);
        }
        lines.push('');
        return lines.join('\n');
    }

    /**
     * Renders all reproducibility metadata for one report.
     *
     * @param title Metadata section title.
     * @param metadata Source report metadata.
     *
     * @returns Markdown metadata lines.
     */
    private static metadataLines(title: string, metadata: PerformanceResult['meta']): string[] {
        const runtime = `${metadata.runtime.type} ${metadata.runtime.version}`;
        const machine = `${metadata.os.platform} ${metadata.os.release} ${metadata.os.arch}; `
            + `${metadata.cpu.model}; ${metadata.cpu.cores} cores; ${metadata.memGb} GiB`;
        return [
            `## ${title}`,
            '',
            `- Measurement ID: ${metadata.measurementId ?? 'unavailable'}`,
            `- AGTree revision: ${metadata.agtreeRev}`,
            `- Dirty: ${metadata.dirty}`,
            `- Dist SHA-256: ${metadata.distSha256}`,
            `- Reference dist SHA-256: ${metadata.referenceDistSha256 ?? 'unavailable'}`,
            `- Reference revisions: ${JSON.stringify(metadata.refs)}`,
            `- Stale source: ${metadata.staleSrc}`,
            '- Corpus:',
            ...metadata.corpus.map((corpus) => `  - ${corpus.name}: ${corpus.sha256}; ${corpus.lines} lines`),
            `- Method: ${JSON.stringify(metadata.method)}`,
            `- Command: ${metadata.commandLine.join(' ')}`,
            `- Runtime: ${runtime}${metadata.runtime.v8 ? `; V8 ${metadata.runtime.v8}` : ''}`,
            `- Browser: ${metadata.runtime.browser ?? 'unavailable'}`,
            `- Playwright revision: ${metadata.runtime.playwrightRevision ?? 'unavailable'}`,
            `- Machine: ${machine}`,
            `- Load before: ${metadata.load.before.join(', ')}`,
            `- Load after: ${metadata.load.after.join(', ')}`,
            `- Recorded at: ${metadata.recordedAt}`,
            `- Warnings: ${metadata.warnings.length > 0 ? metadata.warnings.join('; ') : 'none'}`,
            '',
        ];
    }

    /**
     * Refuses unsupported or incomparable reports.
     *
     * @param reference Reference report.
     * @param head Head report.
     */
    private static assertCompatible(reference: PerformanceResult, head: PerformanceResult): void {
        if (reference.schema !== PERFORMANCE_RESULT_SCHEMA || head.schema !== PERFORMANCE_RESULT_SCHEMA) {
            throw new Error(`Performance comparison refused: schema must be ${PERFORMANCE_RESULT_SCHEMA}`);
        }
        if (!isDeepStrictEqual(reference.meta.method, head.meta.method)) {
            throw new Error('Performance comparison refused: method differs');
        }
        const referenceCorpus = new Map(reference.meta.corpus.map((corpus) => [corpus.name, corpus.sha256]));
        const headCorpus = new Map(head.meta.corpus.map((corpus) => [corpus.name, corpus.sha256]));
        if (referenceCorpus.size !== headCorpus.size
            || [...referenceCorpus].some(([name, sha256]) => headCorpus.get(name) !== sha256)) {
            throw new Error('Performance comparison refused: corpus sha256 differs');
        }
        const referenceKeys = reference.cells.map(PerformanceReport.cellKey);
        const headKeys = head.cells.map(PerformanceReport.cellKey);
        if (new Set(referenceKeys).size !== referenceKeys.length || new Set(headKeys).size !== headKeys.length) {
            throw new Error('Performance comparison refused: duplicate cell');
        }
        for (const [index, referenceCell] of reference.cells.entries()) {
            const headCell = head.cells.find(
                (cell) => PerformanceReport.cellKey(cell) === PerformanceReport.cellKey(referenceCell),
            );
            if (!headCell) {
                throw new Error(`Performance comparison refused: missing cell ${referenceKeys[index]}`);
            }
            if (referenceCell.linesTotal !== headCell.linesTotal || referenceCell.linesUsed !== headCell.linesUsed) {
                throw new Error(`Performance comparison refused: line counts differ for ${referenceKeys[index]}`);
            }
        }
        if (reference.cells.length !== head.cells.length) {
            throw new Error('Performance comparison refused: missing cell');
        }
    }

    /**
     * Builds a stable cell identity.
     *
     * @param cell Result cell.
     *
     * @returns Cell identity.
     */
    private static cellKey(cell: PerformanceCell): string {
        return JSON.stringify([cell.family, cell.list, cell.workload, cell.impl]);
    }

    /**
     * Escapes table cell text.
     *
     * @param value Raw text.
     *
     * @returns Markdown-safe text.
     */
    private static escape(value: string): string {
        return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
    }
}
