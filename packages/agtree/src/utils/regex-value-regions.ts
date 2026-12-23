/**
 * @file Regex value regions of a network rule.
 *
 * A network rule modifier can carry a regex value, e.g.
 * `$replace=/(a)/$1/` or `$removeparam=/x$y/`. The `$` characters inside
 * such a value are part of the regex or its replacement string, not modifier
 * separators.
 */

import {
    BACKSLASH,
    COMMA,
    DOLLAR_SIGN,
    MODIFIER_ASSIGN_OPERATOR,
    NEGATION_MARKER,
    REGEX_MARKER,
} from './constants';
import {
    findUnescapedSlash,
    isRegexValueEnd,
    isStepEnd,
    RegexLiteralFinder,
} from './regex-pattern';

/**
 * A regexp in a modifier value.
 *
 * `start` is the index of the opening `/`, `end` is one past the closing `/`.
 */
export type RegexValueRegion = readonly [start: number, end: number];

/**
 * Character code of `$`.
 */
const CHAR_DOLLAR = 0x24;

/**
 * Character code of `,`.
 */
const CHAR_COMMA = 0x2c;

/**
 * Character code of `/`.
 */
const CHAR_SLASH = 0x2f;

/**
 * Character code of `:`.
 */
const CHAR_COLON = 0x3a;

/**
 * Character code of `=`.
 */
const CHAR_EQUALS = 0x3d;

/**
 * Character code of `@`.
 */
const CHAR_AT = 0x40;

/**
 * Character code of `\`.
 */
const CHAR_BACKSLASH = 0x5c;

/**
 * Character code of `|`.
 */
const CHAR_PIPE = 0x7c;

/**
 * Modifiers with a `/regexp/replacement/flags` value.
 */
const REPLACE_MODIFIERS: readonly string[] = ['replace', 'urltransform', 'uritransform'];

/**
 * Modifiers with a `name:value` value.
 */
const HEADER_MODIFIERS: readonly string[] = ['header', 'requestheader', 'responseheader'];

/**
 * Modifiers with steps separated by spaces.
 */
const STEP_MODIFIERS: readonly string[] = ['urlskip'];

/**
 * Shared result for ranges without a regex value, so the common path does not
 * allocate.
 */
const NO_REGEX_VALUE_REGIONS: readonly RegexValueRegion[] = [];

/**
 * Checks whether the character code can start a modifier name.
 *
 * The structural modifier parser accepts a leading letter, digit, or
 * underscore; a hyphen is only allowed after the first character.
 *
 * @param code Character code to check.
 *
 * @returns `true` for a modifier-name start character.
 */
function isModifierNameStartChar(code: number): boolean {
    return (code >= 0x41 && code <= 0x5a) // A-Z
        || (code >= 0x61 && code <= 0x7a) // a-z
        || (code >= 0x30 && code <= 0x39) // 0-9
        || code === 0x5f; // _
}

/**
 * Checks whether the character code belongs to a modifier name.
 *
 * Modifier names are `[A-Za-z0-9_-]*`, the same character set the structural
 * modifier parser accepts.
 *
 * @param code Character code to check.
 *
 * @returns `true` for a modifier-name character.
 */
function isModifierNameChar(code: number): boolean {
    return isModifierNameStartChar(code) || code === 0x2d; // -
}

/**
 * Checks whether the character code is a space or a tab.
 *
 * The structural modifier parser rejects these next to the modifier separator,
 * the optional `~`, and the `=`. The scan skips them, so that the parser gets
 * the modifier list and can report the position of the error.
 *
 * @param code Character code to check.
 *
 * @returns `true` for a space or a tab.
 */
function isHorizontalWhitespace(code: number): boolean {
    return code === 0x20 || code === 0x09;
}

/**
 * Checks whether the `$` at `index` can start a modifier list.
 *
 * The check mirrors `isPotentialNetModifier()` in the structural parser:
 * whitespace is skipped between the separator and the optional `~`, between
 * `~` and the name, and between the name and `,` or `=`, and the modifier name
 * must end the rule or be followed by `,` or `=`. This keeps a `$` that is a
 * regex anchor or a literal character in the pattern, e.g. `/[a$b]/`,
 * `/[$a-z]/` or `/a$b/`, from being mistaken for a separator.
 *
 * @param rule Rule text, or a source string containing the rule.
 * @param index Index of the `$` character.
 * @param end Exclusive end of the rule range. A modifier name that reaches
 *   this index ends the rule, so trailing whitespace or a following rule in a
 *   filter list does not hide a valid modifier list. Defaults to
 *   `rule.length`.
 *
 * @returns `true` if a modifier can start right after the `$`.
 */
