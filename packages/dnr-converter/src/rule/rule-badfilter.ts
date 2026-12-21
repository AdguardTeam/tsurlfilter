/**
 * @file Helper class for badfilter rule negation checks.
 *
 * Extracted from the main rule module so that the badfilter comparison
 * logic can be reasoned about and tested in isolation.
 */

import { NetworkRuleParser } from '@adguard/agtree/parser';
import { DomainUtils } from '@adguard/agtree/utils';

import { MASK_ANY_CHARACTER, OPTIONS_DELIMITER } from '../constants';
import { POPULAR_TLDS } from '../constants/popular-tlds';
import { isRegexPattern } from '../utils/string';

import { OPTION_NAMES } from './option-names';

/**
 * Minimal structural interface required by {@link RuleBadfilter.negates}.
 * Any object that has these fields (including {@link Rule}) can be passed
 * without creating a circular module dependency.
 */
interface BadfilterTarget {
    /**
     * Enabled modifiers, used to check that the rule carries `$badfilter`.
     */
    readonly enabledModifiers: ReadonlySet<string>;
    readonly permittedDomains: string[] | null;
    readonly restrictedDomains: string[] | null;
    /**
     * Whether this is an allowlist (exception) rule.
     */
    readonly allowlist: boolean;
    /**
     * Permitted `$domain` entries as written in the rule text, before any
     * badfilter narrowed the rule. Equal to `permittedDomains` for a parsed rule.
     */
    readonly originalPermittedDomains: string[] | null;
    /**
     * Restricted `$domain` entries as written in the rule text, before any
     * badfilter added exclusions. Equal to `restrictedDomains` for a parsed rule.
     */
    readonly originalRestrictedDomains: string[] | null;
    /**
     * Rule text as written in the filter list, before conversion to AG syntax.
     */
    readonly originalText: string;
}

/**
 * Domains that a `$domain` entry covers in DNR, precomputed for overlap checks.
 */
interface DomainScope {
    /**
     * Domains that the entry expands to: the entry itself, or every popular TLD
     * expansion for a wildcard TLD entry.
     */
    readonly expansions: readonly string[];

    /**
     * Set of {@link DomainScope.expansions} for constant-time lookups.
     */
    readonly expansionSet: ReadonlySet<string>;

    /**
     * All label-boundary suffixes of the expansions, including the expansions
     * themselves.
     */
    readonly suffixSet: ReadonlySet<string>;

    /**
     * The same suffixes as a list, so a scope can be compared with another
     * expansion set without rebuilding them.
     */
    readonly suffixes: readonly string[];
}

/**
 * Separates the entries of a written modifier list.
 *
 * A separator escaped with a backslash belongs to the value, not to the list.
 * The list is scanned character by character, because a lookbehind regexp
 * literal does not parse in older Safari versions.
 *
 * @param writtenModifiers Written modifier list, without the `$` separator.
 *
 * @returns Modifier entries as written, empty entries included.
 */
const splitWrittenModifiers = (writtenModifiers: string): string[] => {
    const entries: string[] = [];
    let start = 0;

    for (let i = 0; i < writtenModifiers.length; i += 1) {
        if (writtenModifiers.charAt(i) === ',' && writtenModifiers.charAt(i - 1) !== '\\') {
            entries.push(writtenModifiers.slice(start, i));
            start = i + 1;
        }
    }

    entries.push(writtenModifiers.slice(start));

    return entries;
};

/**
 * Suffix of a wildcard TLD entry, e.g. `example.*`.
 */
const WILDCARD_TLD_SUFFIX = '.*';

/**
 * Regexp characters that make a pattern match more than one literal string.
 */
const REGEXP_METACHARACTERS = new Set([
    '^', '$', '.', '*', '+', '?', '(', ')', '[', ']', '{', '}', '|',
]);

/**
 * Reduces the body of an anchored regexp to the single domain it matches.
 *
 * Only an escaped non-alphanumeric character that keeps its meaning stands for
 * a literal character: `\.` is a dot. Other escapes are not decoded: a shorthand
 * class (`\w`), a hex or unicode escape (`\x2e`, `\u002e`), a backreference, a
 * control escape or the escaped list separator (`\|`, which MV2 compiles as
 * alternation) makes the pattern non-literal.
 *
 * @param pattern Regexp body without the anchors and delimiters.
 *
 * @returns The literal domain in lower case, or `null` when the pattern is not
 *   a single literal string.
 */
