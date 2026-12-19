import { COMMA } from '../common/constants';
import { SimpleRegex } from '../rules/simple-regex';
import { splitByDelimiterWithEscapeCharacter } from '../utils/string-utils';

/**
 * Matches a backslash together with the character that it escapes.
 */
const ESCAPE_PAIR_REGEXP = /\\[\s\S]/g;

/**
 * Escaped comma as it is written in a modifier value.
 */
const ESCAPED_COMMA = `\\${COMMA}`;

/**
 * Replaces every escaped comma `\,` with a comma. A comma separates
 * modifiers, so inside a modifier value it is always written escaped.
 *
 * The string is read as a sequence of escape pairs, and every other pair is
 * kept as written, so an escaped backslash followed by a comma (`\\,`) is
 * left unchanged.
 *
 * This function mirrors `unescapeCommas()` in `@adguard/dnr-converter` and must
 * stay in sync with it, so that Manifest V2 and Manifest V3 treat the same
 * rule the same way.
 *
 * @param str Part of a modifier value.
 *
 * @returns The string with unescaped commas.
 */
function unescapeCommas(str: string): string {
    return str.replace(ESCAPE_PAIR_REGEXP, (pair) => (pair === ESCAPED_COMMA ? COMMA : pair));
}

/**
 * Result of parsing a `/regexp/replacement/flags` option string.
 */
export interface RegexSubstitution {
    /**
     * The compiled replacement function.
     */
    apply: (input: string) => string;

    /**
     * The raw option text.
     */
    optionText: string;
}

/**
 * Parses a `/regexp/replacement/flags` option string into a compiled
 * replacement function.  Shared by `$replace` and `$urltransform`.
 *
 * - The `g` (global) flag is added automatically when not present.
 * - `\,` in the regexp and in the replacement is unescaped to `,`.
 * - `\$` in the replacement is unescaped to `$`.
 * - Special characters are unescaped via {@link SimpleRegex.unescapeSpecials}.
 *
 * @param option Raw option value (e.g. `/regex/replacement/flags`).
 *
 * @returns Parsed substitution with an apply function and the original text.
 */
export function parseRegexSubstitution(option: string): RegexSubstitution {
    if (!option) {
        return {
            apply: (x: string): string => x,
            optionText: '',
        };
    }

    const parts = splitByDelimiterWithEscapeCharacter(option, '/', '\\', true);

    let flagsStr = parts[2] || '';
    if (flagsStr.indexOf('g') < 0) {
        flagsStr += 'g';
    }

    const pattern = new RegExp(unescapeCommas(parts[0]), flagsStr);

    // unescape replacement alias
    let replacement = unescapeCommas(parts[1]).replace(/\\\$/g, '$');
    replacement = SimpleRegex.unescapeSpecials(replacement);

    const apply = (input: string): string => input.replace(pattern, replacement);

    return { apply, optionText: option };
}
