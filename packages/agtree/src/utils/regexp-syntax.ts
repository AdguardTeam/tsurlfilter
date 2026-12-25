/**
 * @file Syntax check of the regular expressions in rules.
 */

import { DOLLAR_SIGN, ESCAPE_CHARACTER } from './constants';

/**
 * Characters that AdGuard apps unescape in the values of all modifiers, except for `$app`.
 */
export const APP_ESCAPED_CHARACTERS = '$,';

/**
 * Setting that allows every Unicode character code. `(*UTF8)` is the same.
 */
const UNICODE_SETTING = '(*UTF';

/**
 * Matches the settings of a whole regular expression, which can only be at its start, e.g. `(*UTF)(*CRLF)`.
 */
const SETTINGS = new RegExp(String.raw`^(?:\(\*(?:${[
    'ANY|ANYCRLF|CR|CRLF|LF|NUL',
    'BSR_ANYCRLF|BSR_UNICODE',
    'CASELESS_RESTRICT|TURKISH_CASING',
    String.raw`LIMIT_(?:DEPTH|HEAP|MATCH|RECURSION)=\d+`,
    'NOTEMPTY|NOTEMPTY_ATSTART',
    'NO_AUTO_POSSESS|NO_DOTSTAR_ANCHOR|NO_JIT|NO_START_OPT',
    'UCP|UTF|UTF8',
].join('|')})\))+`);

/**
 * Matches the text in `\Q...\E`, a reference in braces, e.g. `\g{1}`, a character code in braces, e.g. `\x{41}` or
 * `\o{101}`, another escaped character, or the name of a character class, e.g. `[:alpha:]`. The groups are the base of
 * the code and its digits, and the other escaped character. An unclosed code has no digits.
 */
const ESCAPE_SEQUENCE = /\\(?:Q.*?(?:\\E|$)|g\{\d+\}|([xo])\{(?:([^}]*)\})?|(.))|\[:\^?\w+:\]/g;

/**
 * Matches `$`, or a part in which it is a character: an escape sequence or a character class.
 */
const ANY_DOLLAR = /\\.|\[(?:\\.|[^\]])*|\$/g;

/**
 * Matches the same position as `$`.
 */
const END_LOOKAHEAD = '(?!.)';

/**
 * Matches an escaped bracket or backslash.
 */
const ESCAPED_BRACKET = /\\([[\]\\])/g;

/**
 * Largest character code without the Unicode setting.
 */
const MAX_BYTE = 0xff;

/**
 * Largest Unicode character code.
 */
const MAX_CODE_POINT = 0x10ffff;

/**
 * First and last code of the surrogates, which are not characters.
 */
const SURROGATES = [0xd800, 0xdfff];

/**
 * Matches the name of a group.
 */
const NAME = String.raw`[A-Za-z_]\w*`;

/**
 * Matches the options that a group switches on or off.
 */
const OPTIONS = '(?:a[DPSTW]?|[JUimnrsx])*';

/**
 * Matches all options of a group, e.g. `i`, `i-m` or `^i`.
 */
const OPTION_LIST = String.raw`(?:${OPTIONS}(?:-${OPTIONS})?|\^${OPTIONS})`;

/**
 * Matches a callout after its `(`, e.g. `(?C)`, `(?C1)` or `(?C"text")`.
 */
const CALLOUT = String.raw`\?C(?:\d+|[^\w)].*?\W)?`;

/**
 * Matches the start of a group after its `(`. JavaScript can read the group without this text, e.g. `(?i:a)` as `(a)`.
 */
const GROUP_START = [
    // `(?:a)`, `(?i:a)`
    String.raw`\?${OPTION_LIST}:`,
    // `(?>a)`, `(?|a)`, `(?=a)`, `(?!a)`, `(?*a)`, `(?<=a)`, `(?<!a)`, `(?<*a)`
    String.raw`\?(?:[>|]|<?[=!*])`,
    // `(?<name>a)`, `(?P<name>a)`, `(?'name'a)`
    String.raw`\?(?:P?<${NAME}>|'${NAME}')`,
    // `(?R)`, `(?1)`, `(?-1)`, `(?&name)`, `(?P>name)`, `(?P=name)`
    String.raw`\?(?:R|[+-]?\d+|(?:&|P[>=])${NAME})(?=\))`,
    // `(?(1)a)`, `(?(R&name)a)`, `(?(<name>)a)`, `(?('name')a)`, `(?(VERSION>=10.4)a)`
    String.raw`\?\((?:[+-]?\d+|(?:R&)?${NAME}|<${NAME}>|'${NAME}'|VERSION>?=\d+(?:\.\d+)?)\)`,
    // `(?(?=a)b)`, `(?(?C1)(?=a)b)`, `(?(*pla:a)b)`
    String.raw`\?(?:\(${CALLOUT}\))?(?=\((?:\?<?[=!]|\*))`,
    // `(?[[a-z] & [^b]])`
    String.raw`\?(?=\[)`,
    // `(*atomic:a)`, `(*pla:a)`
    String.raw`\*(?:${[
        'asr|atomic|atomic_script_run|script_run|sr',
        'nla|nlb|pla|plb|(?:negative|positive)_look(?:ahead|behind)',
        'napla|naplb|non_atomic_positive_look(?:ahead|behind)',
        'scan_substring|scs',
    ].join('|')}):`,
].join('|');