const getLiteralDomain = (pattern: string): string | null => {
    let literal = '';

    for (let i = 0; i < pattern.length; i += 1) {
        const char = pattern[i];

        if (char === '\\') {
            const escaped = pattern[i + 1];

            // An escaped list separator is alternation after MV2 removes the
            // escape. An escaped alphanumeric character starts a shorthand
            // class, a code-point escape, a backreference or a control escape.
            // Neither is a literal character.
            if (escaped === undefined || escaped === '|' || /[a-z0-9]/i.test(escaped)) {
                return null;
            }

            literal += escaped;
            i += 1;
            continue;
        }

        if (REGEXP_METACHARACTERS.has(char)) {
            return null;
        }

        literal += char;
    }

    return literal.toLowerCase();
};

/**
 * Name of the `$domain` alias of other syntaxes, as it appears in the written
 * rule text.
 */
const DOMAIN_ALIAS_OPTION_NAME = 'from';

/**
 * Returns the name of a written modifier entry, without the negation mark.
 *
 * @param entry Written modifier entry, e.g. `~third-party` or `csp=script-src`.
 *
 * @returns Modifier name.
 */
const getWrittenModifierName = (entry: string): string => entry.replace(/^~/, '').split('=')[0] ?? '';

/**
 * Removes the given modifiers from the rule text as written.
 *
 * `$badfilter` requires the text to match, so the modifiers that take part in
 * the match are dropped from the text instead of being compared separately.
 *
 * The modifier list starts after the separator, found the same way as in the
 * parser: the last unescaped `$` that is not followed by a regexp marker, so an
 * end anchor in a regexp pattern is not taken for it. The text is rebuilt as it
 * was apart from the dropped entries.
 *
 * @param text Rule text as written.
 * @param shouldStrip Predicate selecting the modifier names to remove.
 *
 * @returns Rule text without the selected modifiers.
 */
const stripWrittenModifiers = (text: string, shouldStrip: (name: string) => boolean): string => {
    const delimiterIndex = NetworkRuleParser.findNetworkRuleSeparatorIndex(text);

    if (delimiterIndex === -1) {
        return text;
    }

    const pattern = text.slice(0, delimiterIndex);
    const kept = splitWrittenModifiers(text.slice(delimiterIndex + 1))
        .filter((entry) => !shouldStrip(getWrittenModifierName(entry)));

    return kept.length === 0 ? pattern : `${pattern}${OPTIONS_DELIMITER}${kept.join(',')}`;
};

/**
 * Checks whether the modifier name is `$badfilter`.
 *
 * @param name Modifier name.
 *
 * @returns True for the `$badfilter` modifier.
 */
const isBadfilterModifier = (name: string): boolean => name === OPTION_NAMES.BADFILTER;

/**
 * Checks whether the modifier name restricts a rule by domain.
 *
 * `$domain` has the `$from` alias in other syntaxes, and both are dropped when a
 * rule with `$domain` disables the target rule only partially.
 *
 * @param name Modifier name.
 *
 * @returns True for `$domain` and its alias.
 */
const isDomainModifier = (name: string): boolean => name === OPTION_NAMES.DOMAIN
    || name === DOMAIN_ALIAS_OPTION_NAME;

/**
 * Outcome of matching a `$badfilter` rule against a target rule.
 */
export enum BadfilterNegationKind {
    /**
     * The badfilter rule does not affect the target rule.
     */
    None = 'none',

    /**
     * The badfilter rule cancels the target rule for every domain.
     */
    Full = 'full',

    /**
     * The badfilter rule cancels the target rule only for the domains that the
     * badfilter covers: a target entry it covers is removed, and a badfilter
     * entry that overlaps a kept target entry is excluded.
     */
    Partial = 'partial',
}

/**
 * Result of {@link RuleBadfilter.negationScope}.
 */
export type BadfilterNegation =
    | {
        readonly kind: BadfilterNegationKind.None;

        /**
         * Regexp entries whose coverage must be checked after every badfilter
         * is applied. Set only when the check is deferred.
         */
        readonly deferredRegexpEntries?: readonly string[];
    }
    | { readonly kind: BadfilterNegationKind.Full }
    | {
        readonly kind: BadfilterNegationKind.Partial;

        /**
         * Domains that stay in the target rule's permitted `$domain` list.
         */
        readonly permittedDomains: string[];

        /**
         * Domains that overlap a kept permitted entry but are cancelled by the
         * badfilter. The target rule must exclude them.
         */
        readonly excludedDomains: string[];

        /**
         * Regexp entries whose coverage must be checked after every badfilter
         * is applied. Set only when the check is deferred.
         */
        readonly deferredRegexpEntries?: readonly string[];
    };

