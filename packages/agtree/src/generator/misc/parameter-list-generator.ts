import type { ParameterList } from '../../nodes';
import { COMMA, EMPTY, SPACE } from '../../utils/constants';
import { QuoteType, QuoteUtils } from '../../utils/quotes';
import { BaseGenerator } from '../base-generator';

import { ParameterGenerator } from './parameter-generator';

/**
 * Matches an odd number of backslashes at the end of a text.
 */
const TRAILING_BACKSLASH_REGEX = /(?<!\\)\\(?:\\\\)*$/;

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
        const last = params.children.length - 1;
        const collection = params.children.map((param, i) => {
            if (param === null) {
                return EMPTY;
            }

            const text = ParameterGenerator.generate(param);
            if (escapeSeparator && param.quoteType === QuoteType.None) {
                return QuoteUtils.escapeUnescapedOccurrences(text, separator);
            }

            // A backslash at the end would escape the comma, e.g. in `a\, b`. White
            // space between them does not belong to the parameter
            return separator === COMMA && i < last && TRAILING_BACKSLASH_REGEX.test(text)
                ? `${text}${SPACE}`
                : text;
        });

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
