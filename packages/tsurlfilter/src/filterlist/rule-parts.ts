import { splitHostRule } from '@adguard/agtree';
import {
    collectRegexValueRegions,
    CosmeticRuleSeparatorUtils,
    findNetworkRuleSeparatorIndex,
    isModifierListStart,
    type RegexValueRegion,
} from '@adguard/agtree/utils';

import {
    CLOSE_SQUARE,
    COMMA,
    ESCAPE,
    OPEN_SQUARE,
    SPACE,
    TAB,
} from '../common/constants';
import { findNextNonWhitespace, findPrevNonWhitespace } from '../utils/string-utils';

const MODIFIER_ASSIGN = '=';

/**
 * Rule category.
 */
export const enum RuleCategory {
    /**
     * Host rule.
     *
     * @example
     * ```adblock
     * 127.0.0.1 example.com
     * ```
     */
    Host,

    /**
     * Network rule.
     *
     * @example
     * ```adblock
     * ||example.com
     * ```
     */
    Network,

    /**
     * Cosmetic rule.
     *
     * @example
     * ```adblock
     * example.com##.ads
     * ```
     */
    Cosmetic,
}

/**
 * Cosmetic rule type.
 */
export const enum CosmeticRuleType {
    /**
     * Element hiding rule.
     *
     * @example
     * ```adblock
     * example.com##.ads
     * ```
     */
    ElementHidingRule,

    /**
     * CSS injection rule.
     *
     * @example
     * ```adblock
     * example.com#$#.selector { ... }
     * ```
     */
    CssInjectionRule,

    /**
     * JS injection rule.
     *
     * @example
     * ```adblock
     * example.com#%#js-code
     * ```
     */
    JsInjectionRule,

    /**
     * HTML filtering rule.
     *
     * @example
     * ```adblock
     * example.com$$selector
     * ```
     */
    HtmlFilteringRule,
}

/**
 * Common rule parts.
 */
type CommonRuleParts = {
    /**
     * Rule category.
     */
    category: RuleCategory;

    /**
     * Text of the rule.
     */
    text: string;
};

/**
 * Host rule parts.
 */
export type HostRuleParts = CommonRuleParts & {
    /**
     * Rule category.
     */
    category: RuleCategory.Host;

    /**
     * Start position of the domains.
     */
    domainsStart: number;

    /**
     * End position of the domains.
     */
    domainsEnd: number;

    /**
     * Start position of the IP.
     */
    ipStart?: number;

    /**
     * End position of the IP.
     */
    ipEnd?: number;
};

/**
 * Network rule parts.
 */
export type NetworkRuleParts = CommonRuleParts & {
    /**
     * Rule category.
     */
    category: RuleCategory.Network;

    /**
     * Whether the rule is an allowlist.
     */
    allowlist: boolean;

    /**
     * Start position of the pattern.
     */
    patternStart: number;

    /**
     * End position of the pattern.
     */
    patternEnd: number;

    /**
     * Start position of the modifiers.
     */
    modifiersStart?: number;

    /**
     * End position of the modifiers.
     */
    modifiersEnd?: number;

    /**
     * Start position of the domains.
     */
    domainsStart?: number;

    /**
     * End position of the domains.
     */
    domainsEnd?: number;
};

/**
 * Cosmetic rule parts.
 */
export type CosmeticRuleParts = CommonRuleParts & {
    /**
     * Rule category.
     */
    category: RuleCategory.Cosmetic;

    /**
     * Type of the cosmetic rule.
     */
    type: CosmeticRuleType;

    /**
     * Whether the rule is an allowlist.
     */
    allowlist: boolean;

    /**
     * Start position of the pattern.
     */
    patternStart?: number;

    /**
     * End position of the pattern.
     */
    patternEnd?: number;

    /**
     * Start position of the content.
     */
    contentStart: number;

    /**
     * End position of the content.
     */
    contentEnd: number;

    /**
     * Start position of the separator.
     */
    separatorStart: number;

    /**
     * End position of the separator.
     */
    separatorEnd: number;

    /**
     * Start position of the domains.
     */
    domainsStart?: number;

    /**
     * End position of the domains.
     */
    domainsEnd?: number;
};