export function isModifierListStart(rule: string, index: number, end: number = rule.length): boolean {
    let i = index + 1;

    // Skip whitespace between the separator and `~` or the name.
    while (i < end && isHorizontalWhitespace(rule.charCodeAt(i))) {
        i += 1;
    }

    if (i < end && rule[i] === NEGATION_MARKER) {
        i += 1;

        // Skip whitespace between `~` and the name.
        while (i < end && isHorizontalWhitespace(rule.charCodeAt(i))) {
            i += 1;
        }
    }

    if (i >= end || !isModifierNameStartChar(rule.charCodeAt(i))) {
        return false;
    }

    // Skip the modifier name.
    i += 1;
    while (i < end && isModifierNameChar(rule.charCodeAt(i))) {
        i += 1;
    }

    // Skip whitespace between the name and `=` or the next `,`.
    while (i < end && isHorizontalWhitespace(rule.charCodeAt(i))) {
        i += 1;
    }

    // The structural parser accepts a modifier only when the name ends the
    // rule or is followed by `,` or `=` (see `isPotentialNetModifier`).
    return i >= end || rule[i] === COMMA || rule[i] === MODIFIER_ASSIGN_OPERATOR;
}

/**
 * Checks whether the `=` at `index` assigns a value to a modifier name, i.e.
 * it belongs to `$name=`, `,name=`, `$~name=`, or `,~name=`, with optional
 * spaces or tabs around the `~` and before the `=`.
 *
 * A comma starts a modifier only after the modifier list has begun, so
 * `,name=` is accepted only when `seenSeparator` is `true`. This keeps a
 * `,name=/` sequence in the rule pattern from opening a regex value.
 *
 * This also keeps a `=/` sequence that belongs to the rule pattern (for
 * example `?ver=/` or `combo/f=/`) from being mistaken for a regex value
 * opener.
 *
 * @param rule Rule text, or a source string containing the rule.
 * @param index Index of the `=`.
 * @param start Inclusive scan start.
 * @param seenSeparator Whether the scan has already seen an unescaped `$`
 *   that can start a modifier list.
 *
 * @returns `true` if the `=` follows a modifier name.
 */
function isModifierAssignment(
    rule: string,
    index: number,
    start: number,
    seenSeparator: boolean,
): boolean {
    let i = index - 1;

    // Skip whitespace between the modifier name and `=`.
    while (i >= start && isHorizontalWhitespace(rule.charCodeAt(i))) {
        i -= 1;
    }

    const nameEnd = i;

    while (i >= start && isModifierNameChar(rule.charCodeAt(i))) {
        i -= 1;
    }

    // The `=` must follow at least one name character.
    if (i === nameEnd) {
        return false;
    }

    // Skip whitespace between the optional `~` and the name.
    while (i >= start && isHorizontalWhitespace(rule.charCodeAt(i))) {
        i -= 1;
    }

    // Optional negation marker before the name.
    if (rule[i] === NEGATION_MARKER) {
        i -= 1;

        // Skip whitespace between the separator and `~`.
        while (i >= start && isHorizontalWhitespace(rule.charCodeAt(i))) {
            i -= 1;
        }
    }

    if (i < start) {
        return false;
    }

    // Both branches require the modifier list to have started: a `$` inside
    // the pattern (for example an escaped `\$`) must not open a region, and a
    // comma separates modifiers only after the separator.
    return seenSeparator && (rule[i] === DOLLAR_SIGN || rule[i] === COMMA);
}

/**
 * Checks whether the modifier name before a `=` is one of the given names.
 *
 * @param rule Rule text, or a source string containing the rule.
 * @param index Index of the `=`.
 * @param names Modifier names.
 *
 * @returns Whether the name is in the list.
 */
function hasModifierName(rule: string, index: number, names: readonly string[]): boolean {
    let end = index;
    while (end > 0 && isHorizontalWhitespace(rule.charCodeAt(end - 1))) {
        end -= 1;
    }
    return names.some((name) => (
        rule.startsWith(name, end - name.length) && !isModifierNameChar(rule.charCodeAt(end - name.length - 1))
    ));
}

/**
 * Collects the regex value regions of a rule in a single forward pass.
 *
 * A region opens only in the value of a modifier (`$name=/…/` or `,name=/…/`),
 * at its start, after a `|` (`$domain=example.com|/…/`), after the name of a
 * header (`$header=name:/…/`), or after a space of `$urlskip`
 * (`$urlskip=?u /…/`), so a `=/` sequence inside the rule pattern is ignored. A
 * region covers the regexp without its flags. For the modifiers that replace
 * text it also covers the replacement (`$replace=/(a)/$1/`).
 *
 * `start` and `end` bound the scan. When the source string holds a whole
 * filter list, pass the rule's range so the scan stays per-rule instead of
 * per-list. Returned indices are absolute.
 *
 * @param rule Rule text, or a source string containing the rule.
 * @param start Inclusive scan start.
 * @param end Exclusive scan end.
 *
 * @returns Regions in ascending order, or a shared empty array when the range
 *   contains no regex value.
 */
