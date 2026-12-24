/**
 * @file Parameter generator.
 *
 * Serializes a {@link Parameter} AST node into its string representation,
 * respecting the quote type stored in the node.
 */

import type { Parameter } from '../../nodes';
import { QuoteUtils } from '../../utils';
import { QuoteType } from '../../utils/quotes';
import { BaseGenerator } from '../base-generator';

/**
 * Parameter generator.
 */
export class ParameterGenerator extends BaseGenerator {
    /**
     * Generates a string representation of the parameter, wrapping the
     * unquoted value with the appropriate quote characters as specified
     * by the node's {@link Parameter.quoteType}.
     *
     * @param node Parameter node.
     *
     * @returns String representation of the parameter.
     */
    public static generate(node: Parameter): string {
        // No bounding quote: emit the clean value verbatim.
        if (node.quoteType === QuoteType.None) {
            return node.value;
        }

        // `Parameter.value` is already unquoted and unescaped, so escape the
        // selected delimiter and wrap unconditionally instead of letting
        // `setStringQuoteType` guess whether the content is already quoted —
        // that would strip legitimate outer quote characters from the value.
        return QuoteUtils.quoteAndEscape(node.value, node.quoteType);
    }

    /**
     * Serializes a raw (source-slice) scriptlet parameter into its canonical
     * rendered form, matching {@link generate} for the equivalent AST
     * {@link Parameter} node. Unlike `generate`, this works directly from raw
     * source text (quotes intact), so callers can render scriptlet bodies
     * without allocating AST nodes.
     *
     * @param raw Raw parameter source slice (quotes intact).
     *
     * @returns Canonical string representation of the parameter.
     */
    public static generateFromRaw(raw: string): string {
        const quoteType = QuoteUtils.getStringQuoteType(raw);
        if (quoteType === QuoteType.None) {
            return raw;
        }

        return QuoteUtils.quoteAndEscape(QuoteUtils.removeQuotesAndUnescape(raw), quoteType);
    }
}
