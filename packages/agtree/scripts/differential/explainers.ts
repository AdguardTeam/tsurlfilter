import { CosmeticRuleSeparator } from '../../src';

import {
    CanonicalField,
    type CanonicalModifier,
    type CanonicalRecord,
    CanonicalSentinel,
    CanonicalSubtype,
    DomainModifierName,
} from './canon';

/**
 * Observed uBO option names and aliases for the pinned reference behavior.
 *
 * Enumerated from the public nodeTypeFromOptionName export of parser commit
 * 0dced17d5f776279ec0e7084bc657e36099efdb9. A sandboxed runtime probe checked
 * all 67 names in plain and negated forms across 268 parsing cases. The empty
 * export key is excluded because it is not an option name. This is observed
 * name data, not copied parser source.
 */
const UBO_PINNED_OPTIONS = new Set([
    '1p',
    'first-party',
    'strict1p',
    'strict-first-party',
    '3p',
    'third-party',
    'strict3p',
    'strict-third-party',
    'all',
    'badfilter',
    'cname',
    'csp',
    'css',
    'stylesheet',
    'denyallow',
    'doc',
    'document',
    'ehide',
    'elemhide',
    'empty',
    'font',
    'frame',
    'subdocument',
    'from',
    'domain',
    'genericblock',
    'ghide',
    'generichide',
    'image',
    'important',
    'inline-font',
    'inline-script',
    'ipaddress',
    'match-case',
    'media',
    'method',
    'mp4',
    '_',
    'object',
    'object-subrequest',
    'other',
    'permissions',
    'ping',
    'beacon',
    'popunder',
    'popup',
    'reason',
    'redirect',
    'rewrite',
    'redirect-rule',
    'removeparam',
    'replace',
    'queryprune',
    'requestheader',
    'responseheader',
    'header',
    'script',
    'shide',
    'specifichide',
    'to',
    'top',
    'urlskip',
    'uritransform',
    'xhr',
    'xmlhttprequest',
    'webrtc',
    'websocket',
]);

/**
 * Difference classes assigned to explained discrepancies.
 */
export enum DifferenceClass {
    AgtreeDefect = 'agtree-defect',
    ReferenceDefect = 'reference-defect',
    AdguardSpecific = 'adguard-specific',
    UboSpecific = 'ubo-specific',
    AbpSpecific = 'abp-specific',
    NormalizationDifference = 'normalization-difference',
    ValidationResponsibility = 'validation-responsibility',
    Unsupported = 'unsupported',
    NonComparable = 'non-comparable',
    Ambiguous = 'ambiguous',
    NewUpstreamSyntax = 'new-upstream-syntax',
    ListDefect = 'list-defect',
}

/**
 * Reference implementation associated with a comparison.
 */
export enum ReferenceKind {
    Ubo = 'ubo',
    CoreLibs = 'corelibs',
    Released = 'released',
}

/**
 * Named equivalence and representation explainers.
 */
export enum ExplainerName {
    UboUnescapesCommaInUnquotedArgs = 'ubo-unescapes-comma-in-unquoted-args',
    UboKnownOptionDollarAnchor = 'ubo-known-option-dollar-anchor',
    UboStyleActionModel = 'ubo-style-action-model',
    AdguardHtmlFilteringSeparator = 'adguard-html-filtering-separator',
    DomainsAsSet = 'domains-as-set',
    ImpliedContentTypes = 'implied-content-types',
    CosmeticDomainModifierMerged = 'cosmetic-domain-modifier-merged',
}

/**
 * Comparison context supplied to an explainer.
 */
export interface ExplainerContext {
    /**
     * Differing canonical field.
     */
    readonly field: CanonicalField;

    /**
     * Reference field value.
     */
    readonly left: unknown;

    /**
     * Candidate field value.
     */
    readonly right: unknown;

    /**
     * Original input line.
     */
    readonly input: string;