/**
 * Helper class for checking whether a `$badfilter` rule negates another rule.
 */
export class RuleBadfilter {
    /**
     * Determines how `badfilterRule` affects `targetRule`.
     *
     * A `$badfilter` rule negates another rule when the text of the two rules, as
     * written in the rule text, matches: the whole text is taken, `$badfilter` is
     * dropped from it, and the rest must be equal. That covers the pattern, the
     * allowlist flag and every modifier with its value, order and repeats — rules
     * that only look equal after parsing (for example `$removeheader=Set-Cookie`
     * against `set-cookie`, or `$queryprune` against `$removeparam`) do not match.
     *
     * A rule with `$domain` and without negated domains is an exception: it
     * negates the target rule only for the domains that the badfilter covers, so
     * the `$domain` entries are dropped from both texts and the rest is compared.
     * The badfilter entries are then subtracted from the target list: an empty
     * result means {@link BadfilterNegationKind.Full}, no removed entry and no
     * exclusion means {@link BadfilterNegationKind.None}, and the entries that
     * stay mean {@link BadfilterNegationKind.Partial}. A badfilter entry that
     * overlaps a kept target entry becomes an exclusion, because the kept entry
     * still matches the overlapping domains in DNR. A regexp badfilter entry
     * cannot be expressed as a DNR exclusion: a blocking rule that such an
     * entry may cover is cancelled completely, except for an anchored literal
     * domain that no kept target entry covers, while an exception rule is
     * narrowed instead.
     *
     * @param badfilterRule The rule that carries the `$badfilter` modifier.
     * @param targetRule The rule to test for negation.
     * @param currentPermittedDomains Permitted domains that the target rule still
     *   has after earlier badfilters narrowed it. Defaults to the target rule's
     *   own list. The intersection check always uses the original list, because
     *   MV2 compares the written rule text.
     * @param deferRegexpCheck When true, regexp entries are returned for the
     *   caller to check instead of cancelling the rule here. This lets the
     *   caller run the check once against the final `$domain` list. Defaults to
     *   false.
     *
     * @returns How `badfilterRule` affects `targetRule`.
     */
    public static negationScope(
        badfilterRule: BadfilterTarget,
        targetRule: BadfilterTarget,
        currentPermittedDomains: readonly string[] | null = targetRule.permittedDomains,
        deferRegexpCheck = false,
    ): BadfilterNegation {
        if (!badfilterRule.enabledModifiers.has(OPTION_NAMES.BADFILTER)) {
            return { kind: BadfilterNegationKind.None };
        }

        const withoutBadfilter = stripWrittenModifiers(badfilterRule.originalText, isBadfilterModifier);

        if (!RuleBadfilter.isPartialDomainCase(badfilterRule, targetRule)) {
            return withoutBadfilter === targetRule.originalText
                ? { kind: BadfilterNegationKind.Full }
                : { kind: BadfilterNegationKind.None };
        }

        if (stripWrittenModifiers(withoutBadfilter, isDomainModifier)
            !== stripWrittenModifiers(targetRule.originalText, isDomainModifier)) {
            return { kind: BadfilterNegationKind.None };
        }

        const writtenPermittedDomains = targetRule.originalPermittedDomains ?? targetRule.permittedDomains;

        // A missing list matches any domain, so the other list is cancelled
        // everywhere. When the target rule has no `$domain`, MV2 does not cancel
        // it everywhere: this branch keeps the whole-rule cancellation, which is
        // a known limitation of the converter.
        if (badfilterRule.permittedDomains === null || writtenPermittedDomains === null) {
            return { kind: BadfilterNegationKind.Full };
        }

        // MV2 negates only when the two lists share an identically written
        // entry. A wildcard entry does not intersect a concrete entry there,
        // even when it covers it.
        if (!RuleBadfilter.haveIntersection(writtenPermittedDomains, badfilterRule.permittedDomains)) {
            return { kind: BadfilterNegationKind.None };
        }

        const { permittedDomains, excludedDomains } = RuleBadfilter.narrowDomains(
            currentPermittedDomains ?? writtenPermittedDomains,
            badfilterRule.permittedDomains,
        );

        if (permittedDomains.length === 0) {
            return { kind: BadfilterNegationKind.Full };
        }

        const badfilterRegexps = badfilterRule.permittedDomains.filter(isRegexPattern);

        // DNR cannot exclude a regexp domain: `excludedInitiatorDomains`
        // accepts domain names only. A blocking rule that a regexp may still
        // cover is cancelled completely. An exception rule is narrowed instead:
        // dropping it would block requests that MV2 still allows. The caller may
        // defer this check to run it once against the final list, after every
        // badfilter has narrowed the rule.
        if (!targetRule.allowlist && !deferRegexpCheck && badfilterRegexps.some(
            (regexp) => RuleBadfilter.regexpCoversKeptEntry(regexp, permittedDomains),
        )) {
            return { kind: BadfilterNegationKind.Full };
        }

        const deferredRegexpEntries = deferRegexpCheck && !targetRule.allowlist
            ? badfilterRegexps
            : [];

        // No entry was removed and no entry needs an exclusion, so the two
        // lists do not overlap.
        if (
            permittedDomains.length === (currentPermittedDomains ?? writtenPermittedDomains).length
            && excludedDomains.length === 0
        ) {
            return deferredRegexpEntries.length > 0
                ? { kind: BadfilterNegationKind.None, deferredRegexpEntries }
                : { kind: BadfilterNegationKind.None };
        }

        return {
            kind: BadfilterNegationKind.Partial,
            permittedDomains,
            excludedDomains,
            ...(deferredRegexpEntries.length > 0 ? { deferredRegexpEntries } : {}),
        };
    }

