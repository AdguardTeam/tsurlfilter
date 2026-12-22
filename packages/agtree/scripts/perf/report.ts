import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import { ReportMetadata, type ReportMetadata as ReportMetadataData } from '../shared/report-metadata';
import { RuntimeKind } from '../shared/runtime-kind';

import {
    ImplementationRole,
    InputPreparation,
    PerformanceCellStatus,
    PerformanceStatistic,
    ProcessModel,
} from './method';
import {
    MINIMUM_CLAIM_PROCESSES,
    MINIMUM_CLAIM_ROUNDS,
    PerformanceStatistics,
    PerformanceVerdict,
    type RatioSummary,
} from './statistics';

export {
    InputPreparation,
    PerformanceCellStatus,
    PerformanceStatistic,
    PerformanceWorkload,
    ProcessModel,
} from './method';

/**
 * Supported performance result schema.
 */
export const PERFORMANCE_RESULT_SCHEMA = 'agtree-performance/1';

/**
 * Supported performance comparison schema.
 */
export const PERFORMANCE_COMPARISON_SCHEMA = 'agtree-performance-comparison/1';

/**
 * Comparable performance method metadata. The mode remains open for sibling workloads.
 */
const sharedMethodFields = {
    runtime: z.nativeEnum(RuntimeKind),
    processes: z.number().int().positive(),
    mode: z.string().min(1),
    parserReuse: z.boolean(),
    inputPreparation: z.literal(InputPreparation.OutsideTiming),
    processModel: z.literal(ProcessModel.Sequential),
};

const chunkMethodSchema = z.object({
    ...sharedMethodFields,
    statistic: z.literal(PerformanceStatistic.ChunkMinimum),
    rounds: z.number().int().positive(),
    warmupPasses: z.number().int().min(8),
    warmupMs: z.number().min(300),
    chunkTargetMs: z.number().positive(),
}).strict();

const allocationMethodSchema = z.object({
    ...sharedMethodFields,
    statistic: z.literal(PerformanceStatistic.GcFreeHeapDelta),
    rounds: z.number().int().positive(),
    warmupPasses: z.number().int().min(8),
    warmupMs: z.literal(0),
    chunkTargetMs: z.null(),
}).strict();

const coldMethodSchema = z.object({
    ...sharedMethodFields,
    statistic: z.literal(PerformanceStatistic.ColdFreshProcess),
    rounds: z.literal(1),
    warmupPasses: z.literal(0),
    warmupMs: z.literal(0),
    chunkTargetMs: z.null(),
}).strict();

export const performanceMethodSchema = z.discriminatedUnion('statistic', [
    chunkMethodSchema,
    allocationMethodSchema,
    coldMethodSchema,
]);

/**
 * Performance method data.
 */
export type PerformanceMethod = z.infer<typeof performanceMethodSchema>;

/**
 * Shared performance report metadata schema.
 */
export const performanceMetadataSchema = z.object({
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

const runtimeMetricSchema = z.object({
    min: z.number().nonnegative(),
    median: z.number().nonnegative(),
    max: z.number().nonnegative(),
    samples: z.array(z.number().nonnegative()).min(1),
}).strict();

const allocationSchema = z.object({
    bytesPerLine: runtimeMetricSchema,
    retainedBytesPerLine: runtimeMetricSchema.optional(),
    acceptedPasses: z.number().int().nonnegative(),
    rejectedGcPasses: z.number().int().nonnegative(),
    expectedBytesPerLine: z.number().nonnegative().optional(),
    toleranceBytes: z.number().nonnegative().optional(),
    sink: z.number().nonnegative().optional(),
}).strict();

const cellSchema = z.object({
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
        procMin: z.array(z.number().nonnegative().finite()).min(1),
    }).strict(),
    ratioTo: ratioSchema.extend({ impl: z.string().min(1) }).optional(),
    allocation: allocationSchema.optional(),
    gcCounts: z.record(z.string(), runtimeMetricSchema).optional(),
    charactersTokenizedPerLine: z.number().nonnegative().optional(),
    status: z.nativeEnum(PerformanceCellStatus),
    note: z.string().min(1),
}).strict().superRefine((cell, context) => {
    if (cell.linesUsed > cell.linesTotal) {
        context.addIssue({ code: 'custom', message: 'linesUsed cannot exceed linesTotal' });
    }
    if (cell.status !== PerformanceCellStatus.Unavailable && cell.linesUsed < 1) {
        context.addIssue({ code: 'custom', message: 'linesUsed must be positive for measured cells' });
    }
    const { procMin } = cell.nsPerLine;
    if (procMin.length > 0 && procMin.every((value) => Number.isFinite(value) && value >= 0)) {
        const summary = PerformanceStatistics.absolute(procMin);
        if (cell.nsPerLine.min !== summary.min || cell.nsPerLine.median !== summary.median) {
            context.addIssue({
                code: 'custom',
                message: 'nsPerLine min and median must match procMin',
            });
        }
    }
});

