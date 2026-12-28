/**
 * @file Regex value regions of a network rule.
 *
 * A network rule modifier can carry a regex value, e.g.
 * `$replace=/(a)/$1/` or `$removeparam=/x$y/`. The `$` characters inside
 * such a value are part of the regex or its replacement string, not modifier
 * separators.
 */

import {
    CHAR_AT_SIGN,
    CHAR_BACKSLASH,
    CHAR_COLON,
    CHAR_COMMA,
    CHAR_DOLLAR_SIGN,
    CHAR_EQUALS_SIGN,
    CHAR_HYPHEN,
    CHAR_PIPE,
    CHAR_SLASH,
} from '../../shared/char-codes';
import {
    BACKSLASH,
    COMMA,
    DOLLAR_SIGN,
    MODIFIER_ASSIGN_OPERATOR,
    NEGATION_MARKER,
    NETWORK_RULE_EXCEPTION_MARKER,
    REGEX_MARKER,
} from '../../shared/constants';
import { getModifierValueForm, ModifierValueForm } from '../../shared/modifier-value-form';
import {
    findUnescapedSlash,
    isHorizontalWhitespace,
    isRegexPattern,
    RegexLiteralFinder,
} from '../../shared/regex-pattern';

/**
 * A regexp in a modifier value.
 *
 * `start` is the index of the opening `/`, `end` is one past the closing `/`.
 */
export type RegexValueRegion = readonly [start: number, end: number];

/**
 * Shared result for ranges without a regex value, so there is no new array for
 * them.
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
    return isModifierNameStartChar(code) || code === CHAR_HYPHEN;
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
 * Returns the form of the value after a `=`.
 *
 * @param rule Rule text, or a source string containing the rule.
 * @param index Index of a `=` that assigns a value to a modifier.
 *
 * @returns Form of the value.
 */
