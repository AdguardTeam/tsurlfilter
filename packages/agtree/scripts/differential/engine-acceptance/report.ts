import { OperationStatus } from '../../shared/status';

import { EngineAcceptanceComparison } from './compare';
import { ENGINE_ACCEPTANCE_CASE_COUNT, ENGINE_ACCEPTANCE_COUNT_FORMULA } from './generator';
import {
    AgTreeValidatorKind,
    type EngineAcceptanceCase,
    EngineAcceptanceCaseKind,
    EngineAcceptanceDriftDirection,
    type EngineAcceptanceDriftRow,
    type EngineAcceptanceMetadata,
    EngineAcceptanceProduct,
    type EngineAcceptanceReport,
    EngineAcceptanceReportSchema,
    type EngineAcceptanceSummaryGroup as ReadonlySummaryGroup,
} from './types';

/**
 * Mutable summary group used only while a report is built.
 */
type SummaryGroupDraft = {
    -readonly [Key in keyof ReadonlySummaryGroup]: ReadonlySummaryGroup[Key]
};

/**
 * Deterministic JSON and Markdown reports for engine-acceptance drift.
 */
export class EngineAcceptanceReportFactory {
    /**
     * Builds a report without treating drift rows as failures.
     *
     * @param options Cases, rows, and reproduction metadata.
     * @param options.cases Generated inputs.
     * @param options.rows Differing verdict rows.
     * @param options.metadata Reproduction metadata.
     *
     * @returns Complete deterministic report.
     *
     * @throws Error if case or row identities are duplicated.
     */
    public static create(options: {
        cases: readonly EngineAcceptanceCase[];
        rows: readonly EngineAcceptanceDriftRow[];
        metadata: EngineAcceptanceMetadata;
    }): EngineAcceptanceReport {
        const { cases, metadata } = options;
        const rows = EngineAcceptanceComparison.sortRows(options.rows);
        const uniqueInputs = new Set(cases.map(({ input }) => input));
        const caseIdentities = cases.map(
            ({ kind, modifier, pairedWith }) => [kind, modifier, pairedWith].join('\u0000'),
        );
        if (new Set(caseIdentities).size !== cases.length) {
            throw new Error('Engine-acceptance report case identities must be unique');
        }
        const rowKeys = rows.map((row) => [
            row.modifier,
            row.pairedWith,
            row.input,
            row.product,
            row.validator,
        ].join('\u0000'));
        if (new Set(rowKeys).size !== rows.length) {
            throw new Error('Engine-acceptance report row identities must be unique');
        }

        const byProduct = EngineAcceptanceReportFactory.emptyGroups(EngineAcceptanceProduct);
        const byValidator = EngineAcceptanceReportFactory.emptyGroups(AgTreeValidatorKind);
        const byKind = EngineAcceptanceReportFactory.emptyGroups(EngineAcceptanceCaseKind);
        const caseCounts = new Map<EngineAcceptanceCaseKind, number>();
        for (const testCase of cases) {
            caseCounts.set(testCase.kind, (caseCounts.get(testCase.kind) ?? 0) + 1);
        }
        for (const kind of Object.values(EngineAcceptanceCaseKind)) {
            byKind[kind].comparisons = (caseCounts.get(kind) ?? 0)
                * Object.values(EngineAcceptanceProduct).length
                * Object.values(AgTreeValidatorKind).length;
        }
        for (const product of Object.values(EngineAcceptanceProduct)) {
            byProduct[product].comparisons = cases.length * Object.values(AgTreeValidatorKind).length;
        }
        for (const validator of Object.values(AgTreeValidatorKind)) {
            byValidator[validator].comparisons = cases.length * Object.values(EngineAcceptanceProduct).length;
        }
        for (const row of rows) {
            byProduct[row.product].differences += 1;
            byValidator[row.validator].differences += 1;
            byKind[row.kind].differences += 1;
        }

        const composition = Object.fromEntries(
            Object.values(EngineAcceptanceCaseKind).map((kind) => [kind, caseCounts.get(kind) ?? 0]),
        ) as Record<EngineAcceptanceCaseKind, number>;
        const comparisons = cases.length
            * Object.values(EngineAcceptanceProduct).length
            * Object.values(AgTreeValidatorKind).length;
        const modifierCount = composition[EngineAcceptanceCaseKind.SingleBlock];
        const valuedModifierCount = composition[EngineAcceptanceCaseKind.SingleBlockValue];
        const restrictedModifierCount = new Set(
            cases.filter(({ kind }) => kind === EngineAcceptanceCaseKind.PairBlock)
                .map(({ modifier }) => modifier),
        ).size;
        return {
            schema: EngineAcceptanceReportSchema.V1,
            status: OperationStatus.Passed,
            metadata,
            generation: {
                inputCount: cases.length,
                uniqueInputCount: uniqueInputs.size,
                modifierCount,
                valuedModifierCount,
                restrictedModifierCount,
                composition,
                formula: cases.length === ENGINE_ACCEPTANCE_CASE_COUNT
                    ? ENGINE_ACCEPTANCE_COUNT_FORMULA
                    : Object.values(composition).join(' + '),
            },
            summary: {
                comparisons,
                agreements: comparisons - rows.length,
                differences: rows.length,
                engineOnly: rows.filter(
                    ({ direction }) => direction === EngineAcceptanceDriftDirection.EngineOnly,
                ).length,
                agTreeOnly: rows.filter(
                    ({ direction }) => direction === EngineAcceptanceDriftDirection.AgTreeOnly,
                ).length,
                byProduct,
                byValidator,
                byKind,
            },
            rows,
        };
    }