    /**
     * Checks whether `badfilterRule` negates `targetRule` at least partly.
     *
     * @param badfilterRule The rule that carries the `$badfilter` modifier.
     * @param targetRule The rule to test for negation.
     *
     * @returns `true` if `badfilterRule` negates `targetRule`.
     */
    public static negates(badfilterRule: BadfilterTarget, targetRule: BadfilterTarget): boolean {
        return RuleBadfilter.negationScope(badfilterRule, targetRule).kind
            !== BadfilterNegationKind.None;
    }

    /**
     * Checks whether `badfilterRule` cancels `targetRule` using the permitted
     * `$domain` lists only.
     *
     * Unlike {@link RuleBadfilter.negates}, a regexp that covers a kept entry is
     * not treated as a full cancellation here, because another badfilter may
     * remove that entry before the rule is converted.
     *
     * @param badfilterRule The rule that carries the `$badfilter` modifier.
     * @param targetRule The rule to test for negation.
     *
     * @returns `true` if the badfilter removes every permitted target entry.
     */
    public static negatesFully(badfilterRule: BadfilterTarget, targetRule: BadfilterTarget): boolean {
        return RuleBadfilter.negationScope(
            badfilterRule,
            targetRule,
            targetRule.permittedDomains,
            true,
        ).kind === BadfilterNegationKind.Full;
    }

    /**
     * Groups `$badfilter` rules by pattern hash.
     *
     * A badfilter rule can only negate a rule with the same pattern, so a rule
     * only needs the badfilters with its own hash.
     *
     * @param badfilterRules Rules that carry the `$badfilter` modifier.
     *
     * @returns Map from pattern hash to the badfilter rules with that hash.
     */
    public static groupByHash<T extends { readonly hash: number }>(
        badfilterRules: readonly T[],
    ): Map<number, T[]> {
        const result = new Map<number, T[]>();

        badfilterRules.forEach((rule) => {
            const existing = result.get(rule.hash);

            if (existing) {
                existing.push(rule);
            } else {
                result.set(rule.hash, [rule]);
            }
        });

        return result;
    }

