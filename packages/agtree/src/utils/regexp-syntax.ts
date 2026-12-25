/**
 * @file Syntax check of the regular expressions in rules.
 */

import { ESCAPE_CHARACTER } from './constants';

/**
 * Characters that AdGuard apps unescape in the values of all modifiers, except for `$app`.
 */
export const APP_ESCAPED_CHARACTERS = '$,';

/**
 * Matches a character code in braces, e.g. `\x{41}`.
 */
const CODE_IN_BRACES = /\\x\{\w+\}/g;

/**
 * Matches the other syntax that only the regular expressions of the AdGuard apps have: the text in `\Q...\E`, the start
 * of a special group, e.g. `(?i)`, `(?>` or `(*UTF8)`, and the `+` after a quantifier, e.g. `a++`. An escaped character
 * and a character class are matched too, because they can contain the same characters. The groups of this regular
 * expression are the parts that JavaScript can read.
 */
const APP_REGEXP_SYNTAX = /(\\Q).*?(?:\\E|$)|(\\.|\[(?:\\.|[^\]])*)|(\()[?*]|([*+?}])\+/g;

/**
 * Checks the syntax of regular expressions.
 */
export class RegExpSyntax {
    /**
     * Removes the `\` before characters that are escaped only because of the syntax of the rule, e.g. before `|` in a
     * domain list. The products do it before they compile the regular expression.
     *
     * @param pattern Pattern in the rule.
     * @param characters Characters that the product unescapes.
     *
     * @returns Pattern of the regular expression.
     */
    public static unescape(pattern: string, characters: string): string {
        return [...characters].reduce(
            (result, character) => result.replaceAll(`${ESCAPE_CHARACTER}${character}`, character),
            pattern,
        );
    }

    /**
     * Checks whether JavaScript can compile a pattern.
     *
     * @param pattern Pattern without the slashes.
     * @param flags Flags of the regular expression.
     *
     * @returns `true` if the pattern and the flags are valid.
     */
    public static isValid(pattern: string, flags = ''): boolean {
        try {
            new RegExp(pattern, flags);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Checks whether a pattern can be valid for the AdGuard apps. The syntax that only the apps have is removed before
     * the check, e.g. `(?i)a++` is checked as `(i)a+`.
     *
     * @param pattern Pattern without the slashes.
     *
     * @returns `false` if the pattern is not valid.
     */
    public static isValidForApps(pattern: string): boolean {
        // `\d` can be repeated, and it can be the start or the end of a range
        const readable = pattern.replace(CODE_IN_BRACES, String.raw`\d`).replace(APP_REGEXP_SYNTAX, '$1$2$3$4');

        return RegExpSyntax.isValid(readable);
    }
}
