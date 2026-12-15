import { CanonicalField, type CanonicalRecord, CanonicalSentinel } from './canon';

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
 * Values supplied to the initial explainers.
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
 * Initial narrow explainers run before later clustering.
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
        if (context.reference !== ReferenceKind.Ubo
            || context.field !== CanonicalField.ScrArgs
            || /(["'])[^"']*\\,[^"']*\1/u.test(context.input)) {
            return false;
        }
        return Explainers.equalAfterCommaUnescape(context.left, context.right);
    }

    /**
     * Recursively compares scriptlet arguments after removing separator escapes.
     *
     * @param left Reference value.
     * @param right Candidate value.
     *
     * @returns Whether at least one escape explains the complete difference.
     */
    private static equalAfterCommaUnescape(left: unknown, right: unknown): boolean {
        if (typeof left === 'string' && typeof right === 'string') {
            return right.includes('\\,') && left === right.replaceAll('\\,', ',');
        }
        if (Array.isArray(left) && Array.isArray(right) && left.length === right.length) {
            let changed = false;
            for (let index = 0; index < left.length; index += 1) {
                const a = left[index];
                const b = right[index];
                if (Explainers.equalAfterCommaUnescape(a, b)) {
                    changed = true;
                } else if (!Explainers.jsonEqual(a, b)) {
                    return false;
                }
            }
            return changed;
        }
        return false;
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
            || !/\$(?:script|image|stylesheet|font|media|document|subdocument|xmlhttprequest|third-party)\b/u
                .test(context.input)) {
            return false;
        }
        return context.left === `${context.right}$` || context.right === `${context.left}$`;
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
            && values.has('elemhide')
            && values.has('css')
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
        return context.field === CanonicalField.CosSeparator
            && values.has('##')
            && values.has('$$')
            && (context.input.includes('$$') || context.input.includes('##^'));
    }

    /**
     * Checks domain lists whose sole difference is CoreLibs set ordering.
     *
     * @param context Difference context.
     *
     * @returns Whether the explainer applies.
     */
    private static domainsAsSet(context: ExplainerContext): boolean {
        return context.reference === ReferenceKind.CoreLibs
            && (context.field === CanonicalField.CosDomains || context.field === CanonicalField.NetDomainLists)
            && Array.isArray(context.left)
            && Array.isArray(context.right)
            && Explainers.setKey(context.left) === Explainers.setKey(context.right)
            && !Explainers.jsonEqual(context.left, context.right);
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
                    .includes(String(modifier[0]))));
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
            if (Array.isArray(entry) && Array.isArray(entry[1])) {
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