    /**
     * Checks whether a `$badfilter` rule disables the target rule only partially.
     *
     * This is the case when at least one of the two rules has a permitted
     * `$domain` list and neither rule negates a domain **in its text**: negated
     * domains cannot be expressed as an intersection, so such rules are compared
     * by the whole text instead. Exclusions that earlier badfilters added to a
     * narrowed copy do not count, because the badfilter comparison follows the
     * written rule text. A rule without `$domain` restricts nothing, so it keeps
     * cancelling the other rule everywhere the two rules overlap.
     *
     * @param badfilterRule The rule that carries the `$badfilter` modifier.
     * @param targetRule The rule to test for negation.
     *
     * @returns True when the partial cancellation case applies.
     */
    private static isPartialDomainCase(badfilterRule: BadfilterTarget, targetRule: BadfilterTarget): boolean {
        return (targetRule.permittedDomains !== null || badfilterRule.permittedDomains !== null)
            && targetRule.originalRestrictedDomains === null
            && badfilterRule.restrictedDomains === null;
    }

    /**
     * Checks whether the two lists share an identically written entry.
     *
     * This is the same check that `DomainModifier.haveIntersection` applies in
     * MV2: a plain domain name is compared case-insensitively, while a regexp
     * pattern keeps its case. A wildcard entry does not intersect a concrete
     * entry, even when it covers it.
     *
     * @param left First domain list.
     * @param right Second domain list.
     *
     * @returns True when the lists share an entry.
     */
    private static haveIntersection(left: readonly string[], right: readonly string[]): boolean {
        const normalizedRight = new Set(right.map(RuleBadfilter.normalizeForComparison));

        return left.some((entry) => normalizedRight.has(RuleBadfilter.normalizeForComparison(entry)));
    }

    /**
     * Splits the target domain list into the entries that stay and the
     * exclusions that the kept entries need.
     *
     * A target entry is removed when a badfilter entry covers every domain that
     * the target entry matches. A badfilter entry that overlaps a kept target
     * entry is added to the exclusions, because the kept entry still matches the
     * overlapping domains in DNR.
     *
     * Entries are compared as written, as `$badfilter` matches the rule text; a
     * plain domain name is compared case-insensitively, because a domain name is
     * case-insensitive, while a regexp pattern keeps its case. A regexp entry
     * covers only an identically written entry, because the package cannot
     * reason about pattern coverage.
     *
     * The MV2 twin receives values already normalized by `DomainModifier`, which
     * resolves the separator escape, so an escaped separator in a regexp entry
     * compares equal to the unescaped one there — a pre-existing divergence that
     * the `$domain` decision has to settle.
     *
     * @param targetDomains Domains permitted by the target rule.
     * @param badfilterDomains Domains permitted by the badfilter rule.
     *
     * @returns Target domains that stay and domains to exclude from them.
     */
    private static narrowDomains(
        targetDomains: readonly string[],
        badfilterDomains: readonly string[],
    ): { permittedDomains: string[]; excludedDomains: string[] } {
        const badfilterEntries = badfilterDomains.map(RuleBadfilter.normalizeForComparison);

        const permittedDomains = targetDomains.filter((targetDomain) => {
            const normalizedTarget = RuleBadfilter.normalizeForComparison(targetDomain);

            return !badfilterEntries.some(
                (badfilterDomain) => RuleBadfilter.isEntryUnder(normalizedTarget, badfilterDomain),
            );
        });

        // Build each scope once instead of expanding wildcard entries for every
        // pair: 100 wildcard entries on each side would otherwise compare
        // 175x175 expansions per pair.
        const badfilterScopes = badfilterEntries.map((entry) => (
            isRegexPattern(entry) ? null : RuleBadfilter.getOverlapScope(entry)
        ));
        const permittedScopes = new Map<string, DomainScope>();
        permittedDomains.forEach((targetDomain) => {
            const normalizedTarget = RuleBadfilter.normalizeForComparison(targetDomain);

            if (!isRegexPattern(normalizedTarget)) {
                permittedScopes.set(normalizedTarget, RuleBadfilter.getOverlapScope(normalizedTarget));
            }
        });

        const excludedDomains = badfilterDomains.filter((badfilterDomain, index) => {
            const normalizedBadfilter = badfilterEntries[index];
            const badfilterScope = badfilterScopes[index];

            // A regexp entry overlaps only an identically written entry.
            if (badfilterScope === null) {
                return permittedDomains.some(
                    (targetDomain) => RuleBadfilter.normalizeForComparison(targetDomain) === normalizedBadfilter,
                );
            }

            return permittedDomains.some((targetDomain) => {
                const targetScope = permittedScopes.get(
                    RuleBadfilter.normalizeForComparison(targetDomain),
                );

                return targetScope !== undefined
                    && RuleBadfilter.scopesOverlap(badfilterScope, targetScope);
            });
        });

        return {
            permittedDomains,
            excludedDomains: [...new Set(excludedDomains)],
        };
    }