function getAssignedValueForm(rule: string, index: number): ModifierValueForm {
    let end = index;
    while (end > 0 && isHorizontalWhitespace(rule.charCodeAt(end - 1))) {
        end -= 1;
    }

    let start = end;
    while (start > 0 && isModifierNameChar(rule.charCodeAt(start - 1))) {
        start -= 1;
    }

    return getModifierValueForm(rule, start, end);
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

    // Most rules have no regex value at all, so allocate the result array
    // lazily and return the shared empty array for them.
    let regions: RegexValueRegion[] | null = null;

    // A comma starts a modifier only after the `$` separator, so track
    // whether the scan has reached the modifier list yet.
    let seenSeparator = false;

    // Index of the `=` of the current modifier, or `-1` outside of a value.
    let assignment = -1;

    // Form of the current value.
    let form = ModifierValueForm.Standard;

    // Created only for a rule with a value that starts like a regexp.
    let finder: RegexLiteralFinder | null = null;

    for (let i = start; i < lastSlash; i += 1) {
        const code = rule.charCodeAt(i);

        // Letters are the most common characters
        if (code > CHAR_AT_SIGN && code !== CHAR_BACKSLASH && code !== CHAR_PIPE) {
            continue;
        }

        let isItemStart = false;

        if (code === CHAR_BACKSLASH) {
            i += 1;
        } else if (code === CHAR_DOLLAR_SIGN) {
            // An unescaped `$` starts the modifier list only when a valid
            // modifier follows it. Otherwise it is part of the pattern (for
            // example a regex anchor or a literal `$` in a character class).
            if (isModifierListStart(rule, i, end)) {
                seenSeparator = true;
                assignment = -1;
            }
        } else if (code === CHAR_COMMA) {
            assignment = -1;
        } else if (code === CHAR_EQUALS_SIGN) {
            if (assignment === -1 && isModifierAssignment(rule, i, start, seenSeparator)) {
                assignment = i;
                form = getAssignedValueForm(rule, i);
                isItemStart = true;
            }
        } else if (assignment !== -1) {
            isItemStart = form === ModifierValueForm.Steps
                ? isHorizontalWhitespace(code)
                : code === CHAR_PIPE || (code === CHAR_COLON && form === ModifierValueForm.Header);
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
        if (isValueStart && form === ModifierValueForm.Replace) {
            const replacementEnd = findUnescapedSlash(rule, regionEnd, end);
            if (replacementEnd !== -1) {
                regionEnd = replacementEnd + 1;
            }
        } else if (finder.findLiteralEnd(rule, closing, end, form === ModifierValueForm.Steps) === -1) {
            // Text such as `/a/b` only looks like a regexp.
            continue;
        }

        (regions ??= []).push([opening, regionEnd]);

        // Skip past the region so `=/` sequences inside it are not treated
        // as separate regions.
        i = regionEnd - 1;
    }

    return regions ?? NO_REGEX_VALUE_REGIONS;
}

/**
 * Finds the region that contains an offset.
 *
 * A rule can have many regions and many offsets to check, so this is a binary
 * search.
 *
 * @param regions Regions in ascending order, from {@link collectRegexValueRegions}.
 * @param offset Offset in the same text.
 *
 * @returns Region, or `undefined` if the offset is not inside of one.
 */
export function findRegexValueRegion(
    regions: readonly RegexValueRegion[],
    offset: number,
): RegexValueRegion | undefined {
    let low = 0;
    let high = regions.length;

    // Find the first region that ends after the offset
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (regions[middle][1] <= offset) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return low < regions.length && regions[low][0] <= offset ? regions[low] : undefined;
}

/**
 * Tells whether the pattern of a network rule is a regexp that ends the rule.
 *
 * A `$` in such a rule belongs to the regexp, even when a modifier name follows
 * it, e.g. in `/foo$bar=baz/`. A rule with one more `/`, such as
 * `/ads/$domain=/x/`, can end with a regexp value. A `/` in a character class is
 * a part of the regexp, e.g. in `/ads[/$a-z,]$/`.
 *
 * @param rule Rule text, or a source string containing the rule.
 * @param patternStart Start of the pattern, after the `@@`.
 * @param end Exclusive end of the rule.
 *
 * @returns Whether the rule is a regexp without modifiers.
 */
export function isWholeRuleRegex(rule: string, patternStart: number, end: number): boolean {
    return isRegexPattern(rule, patternStart, end)
        && new RegexLiteralFinder().findClosingSlash(rule, patternStart + 1, end) === end - 1;
}

/**
 * Finds the index of the network rule modifier separator (`$`) in a rule.
 *
 * The result is the last `$` that can start a modifier list, is not escaped,
 * and is not inside a regexp value, a replacement, or a regexp pattern that ends
 * the rule. So the `$` characters in `example.org^$removeparam=/a$b/`,
 * `$replace=/(a)/$1/` and `/a$b/` are not taken for the separator.
 *
 * `NetworkRuleParser.findNetSeparator()` finds the same separator in the tokens
 * of a rule. A change of one of them needs the same change in the other. They do
 * not share the code, because this function has no tokens, and a rule has fewer
 * tokens than characters, so the parser reads less.
 *
 * @param rule Network rule text.
 * @param end Index one past the last character to scan. Defaults to the end of
 * the rule.
 *
 * @returns Index of the separator, or `-1` if the rule has no modifier list.
 */
export function findNetworkRuleSeparatorIndex(rule: string, end: number = rule.length): number {
    let patternStart = 0;
    while (patternStart < end && isHorizontalWhitespace(rule.charCodeAt(patternStart))) {
        patternStart += 1;
    }
    if (rule.startsWith(NETWORK_RULE_EXCEPTION_MARKER, patternStart)) {
        patternStart += NETWORK_RULE_EXCEPTION_MARKER.length;
    }
    if (isWholeRuleRegex(rule, patternStart, end)) {
        return -1;
    }

    let regions: readonly RegexValueRegion[] | null = null;
    let hasSlashAfter = false;

    for (let i = end - 1; i >= patternStart; i -= 1) {
        if (rule[i] === REGEX_MARKER) {
            hasSlashAfter = true;
        }
        if (rule[i] !== DOLLAR_SIGN || rule[i - 1] === BACKSLASH || !isModifierListStart(rule, i, end)) {
            continue;
        }

        // There is always a `/` after a `$` in a regexp value, so a `$` without a
        // `/` after it is the separator, e.g. in `/\.js$/$script`
        if (!hasSlashAfter) {
            return i;
        }

        regions ??= collectRegexValueRegions(rule, 0, end);
        if (findRegexValueRegion(regions, i) === undefined) {
            return i;
        }
    }

    return -1;
}
