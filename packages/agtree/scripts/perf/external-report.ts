import { z } from 'zod';

import { ReportMetadata, type ReportMetadata as ReportMetadataData } from '../shared/report-metadata';

import { ClaimLimits } from './claim-limits';
import { PerformanceCellStatus, performanceMetadataSchema, performanceMethodSchema } from './report';

/**
 * Result schema of the downstream and comparative reports. Their cells differ from the shared result schema.
 */
export const EXTERNAL_PERFORMANCE_RESULT_SCHEMA = 'agtree-external-performance/1';

/**
 * Comparison levels whose work must never share a ratio.
 */
export enum ComparisonLevel {
    ParserOnly = 'L0',
    Extraction = 'L1',
    Validation = 'L1v',
    EndToEnd = 'L2',
}

/**
 * Non-timing measurements supported by external benchmark commands.
 */
export enum ExternalObservationKind {
    PeakBytes = 'peak-bytes',
    AllocatedBytes = 'allocated-bytes',
    RetainedBytes = 'retained-bytes',
    HeldAfterDropBytes = 'held-after-drop-bytes',
    StructuralParses = 'structural-parses',
    AstBuilds = 'ast-builds',
}

/**
 * Unit attached to an absolute observation.
 */
export enum ExternalUnit {
    Bytes = 'bytes',
    Count = 'count',
}

const summarySchema = z.object({
    min: z.number().positive(),
    median: z.number().positive(),
}).strict();

const absoluteSchema = summarySchema.extend({
    procMin: z.array(z.number().positive()).min(1),
}).strict();

const ratioSchema = summarySchema.extend({
    max: z.number().positive(),
    procRatios: z.array(z.number().positive()).min(1).optional(),
    impl: z.string().min(1),
}).strict();

const observationSchema = z.object({
    kind: z.nativeEnum(ExternalObservationKind),
    unit: z.nativeEnum(ExternalUnit),
    min: z.number().nonnegative(),
    median: z.number().nonnegative(),
    max: z.number().nonnegative(),
    procMin: z.array(z.number().nonnegative()).min(1),
}).strict();

/**
 * One external timing, memory, or counter cell.
 */
export const externalPerformanceCellSchema = z.object({
    family: z.string().min(1),
    list: z.string().min(1),
    workload: z.string().min(1),
    level: z.nativeEnum(ComparisonLevel).optional(),
    impl: z.string().min(1),
    linesTotal: z.number().int().nonnegative(),
    linesUsed: z.number().int().nonnegative(),
    nsPerLine: absoluteSchema.nullable(),
    ratioTo: ratioSchema.optional(),
    observation: observationSchema.optional(),
    status: z.nativeEnum(PerformanceCellStatus),
    note: z.string().min(1),
}).strict().superRefine((cell, context) => {
    if (cell.linesUsed > cell.linesTotal) {
        context.addIssue({ code: 'custom', message: 'linesUsed cannot exceed linesTotal' });
    }
    const unavailable = cell.status === PerformanceCellStatus.Unavailable
        || cell.status === PerformanceCellStatus.Unsupported
        || cell.status === PerformanceCellStatus.NotComparable;
    if (unavailable) {
        if (cell.nsPerLine !== null || cell.observation !== undefined || cell.ratioTo !== undefined) {
            context.addIssue({ code: 'custom', message: 'Unavailable cells require null metrics and no ratio' });
        }
        return;
    }
    if (cell.linesUsed < 1) {
        context.addIssue({ code: 'custom', message: 'Measured cells require at least one used line' });
    }
    if ((cell.nsPerLine === null) === (cell.observation === undefined)) {
        context.addIssue({ code: 'custom', message: 'A measured cell requires exactly one metric kind' });
    }
    if (cell.observation) {
        const {
            min, median, max, procMin,
        } = cell.observation;
        const inconsistentRange = min > median
            || median > max
            || Math.min(...procMin) !== min
            || Math.max(...procMin) !== max;
        if (inconsistentRange) {
            context.addIssue({
                code: 'custom',
                message: 'Observation values must have a consistent min, median, and max range',
            });
        }
    }
});

/**
 * External result with its own schema identity and the shared report metadata.
 */
export const externalPerformanceResultSchema = z.object({
    schema: z.literal(EXTERNAL_PERFORMANCE_RESULT_SCHEMA),
    meta: performanceMetadataSchema,
    cells: z.array(externalPerformanceCellSchema),
}).strict();

/**
 * One validated external result cell.
 */
export type ExternalPerformanceCell = z.infer<typeof externalPerformanceCellSchema>;

/**
 * Complete external performance result.
 */
export type ExternalPerformanceResult = z.infer<typeof externalPerformanceResultSchema>;