    /**
     * Checks whether a badfilter regexp entry can match a domain that a kept
     * permitted entry covers in DNR.
     *
     * DNR matches `initiatorDomains` entries against the domain itself and its
     * subdomains, while MV2 tests the badfilter regexp against the request
     * domain. An anchored pattern that denotes one literal domain is compared
     * with that scope; any other pattern is assumed to match a kept domain,
     * because its full language cannot be compared with a DNR entry.
     *
     * @param regexpEntry Regexp entry from the badfilter `$domain` list.
     * @param keptEntries Permitted `$domain` entries that stay in the target.
     *
     * @returns True when the regexp can match a domain covered by a kept entry.
     */
    private static regexpCoversKeptEntry(regexpEntry: string, keptEntries: readonly string[]): boolean {
        const literalDomain = RuleBadfilter.getRegexpLiteralDomain(regexpEntry);

        // A pattern anchored at only one end, or not anchored at all, can match
        // part of a subdomain label, and a non-literal anchored pattern matches
        // more than one domain, so the subdomains of a kept entry cannot be
        // ruled out.
        if (literalDomain === null) {
            return true;
        }

        return keptEntries.some((entry) => {
            // A regexp or non-TLD wildcard entry is not representable in DNR,
            // so it is not part of the emitted rule's scope.
            const isNonTldWildcard = entry.includes(MASK_ANY_CHARACTER)
                && !entry.endsWith(WILDCARD_TLD_SUFFIX);
            if (isRegexPattern(entry) || isNonTldWildcard) {
                return false;
            }

            if (entry.endsWith(WILDCARD_TLD_SUFFIX)) {
                const prefix = entry.slice(0, -WILDCARD_TLD_SUFFIX.length).toLowerCase();

                return POPULAR_TLDS.some((tld) => {
                    const expanded = `${prefix}.${tld}`;

                    return literalDomain === expanded || literalDomain.endsWith(`.${expanded}`);
                });
            }

            const normalizedEntry = entry.toLowerCase();

            return literalDomain === normalizedEntry || literalDomain.endsWith(`.${normalizedEntry}`);
        });
    }

    /**
     * Returns the literal domain of a fully anchored regexp entry.
     *
     * @param regexpEntry Regexp entry from the badfilter `$domain` list.
     *
     * @returns The literal domain in lower case, or `null` when the pattern is
     *   not a fully anchored literal domain.
     */
    private static getRegexpLiteralDomain(regexpEntry: string): string | null {
        const body = regexpEntry.slice(1, -1);

        if (!body.startsWith('^') || !body.endsWith('$')) {
            return null;
        }

        return getLiteralDomain(body.slice(1, -1));
    }

    /**
     * Checks whether any of the given badfilter regexp entries may match a
     * domain that the kept permitted entries cover in DNR.
     *
     * A fully anchored literal regexp that only covers an already excluded
     * domain does not need to drop the rule, because DNR can represent that
     * exclusion. Unanchored and non-literal patterns stay conservative.
     *
     * @param regexpEntries Regexp entries from the applied badfilters.
     * @param keptEntries Permitted `$domain` entries that stay in the target.
     * @param excludedEntries Domains that the narrowed rule already excludes.
     *
     * @returns True when a regexp may match a kept domain that is not excluded.
     */
    public static regexpEntriesCoverKeptEntries(
        regexpEntries: readonly string[],
        keptEntries: readonly string[] | null,
        excludedEntries: readonly string[] = [],
    ): boolean {
        if (keptEntries === null || keptEntries.length === 0) {
            return false;
        }

        const normalizedExclusions = excludedEntries.map(RuleBadfilter.normalizeForComparison);

        return regexpEntries.some((regexp) => {
            if (!RuleBadfilter.regexpCoversKeptEntry(regexp, keptEntries)) {
                return false;
            }

            const literalDomain = RuleBadfilter.getRegexpLiteralDomain(regexp);

            if (literalDomain === null) {
                return true;
            }

            return !normalizedExclusions.some(
                (exclusion) => RuleBadfilter.isEntryUnder(literalDomain, exclusion),
            );
        });
    }

