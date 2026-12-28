import type { ParameterList } from '../../nodes';
import { COMMA, EMPTY, SPACE } from '../../shared/constants';
import { countBackslashesBefore, QuoteType, QuoteUtils } from '../../shared/quotes';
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
        const { children } = params;
        const last = children.length - 1;
        const delimiter = allowSpace && separator !== SPACE ? `${separator}${SPACE}` : separator;
        let result = EMPTY;

        // Appending to one string is faster than `map()` and `join()`
        for (let i = 0; i <= last; i += 1) {
            const param = children[i];
            if (i > 0) {
                result += delimiter;
            }
            if (param === null) {
                continue;
            }

            let text = ParameterGenerator.generate(param);
            if (escapeSeparator && param.quoteType === QuoteType.None) {
                text = QuoteUtils.escapeUnescapedOccurrences(text, separator);
            } else if (separator === COMMA && i < last && countBackslashesBefore(text, text.length, 0) % 2 === 1) {
                // A backslash at the end would escape the comma, e.g. in `a\, b`. White
                // space between them does not belong to the parameter
                text += SPACE;
            }
            result += text;
        }

        return result;
    }
}
