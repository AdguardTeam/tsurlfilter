import type { Case, ComplianceLayer, DialectConfiguration } from '../cases/_schema';

import type { SourceRange } from './ranges';

/**
 * Context included in every compliance failure.
 */
export interface CaseDiagnostic {
    /**
     * Case identity, input, and specification references.
     */
    testCase: Pick<Case, 'id' | 'input' | 'spec'>;

    /**
     * Compliance layer that produced the failure.
     */
    layer: ComplianceLayer;

    /**
     * Dialect configuration used for the case.
     */
    configuration: DialectConfiguration;

    /**
     * Resolved expected result.
     */
    expected: unknown;

    /**
     * Observed result or failure placeholder.
     */
    actual: unknown;

    /**
     * Expected source range, when applicable.
     */
    expectedRange?: SourceRange;

    /**
     * Observed source range, when available.
     */
    actualRange?: SourceRange;
}

/**
 * Formats one source range.
 *
 * @param range Range to format.
 *
 * @returns Printable range.
 */
function formatRange(range: SourceRange): string {
    return `${range.start}..${range.end} ${JSON.stringify(range.text)}`;
}

/**
 * Formats a compliance failure with a direct reproduction command.
 *
 * @param context Case and result context.
 * @param detail Matcher or runtime failure detail.
 *
 * @returns Complete diagnostic message.
 */
export function formatCaseDiagnostic(context: CaseDiagnostic, detail: string): string {
    const lines = [
        `case: ${context.testCase.id}`,
        `layer: ${context.layer}`,
        `configuration: ${context.configuration}`,
        `input: ${JSON.stringify(context.testCase.input)}`,
        `spec: ${context.testCase.spec.join(', ') || '(regression)'}`,
        `expected: ${JSON.stringify(context.expected)}`,
        `actual: ${JSON.stringify(context.actual)}`,
    ];
    if (context.expectedRange) {
        lines.push(`expected range: ${formatRange(context.expectedRange)}`);
    }
    if (context.actualRange) {
        lines.push(`actual range: ${formatRange(context.actualRange)}`);
    }
    lines.push(`reproduce: pnpm vitest run test/compliance -t ${context.testCase.id}`);
    lines.push(detail);
    return lines.join('\n');
}