    /**
     * Serializes a report as stable pretty JSON.
     *
     * @param report Report to serialize.
     *
     * @returns UTF-8 JSON text with a final newline.
     */
    public static serialize(report: EngineAcceptanceReport): string {
        return `${JSON.stringify(report, null, 2)}\n`;
    }

    /**
     * Renders a concise human-readable summary without omitting JSON rows.
     *
     * @param report Report to summarize.
     *
     * @returns Markdown summary with a final newline.
     */
    public static renderMarkdown(report: EngineAcceptanceReport): string {
        const lines = [
            '# Engine-acceptance drift register',
            '',
            `Status: ${report.status} (report only).`,
            '',
            'This report compares constructor and validator acceptance only. It does not compare runtime behavior.',
            '',
            `- Inputs: ${report.generation.inputCount} total, ${report.generation.uniqueInputCount} unique.`,
            `- Composition: ${report.generation.formula}.`,
            `- Comparisons: ${report.summary.comparisons}.`,
            `- Differences: ${report.summary.differences}.`,
            `- Engine-only acceptance: ${report.summary.engineOnly}.`,
            `- AGTree-only acceptance: ${report.summary.agTreeOnly}.`,
            `- Released engine: ${report.metadata.engineAlias} ${report.metadata.engineVersion}.`,
            `- Engine AGTree: ${report.metadata.engineAgTreeVersion}.`,
            `- AGTree revision: ${report.metadata.agTreeRevision} (dirty: ${report.metadata.agTreeDirty}).`,
            `- Input SHA-256: ${report.metadata.inputSha256}.`,
        ];
        if (report.metadata.agTreeDistStale) {
            lines.push('Warning: newest src/** mtime exceeds dist/index.js.');
        }
        lines.push('', '| Product | Validator | Comparisons | Differences |', '|---|---|---:|---:|');
        for (const product of Object.values(EngineAcceptanceProduct)) {
            for (const validator of Object.values(AgTreeValidatorKind)) {
                const comparisons = report.summary.byProduct[product].comparisons
                    / Object.values(AgTreeValidatorKind).length;
                const differences = EngineAcceptanceReportFactory.cellDifferences(report, product, validator);
                lines.push(`| ${product} | ${validator} | ${comparisons} | ${differences} |`);
            }
        }
        lines.push('', 'The complete stable-sorted register is in `report.json`.', '');
        return lines.join('\n');
    }

    /**
     * Creates mutable zero groups for enum-based summaries.
     *
     * @param values Enum-like string values.
     *
     * @returns Zero groups keyed by enum value.
     */
    private static emptyGroups<T extends string>(values: Record<string, T>): Record<T, SummaryGroupDraft> {
        return Object.fromEntries(
            Object.values(values).map((value) => [value, { comparisons: 0, differences: 0 }]),
        ) as Record<T, SummaryGroupDraft>;
    }

    /**
     * Counts differences for one Markdown product-validator cell.
     *
     * @param report Complete report.
     * @param product Target product.
     * @param validator Validator path.
     *
     * @returns Number of differences in the selected cell.
     */
    private static cellDifferences(
        report: EngineAcceptanceReport,
        product: EngineAcceptanceProduct,
        validator: AgTreeValidatorKind,
    ): number {
        return report.rows.filter((row) => row.product === product && row.validator === validator).length;
    }
}
