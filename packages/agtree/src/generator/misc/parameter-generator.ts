/**
 * @file Parameter generator.
 *
 * Serializes a {@link Parameter} AST node into its string representation,
 * respecting the quote type stored in the node.
 */

import type { Parameter } from '../../nodes';
import { QuoteUtils } from '../../shared/quotes';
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
        // `Parameter.value` is already unquoted and unescaped, so escape the
        // selected delimiter and wrap unconditionally instead of letting
        // `setStringQuoteType` guess whether the content is already quoted —
        // that would strip legitimate outer quote characters from the value.
        return QuoteUtils.quoteAndEscape(node.value, node.quoteType);
    }
}
