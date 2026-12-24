/**
 * @file Regular expression utilities.
 */

import GlobToRegExp from 'glob-to-regexp';

import {
    ASTERISK,
    CARET,
    CLOSE_CURLY_BRACKET,
    CLOSE_PARENTHESIS,
    CLOSE_SQUARE_BRACKET,
    DOLLAR_SIGN,
    DOT,
    DOUBLE_QUOTE,
    EMPTY,
    ESCAPE_CHARACTER,
    OPEN_CURLY_BRACKET,
    OPEN_PARENTHESIS,
    OPEN_SQUARE_BRACKET,
    PIPE,
    PLUS,
    QUESTION_MARK,
    REGEX_MARKER,
    SINGLE_QUOTE,
    SLASH,
} from './constants';
import { isRegexPattern } from './regex-pattern';
import { StringUtils } from './string';

// Special RegExp constants
export const REGEX_START = CARET; // '^'
export const REGEX_END = DOLLAR_SIGN; // '$'
export const REGEX_ANY_CHARACTERS = DOT + ASTERISK; // '.*'

// uBlock parses a `:has-text()` argument with CSS-tree before it reads the
// regexp, so a quote character must not reach CSS-tree: it starts a CSS
// string and the rule is rejected. `\x27` and `\x22` are the same literal
// characters for a JS RegExp, so they preserve the matching semantics.
const UBO_SINGLE_QUOTE_ESCAPE = '\\x27';
const UBO_DOUBLE_QUOTE_ESCAPE = '\\x22';

// Special adblock pattern symbols and their RegExp equivalents
export const ADBLOCK_URL_START = PIPE + PIPE; // '||'
export const ADBLOCK_URL_START_REGEX = '^(http|https|ws|wss)://([a-z0-9-_.]+\\.)?';

export const ADBLOCK_URL_SEPARATOR = CARET; // '^'
export const ADBLOCK_URL_SEPARATOR_REGEX = '([^ a-zA-Z0-9.%_-]|$)';

export const ADBLOCK_WILDCARD = ASTERISK; // '*'
export const ADBLOCK_WILDCARD_REGEX = REGEX_ANY_CHARACTERS;

/**
 * Text before and after a negated RegExp pattern.
 */
type RegexNegation = readonly [prefix: string, suffix: string];

// Common negation wrapper for RegExp patterns. It adds a group, and it does not
// look at the end of the text
const SIMPLE_REGEX_NEGATION: RegexNegation = ['^((?!', ').)*$'];

// Negation wrapper for any RegExp pattern
const FULL_REGEX_NEGATION: RegexNegation = ['^(?!.*(?:', '))'];

