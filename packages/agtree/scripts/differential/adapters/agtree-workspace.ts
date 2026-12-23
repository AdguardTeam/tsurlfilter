import {
    type AnyRule,
    RuleConverter,
    RuleGenerator,
    RuleParserPipeline,
} from '../../../src';

import {
    AgTreeReleasedAdapter,
    type ReleasedConversion,
    ReleasedConversionStatus,
    ReleasedConversionTarget,
    type ReleasedDetails,
    ReleasedVerdict,
} from './agtree-released';

/**
 * Version label used for workspace AGTree details in offline comparisons.
 */
export const WORKSPACE_DETAILS_VERSION = 'workspace';

/**
 * Captures the same released-style aspects from the current workspace parser.
 */
export class AgTreeWorkspaceDetails {
    /**
     * Reused current parser pipeline.
     */
    private readonly parser = new RuleParserPipeline();

    /**
     * Captures verdict, type, syntax, normalized facts, text, and conversions.
     *
     * @param lines Input lines.
     *
     * @returns One released-style detail record per input line.
     */
    public toDetails(lines: readonly string[]): ReleasedDetails[] {
        return lines.map((line) => this.convertLine(line));
    }

    /**
     * Captures every workspace aspect for one line.
     *
     * @param line Input line.
     *
     * @returns Released-style detail record.
     */
    private convertLine(line: string): ReleasedDetails {
        let node: AnyRule;
        try {
            node = this.parser.parse(line, { isLocIncluded: true });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return {
                version: WORKSPACE_DETAILS_VERSION,
                verdict: ReleasedVerdict.Rejected,
                type: null,
                syntax: null,
                facts: null,
                generated: null,
                conversions: {
                    adg: AgTreeWorkspaceDetails.invalidConversion(),
                    ubo: AgTreeWorkspaceDetails.invalidConversion(),
                },
                error: message,
            };
        }

        let generated: string | null = null;
        let generationError: string | undefined;
        try {
            generated = RuleGenerator.generate(node);
        } catch (error) {
            generationError = error instanceof Error ? error.message : String(error);
        }
        return {
            version: WORKSPACE_DETAILS_VERSION,
            verdict: ReleasedVerdict.Accepted,
            type: node.type,
            syntax: AgTreeReleasedAdapter.syntaxName((node as { syntax?: unknown }).syntax),
            facts: AgTreeReleasedAdapter.normalizeFacts(node),
            generated,
            conversions: {
                adg: AgTreeWorkspaceDetails.convert(node, ReleasedConversionTarget.Adg),
                ubo: AgTreeWorkspaceDetails.convert(node, ReleasedConversionTarget.Ubo),
            },
            generationError,
        };
    }

    /**
     * Converts one AST and generates every result form.
     *
     * @param node Parsed AST.
     * @param target Target dialect.
     *
     * @returns Byte-exact conversion output.
     */
    private static convert(node: AnyRule, target: ReleasedConversionTarget): ReleasedConversion {
        try {
            const result = target === ReleasedConversionTarget.Adg
                ? RuleConverter.convertToAdg(node)
                : RuleConverter.convertToUbo(node);
            const forms = result.result.map((form) => RuleGenerator.generate(form));
            return {
                status: result.isConverted
                    ? ReleasedConversionStatus.Converted
                    : ReleasedConversionStatus.Unchanged,
                forms,
                formCount: forms.length,
            };
        } catch (error) {
            return {
                status: ReleasedConversionStatus.Error,
                forms: [],
                formCount: 0,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    /**
     * Creates conversion output for a rejected input.
     *
     * @returns Invalid conversion output.
     */
    private static invalidConversion(): ReleasedConversion {
        return {
            status: ReleasedConversionStatus.Invalid,
            forms: [],
            formCount: 0,
        };
    }
}