/**
 * Rule parts.
 */
export type RuleParts = HostRuleParts | NetworkRuleParts | CosmeticRuleParts;

const MIN_RULE_LENGTH = 4;

const ADBLOCK_COMMENT_MARKER = '!';
const HOST_COMMENT_MARKER = '#';

const NETWORK_RULE_ALLOWLIST_MARKER = '@@';
const NETWORK_RULE_ALLOWLIST_MARKER_LENGTH = NETWORK_RULE_ALLOWLIST_MARKER.length;

const DOMAIN_MODIFIER = 'domain';
const DOMAIN_MODIFIER_LENGTH = DOMAIN_MODIFIER.length;

const COSMETIC_SEPARATOR_OFFSET_MASK = (1 << 26) - 1; // 0x03FFFFFF (26 lowest bits)
const COSMETIC_SEPARATOR_LEN_SHIFT = 26; // 3 bits
const COSMETIC_SEPARATOR_TYPE_SHIFT = 29; // 2 bits
const COSMETIC_SEPARATOR_ALLOW_SHIFT = 31; // 1 bit

const REGEX_MARKER = '/';

/**
 * Encodes the offset, length, type, and allow flag into a single number.
 *
 * @param offset The offset of the separator.
 * @param length The length of the separator.
 * @param type The type of the separator.
 * @param allow Whether the separator is an allowlist.
 *
 * @returns The encoded separator value.
 */
const encodeSeparator = (offset: number, length: number, type: CosmeticRuleType, allow: boolean): number => {
    return (
        (offset & COSMETIC_SEPARATOR_OFFSET_MASK)
        | ((length & 0x7) << COSMETIC_SEPARATOR_LEN_SHIFT)
        | ((type & 0x3) << COSMETIC_SEPARATOR_TYPE_SHIFT)
        | ((allow ? 1 : 0) << COSMETIC_SEPARATOR_ALLOW_SHIFT)
    );
};

/**
 * Returns the type of the rules with a cosmetic separator.
 *
 * @param separator Cosmetic separator.
 *
 * @returns Type of the rule.
 */
const getCosmeticRuleType = (separator: string): CosmeticRuleType => {
    if (separator.includes('%')) {
        return CosmeticRuleType.JsInjectionRule;
    }
    if (!separator.startsWith('#')) {
        return CosmeticRuleType.HtmlFilteringRule;
    }
    return separator.includes('$') ? CosmeticRuleType.CssInjectionRule : CosmeticRuleType.ElementHidingRule;
};

/**
 * Extracts the offset position from an encoded cosmetic separator value.
 *
 * @param v The encoded separator value.
 *
 * @returns The offset position.
 */
const decodeSeparatorOffset = (v: number) => v & COSMETIC_SEPARATOR_OFFSET_MASK;

/**
 * Extracts the length of the separator from an encoded cosmetic separator value.
 *
 * @param v The encoded separator value.
 *
 * @returns The length of the separator.
 */
const decodeSeparatorLength = (v: number) => (v >>> COSMETIC_SEPARATOR_LEN_SHIFT) & 0x7;

/**
 * Extracts the type of the separator from an encoded cosmetic separator value.
 *
 * @param v The encoded separator value.
 *
 * @returns The type of the separator.
 */
const decodeSeparatorType = (v: number) => (v >>> COSMETIC_SEPARATOR_TYPE_SHIFT) & 0x3;

/**
 * Extracts whether the separator is an allowlist from an encoded cosmetic separator value.
 *
 * @param v The encoded separator value.
 *
 * @returns Whether the separator is an allowlist.
 */
const decodeSeparatorIsAllowlist = (v: number) => ((v >>> COSMETIC_SEPARATOR_ALLOW_SHIFT) & 0x1) === 1;