    /**
     * Reference implementation.
     */
    readonly reference: ReferenceKind;

    /**
     * Full reference record.
     */
    readonly leftRecord: CanonicalRecord;

    /**
     * Full candidate record.
     */
    readonly rightRecord: CanonicalRecord;
}

/**
 * One explained difference.
 */
export interface Explanation {
    /**
     * Explainer name.
     */
    readonly name: ExplainerName;

    /**
     * Difference class.
     */
    readonly class: DifferenceClass;

    /**
     * Explained canonical field.
     */
    readonly field: CanonicalField;
}

/**
 * Explains individual discrepancies with named explainers.
 */
export class Explainers {
    /**
     * Finds the first explainer that covers a value pair.
     *
     * @param context Difference context.
     *
     * @returns An explanation, or null when the difference remains unexplained.
     */
    public static explain(context: ExplainerContext): Explanation | null {
        if (Explainers.uboUnescapesComma(context)) {
            return Explainers.result(
                ExplainerName.UboUnescapesCommaInUnquotedArgs,
                DifferenceClass.NormalizationDifference,
                context.field,
            );
        }
        if (Explainers.uboKnownOptionDollarAnchor(context)) {
            return Explainers.result(
                ExplainerName.UboKnownOptionDollarAnchor,
                DifferenceClass.UboSpecific,
                context.field,
            );
        }
        if (Explainers.uboStyleActionModel(context)) {
            return Explainers.result(
                ExplainerName.UboStyleActionModel,
                DifferenceClass.UboSpecific,
                context.field,
            );
        }
        if (Explainers.adguardHtmlFilteringSeparator(context)) {
            return Explainers.result(
                ExplainerName.AdguardHtmlFilteringSeparator,
                DifferenceClass.AdguardSpecific,
                context.field,
            );
        }
        if (Explainers.domainsAsSet(context)) {
            return Explainers.result(
                ExplainerName.DomainsAsSet,
                DifferenceClass.NormalizationDifference,
                context.field,
            );
        }
        if (Explainers.impliedContentTypes(context)) {
            return Explainers.result(
                ExplainerName.ImpliedContentTypes,
                DifferenceClass.ValidationResponsibility,
                context.field,
            );
        }
        if (Explainers.cosmeticDomainModifierMerged(context)) {
            return Explainers.result(
                ExplainerName.CosmeticDomainModifierMerged,
                DifferenceClass.NormalizationDifference,
                context.field,
            );
        }
        return null;
    }

    /**
     * Creates an explanation result.
     *
     * @param name Explainer name.
     * @param differenceClass Difference class.
     * @param field Canonical field.
     *
     * @returns Explanation.
     */
    private static result(
        name: ExplainerName,
        differenceClass: DifferenceClass,
        field: CanonicalField,
    ): Explanation {
        return { name, class: differenceClass, field };
    }