// Matches a part of a pattern that needs the full wrapper, i.e. a `$`, a special
// group, a word boundary, or a reference to a group
const NEEDS_FULL_NEGATION_REGEX = /\$|\(\?|\\[bk1-9]/i;

/**
 * Parts of a regular expression literal in the `/pattern/flags` form.
 */
export interface RegexLiteralParts {
    /**
     * Pattern between the delimiters.
     */
    pattern: string;

    /**
     * Flags after the closing delimiter, possibly an empty string.
     *
     * CoreLibs strips every trailing ASCII lowercase letter as a flag, whether
     * or not it is a flag that CoreLibs honors (`i` and `s` only). So this
     * field can hold letters which are not regular expression flags, e.g.
     * `bc` for `/a/bc`. Do not pass this field to a `RegExp` constructor
     * without a check.
     */
    flags: string;
}

/**
 * Maximum quantifier value supported by PCRE2.
 *
 * Converted HTML filtering rules are applied by CoreLibs, which compiles
 * `:contains(/.../)` patterns with PCRE2. PCRE2 rejects a quantifier number
 * greater than 65535 ("quantifier too large" error), while JavaScript
 * regular expressions accept larger values. Length bounds above this limit
 * are split into several fixed-count lookaheads, so the generated pattern
 * stays valid in both engines.
 *
 * @see {@link https://www.pcre.org/current/doc/html/pcre2limits.html}
 */
const PCRE2_MAX_QUANTIFIER = 65535;

/**
 * Special RegExp symbols.
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_Expressions#special-escape
 */
export const SPECIAL_REGEX_SYMBOLS = new Set([
    ASTERISK,
    CARET,
    CLOSE_CURLY_BRACKET,
    CLOSE_PARENTHESIS,
    CLOSE_SQUARE_BRACKET,
    DOLLAR_SIGN,
    DOT,
    ESCAPE_CHARACTER,
    OPEN_CURLY_BRACKET,
    OPEN_PARENTHESIS,
    OPEN_SQUARE_BRACKET,
    PIPE,
    PLUS,
    QUESTION_MARK,
    SLASH,
]);

/**
 * Pattern for an ASCII lowercase letter.
 *
 * CoreLibs strips every trailing lowercase letter of a `:contains()`
 * argument as a regular expression flag, whether or not it is a flag that
 * CoreLibs honors (see {@link RegExpUtils.parseCoreLibsRegexArgument}).
 * `islower()` in the C locale matches the ASCII letters `a`-`z` only.
 */
const LOWERCASE_LETTER_PATTERN = /^[a-z]$/;

/**
 * Utility functions for working with RegExp patterns.
 */
export class RegExpUtils {
    /**
     * Checks whether a string possibly is a RegExp pattern.
     * Flags are not supported.
     *
     * Note: it does not perform a full validation of the pattern: it checks
     * the leading and trailing slash and whether the closing slash is escaped.
     *
     * A pattern whose closing slash is escaped is not a RegExp literal,
     * e.g. `/a\/`: the backslash escapes the slash, so the literal is not
     * terminated. The check counts the consecutive backslashes before the
     * closing slash. An odd count escapes the slash and rejects the pattern.
     * An even count leaves the slash as the delimiter, so a pattern that
     * ends with an escaped backslash, e.g. `/a\\/`, stays a RegExp literal.
     *
     * @param pattern Pattern to check.
     *
     * @returns `true` if the string is a RegExp pattern, `false` otherwise.
     */
    public static isRegexPattern(pattern: string): boolean {
        return isRegexPattern(pattern.trim());
    }

    /**
     * Extracts a regular expression from a `:contains()` argument the same
     * way AdGuard CoreLibs does.
     *
     * CoreLibs does not use a JavaScript regular expression literal scanner
     * for this argument. Its `extract_regex()` function in
     * `filtering/htmlfilter/src/htmlfilter.cpp` (CoreLibs v1.23.2, lines
     * 154-177) works like this:
     *
     * - the argument must be longer than two characters and start with `/`;
     * - every trailing ASCII lowercase letter is removed as a flag, whether
     *   or not it is a flag CoreLibs honors (`i` and `s` only). So in
     *   `/a/bc` the letters `bc` are flags, not part of the pattern;
     * - the last character must be `/`, which is the delimiter. CoreLibs
     *   ignores escapes and character classes, so it takes the last slash,
     *   not the first unescaped slash outside a character class;
     * - the pattern between the leading `/` and the delimiter must not be
     *   empty, otherwise CoreLibs matches the argument as literal text;
     * - CoreLibs strips the trailing lowercase letters without a length
     *   guard. If only lowercase letters follow the leading slash, e.g.
     *   `/ads`, CoreLibs strips every letter, reads the leading slash as the
     *   delimiter, and `--input.len` underflows to `SIZE_MAX`. CoreLibs takes
     *   the PCRE2 branch, but the pattern length is not real. This method
     *   returns `null` for this underflow class because it has no
     *   representable pattern, see
     *   {@link RegExpUtils.isCoreLibsRegexArgument}.
     *
     * Consequences: `///` is the regular expression `/`, while `/a\/` and
     * `/a[b/` are regular expressions with the invalid PCRE2 patterns `a\`
     * and `a[b`, so CoreLibs rejects those rules.
     *
     * This is the `:contains()` argument grammar used by the HTML rule
     * converter, mirroring CoreLibs' `extract_regex()`. The converter is
     * currently the only caller: `HtmlRuleConverter` uses
     * {@link RegExpUtils.isCoreLibsRegexArgument} to detect regexp-like
     * `[tag-content]` values; no HTML filtering engine uses this grammar yet.
     *
     * This method only reports how CoreLibs splits the argument; it does not
     * compile the pattern.
     *
     * @see {@link https://github.com/AdGuardSoftwareLimited/core-libs/blob/v1.23.2/filtering/htmlfilter/src/htmlfilter.cpp#L154-L177}
     *
     * @param argument Argument of the `:contains()` pseudo-class.
     *
     * @returns Pattern and stripped flags, or `null` if the argument is not a
     * normal CoreLibs regular expression. `null` also covers the underflow
     * class. Use {@link RegExpUtils.isCoreLibsRegexArgument} to check whether
     * CoreLibs reads the argument as a regular expression at all.
     *
     * @example
     * // Returns `{ pattern: 'ads', flags: '' }`
     * RegExpUtils.parseCoreLibsRegexArgument('/ads/');
     *
     * // Returns `{ pattern: '/', flags: '' }`
     * RegExpUtils.parseCoreLibsRegexArgument('///');
     */
    public static parseCoreLibsRegexArgument(argument: string): RegexLiteralParts | null {
        // CoreLibs requires a pattern and two delimiters at least, so a
        // two-character argument such as `//` is literal text
        if (argument.length <= 2 || !argument.startsWith(SLASH)) {
            return null;
        }

        return RegExpUtils.parseCoreLibsRegexArgumentWithEnd(
            argument,
            RegExpUtils.getCoreLibsRegexEnd(argument),
        );
    }

    /**
     * Checks whether CoreLibs reads a `:contains()` argument as a regular
     * expression.
     *
     * This predicate covers the normal CoreLibs form parsed by
     * {@link RegExpUtils.parseCoreLibsRegexArgument} and the `end === 1`
     * underflow class. In the underflow class only ASCII lowercase letters
     * follow the leading slash, e.g. `/ads`. CoreLibs strips every letter,
     * reads the leading slash as the delimiter, underflows the pattern length
     * to `SIZE_MAX`, and takes the PCRE2 branch. The argument is a regular
     * expression for CoreLibs, but the pattern is not representable, so
     * {@link RegExpUtils.parseCoreLibsRegexArgument} returns `null` for it.
     *
     * Use this predicate when the caller only needs to know whether CoreLibs
     * matches the argument as literal text. Use
     * {@link RegExpUtils.parseCoreLibsRegexArgument} when the caller needs the
     * split pattern and flags.
     *
     * @param argument Argument of the `:contains()` pseudo-class.
     *
     * @returns `true` if CoreLibs reads the argument as a regular expression,
     * `false` if CoreLibs matches it as literal text.
     *
     * @example
     * // Returns `true`
     * RegExpUtils.isCoreLibsRegexArgument('/ads');
     *
     * // Returns `false`
     * RegExpUtils.isCoreLibsRegexArgument('/ads/I');
     */
    public static isCoreLibsRegexArgument(argument: string): boolean {
        // CoreLibs requires a pattern and two delimiters at least, so a
        // two-character argument such as `//` is literal text
        if (argument.length <= 2 || !argument.startsWith(SLASH)) {
            return false;
        }

        const end = RegExpUtils.getCoreLibsRegexEnd(argument);

        // `/` followed only by lowercase letters: CoreLibs strips every
        // letter and reads the leading slash as the delimiter. See the method
        // docs and `parseCoreLibsRegexArgument()`.
        return end === 1
            || RegExpUtils.parseCoreLibsRegexArgumentWithEnd(argument, end) !== null;
    }

    /**
     * Splits a `:contains()` argument when the end index is already found.
     *
     * Both public methods need the same end index, so they compute it once
     * with {@link RegExpUtils.getCoreLibsRegexEnd} and pass it here.
     *
     * @param argument Argument of the `:contains()` pseudo-class.
     * @param end Index after the last character which is not a stripped flag.
     *
     * @returns Pattern and stripped flags, or `null` if the argument is not a
     * normal CoreLibs regular expression.
     */
    private static parseCoreLibsRegexArgumentWithEnd(argument: string, end: number): RegexLiteralParts | null {
        // CoreLibs can strip all the characters after the leading slash.
        // Then it reads `input.ptr[input.len - 1]` before the argument, which
        // is the leading slash because the argument pointer was advanced by
        // one. The delimiter check passes, `--input.len` underflows to
        // `SIZE_MAX`, and CoreLibs takes the PCRE2 branch with a bogus
        // pattern length. There is no pattern to return, so report `null`
        // and let `isCoreLibsRegexArgument()` detect this case.
        if (end === 1 || argument.charAt(end - 1) !== SLASH) {
            return null;
        }

        const pattern = argument.slice(1, end - 1);

        // An empty pattern is matched as literal text
        if (!pattern) {
            return null;
        }

        return {
            pattern,
            flags: argument.slice(end),
        };
    }

    /**
     * Finds the index after the last character of a `:contains()` argument
     * that CoreLibs keeps before it looks for the closing delimiter.
     *
     * CoreLibs removes every trailing ASCII lowercase letter as a flag. Its
     * loop has no length guard, so the result can be `1`, right after the
     * leading slash. See {@link RegExpUtils.isCoreLibsRegexArgument}.
     *
     * @param argument Argument of the `:contains()` pseudo-class.
     *
     * @returns Index after the last character which is not a stripped flag.
     */
    private static getCoreLibsRegexEnd(argument: string): number {
        let end = argument.length;

        while (end > 1 && LOWERCASE_LETTER_PATTERN.test(argument.charAt(end - 1))) {
            end -= 1;
        }

        return end;
    }

    /**
     * Finds the negation that a RegExp pattern has.
     *
     * @param pattern RegExp pattern without slashes.
     *
     * @returns Text before and after the negated part, or `undefined` if the pattern is not negated.
     */
    private static findNegation(pattern: string): RegexNegation | undefined {
        return [SIMPLE_REGEX_NEGATION, FULL_REGEX_NEGATION].find(([prefix, suffix]) => pattern.startsWith(prefix)
            && pattern.endsWith(suffix)
            && pattern.length >= prefix.length + suffix.length
            && RegExpUtils.hasBalancedGroups(pattern.slice(prefix.length, -suffix.length)));
    }

    /**
     * Checks whether every group of a RegExp pattern is opened and closed in it. If
     * not, the texts around the pattern are not a pair, e.g. for `a|b)(?:c` in
     * `^(?!.*(?:a|b)(?:c))`.
     *
     * @param pattern RegExp pattern without slashes.
     *
     * @returns Whether the groups and the character classes are complete.
     */
    private static hasBalancedGroups(pattern: string): boolean {
        let depth = 0;
        let isInClass = false;

        for (let i = 0; i < pattern.length; i += 1) {
            const char = pattern[i];
            if (char === ESCAPE_CHARACTER) {
                i += 1;
                if (i === pattern.length) {
                    return false;
                }
            } else if (isInClass) {
                isInClass = char !== CLOSE_SQUARE_BRACKET;
            } else if (char === OPEN_SQUARE_BRACKET) {
                isInClass = true;
            } else if (char === OPEN_PARENTHESIS) {
                depth += 1;
            } else if (char === CLOSE_PARENTHESIS) {
                depth -= 1;
                if (depth < 0) {
                    return false;
                }
            }
        }

        return depth === 0 && !isInClass;
    }

    /**
     * Checks whether a string is a negated RegExp pattern.
     *
     * @param pattern Pattern to check.
     *
     * @returns `true` if the string is a negated RegExp pattern, `false` otherwise.
     */
    public static isNegatedRegexPattern(pattern: string): boolean {
        return RegExpUtils.findNegation(
            pattern.length > 1 && pattern.startsWith(REGEX_MARKER) && pattern.endsWith(REGEX_MARKER)
                ? pattern.slice(REGEX_MARKER.length, -REGEX_MARKER.length)
                : pattern,
        ) !== undefined;
    }

    /**
     * Removes negation from a RegExp pattern.
     *
     * @param pattern RegExp pattern to remove negation from.
     *
     * @returns RegExp pattern without negation.
     */
    public static removeNegationFromRegexPattern(pattern: string): string {
        let result = pattern.trim();
        const slashes = RegExpUtils.isRegexPattern(result);

        if (slashes) {
            result = result.substring(REGEX_MARKER.length, result.length - REGEX_MARKER.length);
        }

        const negation = RegExpUtils.findNegation(result);
        if (negation) {
            result = result.substring(negation[0].length, result.length - negation[1].length);
        }

        return slashes ? `${REGEX_MARKER}${result}${REGEX_MARKER}` : result;
    }

    /**
     * Negates a RegExp pattern. Technically, this method wraps the pattern in `^((?!` and `).)*$`, or
     * in `^(?!.*(?:` and `))` if the first form can change the meaning of the pattern. The new
     * pattern matches a text without line breaks if the given pattern matches no part of it.
     *
     * RegExp modifiers are not supported.
     *
     * @param pattern Pattern to negate (can be wrapped in slashes or not).
     *
     * @returns Negated RegExp pattern.
     */
    public static negateRegexPattern(pattern: string): string {
        const trimmed = pattern.trim();
        const slashes = RegExpUtils.isRegexPattern(trimmed);
        const result = slashes ? trimmed.slice(REGEX_MARKER.length, -REGEX_MARKER.length) : trimmed;
        const [prefix, suffix] = NEEDS_FULL_NEGATION_REGEX.test(result)
            ? FULL_REGEX_NEGATION
            : SIMPLE_REGEX_NEGATION;

        return slashes
            ? `${REGEX_MARKER}${prefix}${result}${suffix}${REGEX_MARKER}`
            : `${prefix}${result}${suffix}`;
    }

    /**
     * Ensures that a pattern is wrapped in slashes.
     *
     * @param pattern Pattern to ensure slashes for.
     *
     * @returns Pattern with slashes.
     */
    public static ensureSlashes(pattern: string): string {
        let result = pattern;

        if (!result.startsWith(REGEX_MARKER)) {
            result = `${REGEX_MARKER}${result}`;
        }

        if (!result.endsWith(REGEX_MARKER)) {
            result += REGEX_MARKER;
        }

        return result;
    }

    /**
     * Converts a basic adblock rule pattern to a RegExp pattern. Based on
     * https://github.com/AdguardTeam/tsurlfilter/blob/9b26e0b4a0e30b87690bc60f7cf377d112c3085c/packages/tsurlfilter/src/rules/simple-regex.ts#L219.
     *
     * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#basic-rules}
     *
     * @param pattern Pattern to convert.
     *
     * @returns RegExp equivalent of the pattern.
     */
    public static patternToRegexp(pattern: string): string {
        const trimmed = pattern.trim();

        // Return regex for any character sequence if the pattern is just |, ||, * or empty
        if (trimmed === ADBLOCK_URL_START
            || trimmed === PIPE
            || trimmed === ADBLOCK_WILDCARD
            || trimmed === EMPTY) {
            return REGEX_ANY_CHARACTERS;
        }

        // If the pattern is already a RegExp, just return it, but remove the leading and trailing slashes
        if (RegExpUtils.isRegexPattern(pattern)) {
            return pattern.substring(REGEX_MARKER.length, pattern.length - REGEX_MARKER.length);
        }

        let result = EMPTY;
        let offset = 0;
        let len = trimmed.length;

        // Handle leading pipes
        if (trimmed[0] === PIPE) {
            if (trimmed[1] === PIPE) {
                // Replace adblock url start (||) with its RegExp equivalent
                result += ADBLOCK_URL_START_REGEX;
                offset = ADBLOCK_URL_START.length;
            } else {
                // Replace single pipe (|) with the RegExp start symbol (^)
                result += REGEX_START;
                offset = REGEX_START.length;
            }
        }

        // Handle trailing pipes
        let trailingPipe = false;
        if (trimmed.endsWith(PIPE)) {
            trailingPipe = true;
            len -= PIPE.length;
        }

        // Handle the rest of the pattern, if any
        for (; offset < len; offset += 1) {
            if (trimmed[offset] === ADBLOCK_WILDCARD) {
                // Replace adblock wildcard (*) with its RegExp equivalent
                result += ADBLOCK_WILDCARD_REGEX;
            } else if (trimmed[offset] === ADBLOCK_URL_SEPARATOR) {
                // Replace adblock url separator (^) with its RegExp equivalent
                result += ADBLOCK_URL_SEPARATOR_REGEX;
            } else if (SPECIAL_REGEX_SYMBOLS.has(trimmed[offset])) {
                // Escape special RegExp symbols (we handled pipe (|) and asterisk (*) already)
                result += ESCAPE_CHARACTER + trimmed[offset];
            } else {
                // Just add any other character
                result += trimmed[offset];
            }
        }

        // Handle trailing pipes
        if (trailingPipe) {
            // Replace trailing pipe (|) with the RegExp end symbol ($)
            result += REGEX_END;
        }

        return result;
    }

    /**
     * Creates a length-matching lookahead that asserts the string length is
     * between min and max.
     *
     * When both bounds fit into the PCRE2 quantifier limit, the canonical
     * form `(?=.{min,max}$)` is returned. A bound greater than 65535 is
     * split into fixed-count lookaheads, because PCRE2 rejects larger
     * quantifiers while JavaScript accepts them:
     * - the lower bound is a positive lookahead for exactly `min` characters;
     * - the upper bound is a negative lookahead for exactly `max + 1`
     *   characters.
     *
     * For example, `getLengthLookahead(20000, 150000)` returns
     * `(?=.{20000})(?!(?:.{65535}){2}.{18931})`.
     *
     * @param min Minimum length or `null` for no minimum (default to `0`).
     * @param max Maximum length or `null` for no maximum (default to no maximum).
     *
     * @returns Length-matching lookahead, or several lookaheads concatenated.
     */
    public static getLengthLookahead(min: number | null, max: number | null): string {
        const lowerBound = min ?? 0;

        if (
            lowerBound <= PCRE2_MAX_QUANTIFIER
            && (max === null || max <= PCRE2_MAX_QUANTIFIER)
        ) {
            return `(?=.{${lowerBound},${max ?? ''}}$)`;
        }

        let lookahead = EMPTY;

        if (lowerBound > 0) {
            lookahead += `(?=${RegExpUtils.getExactLengthPattern(lowerBound)})`;
        }

        if (max !== null) {
            lookahead += `(?!${RegExpUtils.getExactLengthPattern(max + 1)})`;
        }

        return lookahead;
    }

    /**
     * Creates a pattern that matches exactly the specified number of
     * characters, using only quantifiers within the PCRE2 limit.
     *
     * The number is decomposed into base-65535 digits. Each nested group
     * repeats the previous unit 65535 times, so every quantifier stays
     * within the limit, e.g. 150001 becomes
     * `(?:.{65535}){2}.{18931}`.
     *
     * @param length Exact number of characters to match.
     *
     * @returns Pattern that matches exactly `length` characters.
     */
    private static getExactLengthPattern(length: number): string {
        if (length <= PCRE2_MAX_QUANTIFIER) {
            return length === 1 ? DOT : `.{${length}}`;
        }

        const parts: string[] = [];
        let unit = DOT;
        let rest = length;

        while (rest > 0) {
            const digit = rest % PCRE2_MAX_QUANTIFIER;

            if (digit > 0) {
                if (unit === DOT) {
                    parts.unshift(digit === 1 ? DOT : `.{${digit}}`);
                } else {
                    parts.unshift(digit === 1 ? unit : `(?:${unit}){${digit}}`);
                }
            }

            // Subtract the digit before dividing: the exact integer quotient
            // keeps the decomposition precise for values close to
            // Number.MAX_SAFE_INTEGER.
            rest = (rest - digit) / PCRE2_MAX_QUANTIFIER;

            if (rest > 0) {
                unit = unit === DOT
                    ? `.{${PCRE2_MAX_QUANTIFIER}}`
                    : `(?:${unit}){${PCRE2_MAX_QUANTIFIER}}`;
            }
        }

        return parts.join(EMPTY);
    }

    /**
     * Creates a length-matching regular expression string:
     * `/^<length-lookahead>.*\/s`, where:
     * - the lookahead ensures the string length is between min and max;
     * - `.*` matches any character, including newlines, due to the `s` flag.
     *
     * A string value is interpolated verbatim, see {@link getLengthLookahead}.
     *
     * @param min Minimum length, or `null` for no minimum (default to `0`).
     * @param max Maximum length, or `null` for no maximum (default to no maximum).
     *
     * @returns Length-matching regular expression string.
     */
    public static getLengthRegexp(min: number | null, max: number | null): string {
        return `/^${RegExpUtils.getLengthLookahead(min, max)}.*/s`;
    }

    /**
     * Converts a glob pattern to a regular expression source body with the
     * leading caret anchor removed, e.g. `.*track.*banner.*$` for the glob
     * `*track*banner*`. The result is suitable for embedding into a larger
     * pattern which is already anchored, e.g. as a lookahead: `(?=<body>)`.
     *
     * @param glob Glob pattern to convert.
     *
     * @returns Glob-converted regular expression source body.
     *
     * @example
     * // Returns '.*track.*banner.*$'
     * RegExpUtils.globToRegExpBody('*track*banner*');
     */
    public static globToRegExpBody(glob: string): string {
        return GlobToRegExp(glob).source.replace(/^\^/, EMPTY);
    }

    /**
     * Escapes all special RegExp symbols in the specified string, so that
     * the string can be embedded into a larger regular expression and be
     * matched literally.
     *
     * @param value String to escape.
     * @param escapeQuotes Whether to also escape single and double quotes as
     * `\x27` and `\x22`. Defaults to `false`. Needed only for a uBlock
     * `:has-text()` argument, which CSS-tree parses before uBlock reads the
     * regexp: an unescaped quote there starts a CSS string and the rule is
     * rejected.
     *
     * @returns Escaped string.
     *
     * @example
     * // Returns '\$\('http'\)'
     * RegExpUtils.escapeRegexSpecials("$('http')");
     */
    public static escapeRegexSpecials(value: string, escapeQuotes = false): string {
        const escaped = StringUtils.escapeCharacters(value, SPECIAL_REGEX_SYMBOLS);

        if (!escapeQuotes) {
            return escaped;
        }

        return escaped
            .split(SINGLE_QUOTE).join(UBO_SINGLE_QUOTE_ESCAPE)
            .split(DOUBLE_QUOTE).join(UBO_DOUBLE_QUOTE_ESCAPE);
    }

    /**
     * Converts a glob pattern to a RegExp string with slashes and 's' flag.
     *
     * @param glob Glob pattern to convert.
     *
     * @returns RegExp string.
     *
     * @example
     * // Returns '/^foo.*bar$/s'
     * RegExpUtils.globToRegExp('foo*bar');
     */
    public static globToRegExp(glob: string): string {
        return `${REGEX_MARKER + GlobToRegExp(glob).source + REGEX_MARKER}s`;
    }

    /**
     * Converts a glob pattern to a uBlock-compatible RegExp string with
     * slashes and no flags.
     *
     * Note that uBlock accepts only the `i` flag in a `:has-text()` regexp
     * argument (its `regexFromString()` matches `/^\/(.+)\/([i]?)$/`), so
     * the dot-all `s` flag used by {@link RegExpUtils.globToRegExp} cannot be
     * emitted. To keep the glob semantics, where `*` may cross line breaks,
     * each unescaped dot is replaced with a `[\s\S]` character class, which
     * matches any character including line terminators. Globs are converted
     * without the `extended` option, so `?` stays a literal question mark and
     * contributes no unescaped dot. Without the `i` flag, the resulting
     * regexp is case-sensitive, like AdGuard globs.
     *
     * Unescaped single and double quotes are emitted as hex escapes, because
     * uBlock passes the argument through CSS-tree before it reads the regexp.
     * A quote written with a leading backslash is kept as is: CSS-tree reads
     * `\'` and `\"` as escaped quotes, not as string delimiters, so such a
     * value needs no extra escaping.
     *
     * @param glob Glob pattern to convert.
     *
     * @returns RegExp string compatible with uBlock.
     *
     * @example
     * // Returns '/^[\s\S]*foo[\s\S]*bar[\s\S]*$/'
     * RegExpUtils.globToUboRegExp('*foo*bar*');
     */
    public static globToUboRegExp(glob: string): string {
        const { source } = GlobToRegExp(glob);

        let convertedSource = EMPTY;

        for (let i = 0; i < source.length; i += 1) {
            const char = source[i];

            // Copy an escaped character as-is, e.g. `\.` is a literal dot.
            // `GlobToRegExp()` never escapes quotes, so a backslash before a
            // quote is written by the rule author and CSS-tree reads it as an
            // escaped quote rather than a string delimiter.
            if (char === ESCAPE_CHARACTER) {
                convertedSource += char + (source[i + 1] ?? EMPTY);
                i += 1;
                continue;
            }

            if (char === SINGLE_QUOTE) {
                convertedSource += UBO_SINGLE_QUOTE_ESCAPE;
                continue;
            }

            if (char === DOUBLE_QUOTE) {
                convertedSource += UBO_DOUBLE_QUOTE_ESCAPE;
                continue;
            }

            if (char === DOT) {
                // Unescaped dots come only from `*` (`.*`). Replace them with
                // an equivalent that also matches line terminators, because
                // uBlock does not support the `s` flag.
                convertedSource += '[\\s\\S]';
                continue;
            }

            convertedSource += char;
        }

        return `${REGEX_MARKER}${convertedSource}${REGEX_MARKER}`;
    }
}