/**
 * Scans a rule for a hashmark-based cosmetic separator and returns an encoded representation if found.
 *
 * @param rule The rule to scan.
 *
 * @returns An encoded representation of the separator if found, or `null` otherwise.
 */
const findHashmarkBasedCosmeticSeparator = (rule: string): number | null => {
    let i = -1;

    // eslint-disable-next-line no-cond-assign
    while ((i = rule.indexOf('#', i + 1)) !== -1) {
        if (rule[i + 1] === '#' && rule[i - 1] !== SPACE) {
            // ##
            return encodeSeparator(i, 2, CosmeticRuleType.ElementHidingRule, false);
        }

        if (rule[i + 1] === '?' && rule[i + 2] === '#') {
            // #?#
            return encodeSeparator(i, 3, CosmeticRuleType.ElementHidingRule, false);
        }

        if (rule[i + 1] === '%' && rule[i + 2] === '#') {
            // #%#
            return encodeSeparator(i, 3, CosmeticRuleType.JsInjectionRule, false);
        }

        if (rule[i + 1] === '$') {
            if (rule[i + 2] === '#') {
                // #$#
                return encodeSeparator(i, 3, CosmeticRuleType.CssInjectionRule, false);
            }
            if (rule[i + 2] === '?' && rule[i + 3] === '#') {
                // #$?#
                return encodeSeparator(i, 4, CosmeticRuleType.CssInjectionRule, false);
            }
        }

        if (rule[i + 1] === '@') {
            if (rule[i + 2] === '#' && rule[i - 1] !== SPACE) {
                // #@#
                return encodeSeparator(i, 3, CosmeticRuleType.ElementHidingRule, true);
            }

            if (rule[i + 2] === '?' && rule[i + 3] === '#') {
                // #@?#
                return encodeSeparator(i, 4, CosmeticRuleType.ElementHidingRule, true);
            }

            if (rule[i + 2] === '%' && rule[i + 3] === '#') {
                // #@%#
                return encodeSeparator(i, 4, CosmeticRuleType.JsInjectionRule, true);
            }

            if (rule[i + 2] === '$') {
                if (rule[i + 3] === '#') {
                    // #@$#
                    return encodeSeparator(i, 4, CosmeticRuleType.CssInjectionRule, true);
                }

                if (rule[i + 3] === '?' && rule[i + 4] === '#') {
                    // #@$?#
                    return encodeSeparator(i, 5, CosmeticRuleType.CssInjectionRule, true);
                }
            }
        }
    }

    return null;
};

/**
 * Checks a cosmetic separator with the search of the parser.
 *
 * Separator characters can also be a part of a modifier value or of a regexp
 * domain, e.g. in `[$path=/a|b##c/]example.com##.ad` or `/a##b/##.ad`. This is
 * possible only if a `/` stands before them or the rule starts with a modifier
 * list, so the slower search does not run for other rules.
 *
 * @param rule Rule text.
 * @param realStart Start of the rule.
 * @param encoded Encoded separator that the fast search found.
 *
 * @returns Encoded separator, or `null` if the rule has none.
 */
const checkCosmeticSeparator = (rule: string, realStart: number, encoded: number): number | null => {
    const offset = decodeSeparatorOffset(encoded);
    if (rule[realStart] !== OPEN_SQUARE && rule.lastIndexOf(REGEX_MARKER, offset) === -1) {
        return encoded;
    }

    const found = CosmeticRuleSeparatorUtils.find(rule);
    if (found === null) {
        return null;
    }

    return found.start === offset
        ? encoded
        : encodeSeparator(
            found.start,
            found.separator.length,
            getCosmeticRuleType(found.separator),
            CosmeticRuleSeparatorUtils.isException(found.separator),
        );
};

/**
 * Finds the end of a modifier: the next unescaped comma that is not in a regexp
 * value, or the end of the list.
 *
 * @param rule Rule text.
 * @param start Start of the search.
 * @param end End of the modifier list.
 * @param regions Regexp values of the list.
 *
 * @returns Position of the comma, or `end`.
 */