/**
 * Creates, validates, and renders downstream and comparative reports.
 */
export class ExternalPerformanceReport {
    /**
     * Creates a report with redacted metadata and validated method data.
     *
     * @param metadata Shared report metadata.
     * @param cells External measurement cells.
     *
     * @returns Validated external report.
     */
    public static create(
        metadata: ReportMetadataData,
        cells: ExternalPerformanceCell[],
    ): ExternalPerformanceResult {
        const redacted = ReportMetadata.redact(metadata);
        return ExternalPerformanceReport.parse({
            schema: EXTERNAL_PERFORMANCE_RESULT_SCHEMA,
            meta: { ...redacted, method: performanceMethodSchema.parse(redacted.method) },
            cells,
        });
    }

    /**
     * Validates an unknown external report value.
     *
     * @param input Candidate report value.
     *
     * @returns Validated external report.
     */
    public static parse(input: unknown): ExternalPerformanceResult {
        return externalPerformanceResultSchema.parse(input);
    }

    /**
     * Builds a cell identity that includes its comparison level.
     *
     * @param cell External result cell.
     *
     * @returns Stable cell identity.
     */
    public static cellKey(
        cell: Pick<ExternalPerformanceCell, 'family' | 'list' | 'workload' | 'impl' | 'level'>,
    ): string {
        return JSON.stringify([
            cell.level ?? 'not-applicable',
            cell.family,
            cell.list,
            cell.workload,
            cell.impl,
        ]);
    }

    /**
     * Renders an external report without blank or substitute-zero cells.
     *
     * @param result Validated external report.
     *
     * @returns Markdown report.
     */
    public static markdown(result: ExternalPerformanceResult): string {
        const header = [
            'Level',
            'Family',
            'List',
            'Workload',
            'Implementation',
            'Lines total',
            'Lines used',
            'ns/line min',
            'ns/line median',
            'Ratio median [min, max]',
            'Observation',
            'Status',
            'Note',
        ];
        const lines = [
            '# External performance report',
            '',
            `- AGTree revision: ${result.meta.agtreeRev}`,
            `- Dirty: ${result.meta.dirty}`,
            `- Dist SHA-256: ${result.meta.distSha256}`,
            `- Reference dist SHA-256: ${result.meta.referenceDistSha256 ?? 'unavailable'}`,
            `- Reference revisions: ${JSON.stringify(result.meta.refs)}`,
            `- Corpus: ${JSON.stringify(result.meta.corpus)}`,
            `- Method: ${JSON.stringify(result.meta.method)}`,
            `- Runtime: ${result.meta.runtime.type} ${result.meta.runtime.version}`,
            `- Machine: ${result.meta.os.platform} ${result.meta.os.release} ${result.meta.os.arch}; `
                + `${result.meta.cpu.model}; ${result.meta.cpu.cores} cores; ${result.meta.memGb} GiB`,
            `- Load before: ${result.meta.load.before.join(', ')}`,
            `- Load after: ${result.meta.load.after.join(', ')}`,
            `- Recorded at: ${result.meta.recordedAt}`,
            `- ${ClaimLimits.summary}`,
            `- Command: ${result.meta.commandLine.join(' ')}`,
            `- Warnings: ${result.meta.warnings.length > 0 ? result.meta.warnings.join('; ') : 'none'}`,
            '',
            `| ${header.join(' | ')} |`,
            `| ${header.map(() => '---').join(' | ')} |`,
        ];
        for (const cell of result.cells) {
            const observation = cell.observation
                ? `${cell.observation.median} ${cell.observation.unit} `
                    + `[${cell.observation.min}, ${cell.observation.max}]`
                : 'not-applicable';
            const ratio = cell.ratioTo
                ? `${cell.ratioTo.median.toFixed(3)} [${cell.ratioTo.min.toFixed(3)}, ${cell.ratioTo.max.toFixed(3)}]`
                : 'not-applicable';
            lines.push(`| ${[
                cell.level ?? 'not-applicable',
                cell.family,
                cell.list,
                cell.workload,
                cell.impl,
                String(cell.linesTotal),
                String(cell.linesUsed),
                cell.nsPerLine?.min.toFixed(3) ?? 'unavailable',
                cell.nsPerLine?.median.toFixed(3) ?? 'unavailable',
                ratio,
                observation,
                cell.status,
                cell.note,
            ].map(ExternalPerformanceReport.escape).join(' | ')} |`);
        }
        lines.push('');
        return lines.join('\n');
    }

    /**
     * Escapes one Markdown table value.
     *
     * @param value Raw table value.
     *
     * @returns Markdown-safe table value.
     */
    private static escape(value: string): string {
        return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
    }
}