/**
 * Matches a group without a pattern between its parentheses. It is removed, because JavaScript does not have it.
 */
const EMPTY_GROUP = [
    // `(?i)`
    String.raw`\?${OPTION_LIST}`,
    // `(?#comment)`
    String.raw`\?#[^)]*`,
    CALLOUT,
    // `(*FAIL)`, `(*SKIP:name)`
    String.raw`\*(?:ACCEPT|COMMIT|F|FAIL|PRUNE|SKIP|THEN)(?::[^)]*)?`,
    // `(*MARK:name)`, `(*:name)`
    String.raw`\*(?:MARK)?:[^)]+`,
].join('|');

/**
 * Matches the parts of a regular expression that are special in the AdGuard apps: a `]` at the start of a character
 * class, e.g. `[^])]`, the start of a group with `(?` or `(*`, and the `+` after a quantifier, e.g. `a++`. An escaped
 * character and the rest of a character class are matched too, because they can contain the same characters. The groups
 * of this regular expression are the parts that JavaScript can read.
 */
const APP_REGEXP_SYNTAX = new RegExp([
    String.raw`(\\.)`,
    String.raw`(\[\^?)\]?((?:\\.|[^\]])*)`,
    String.raw`(\()(?:${GROUP_START})`,
    String.raw`\((?:${EMPTY_GROUP})\)`,
    String.raw`([*+?}])\+`,
].join('|'), 'g');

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
     * Writes every `$` that matches the end of the text as `(?!.)`.
     *
     * @param pattern Pattern, with or without the slashes.
     *
     * @returns Pattern with the same meaning.
     */
    public static encodeEnds(pattern: string): string {
        return pattern.replace(ANY_DOLLAR, (part) => (part === DOLLAR_SIGN ? END_LOOKAHEAD : part));
    }

    /**
     * Writes the escaped brackets and backslashes of a pattern as character codes, e.g. `\[` as `\x5B`. AdGuard apps
     * drop some rules with these escapes in the `$path` modifier, e.g. `[$path=/\/a\\\\/]##.ad`.
     *
     * @param pattern Pattern without the slashes.
     *
     * @returns Pattern with the same meaning.
     */
    public static encodeBrackets(pattern: string): string {
        return pattern.replace(
            ESCAPED_BRACKET,
            (_, character: string) => `${ESCAPE_CHARACTER}x${character.charCodeAt(0).toString(16).toUpperCase()}`,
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
     * the check, e.g. `(?i:a)b++` is checked as `(a)b+`.
     *
     * @param pattern Pattern without the slashes.
     *
     * @returns `false` if the pattern is not valid.
     */
    public static isValidForApps(pattern: string): boolean {
        const [settings] = SETTINGS.exec(pattern) ?? [''];
        const isUnicode = settings.includes(UNICODE_SETTING);

        for (const [, base, digits = ''] of pattern.matchAll(ESCAPE_SEQUENCE)) {
            if (base && !RegExpSyntax.isCharacterCode(Number(`0${base}${digits.trim()}`), isUnicode)) {
                return false;
            }
        }

        const readable = pattern
            .slice(settings.length)
            // `\d` can be repeated, and it can be in a character class, also as the start or the end of a range
            .replace(ESCAPE_SEQUENCE, (text, _base, _digits, character) => (character ? text : String.raw`\d`))
            .replace(APP_REGEXP_SYNTAX, '$1$2$3$4$5');

        return RegExpSyntax.isValid(readable);
    }

    /**
     * Checks a character code in a regular expression of the AdGuard apps.
     *
     * @param code Character code, or `NaN` if its text is not a number.
     * @param isUnicode Whether the regular expression has the Unicode setting.
     *
     * @returns `true` if the code is valid.
     */
    private static isCharacterCode(code: number, isUnicode: boolean): boolean {
        const [firstSurrogate, lastSurrogate] = SURROGATES;

        return code <= MAX_BYTE
            || (isUnicode && (code < firstSurrogate || (code > lastSurrogate && code <= MAX_CODE_POINT)));
    }
}
