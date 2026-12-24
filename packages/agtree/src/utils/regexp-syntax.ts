/**
 * @file Syntax check of the regular expressions in rules.
 */

/**
 * Matches syntax that the regular expressions of the AdGuard apps have and JavaScript does not, e.g. `(?i)`, `a++` or
 * `\Q...\E`. JavaScript cannot tell if such a pattern is valid.
 */
const APP_REGEXP_SYNTAX = /\(\?(?![:=!])|\(\*|[*+?}]\+|\\[Qx]/;

/**
 * Checks the syntax of regular expressions.
 */
export class RegExpSyntax {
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
     * Checks whether a pattern can be valid for the AdGuard apps. A pattern with syntax that only the apps have is
     * always accepted.
     *
     * @param pattern Pattern without the slashes.
     *
     * @returns `false` if the pattern is not valid.
     */
    public static isValidForApps(pattern: string): boolean {
        return APP_REGEXP_SYNTAX.test(pattern) || RegExpSyntax.isValid(pattern);
    }
}