    /**
     * Builds the overlap scope of a non-regexp `$domain` entry.
     *
     * A wildcard TLD entry is expanded with {@link POPULAR_TLDS}, the same list
     * that `RegularRuleConverter.prepareDeclarativeDomains` uses for the
     * declarative condition. The entry is expanded once, and the expansions,
     * their set and all their label-boundary suffixes are reused for every
     * comparison in the same narrowing pass.
     *
     * @param entry Normalized domain entry.
     *
     * @returns Domains that the entry covers and their suffix sets.
     */
    private static getOverlapScope(entry: string): DomainScope {
        const expansions = RuleBadfilter.expandWildcardTld(entry);
        const suffixes: string[] = [];

        expansions.forEach((domain) => {
            suffixes.push(...RuleBadfilter.getDomainSuffixes(domain));
        });

        return {
            expansions,
            expansionSet: new Set(expansions),
            suffixSet: new Set(suffixes),
            suffixes,
        };
    }

    /**
     * Returns the domain itself and every parent domain at a label boundary.
     *
     * @param domain Domain name.
     *
     * @returns Suffix domains of `domain`.
     */
    private static getDomainSuffixes(domain: string): string[] {
        const suffixes: string[] = [];
        let current = domain;

        while (true) {
            suffixes.push(current);

            const separator = current.indexOf('.');
            if (separator === -1) {
                break;
            }

            current = current.slice(separator + 1);
        }

        return suffixes;
    }

    /**
     * Checks whether two precomputed scopes cover at least one common domain.
     *
     * A first expansion that is a suffix of a second expansion means that the
     * first domain is under the second one; the reverse direction checks the
     * suffixes of the first scope against the second expansion set.
     *
     * @param first First scope.
     * @param second Second scope.
     *
     * @returns True when the scopes overlap.
     */
    private static scopesOverlap(first: DomainScope, second: DomainScope): boolean {
        return first.expansions.some((domain) => second.suffixSet.has(domain))
            || first.suffixes.some((suffix) => second.expansionSet.has(suffix));
    }

    /**
     * Expands a wildcard TLD entry to the popular TLD list, or returns the entry
     * itself.
     *
     * @param entry Domain entry.
     *
     * @returns Domains that represent the entry in DNR.
     */
    private static expandWildcardTld(entry: string): string[] {
        if (!entry.endsWith(WILDCARD_TLD_SUFFIX)) {
            return [entry];
        }

        const prefix = entry.slice(0, -WILDCARD_TLD_SUFFIX.length);

        return POPULAR_TLDS.map((tld) => `${prefix}.${tld}`);
    }

    /**
     * Checks whether `parent` covers every domain that `child` matches.
     *
     * A plain domain covers itself and its subdomains. A wildcard TLD entry is
     * expanded with {@link POPULAR_TLDS}, the same list that
     * `RegularRuleConverter.prepareDeclarativeDomains` uses for
     * `initiatorDomains`, so the check matches the converted rule. A regexp
     * entry covers only an identically written entry.
     *
     * @param child Domain entry to check.
     * @param parent Domain entry that may cover it.
     *
     * @returns True when `parent` covers `child`.
     */
    private static isEntryUnder(child: string, parent: string): boolean {
        if (isRegexPattern(child) || isRegexPattern(parent)) {
            return child === parent;
        }

        if (parent.endsWith(WILDCARD_TLD_SUFFIX)) {
            const prefix = parent.slice(0, -WILDCARD_TLD_SUFFIX.length);

            if (child.endsWith(WILDCARD_TLD_SUFFIX)) {
                return child === parent || child.endsWith(`.${parent}`);
            }

            return POPULAR_TLDS.some((tld) => {
                const expanded = `${prefix}.${tld}`;

                return child === expanded || child.endsWith(`.${expanded}`);
            });
        }

        // A wildcard covers many TLDs, so a plain parent cannot cover it.
        if (child.endsWith(WILDCARD_TLD_SUFFIX)) {
            return false;
        }

        return child === parent || child.endsWith(`.${parent}`);
    }

    /**
     * Brings a domain entry to the form used by the `$badfilter` comparison:
     * domain names are case-insensitive, while regexp patterns are compared as
     * written.
     *
     * @param domain Domain entry.
     *
     * @returns Domain entry to compare.
     */
    private static normalizeForComparison(domain: string): string {
        return isRegexPattern(domain) ? domain : DomainUtils.lowercaseDomain(domain);
    }
}