const findModifierEnd = (
    rule: string,
    start: number,
    end: number,
    regions: readonly RegexValueRegion[],
): number => {
    let regionIndex = 0;

    for (let i = start; i < end; i += 1) {
        while (regionIndex < regions.length && regions[regionIndex][1] <= i) {
            regionIndex += 1;
        }

        if (regionIndex < regions.length && regions[regionIndex][0] <= i) {
            i = regions[regionIndex][1] - 1;
        } else if (rule[i] === ESCAPE) {
            i += 1;
        } else if (rule[i] === COMMA) {
            return i;
        }
    }

    return end;
};

/**
 * Finds the value of the `$domain` modifier in a modifier list.
 *
 * @param rule The rule containing the modifier list.
 * @param modifierListStart The start position of the modifier list, after the `$`.
 * @param modifiersEnd The end position of the modifiers.
 *
 * @returns Start and end of the value, or `null` if the list has no `$domain`.
 */
const findDomainModifierValue = (
    rule: string,
    modifierListStart: number,
    modifiersEnd: number,
): [start: number, end: number] | null => {
    // Most rules have no `$domain`
    const firstIndex = rule.indexOf(DOMAIN_MODIFIER, modifierListStart);
    if (firstIndex === -1 || firstIndex >= modifiersEnd) {
        return null;
    }

    let regions: readonly RegexValueRegion[] = [];
    if (rule.includes(REGEX_MARKER, modifierListStart)) {
        // The `$` tells the function that a modifier list starts
        regions = collectRegexValueRegions(rule, modifierListStart - 1, modifiersEnd);
    }

    let start = modifierListStart;
    while (start < modifiersEnd) {
        const nameStart = findNextNonWhitespace(rule, start, modifiersEnd);
        const end = findModifierEnd(rule, nameStart, modifiersEnd, regions);

        if (rule.startsWith(DOMAIN_MODIFIER, nameStart)) {
            const assignIndex = findNextNonWhitespace(rule, nameStart + DOMAIN_MODIFIER_LENGTH, end);
            if (assignIndex < end && rule[assignIndex] === MODIFIER_ASSIGN) {
                return [assignIndex + 1, end];
            }
        }

        start = end + 1;
    }

    return null;
};

/**
 * Builds cosmetic rule parts.
 *
 * @param rule The adblock rule to tokenize.
 * @param realStart The start of the rule.
 * @param realEnd The end of the rule.
 * @param separatorEncoded The encoded separator.
 *
 * @returns The rule parts or null if the rule is not a cosmetic rule.
 */
function buildCosmeticRuleParts(
    rule: string,
    realStart: number,
    realEnd: number,
    separatorEncoded: number,
): CosmeticRuleParts | null {
    const offset = decodeSeparatorOffset(separatorEncoded);
    const length = decodeSeparatorLength(separatorEncoded);

    let domainsStart: number | undefined;
    let domainsEnd: number | undefined;

    // handle cosmetic modifiers
    if (rule[realStart] === OPEN_SQUARE) {
        // skip whitespace
        let i = realStart + 1;
        while (i < realEnd && (rule[i] === SPACE || rule[i] === TAB)) {
            i += 1;
        }

        if (rule[i] !== '$') {
            // invalid rule
            return null;
        }

        // find last unescaped ] from separator
        let j = offset - 1;

        while (j >= realStart) {
            if (rule[j] === CLOSE_SQUARE && rule[j - 1] !== ESCAPE) {
                break;
            }
            j -= 1;
        }

        if (j < realStart) {
            return null;
        }

        const domain = findDomainModifierValue(rule, i + 1, j);

        if (domain !== null) {
            [domainsStart, domainsEnd] = domain;
        } else {
            // take the rest of the pattern as domains, skipping whitespace after ]
            const restStart = findNextNonWhitespace(rule, j + 1, offset);
            if (restStart < offset) {
                domainsStart = restStart;
                domainsEnd = offset;
            }
        }
    } else if (realStart < offset) {
        domainsStart = realStart;
        domainsEnd = offset;
    }

    return {
        category: RuleCategory.Cosmetic,
        type: decodeSeparatorType(separatorEncoded),
        allowlist: decodeSeparatorIsAllowlist(separatorEncoded),
        patternStart: realStart,
        patternEnd: offset,
        contentStart: findNextNonWhitespace(rule, offset + length, rule.length),
        contentEnd: realEnd,
        separatorStart: offset,
        separatorEnd: offset + length,
        domainsStart,
        domainsEnd,
        text: rule,
    };
}

