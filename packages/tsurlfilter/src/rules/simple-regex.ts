/* eslint-disable prefer-regex-literals */
import { RegExpUtils } from '@adguard/agtree';

import { logger } from '../utils/logger';
import {
    findNextUnescapedIndex,
    isAlphaNumeric,
    replaceAll,
    splitByDelimiterWithEscapeCharacter,
} from '../utils/string-utils';

// https://developer.mozilla.org/en/JavaScript/Reference/Global_Objects/regexp
// should be escaped . * + ? ^ $ { } ( ) | [ ] / \
// except of * | ^
const specialCharacters = ['.', '+', '?', '$', '{', '}', '(', ')', '[', ']', '/', '\\'];
const reSpecialCharacters = new RegExp(`[${specialCharacters.join('\\')}]`, 'g');
const reSpecialCharactersFull = /[.*+?^${}()|[\]\\]/g;
const reEscapedSpecialCharactersFull = /\\[.*+?^${}()|[\]\\]/g;
const protocolMarker = String.raw`:\/\/`;

// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Grammar_and_types#using_special_characters_in_strings
const escapeSequence: { [key: string]: string } = {
    n: '\n',
    r: '\r',
    t: '\t',
    b: '\b',
    f: '\f',
    v: '\v',
};

/**
 * Class with static helper methods for working with basic filtering rules patterns.
 *
 * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#basic-rules}
 *
 * @returns The escaped string.
 */
export class SimpleRegex {
    /**
     * Matching the beginning of an address. With this character you don't
     * have to specify a particular protocol and subdomain in address mask.
     * It means, `||` stands for `http://*.`, `https://*.`, `ws://*.`, `wss://*.` at once.
     */
    public static readonly MASK_START_URL: string = '||';

    /**
     * REGEX_START_URL corresponds to MASK_START_URL.
     */
    public static readonly REGEX_START_URL: string = '^(http|https|ws|wss)://([a-z0-9-_.]+\\.)?';

    /**
     * A pointer to the beginning or the end of address. The value depends on the
     * character placement in the mask. For example, a rule `swf|` corresponds
     * to `http://example.com/annoyingflash.swf`, but not to `http://example.com/swf/index.html`.
     * `|http://example.org` corresponds to `http://example.org`,
     * but not to `http://domain.com?url=http://example.org`.
     */
    public static readonly MASK_PIPE: string = '|';

    /**
     * REGEX_END_STRING corresponds to MASK_PIPE if it is in the end of a pattern.
     */
    public static readonly REGEX_END_STRING: string = '$';

    /**
     * REGEX_START_STRING corresponds to MASK_PIPE if it is in the beginning of a pattern.
     */
    public static readonly REGEX_START_STRING: string = '^';

    /**
     * Separator character mark. Separator character is any character,
     * but a letter, a digit, or one of the following: _ - .
     */
    public static readonly MASK_SEPARATOR: string = '^';

    /**
     * REGEX_SEPARATOR corresponds to MASK_SEPARATOR.
     */
    public static readonly REGEX_SEPARATOR: string = '([^ a-zA-Z0-9.%_-]|$)';

    /**
     * This is a wildcard character. It is used to represent "any set of characters".
     * This can also be an empty string or a string of any length.
     */
    public static readonly MASK_ANY_CHARACTER: string = '*';

    /**
     * Path separator.
     */
    public static readonly MASK_BACKSLASH: string = '/';

    /**
     * REGEX_ANY_CHARACTER corresponds to MASK_ANY_CHARACTER.
     */
    public static readonly REGEX_ANY_CHARACTER: string = '.*';

    /**
     * Enclose regex in two backslashes to mark a regex rule.
     *
     * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#regular-expressions-support}
     */
    public static readonly MASK_REGEX_RULE: string = '/';

    /**
     *  Regex for matching special characters in modifier regex pattern.
     */
    public static readonly reModifierPatternSpecialCharacters = /[[\],\\]/g;

    /**
     * Regex for matching escaped special characters in modifier regex pattern.
     */
    public static readonly reModifierPatternEscapedSpecialCharacters = /\\[[\],\\]/g;

