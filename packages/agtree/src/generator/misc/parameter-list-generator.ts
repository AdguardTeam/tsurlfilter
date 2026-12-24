import type { ParameterList } from '../../nodes';
import { COMMA, EMPTY, SPACE } from '../../utils/constants';
import { QuoteType, QuoteUtils } from '../../utils/quotes';
import { BaseGenerator } from '../base-generator';

import { ParameterGenerator } from './parameter-generator';

/**
 * Generator for parameter list nodes.
 */
export class ParameterListGenerator extends BaseGenerator {
    /**
     * Converts a parameter list AST to a string.
     *
     * @param params Parameter list AST.
     * @param separator Separator character (default: comma).
     * @param allowSpace Allow space between parameters (default: true).
     * @param escapeSeparator Escape the separators inside unquoted parameters
     * (default: false). Needed where the parser removes these escapes.
     *
     * @returns String representation of the parameter list.
     */
    public static generate(
        params: ParameterList,
        separator = COMMA,
        allowSpace = true,
        escapeSeparator = false,
    ): string {
        const collection: string[] = [];

        let i = 0;
        for (; i < params.children.length; i += 1) {
            const param = params.children[i];
            if (param === null) {
                collection.push(EMPTY);
            } else {
                const text = ParameterGenerator.generate(param);

                collection.push(
                    escapeSeparator && param.quoteType === QuoteType.None
                        ? QuoteUtils.escapeUnescapedOccurrences(text, separator)
                        : text,
                );
            }
        }

        let result = EMPTY;

        // if allowSpace is true, join with a single separator
        // without space
        if (!allowSpace && separator !== SPACE) {
            result = collection.join(separator);
        } else {
            // join parameters with separator
            // if the separator is a space, join with a single space
            result = collection.join(separator === SPACE ? separator : `${separator}${SPACE}`);
        }

        return result;
    }
}
