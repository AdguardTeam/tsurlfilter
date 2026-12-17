import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import { ReportMetadata, type ReportMetadata as ReportMetadataData } from '../shared/report-metadata';
import { RuntimeKind } from '../shared/runtime-kind';

import { InputPreparation, PerformanceStatistic, ProcessModel } from './method';
import {
    type AbsoluteSummary,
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
 * Supported performance comparison schema.
 */
export const PERFORMANCE_COMPARISON_SCHEMA = 'agtree-performance-comparison/1';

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
    const summary = PerformanceStatistics.absolute(cell.nsPerLine.procMin);
    if (cell.nsPerLine.min !== summary.min || cell.nsPerLine.median !== summary.median) {
        context.addIssue({
            code: 'custom',
            message: 'nsPerLine min and median must match procMin',
        });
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
        const reference = performanceResultSchema.parse(referenceInput);
        const head = performanceResultSchema.parse(headInput);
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
                if (referenceCell.linesTotal !== headCell.linesTotal
                    || referenceCell.linesUsed !== headCell.linesUsed) {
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
            if ([headCell, referenceCell, recordedBase, referenceBase]
                .some((cell) => cell?.status === PerformanceCellStatus.Unavailable)) {
                throw new Error(`Performance comparison refused: unavailable cell ${key}`);
            }
            const pairedRatios = PerformanceReport.getVerifiedPairedRatios(
                reference,
                head,
                headCell,
                recordedBase,
                referenceBase,
            );
            const evidenceCell = pairedRatios ? referenceBase : referenceCell ?? referenceBase;
            if (!evidenceCell) {
                throw new Error(`Performance comparison refused: missing cell ${key}`);
            }
            if (evidenceCell.nsPerLine.procMin.length !== reference.meta.method.processes
                || headCell.nsPerLine.procMin.length !== reference.meta.method.processes) {
                throw new Error(`Performance comparison refused: invalid process samples for ${key}`);
            }
            let ratio: RatioSummary;
            let ratioSource = RatioSource.AbsoluteUnpaired;
            let verdict = PerformanceVerdict.Inconclusive;
            let valid = false;
            let reported = false;
            let flagged = false;
            if (pairedRatios && referenceBase) {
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
            if (evidenceCell.status === PerformanceCellStatus.Invalid
                || headCell.status === PerformanceCellStatus.Invalid) {
                verdict = PerformanceVerdict.Invalid;
                valid = false;
                flagged = false;
            } else if (evidenceCell.status === PerformanceCellStatus.Partial
                || headCell.status === PerformanceCellStatus.Partial) {
                verdict = PerformanceVerdict.Inconclusive;
                flagged = false;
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
            const ratio = PerformanceReport.formatRatio(row.ratio);
            const columns = [
                PerformanceReport.escape(row.family),
                PerformanceReport.escape(row.list),
                PerformanceReport.escape(row.workload),
                PerformanceReport.escape(row.impl),
                String(row.linesTotal),
                String(row.linesRejected),
                String(row.linesUsed),
                PerformanceReport.formatNumber(row.referenceNsPerLine),
                PerformanceReport.formatNumber(row.headNsPerLine),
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
                ? PerformanceReport.formatRatio(cell.ratioTo)
                : 'reference';
            const columns = [
                PerformanceReport.escape(cell.family),
                PerformanceReport.escape(cell.list),
                PerformanceReport.escape(cell.workload),
                PerformanceReport.escape(cell.impl),
                String(cell.linesTotal),
                String(cell.linesTotal - cell.linesUsed),
                String(cell.linesUsed),
                PerformanceReport.formatNumber(cell.nsPerLine.min),
                PerformanceReport.formatNumber(cell.nsPerLine.median),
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
        if (!PerformanceReport.hasConsistentAbsoluteSummary(headCell.nsPerLine)
            || !PerformanceReport.hasConsistentAbsoluteSummary(recordedBase.nsPerLine)
            || !PerformanceReport.hasConsistentAbsoluteSummary(referenceBase.nsPerLine)) {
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
     * Tests whether an absolute summary matches its process samples.
     *
     * @param summary Absolute cost summary.
     *
     * @returns Whether min and median are derived from procMin.
     */
    private static hasConsistentAbsoluteSummary(summary: AbsoluteSummary): boolean {
        const expected = PerformanceStatistics.absolute(summary.procMin);
        return summary.min === expected.min && summary.median === expected.median;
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