    /**
     * Checks for escaped commas removed by uBO in unquoted arguments.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static uboUnescapesComma(context: ExplainerContext): boolean {
        if (context.reference !== ReferenceKind.Ubo || context.field !== CanonicalField.ScrArgs) {
            return false;
        }
        const quotes = context.rightRecord[CanonicalField.ScrQuotes];
        const raw = context.rightRecord[CanonicalField.ScrArgsRaw];
        if (!Array.isArray(quotes) || !Array.isArray(raw)) {
            return false;
        }
        return Explainers.equalAfterCommaUnescape(context.left, context.right, quotes, raw);
    }

    /**
     * Recursively compares scriptlet arguments using per-argument source metadata.
     *
     * @param left Reference value.
     * @param right Candidate value.
     * @param quotes Candidate quote metadata.
     * @param raw Candidate raw argument metadata.
     *
     * @returns Whether at least one unquoted escape explains the complete difference.
     */
    private static equalAfterCommaUnescape(
        left: unknown,
        right: unknown,
        quotes: unknown,
        raw: unknown,
    ): boolean {
        if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
            return false;
        }
        if (!Array.isArray(quotes) || !Array.isArray(raw)
            || quotes.length !== left.length || raw.length !== left.length) {
            return false;
        }
        let changed = false;
        for (let index = 0; index < left.length; index += 1) {
            const a = left[index];
            const b = right[index];
            if ((a === '' && b === null) || (a === null && b === '')) {
                continue;
            }
            if (Explainers.jsonEqual(a, b)) {
                continue;
            }
            if (Array.isArray(a) || Array.isArray(b)) {
                if (!Explainers.equalAfterCommaUnescape(a, b, quotes[index], raw[index])) {
                    return false;
                }
                changed = true;
                continue;
            }
            const rawArgument = raw[index];
            if (typeof a !== 'string'
                || typeof b !== 'string'
                || quotes[index] !== ''
                || typeof rawArgument !== 'string'
                || rawArgument !== b
                || rawArgument.startsWith('"')
                || rawArgument.startsWith("'")
                || rawArgument.startsWith('`')
                || !b.includes('\\,')
                || a !== b.replaceAll('\\,', ',')) {
                return false;
            }
            changed = true;
        }
        return changed;
    }

    /**
     * Checks the uBO known-option dollar anchor heuristic.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static uboKnownOptionDollarAnchor(context: ExplainerContext): boolean {
        if (context.reference !== ReferenceKind.Ubo
            || context.field !== CanonicalField.NetPattern
            || typeof context.left !== 'string'
            || typeof context.right !== 'string'
            || (context.left !== `${context.right}$` && context.right !== `${context.left}$`)) {
            return false;
        }
        const firstModifier = Explainers.firstModifier(context);
        return firstModifier !== null && UBO_PINNED_OPTIONS.has(firstModifier[0].toLowerCase());
    }

    /**
     * Gets the first ordered modifier without resolving aliases or negation.
     *
     * @param context Difference context.
     *
     * @returns First modifier or null.
     */
    private static firstModifier(context: ExplainerContext): CanonicalModifier | null {
        for (const record of [context.rightRecord, context.leftRecord]) {
            const modifiers = record[CanonicalField.NetModifiers];
            if (Array.isArray(modifiers) && modifiers.length > 0) {
                return modifiers[0];
            }
        }
        return null;
    }

    /**
     * Checks the uBO style action and AGTree CSS subtype models.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static uboStyleActionModel(context: ExplainerContext): boolean {
        const values = new Set([context.left, context.right]);
        return context.reference === ReferenceKind.Ubo
            && context.field === CanonicalField.Subtype
            && values.has(CanonicalSubtype.Elemhide)
            && values.has(CanonicalSubtype.Css)
            && /:(?:style|remove)\(/u.test(context.input);
    }

    /**
     * Checks equivalent AdGuard and uBO HTML filtering separators.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static adguardHtmlFilteringSeparator(context: ExplainerContext): boolean {
        const values = new Set([context.left, context.right]);
        const standardPair = values.has(CosmeticRuleSeparator.ElementHiding)
            && values.has(CosmeticRuleSeparator.AdgHtmlFiltering)
            && (context.input.includes(CosmeticRuleSeparator.AdgHtmlFiltering)
                || context.input.includes(`${CosmeticRuleSeparator.ElementHiding}^`));
        const exceptionPair = values.has(CosmeticRuleSeparator.ElementHidingException)
            && values.has(CosmeticRuleSeparator.AdgHtmlFilteringException)
            && (context.input.includes(CosmeticRuleSeparator.AdgHtmlFilteringException)
                || context.input.includes(`${CosmeticRuleSeparator.ElementHidingException}^`));
        return context.reference === ReferenceKind.CoreLibs
            && context.field === CanonicalField.CosSeparator
            && (standardPair || exceptionPair);
    }

    /**
     * Checks domain lists whose sole difference is CoreLibs set ordering.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static domainsAsSet(context: ExplainerContext): boolean {
        if (context.reference !== ReferenceKind.CoreLibs
            || !Array.isArray(context.left)
            || !Array.isArray(context.right)
            || Explainers.jsonEqual(context.left, context.right)) {
            return false;
        }
        if (context.field === CanonicalField.CosDomains) {
            return Explainers.setKey(context.left) === Explainers.setKey(context.right);
        }
        if (context.field !== CanonicalField.NetDomainLists
            || context.left.length !== context.right.length) {
            return false;
        }
        const { right } = context;
        return context.left.every((entry, index) => {
            const other = right[index];
            if (!Array.isArray(entry) || !Array.isArray(other)
                || entry.length !== 2 || other.length !== 2
                || entry[0] !== other[0]) {
                return false;
            }
            if (Array.isArray(entry[1]) && Array.isArray(other[1])) {
                return Explainers.setKey(entry[1]) === Explainers.setKey(other[1]);
            }
            return Explainers.jsonEqual(entry[1], other[1]);
        });
    }

    /**
     * Checks semantic content types implied by policy modifiers.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static impliedContentTypes(context: ExplainerContext): boolean {
        if (context.reference !== ReferenceKind.CoreLibs
            || context.field !== CanonicalField.NetTypes
            || !Array.isArray(context.left)
            || !Array.isArray(context.right)) {
            return false;
        }
        const modifiers = [
            context.leftRecord[CanonicalField.NetModifiers],
            context.rightRecord[CanonicalField.NetModifiers],
        ];
        const hasPolicyModifier = modifiers.some((value) => Array.isArray(value)
            && value.some((modifier) => Array.isArray(modifier)
                && ['elemhide', 'generichide', 'genericblock', 'jsinject', 'content', 'urlblock', 'extension']
                    .includes(String(modifier[0]).toLowerCase())));
        const left = new Set(context.left);
        const right = new Set(context.right);
        const changed = [...left, ...right].filter((value, index, all) => (
            all.indexOf(value) === index && left.has(value) !== right.has(value)
        ));
        return hasPolicyModifier
            && changed.length > 0
            && changed.every((value) => value === 'document' || value === 'subdocument');
    }

    /**
     * Checks cosmetic domains merged into a CoreLibs domain modifier.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static cosmeticDomainModifierMerged(context: ExplainerContext): boolean {
        if (context.reference !== ReferenceKind.CoreLibs
            || context.field !== CanonicalField.CosDomains
            || !Array.isArray(context.left)
            || !Array.isArray(context.right)) {
            return false;
        }
        const domainLists = context.rightRecord[CanonicalField.NetDomainLists];
        if (!Array.isArray(domainLists)) {
            return false;
        }
        const merged = [...context.right];
        for (const entry of domainLists) {
            if (Array.isArray(entry)
                && typeof entry[0] === 'string'
                && entry[0].toLowerCase() === DomainModifierName.Domain
                && Array.isArray(entry[1])) {
                merged.push(...entry[1]);
            }
        }
        return merged.length > context.right.length
            && Explainers.setKey(context.left) === Explainers.setKey(merged);
    }

    /**
     * Creates a stable set key without changing the compared values.
     *
     * @param value Domain value.
     *
     * @returns Sorted serialization.
     */
    private static setKey(value: unknown[]): string {
        return value.map((item) => JSON.stringify(item)).sort().join('\n');
    }

    /**
     * Compares JSON-like values.
     *
     * @param left Reference value.
     * @param right Candidate value.
     *
     * @returns Whether the values are equal.
     */
    private static jsonEqual(left: unknown, right: unknown): boolean {
        if (left === CanonicalSentinel.NotExposed || right === CanonicalSentinel.NotExposed) {
            return false;
        }
        return JSON.stringify(left) === JSON.stringify(right);
    }
}