/**
 * Returns the parts of a host rule. The parser makes the decision, so that both
 * read the same lines as host rules.
 *
 * @param rule The rule to parse.
 * @param realStart The start of the rule.
 * @param realEnd The end of the rule.
 *
 * @returns The rule parts or null if the rule is not a host rule.
 */
function getHostRuleParts(rule: string, realStart: number, realEnd: number): HostRuleParts | null {
    const parts = splitHostRule(rule, realStart, realEnd);
    if (parts === null) {
        return null;
    }

    const { ip, hostnames } = parts;

    return {
        category: RuleCategory.Host,
        domainsStart: hostnames[0].start,
        domainsEnd: hostnames[hostnames.length - 1].end,
        ...(ip && { ipStart: ip.start, ipEnd: ip.end }),
        text: rule,
    };
}

/**
 * Tokenizes an adblock rule string into structured components: host, network, or cosmetic rule parts.
 *
 * Depending on rule content and options, it extracts relevant ranges for pattern, modifiers,
 * content, domains, separators, etc.
 *
 * ## Rule Categories:
 * - `Host`: domain-only or IP-based hosts file entries (e.g. `127.0.0.1 example.com`)
 * - `Network`: standard filter list entries with optional modifiers (e.g. `||example.com^$script`)
 * - `Cosmetic`: element hiding or injection rules (e.g. `example.com##.ad`, `[$domain=foo]##.ad`).
 *
 * @param rule The raw adblock rule string to tokenize.
 * @param ignoreCosmetics If true, skip processing cosmetic rules.
 * @param ignoreHosts If true, skip processing host file style rules.
 *
 * @returns Returns a structured rule object with offset ranges,
 * or `null` if the rule is invalid, a comment, or filtered out.
 */