    /**
     * If string starts with exclamation mark "!" we consider it as comment.
     */
    public static readonly MASK_COMMENT = '!';

    /**
     * Min length of rule shortcut
     * This value has been picked as a result of performance experiments.
     */
    public static readonly MIN_SHORTCUT_LENGTH = 3;

    /**
     * Min length of generic rule shortcut.
     */
    public static readonly MIN_GENERIC_RULE_LENGTH = 4;

    /**
     * Regex with basic matching pattern special characters.
     */
    private static readonly rePatternSpecialCharacters: RegExp = new RegExp('[*^|]');

    /**
     * Regexp matching a host-like string with a trailing port: a bracketed
     * IPv6 literal or a non-colon part followed by `:digits`.
     */
    private static readonly reHostPortSuffix: RegExp = /^(\[[^\]]*\]|[^:]+):(\d+)$/;

    /**
     * Regexp matching a bracketed IPv6 literal, a Unicode hostname, or an
     * IPv4 address, without pattern syntax or wildcards.
     */
    private static readonly rePlainHost: RegExp = /^(?:\[[0-9a-f:.]+\]|[\p{L}\p{M}\p{N}._-]+)$/iu;

    /**
     * Regexp matching a bare IPv6 address.
     */
    private static readonly reBareIpv6: RegExp = /^[0-9a-f.]*(?::[0-9a-f.]*){2,}$/i;

    /**
     * Extracts the shortcut from the rule's pattern.
     * Shortcut is the longest substring of the pattern that does not contain
     * any special characters.
     *
     * Please note, that the shortcut is always lower-case!
     *
     * {@link SimpleRegex.isRegexPattern} performs the regexp literal check, as
     * it does in {@link SimpleRegex.patternToRegexp}, so a pattern with an
     * escaped closing slash, e.g. `/a\/`, is handled as a basic pattern here.
     *
     * @param pattern Network rule's pattern.
     *
     * @returns The shortcut or the empty string if we could not extract any.
     */
    public static extractShortcut(pattern: string): string {
        if (this.isRegexPattern(pattern)) {
            return this.extractRegexpShortcut(pattern);
        }
        return this.extractBasicShortcut(pattern);
    }

    /**
     * Searches for the longest substring of the pattern that
     * does not contain any special characters: `*`, `^`, `|`.
     *
     * @param pattern Network rule's pattern.
     *
     * @returns The shortcut or the empty string.
     */
    private static extractBasicShortcut(pattern: string): string {
        let longest = '';

        const parts = pattern.split(this.rePatternSpecialCharacters);
        for (const part of parts) {
            if (part.length > longest.length) {
                longest = part;
            }
        }

        return (longest || '').toLowerCase();
    }

    /**
     * Extracts the longest substring from the provided regex pattern that does not
     * contain any special regex symbols or constructs that invalidate it for use
     * as a quick match shortcut.
     * The pattern is expected to be enclosed in forward slashes (e.g., `/example/`),
     * and may optionally contain a protocol marker (`://`),
     * which is ignored to prevent trivial matches like "http".
     *
     * This method discards many complex regex features (e.g., groups, character
     * classes, certain escaped sequences) when forming the shortcut, and always
     * returns the result in lower-case. If no valid substring is found, it returns
     * an empty string.
     *
     * @param pattern The input regex pattern, including the enclosing slashes.
     * For example: `/https?:\\/\\/example\\.com/`.
     *
     * @returns The longest valid substring usable as a shortcut, or an empty string if none is found.
     */
    public static extractRegexpShortcut(pattern: string): string {
        const { length } = pattern;

        if (
            !pattern
            // length should be at least 3: "/x/", "//" does not make sense
            || length < 3
            // regex pattern should start and end with '/'
            || pattern[0] !== '/'
            || pattern[length - 1] !== '/'
        ) {
            return '';
        }

        const protocolIndex = pattern.indexOf(protocolMarker);

        /**
         * `i` is our primary index into the pattern;
         * we skip the initial `/` or jump after the protocol marker `://`.
         */
        let i = protocolIndex !== -1
            ? protocolIndex + protocolMarker.length
            : 1;

        let longestToken = '';
        let longestTokenInGroup = '';
        let currentToken = '';

        /**
         * Resets `currentToken` and updates `longestTokenInGroup` if `currentToken` is longer.
         */
        const resetCurrentToken = () => {
            if (currentToken.length > longestTokenInGroup.length) {
                longestTokenInGroup = currentToken;
            }

            currentToken = '';
        };

        /**
         * Resets `longestTokenInGroup` and updates `longestToken` if `longestTokenInGroup` is longer.
         */
        const resetGroupToken = () => {
            if (longestTokenInGroup.length > longestToken.length) {
                longestToken = longestTokenInGroup;
            }

            longestTokenInGroup = '';
        };

        /**
         * Track parenthesis group nesting.
         */
        let groupBalance = 0;

        /**
         * Skip everything up to the closing parenthesis for the current group
         * (including nested groups).
         * This method moves `i` to the position of the closing parenthesis.
         */
        const ignoreCurrentGroup = () => {
            // Ignoring group means we should drop the current token
            currentToken = '';
            longestTokenInGroup = '';
            const startBalance = groupBalance;
            while (i < length) {
                // If `(` is not escaped, increment group count
                if (pattern[i] === '(' && pattern[i - 1] !== '\\') {
                    groupBalance += 1;
                }

                // If `)` is not escaped, decrement group count
                if (pattern[i] === ')' && pattern[i - 1] !== '\\') {
                    groupBalance -= 1;

                    // Once we return to the level before this group started, stop
                    if (groupBalance < startBalance) {
                        break;
                    }
                }

                i += 1;
            }
        };

        while (i < length) {
            const char = pattern[i];

            // 1) Handle escaped sequences
            if (char === '\\') {
                // Skip the backslash
                i += 1;

                const escaped = pattern[i];

                switch (escaped) {
                    // Ignore predefined character classes: \d, \D, \s, \S, \w, \W
                    case 'd':
                    case 'D':
                    case 's':
                    case 'S':
                    case 'w':
                    case 'W':

                    // Ignore special characters: \t, \r, \n, \v, \f, \b, \0
                    // eslint-disable-next-line no-fallthrough
                    case 't':
                    case 'r':
                    case 'n':
                    case 'v':
                    case 'f':
                    case 'b':
                    case '0':
                        resetCurrentToken();
                        i += 1;
                        continue;

                    // Ignore control characters: \cX — control character X
                    case 'c':
                        resetCurrentToken();
                        // skip 'c' and the following character
                        i += 2;
                        continue;

                    // Ignore \xhh
                    case 'x':
                        resetCurrentToken();
                        // skip 'x' and the following 2 characters
                        i += 3;
                        continue;

                    // Ignore \uhhhh
                    case 'u':
                        resetCurrentToken();
                        // skip 'u' and the following 4 characters
                        i += 5;
                        continue;

                    // Ignore named backreference: \k<...>
                    case 'k':
                        resetCurrentToken();
                        // skip 'k'
                        i += 1;
                        if (pattern[i] === '<') {
                            // Skip until the closing '>'
                            i = findNextUnescapedIndex(pattern, '>', i) + 1;
                        }
                        continue;

                    // Special case: add escaped '.' or '/' to the current token
                    case '.':
                    case '/':
                        currentToken += escaped;
                        i += 1;
                        continue;

                    default:
                        resetCurrentToken();
                        i += 1;
                        continue;
                }
            }

            // 2) Handle "regular" characters (i.e., not after a backslash)
            switch (char) {
                // Ignore custom character classes, like [xyz], [^xyz], [\b], [a-z], etc.
                case '[':
                    resetCurrentToken();
                    i = findNextUnescapedIndex(pattern, ']', i) + 1;
                    continue;

                // Ignore disjunctions (alternations), like a|b|c
                // Note: shortcut should be present in all possible tested strings,
                // this is why we ignore disjunctions
                case '|':
                    ignoreCurrentGroup();
                    continue;

                // Ignore specific quantifiers, like x{n}, x{n,}, x{n,m}
                case '{':
                    resetCurrentToken();
                    i = findNextUnescapedIndex(pattern, '}', i) + 1;
                    continue;

                // Handle group open
                case '(':
                    resetCurrentToken();
                    resetGroupToken();
                    groupBalance += 1;

                    // Skip `(`
                    i += 1;

                    // Ignore negative lookahead: (?!...) and negative lookbehind: (?<!...)
                    // Negative lookbehind and lookahead contain data that should not be present in the tested strings,
                    // this is why we ignore them
                    if (pattern.indexOf('?!', i) === i || pattern.indexOf('?<!', i) === i) {
                        ignoreCurrentGroup();
                    }

                    // Ignore name section from named groups: (?<...>
                    if (pattern.indexOf('?<', i) === i) {
                        // Skip until the closing '>'
                        i = findNextUnescapedIndex(pattern, '>', i + 2) + 1;
                    }
                    continue;

                // Handle group close
                case ')':
                    resetCurrentToken();
                    resetGroupToken();
                    groupBalance -= 1;
                    // Skip `)`
                    i += 1;
                    continue;

                // Handle special regex symbols: . * + ? ^ $ /
                case '.':
                case '*':
                case '+':
                case '?':
                case '^':
                case '$':
                case '/':
                    resetCurrentToken();
                    i += 1;
                    continue;

                default:
                    // For performance, let's check if it's a valid token char
                    // Note: isValidRegexpShortcutChar checks for alphanumeric or
                    // escaped '.' or '/'
                    if (isAlphaNumeric(char.charCodeAt(0))) {
                        currentToken += char;
                    } else {
                        // If it's not a valid char for a shortcut, reset
                        resetCurrentToken();
                    }
                    i += 1;
                    break;
            }
        }

        // Finalize the last token
        resetCurrentToken();
        resetGroupToken();

        return longestToken.toLowerCase();
    }

    /**
     * PatternToRegexp is a helper method for creating regular expressions from the simple
     * wildcard-based syntax which is used in basic filters.
     *
     * {@link SimpleRegex.isRegexPattern} performs the regexp literal check, as
     * it does in {@link SimpleRegex.extractShortcut}. A pattern with an
     * escaped closing slash, e.g. `/a\/`, is escaped as a basic pattern, so the
     * produced regular expression compiles.
     *
     * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#basic-rules}
     *
     * @param pattern Basic rule pattern.
     *
     * @returns Regular expression.
     */
    public static patternToRegexp(pattern: string): string {
        if (
            pattern === this.MASK_START_URL
            || pattern === this.MASK_PIPE
            || pattern === this.MASK_ANY_CHARACTER
            || pattern === ''
        ) {
            return this.REGEX_ANY_CHARACTER;
        }

        if (this.isRegexPattern(pattern)) {
            // This is a regex rule, just remove the regex markers
            return pattern.substring(this.MASK_REGEX_RULE.length, pattern.length - this.MASK_REGEX_RULE.length);
        }

        // Escape special characters except of * | ^
        let regex = pattern.replace(reSpecialCharacters, '\\$&');

        // Now escape "|" characters but avoid escaping them in the special places
        if (regex.startsWith(this.MASK_START_URL)) {
            regex = regex.substring(0, this.MASK_START_URL.length)
                + replaceAll(
                    regex.substring(this.MASK_START_URL.length, regex.length - this.MASK_PIPE.length),
                    this.MASK_PIPE,
                    `\\${this.MASK_PIPE}`,
                )
                + regex.substring(regex.length - this.MASK_PIPE.length);
        } else {
            regex = regex.substring(0, this.MASK_PIPE.length)
                + replaceAll(
                    regex.substring(this.MASK_PIPE.length, regex.length - this.MASK_PIPE.length),
                    this.MASK_PIPE,
                    `\\${this.MASK_PIPE}`,
                )
                + regex.substring(regex.length - this.MASK_PIPE.length);
        }

        // Replace special URL masks
        regex = replaceAll(regex, this.MASK_ANY_CHARACTER, this.REGEX_ANY_CHARACTER);
        regex = replaceAll(regex, this.MASK_SEPARATOR, this.REGEX_SEPARATOR);

        // Replace start URL and pipes
        if (regex.startsWith(this.MASK_START_URL)) {
            regex = this.REGEX_START_URL + regex.substring(this.MASK_START_URL.length);
        } else if (regex.startsWith(this.MASK_PIPE)) {
            regex = this.REGEX_START_STRING + regex.substring(this.MASK_PIPE.length);
        }

        if (regex.endsWith(this.MASK_PIPE)) {
            regex = regex.substring(0, regex.length - this.MASK_PIPE.length) + this.REGEX_END_STRING;
        }

        return regex;
    }

    /**
     * Splits a trailing port from a host-like string without validating the
     * host part.
     *
     * @param host Host-like string.
     *
     * @returns Host and port, or null when the string has no trailing port.
     */
    public static parseHostWithPort(host: string): { host: string; port: string } | null {
        const match = this.reHostPortSuffix.exec(host);
        if (!match) {
            return null;
        }
        return {
            host: match[1],
            port: match[2],
        };
    }

    /**
     * Checks whether a host ends with an explicit port. Accepts only real host
     * characters, so a trailing `:digits` after pattern syntax is not a port.
     *
     * @param host Hostname or IP address without a scheme or path.
     *
     * @returns True if the host has a port suffix.
     */
    public static isHostWithPort(host: string): boolean {
        const parsed = this.parseHostWithPort(host);
        return parsed !== null && this.rePlainHost.test(parsed.host);
    }

    /**
     * Checks whether a string is a plain host without a port or pattern
     * syntax.
     *
     * @param host Host string.
     *
     * @returns True if the string is a plain host.
     */
    public static isPlainHost(host: string): boolean {
        return this.rePlainHost.test(host) || this.reBareIpv6.test(host);
    }

    /**
     * Removes a trailing port from a host-like string.
     *
     * @param host Host-like string.
     *
     * @returns Host without the port suffix.
     */
    public static stripHostPort(host: string): string {
        return this.parseHostWithPort(host)?.host ?? host;
    }

    /**
     * Creates RegExp object from string in '/reg_exp/gi' format.
     *
     * @param str The string to escape.
     *
     * @returns The created RegExp object.
     */
    public static patternFromString(str: string): RegExp {
        const parts = splitByDelimiterWithEscapeCharacter(str, '/', '\\', true);
        let modifiers = (parts[1] || '');
        if (modifiers.indexOf('g') < 0) {
            modifiers += 'g';
        }

        return new RegExp(parts[0], modifiers);
    }

    /**
     * Converts a string representation of a regular expression into a RegExp object.
     *
     * The argument is split the same way CoreLibs does in `extract_regex()`:
     * the last `/` is the delimiter, every trailing ASCII lowercase letter is
     * a flag, an empty pattern means literal text, and the `end === 1`
     * underflow class (`/ads`) has no representable pattern. The split is
     * implemented by {@link RegExpUtils.parseCoreLibsRegexArgument}, which is
     * also used by the ADG→ADG converter, so the engine and the converter
     * parse a `:contains()` argument the same way and cannot drift apart.
     *
     * The pattern is still compiled with the JavaScript `RegExp` constructor,
     * because the HTML filtering engine evaluates it with JavaScript. A
     * pattern that JavaScript rejects stays a string, e.g. the PCRE2-only
     * `/a++/` (AG-61623), as do arguments that CoreLibs itself rejects, e.g.
     * `/a\/` and `/a[b/` (AG-61628). This is the pre-existing engine
     * behavior; only the split is shared with CoreLibs.
     *
     * Only the flags `i`, `s`, `u`, and `v` are kept. The `g` and `y` flags
     * make `RegExp.test()` stateful because they advance `lastIndex`, so they
     * are dropped to keep matching stateless. The `u` and `v` flags are kept
     * because they change how the pattern is parsed (e.g. `\p{L}` is a Unicode
     * property only with `u` or `v`), not just how it is matched. The remaining
     * flags (`m`, `d`) are not supported by the HTML filtering engine.
     *
     * @param literal String representation of the regular expression.
     *
     * @returns A RegExp object if the input is a valid regular expression literal, otherwise the original string.
     */
    public static fromLiteral(literal: string): string | RegExp {
        const parts = RegExpUtils.parseCoreLibsRegexArgument(literal);

        // No representable pattern: plain text, an empty pattern, the
        // `end === 1` underflow class, or an argument CoreLibs matches
        // literally. These cases were already treated as strings before this
        // change, so the behavior is unchanged.
        if (parts === null) {
            return literal;
        }

        try {
            const regexp = new RegExp(parts.pattern, parts.flags);

            // Keep only the flags the HTML filtering engine supports. `g` and
            // `y` make `RegExp.test()` stateful because they advance
            // `lastIndex`, so the result depends on the previous match. `u`
            // and `v` are kept because they change how the pattern is parsed,
            // not just how it is matched.
            const supportedFlags = regexp.flags.replace(/[^isuv]/g, '');

            return new RegExp(regexp.source, supportedFlags);
        } catch (e) {
            logger.warn(
                `[tsurl.SimpleRegex.fromLiteral]: Invalid regular expression literal: ${literal}:`,
                e,
            );
            return literal;
        }
    }

    /**
     * Escapes characters with special meaning inside a regular expression.
     *
     * @param str The string to escape.
     * @param searchPattern Pattern for detecting special characters. Optional.
     *
     * @returns The escaped string.
     */
    public static escapeRegexSpecials(
        str: string,
        searchPattern: string | RegExp = reSpecialCharactersFull,
    ): string {
        return str.replace(searchPattern, '\\$&');
    }

    /**
     * Unescapes characters with special meaning inside a regular expression.
     *
     * @param str The string to unescape.
     * @param searchPattern Pattern for detecting special characters. Optional.
     *
     * @returns The unescaped string.
     */
    public static unescapeRegexSpecials(
        str: string,
        searchPattern: string | RegExp = reEscapedSpecialCharactersFull,
    ): string {
        return str.replace(searchPattern, (match) => match.substring(1));
    }

    /**
     * Unescapes the special characters that must be escaped in modifier values
     * according to the documentation (`[`, `]`, `,` and `\`) inside a regexp
     * pattern value.
     *
     * Values that are not regexp patterns are returned unchanged.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#non-basic-rules-modifiers}
     *
     * @param value Modifier value to unescape.
     *
     * @returns The value with escaped regex specials unescaped.
     */
    public static unescapeModifierPatternValue(value: string): string {
        return SimpleRegex.isRegexPattern(value)
            ? SimpleRegex.unescapeRegexSpecials(value, SimpleRegex.reModifierPatternEscapedSpecialCharacters)
            : value;
    }

    /**
     * Check if pattern is Regex.
     *
     * A pattern whose closing slash is escaped is not a regexp literal: in
     * `/a\/` the backslash escapes the slash, so the literal is not
     * terminated. The check counts the consecutive backslashes before the
     * closing slash. An odd count escapes the slash and rejects the pattern.
     * An even count leaves the slash as the delimiter, so `/a\\/` stays a
     * regexp literal. This escape check matches
     * `RegExpUtils.isRegexPattern()` in `@adguard/agtree`, so both packages
     * agree about the same value. The other checks stay simpler here: this
     * method does not trim the value. The bare delimiters `/` and `//` are
     * rejected, because they are not regexp literals.
     *
     * @param str The string to check.
     *
     * @returns True if the string is a regex pattern, false otherwise.
     */
    public static isRegexPattern(str: string): boolean {
        if (str.length <= this.MASK_REGEX_RULE.length * 2
            || !str.startsWith(this.MASK_REGEX_RULE)
            || !str.endsWith(this.MASK_REGEX_RULE)) {
            return false;
        }

        const closingMarkerIndex = str.length - this.MASK_REGEX_RULE.length;

        // Count the consecutive backslashes before the closing slash
        let backslashes = 0;
        for (let i = closingMarkerIndex - 1; i >= 0 && str[i] === '\\'; i -= 1) {
            backslashes += 1;
        }

        return backslashes % 2 === 0;
    }

    /**
     * Unescapes special characters in a string.
     *
     * @see {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Grammar_and_types#using_special_characters_in_strings}
     *
     * @param str The string to unescape.
     *
     * @returns The unescaped string.
     */
    public static unescapeSpecials(str: string): string {
        const keys = Object.keys(escapeSequence).join('|');
        const regex = new RegExp(`\\\\(${keys})`, 'g');
        return str.replace(regex, (match, group) => {
            return escapeSequence[group];
        });
    }
}