export function collectRegexValueRegions(
    rule: string,
    start = 0,
    end = rule.length,
): readonly RegexValueRegion[] {
    // A region starts at a `/`, so nothing has to be read after the last one.
    // Most rules have no `/` in the scanned range.
    let lastSlash = end - 1;
    while (lastSlash >= start && rule.charCodeAt(lastSlash) !== CHAR_SLASH) {
        lastSlash -= 1;
    }
    if (lastSlash < start) {
        return NO_REGEX_VALUE_REGIONS;
    }

    // Most rules have no regex value at all, so allocate the result array
    // lazily and return the shared empty array for them.
    let regions: RegexValueRegion[] | null = null;

    // A comma starts a modifier only after the `$` separator, so track
    // whether the scan has reached the modifier list yet.
    let seenSeparator = false;

    // Index of the `=` of the current modifier, or `-1` outside of a value.
    let assignment = -1;

    // Whether the current value has steps separated by spaces.
    let hasSteps = false;

    // Whether the current value is `name:value`.
    let hasHeader = false;

    // Created only for a rule that has a regex value.
    let finder: RegexLiteralFinder | null = null;

    for (let i = start; i < lastSlash; i += 1) {
        const code = rule.charCodeAt(i);

        // Letters are the most common characters
        if (code > CHAR_AT && code !== CHAR_BACKSLASH && code !== CHAR_PIPE) {
            continue;
        }

        let isItemStart = false;

        if (code === CHAR_BACKSLASH) {
            i += 1;
        } else if (code === CHAR_DOLLAR) {
            // An unescaped `$` starts the modifier list only when a valid
            // modifier follows it. Otherwise it is part of the pattern (for
            // example a regex anchor or a literal `$` in a character class).
            if (isModifierListStart(rule, i, end)) {
                seenSeparator = true;
                assignment = -1;
            }
        } else if (code === CHAR_COMMA) {
            assignment = -1;
        } else if (code === CHAR_EQUALS) {
            if (assignment === -1 && isModifierAssignment(rule, i, start, seenSeparator)) {
                assignment = i;
                hasSteps = hasModifierName(rule, i, STEP_MODIFIERS);
                hasHeader = hasModifierName(rule, i, HEADER_MODIFIERS);
                isItemStart = true;
            }
        } else if (assignment !== -1) {
            isItemStart = hasSteps
                ? isHorizontalWhitespace(code)
                : code === CHAR_PIPE || (code === CHAR_COLON && hasHeader);
        }

        if (!isItemStart) {
            continue;
        }

        let opening = i + 1;
        while (opening < end && isHorizontalWhitespace(rule.charCodeAt(opening))) {
            opening += 1;
        }
        const isValueStart = i === assignment;
        i = opening - 1;
        if (rule[opening] === NEGATION_MARKER) {
            opening += 1;
        }

        // Not a regex value.
        if (opening >= end || rule[opening] !== REGEX_MARKER) {
            continue;
        }

        // Closing `/` of the pattern. No closing `/` means that no later value
        // has one either.
        finder ??= new RegexLiteralFinder();
        const closing = finder.findClosingSlash(rule, opening + 1, end);
        if (closing === -1) {
            break;
        }

        let regionEnd = closing + 1;
        if (isValueStart && hasModifierName(rule, assignment, REPLACE_MODIFIERS)) {
            const replacementEnd = findUnescapedSlash(rule, regionEnd, end);
            if (replacementEnd !== -1) {
                regionEnd = replacementEnd + 1;
            }
        } else {
            const flagsEnd = finder.skipFlags(rule, regionEnd, end);
            const isRegex = hasSteps ? isStepEnd(rule, flagsEnd, end) : isRegexValueEnd(rule, flagsEnd, end);
            if (!isRegex) {
                // Text such as `/a/b` only looks like a regexp.
                continue;
            }
        }

        (regions ??= []).push([opening, regionEnd]);

        // Skip past the region so `=/` sequences inside it are not treated
        // as separate regions.
        i = regionEnd - 1;
    }

    return regions ?? NO_REGEX_VALUE_REGIONS;
}

/**
 * Finds the index of the network rule modifier separator (`$`) in a rule.
 *
 * A `$` that is escaped or followed by a regexp marker does not separate the
 * pattern from the modifier list, e.g. the end anchor in
 * `example.org^$removeparam=/regex$/`. The last such separator is returned.
 *
 * @param rule Network rule text.
 * @param end Index one past the last character to scan. Defaults to the end of
 * the rule.
 *
 * @returns Index of the separator, or `-1` if the rule has no modifier list.
 */
export function findNetworkRuleSeparatorIndex(rule: string, end: number = rule.length): number {
    // As we are looking for the last separator, we start from the end of the string
    for (let i = end - 1; i >= 0; i -= 1) {
        if (
            rule[i] === DOLLAR_SIGN
            && rule[i + 1] !== REGEX_MARKER
            && rule[i - 1] !== BACKSLASH
        ) {
            return i;
        }
    }

    return -1;
}
