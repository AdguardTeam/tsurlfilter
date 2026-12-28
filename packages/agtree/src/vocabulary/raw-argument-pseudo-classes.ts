/**
 * @file Names of Extended CSS pseudo-classes whose functional argument is
 * raw text rather than CSS selector syntax. The compatibility table has all Extended CSS pseudo-classes.
 */

import { SPECIAL_PSEUDO_CLASS_NAMES } from './special-pseudo-classes';

/**
 * Compares `source` at `start` with a lowercase ASCII name, ignoring ASCII case.
 *
 * CSS function names are case-insensitive, so `:Contains()` is the same
 * pseudo-class as `:contains()`.
 *
 * @param source Source string.
 * @param start Start offset of the name in the source.
 * @param name Expected name in lowercase.
 *
 * @returns `true` if the name matches.
 */
export function startsWithName(source: string, start: number, name: string): boolean {
    // Almost every name is already lowercase
    if (source.startsWith(name, start)) {
        return true;
    }

    for (let i = 0; i < name.length; i += 1) {
        let code = source.charCodeAt(start + i);
        if (code >= 65 && code <= 90) { // A-Z
            code += 32;
        }
        if (code !== name.charCodeAt(i)) {
            return false;
        }
    }

    return true;
}

/**
 * Checks whether the pseudo-class name at `source[start..end)` is `xpath`.
 *
 * @param source Source string.
 * @param start Start offset of the pseudo-class name.
 * @param end End offset of the pseudo-class name (exclusive).
 *
 * @returns `true` if the name is `xpath` in any case.
 */
export function isXpathPseudoClass(source: string, start: number, end: number): boolean {
    return end - start === 5 && startsWithName(source, start, 'xpath');
}

/**
 * Checks whether the pseudo-class name at `source[start..end)` is one of
 * {@link SPECIAL_PSEUDO_CLASS_NAMES}, ignoring ASCII case.
 *
 * @param source Source string.
 * @param start Start offset of the pseudo-class name.
 * @param end End offset of the pseudo-class name (exclusive).
 *
 * @returns `true` if the name is a special pseudo-class in any case.
 */
export function isSpecialPseudoClass(source: string, start: number, end: number): boolean {
    for (const name of SPECIAL_PSEUDO_CLASS_NAMES) {
        if (end - start === name.length && startsWithName(source, start, name)) {
            return true;
        }
    }

    return false;
}

/**
 * Checks whether the pseudo-class name at `source[start..end)` is an Extended
 * CSS pseudo-class with a raw-text argument.
 *
 * The argument of such a pseudo-class is not a CSS selector or a CSS-typed
 * value: `[` and `]` inside it are plain characters rather than attribute
 * brackets, quotes are plain characters rather than CSS string delimiters,
 * and modifier-like text inside it is plain text. Callers balance the
 * parentheses themselves and must not interpret the argument as CSS.
 *
 * The name is matched by length first, then compared in place ignoring ASCII
 * case, without allocating a substring. The list of names is the same as in
 * `tokenizeExtended()` of `@adguard/css-tokenizer`.
 *
 * @param source Source string.
 * @param start Start offset of the pseudo-class name.
 * @param end End offset of the pseudo-class name (exclusive).
 *
 * @returns `true` if the name is an Extended CSS pseudo-class with a raw
 * argument.
 */
export function isExtendedCssPseudoClass(source: string, start: number, end: number): boolean {
    switch (end - start) {
        case 5:
            return startsWithName(source, start, 'xpath');
        case 8:
            return startsWithName(source, start, 'contains') || startsWithName(source, start, 'has-text');
        case 11:
            return startsWithName(source, start, 'matches-css') || startsWithName(source, start, 'remove-attr');
        case 12:
            return startsWithName(source, start, 'matches-attr') || startsWithName(source, start, 'remove-class');
        case 13:
            return startsWithName(source, start, '-abp-contains');
        case 16:
            return startsWithName(source, start, 'matches-property');
        case 17:
            return startsWithName(source, start, 'matches-css-after');
        case 18:
            return startsWithName(source, start, 'matches-css-before');
        default:
            return false;
    }
}