/**
 * Shared performance result schema.
 */
export const performanceResultSchema = z.object({
    schema: z.string(),
    meta: performanceMetadataSchema,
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
    referenceNsPerLine: number | null;

    /**
     * Head median absolute cost.
     */
    headNsPerLine: number | null;

    /**
     * Per-process ratio summary, or null when no ratio evidence exists.
     */
    ratio: RatioSummary | null;

    /**
     * Evidence used for the ratio and verdict, or null without a ratio.
     */
    ratioSource: RatioSource | null;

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

    /**
     * Cell detail or the reason that comparison is unavailable.
     */
    note: string;
}

/**
 * Comparison output shared by JSON and Markdown formatters.
 */
export interface PerformanceComparison {
    /**
     * Comparison schema identifier.
     */
    schema: typeof PERFORMANCE_COMPARISON_SCHEMA;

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
        const reference = PerformanceReport.parseComparable(referenceInput);
        const head = PerformanceReport.parseComparable(headInput);
        PerformanceReport.assertCompatible(reference, head);
        const supportingKeys = new Set<string>();
        for (const cell of head.cells) {
            if (cell.ratioTo) {
                const base = PerformanceReport.findImplementationCell(head.cells, cell, cell.ratioTo.impl);
                if (base) {
                    supportingKeys.add(PerformanceReport.cellKey(base));
                }
            }
        }
        const headCellsByKey = new Map(
            head.cells.map((cell) => [PerformanceReport.cellKey(cell), cell]),
        );
        for (const referenceCell of reference.cells) {
            const referenceKey = PerformanceReport.cellKey(referenceCell);
            const headCell = headCellsByKey.get(referenceKey);
            if (headCell) {
                // An unavailable cell has no measurement, so its line counts cannot make a comparison wrong.
                const measured = referenceCell.status !== PerformanceCellStatus.Unavailable
                    && headCell.status !== PerformanceCellStatus.Unavailable;
                if (measured && (referenceCell.linesTotal !== headCell.linesTotal
                    || referenceCell.linesUsed !== headCell.linesUsed)) {
                    throw new Error(`Performance comparison refused: line counts differ for ${referenceKey}`);
                }
                continue;
            }
            const supportedBase = head.cells.some((cell) => cell.ratioTo?.impl === referenceCell.impl
                && cell.family === referenceCell.family
                && cell.list === referenceCell.list
                && cell.workload === referenceCell.workload);
            if (!supportedBase) {
                throw new Error(`Performance comparison refused: missing cell ${referenceKey}`);
            }
        }
        const rows: PerformanceComparisonRow[] = [];
        for (const headCell of head.cells) {
            const key = PerformanceReport.cellKey(headCell);
            if (supportingKeys.has(key)) {
                continue;
            }
            const referenceCell = PerformanceReport.findImplementationCell(reference.cells, headCell, headCell.impl);
            const recordedBase = headCell.ratioTo
                ? PerformanceReport.findImplementationCell(head.cells, headCell, headCell.ratioTo.impl)
                : undefined;
            const referenceBase = headCell.ratioTo
                ? PerformanceReport.findImplementationCell(reference.cells, headCell, headCell.ratioTo.impl)
                : undefined;
            const earlyEvidenceCell = referenceCell ?? referenceBase;
            if (!earlyEvidenceCell) {
                throw new Error(`Performance comparison refused: missing cell ${key}`);
            }
            const unavailable = [headCell, earlyEvidenceCell, recordedBase, referenceBase]
                .find((cell) => cell?.status === PerformanceCellStatus.Unavailable);
            const allocationOnly = head.meta.method.statistic === PerformanceStatistic.GcFreeHeapDelta;
            if (unavailable || allocationOnly) {
                rows.push({
                    family: headCell.family,
                    list: headCell.list,
                    workload: headCell.workload,
                    impl: headCell.impl,
                    linesTotal: headCell.linesTotal,
                    linesRejected: headCell.linesTotal - headCell.linesUsed,
                    linesUsed: headCell.linesUsed,
                    referenceNsPerLine: null,
                    headNsPerLine: null,
                    ratio: null,
                    ratioSource: null,
                    verdict: unavailable ? PerformanceVerdict.Unavailable : PerformanceVerdict.NotComparable,
                    valid: false,
                    reported: false,
                    flagged: false,
                    note: unavailable
                        ? unavailable.note
                        : 'allocation-only measurements have no timing ratio; byte values are not compared',
                });
                continue;
            }
            let evidenceCell = earlyEvidenceCell;
            const { processes } = reference.meta.method;
            if ([evidenceCell, headCell].some((cell) => !PerformanceReport.hasProcessSamples(cell, processes))) {
                throw new Error(`Performance comparison refused: invalid process samples for ${key}`);
            }
            const status = PerformanceReport.comparisonStatus([
                headCell,
                referenceCell,
                referenceBase,
            ]);
            let ratio: RatioSummary | null = null;
            let ratioSource: RatioSource | null = null;
            let verdict = PerformanceVerdict.Inconclusive;
            let valid = false;
            let reported = false;
            let flagged = false;
            if (status === PerformanceCellStatus.Unavailable) {
                verdict = PerformanceVerdict.NotComparable;
            } else if (status === PerformanceCellStatus.Invalid) {
                verdict = PerformanceVerdict.Invalid;
            } else if (status === PerformanceCellStatus.Ok) {
                const pairedRatios = PerformanceReport.getVerifiedPairedRatios(
                    reference,
                    head,
                    headCell,
                    recordedBase,
                    referenceBase,
                );
                ratioSource = RatioSource.AbsoluteUnpaired;
                if (pairedRatios && referenceBase) {
                    evidenceCell = referenceBase;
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
                    if (evidenceCell.linesTotal !== headCell.linesTotal
                        || evidenceCell.linesUsed !== headCell.linesUsed) {
                        throw new Error(`Performance comparison refused: line counts differ for ${key}`);
                    }
                    const absoluteRatio = PerformanceReport.calculateRatio(
                        headCell.nsPerLine.median,
                        evidenceCell.nsPerLine.median,
                    );
                    ratio = { median: absoluteRatio, min: absoluteRatio, max: absoluteRatio };
                }
            }
            rows.push({
                family: headCell.family,
                list: headCell.list,
                workload: headCell.workload,
                impl: headCell.impl,
                linesTotal: headCell.linesTotal,
                linesRejected: headCell.linesTotal - headCell.linesUsed,
                linesUsed: headCell.linesUsed,
                referenceNsPerLine: evidenceCell.nsPerLine.median,
                headNsPerLine: headCell.nsPerLine.median,
                ratio,
                ratioSource,
                verdict,
                valid,
                reported,
                flagged,
                note: headCell.note,
            });
        }
        const meta = ReportMetadata.redact({
            reference: reference.meta,
            head: head.meta,
            commandLine: options.commandLine ?? [],
            recordedAt: (options.now?.() ?? new Date()).toISOString(),
        });
        return { schema: PERFORMANCE_COMPARISON_SCHEMA, meta, rows };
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
            'Note',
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
            const missingEvidence = row.ratio === null;
            const ratio = row.ratio ? PerformanceReport.formatRatio(row.ratio) : row.verdict;
            const referenceCost = missingEvidence || row.referenceNsPerLine === null
                ? row.verdict
                : PerformanceReport.formatNumber(row.referenceNsPerLine);
            const headCost = missingEvidence || row.headNsPerLine === null
                ? row.verdict
                : PerformanceReport.formatNumber(row.headNsPerLine);
            const columns = [
                PerformanceReport.escape(row.family),
                PerformanceReport.escape(row.list),
                PerformanceReport.escape(row.workload),
                PerformanceReport.escape(row.impl),
                String(row.linesTotal),
                String(row.linesRejected),
                String(row.linesUsed),
                referenceCost,
                headCost,
                ratio,
                row.ratioSource ?? 'none',
                row.verdict,
                String(row.valid),
                String(row.reported),
                String(row.flagged),
                PerformanceReport.escape(row.note),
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
            'ns/line max',
            'Allocated B/line',
            'Retained B/line',
            'GC/pass median',
            'Tokenized chars/line',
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
            const missingEvidence = cell.status !== PerformanceCellStatus.Ok;
            let ratio = cell.impl === ImplementationRole.Base ? 'reference' : 'unpaired';
            if (cell.status === PerformanceCellStatus.Unavailable) {
                ratio = 'not-comparable';
            } else if (cell.status === PerformanceCellStatus.Invalid) {
                ratio = 'invalid';
            } else if (cell.status === PerformanceCellStatus.Partial) {
                ratio = 'inconclusive';
            } else if (cell.ratioTo) {
                ratio = PerformanceReport.formatRatio(cell.ratioTo);
            }
            const allocated = cell.allocation
                ? PerformanceReport.formatNumber(cell.allocation.bytesPerLine.median)
                : 'unavailable';
            const retained = cell.allocation?.retainedBytesPerLine
                ? PerformanceReport.formatNumber(cell.allocation.retainedBytesPerLine.median)
                : 'unavailable';
            const gcCounts = cell.gcCounts
                ? Object.entries(cell.gcCounts)
                    .map(([kind, summary]) => `${kind}: ${PerformanceReport.formatNumber(summary.median)}`)
                    .join('; ')
                : 'unavailable';
            const tokenized = cell.charactersTokenizedPerLine === undefined
                ? 'unavailable'
                : PerformanceReport.formatNumber(cell.charactersTokenizedPerLine);
            const columns = [
                PerformanceReport.escape(cell.family),
                PerformanceReport.escape(cell.list),
                PerformanceReport.escape(cell.workload),
                PerformanceReport.escape(cell.impl),
                String(cell.linesTotal),
                String(cell.linesTotal - cell.linesUsed),
                String(cell.linesUsed),
                missingEvidence ? cell.status : PerformanceReport.formatNumber(cell.nsPerLine.min),
                missingEvidence ? cell.status : PerformanceReport.formatNumber(cell.nsPerLine.median),
                missingEvidence
                    ? cell.status
                    : PerformanceReport.formatOptionalNumber(cell.nsPerLine.max, 'unavailable'),
                missingEvidence ? cell.status : allocated,
                missingEvidence ? cell.status : retained,
                missingEvidence ? cell.status : (gcCounts || 'none'),
                missingEvidence ? cell.status : tokenized,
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
     * Tests whether a cell has the timing samples its status requires.
     *
     * An OK cell needs one sample per process. A partial or invalid cell can
     * have fewer, because invalid processes supply no timing sample. Such a
     * cell never gets a ratio.
     *
     * @param cell Cell to check.
     * @param processes Number of processes in the report.
     *
     * @returns Whether the sample count is valid.
     */
    private static hasProcessSamples(cell: PerformanceCell, processes: number): boolean {
        const samples = cell.nsPerLine.procMin.length;
        return cell.status === PerformanceCellStatus.Ok ? samples === processes : samples <= processes;
    }

    /**
     * Returns the strongest non-OK status before any ratio is calculated.
     *
     * @param cells Cells involved in one comparison row.
     *
     * @returns Unavailable, invalid, partial, or OK status.
     */
    private static comparisonStatus(cells: Array<PerformanceCell | undefined>): PerformanceCellStatus {
        if (cells.some((cell) => cell?.status === PerformanceCellStatus.Unavailable)) {
            return PerformanceCellStatus.Unavailable;
        }
        if (cells.some((cell) => cell?.status === PerformanceCellStatus.Invalid)) {
            return PerformanceCellStatus.Invalid;
        }
        if (cells.some((cell) => cell?.status === PerformanceCellStatus.Partial)) {
            return PerformanceCellStatus.Partial;
        }
        return PerformanceCellStatus.Ok;
    }

    /**
     * Finds a cell with the same workload and a requested implementation.
     *
     * @param cells Cells to search.
     * @param target Target workload.
     * @param impl Required implementation label.
     *
     * @returns Matching cell, if present.
     */
    private static findImplementationCell(
        cells: PerformanceCell[],
        target: PerformanceCell,
        impl: string,
    ): PerformanceCell | undefined {
        return cells.find((cell) => cell.family === target.family
            && cell.list === target.list
            && cell.workload === target.workload
            && cell.impl === impl);
    }

    /**
     * Verifies paired ratios against the exact recorded evidence.
     *
     * @param reference Reference report.
     * @param head Head report.
     * @param headCell Compared head cell.
     * @param recordedBase Base cell recorded with the head cell.
     * @param referenceBase Base evidence from the reference report.
     *
     * @returns Verified ratios, or undefined for absolute-only comparison.
     */
    private static getVerifiedPairedRatios(
        reference: PerformanceResult,
        head: PerformanceResult,
        headCell: PerformanceCell,
        recordedBase: PerformanceCell | undefined,
        referenceBase: PerformanceCell | undefined,
    ): number[] | undefined {
        if (!recordedBase || !referenceBase || !headCell.ratioTo?.procRatios) {
            return undefined;
        }
        if (headCell.impl === recordedBase.impl || referenceBase.impl !== recordedBase.impl) {
            return undefined;
        }
        if (recordedBase.status !== referenceBase.status) {
            return undefined;
        }
        if (reference.meta.measurementId === undefined
            || reference.meta.measurementId !== head.meta.measurementId
            || reference.meta.distSha256 !== head.meta.distSha256
            || reference.meta.referenceDistSha256 === undefined
            || reference.meta.referenceDistSha256 !== head.meta.referenceDistSha256
            || !isDeepStrictEqual(reference.meta.refs, head.meta.refs)) {
            return undefined;
        }
        if (!isDeepStrictEqual(referenceBase.nsPerLine, recordedBase.nsPerLine)
            || referenceBase.linesTotal !== recordedBase.linesTotal
            || referenceBase.linesUsed !== recordedBase.linesUsed
            || headCell.linesTotal !== recordedBase.linesTotal
            || headCell.linesUsed !== recordedBase.linesUsed) {
            return undefined;
        }
        const ratios = headCell.ratioTo.procRatios;
        const baseCosts = recordedBase.nsPerLine.procMin;
        const headCosts = headCell.nsPerLine.procMin;
        if (ratios.length !== reference.meta.method.processes
            || baseCosts.length !== ratios.length
            || headCosts.length !== ratios.length) {
            return undefined;
        }
        for (let index = 0; index < ratios.length; index += 1) {
            const calculated = PerformanceReport.calculateRatio(headCosts[index], baseCosts[index]);
            if (calculated !== ratios[index]) {
                return undefined;
            }
        }
        return ratios;
    }

    /**
     * Calculates a finite ratio with a positive reference cost.
     *
     * @param headCost Head absolute cost.
     * @param referenceCost Reference absolute cost.
     *
     * @returns Finite head-to-reference ratio.
     */
    private static calculateRatio(headCost: number, referenceCost: number): number {
        if (!Number.isFinite(referenceCost) || referenceCost <= 0) {
            throw new Error('Performance comparison requires a positive reference cost');
        }
        const ratio = headCost / referenceCost;
        if (!Number.isFinite(ratio)) {
            throw new Error('Performance comparison requires finite calculated ratios');
        }
        return ratio;
    }

    /**
     * Formats a finite Markdown number.
     *
     * @param value Numeric value.
     *
     * @returns Number with three decimal places.
     */
    private static formatNumber(value: number): string {
        if (!Number.isFinite(value)) {
            throw new Error('Markdown numeric values must be finite');
        }
        return value.toFixed(3);
    }

    /**
     * Formats an optional finite Markdown number.
     *
     * @param value Optional numeric value.
     * @param fallback Text used when the value is absent.
     *
     * @returns Formatted number or the fallback text.
     */
    private static formatOptionalNumber(value: number | undefined, fallback: string): string {
        return value === undefined ? fallback : PerformanceReport.formatNumber(value);
    }

    /**
     * Formats a ratio summary with finite values.
     *
     * @param ratio Ratio summary.
     *
     * @returns Formatted median and range.
     */
    private static formatRatio(ratio: RatioSummary): string {
        const median = PerformanceReport.formatNumber(ratio.median);
        const min = PerformanceReport.formatNumber(ratio.min);
        const max = PerformanceReport.formatNumber(ratio.max);
        return `${median} [${min}, ${max}]`;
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
     * Parses a report and refuses another report format before its cells are checked.
     *
     * @param input Unknown report value.
     *
     * @returns Validated report.
     */
    private static parseComparable(input: unknown): PerformanceResult {
        const { schema } = z.object({ schema: z.string() }).passthrough().parse(input);
        if (schema !== PERFORMANCE_RESULT_SCHEMA) {
            throw new Error(`Performance comparison refused: schema must be ${PERFORMANCE_RESULT_SCHEMA}`);
        }
        return performanceResultSchema.parse(input);
    }

    /**
     * Refuses incomparable reports.
     *
     * @param reference Reference report.
     * @param head Head report.
     */
    private static assertCompatible(reference: PerformanceResult, head: PerformanceResult): void {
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