export function getRuleParts(rule: string, ignoreCosmetics = false, ignoreHosts = true): RuleParts | null {
    const { length: ruleLength } = rule;

    const realStart = findNextNonWhitespace(rule, 0, ruleLength);
    const realEnd = findPrevNonWhitespace(rule, ruleLength);

    // Ignore comments
    if (rule[realStart] === ADBLOCK_COMMENT_MARKER) {
        return null;
    }

    // Drop rules that are too short or empty
    if (realEnd - realStart < MIN_RULE_LENGTH) {
        return null;
    }

    // A comment of a host rule can contain any text, e.g. a cosmetic separator
    if (!ignoreHosts) {
        const hostRuleParts = getHostRuleParts(rule, realStart, realEnd);
        if (hostRuleParts !== null) {
            return hostRuleParts;
        }
    }

    // Try to find a hash-based cosmetic separator
    let cosmeticSeparator = findHashmarkBasedCosmeticSeparator(rule);
    if (cosmeticSeparator !== null) {
        cosmeticSeparator = checkCosmeticSeparator(rule, realStart, cosmeticSeparator);
    }

    if (cosmeticSeparator !== null) {
        if (ignoreCosmetics) {
            return null;
        }

        return buildCosmeticRuleParts(rule, realStart, realEnd, cosmeticSeparator);
    }

    // Check host-like comments after the cosmetic separator, to avoid false positives, like `##example.com`
    if (rule[realStart] === HOST_COMMENT_MARKER) {
        return null;
    }

    // try to find dollar based cosmetic separator or network rule separator
    let dollarCount = 0;
    let lastDollarIndex = -1;

    let i = realStart - 1;

    // Check all '$' based patterns
    // eslint-disable-next-line no-cond-assign
    while ((i = rule.indexOf('$', i + 1)) !== -1) {
        dollarCount += 1;
        lastDollarIndex = i;

        // An escaped `$` is part of a regex value or the pattern, never a
        // cosmetic separator: in `$removeparam=/^id\$$/` the `\$` plus the
        // regex anchor form a `$$` that is not the HTML filtering separator.
        // An unescaped one is checked below.
        if (i > realStart && rule[i - 1] === ESCAPE) {
            continue;
        }

        if (rule[i + 1] === '$') {
            // $$
            cosmeticSeparator = encodeSeparator(i, 2, CosmeticRuleType.HtmlFilteringRule, false);
        }

        if (rule[i + 1] === '@' && rule[i + 2] === '$') {
            // $@$
            cosmeticSeparator = encodeSeparator(i, 3, CosmeticRuleType.HtmlFilteringRule, true);
        }
    }

    if (cosmeticSeparator !== null) {
        cosmeticSeparator = checkCosmeticSeparator(rule, realStart, cosmeticSeparator);
    }

    if (cosmeticSeparator !== null) {
        if (ignoreCosmetics) {
            return null;
        }

        return buildCosmeticRuleParts(rule, realStart, realEnd, cosmeticSeparator);
    }

    if (dollarCount === 0) {
        const allowlist = rule.startsWith(NETWORK_RULE_ALLOWLIST_MARKER, realStart);

        // simple case, there are no modifiers
        return {
            category: RuleCategory.Network,
            allowlist,
            patternStart: allowlist ? realStart + NETWORK_RULE_ALLOWLIST_MARKER_LENGTH : realStart,
            patternEnd: realEnd,
            text: rule,
        };
    }

    // Enter the regex-aware scan when the fast split would be wrong:
    // - several `$` and a `/` after the last one (a regex value like
    //   `$replace=/a$b/good/`),
    // - the last `$` cannot start a modifier list (a regex anchor such as
    //   `$/`, `$|`, `$)` and the end of the rule),
    // - the last `$` is an escaped `$` (`\$`), which is not a separator, or
    // - the rule ends with a `/`, so the whole rule can be a regexp pattern
    //   (`/a[$b,c]/`).
    if (
        (dollarCount > 1 && rule.indexOf('/', lastDollarIndex) !== -1)
        || !isModifierListStart(rule, lastDollarIndex, realEnd)
        || rule[lastDollarIndex - 1] === ESCAPE
        || rule[realEnd - 1] === '/'
    ) {
        const separatorIndex = findNetworkRuleSeparatorIndex(rule, realEnd);

        // `-1` means every `$` is escaped or inside a regex literal, i.e. the
        // rule has no modifier list. Keep the whole rule as the pattern, as
        // the `dollarCount === 0` branch does, instead of slicing at `-1`.
        if (separatorIndex === -1) {
            const allowlist = rule.startsWith(NETWORK_RULE_ALLOWLIST_MARKER, realStart);

            return {
                category: RuleCategory.Network,
                allowlist,
                patternStart: allowlist ? realStart + NETWORK_RULE_ALLOWLIST_MARKER_LENGTH : realStart,
                patternEnd: realEnd,
                text: rule,
            };
        }

        lastDollarIndex = separatorIndex;
    }

    const modifierListStart = lastDollarIndex + 1;
    const modifierListEnd = realEnd;

    const allowlist = rule.startsWith(NETWORK_RULE_ALLOWLIST_MARKER, realStart);

    const result: NetworkRuleParts = {
        category: RuleCategory.Network,
        allowlist,
        patternStart: allowlist ? realStart + NETWORK_RULE_ALLOWLIST_MARKER_LENGTH : realStart,
        // Whitespace before the `$` separator is not part of the pattern.
        patternEnd: findPrevNonWhitespace(rule, lastDollarIndex),
        modifiersStart: modifierListStart,
        modifiersEnd: modifierListEnd,
        text: rule,
    };

    const domains = findDomainModifierValue(rule, modifierListStart, modifierListEnd);

    if (domains) {
        [result.domainsStart, result.domainsEnd] = domains;
    }

    return result;
}
