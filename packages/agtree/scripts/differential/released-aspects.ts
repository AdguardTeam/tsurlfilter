import { isDeepStrictEqual } from 'node:util';

import { AdapterAspect } from './adapter';
import { type ReleasedConversion, type ReleasedDetails, ReleasedVerdict } from './adapters/agtree-released';

/**
 * One released aspect that is compared in addition to the canonical fields.
 */
export interface ReleasedAspect {
    /**
     * Aspect name stored in registry matches.
     */
    readonly aspect: AdapterAspect;

    /**
     * Aspect-specific field name stored in registry matches.
     */
    readonly field: string;

    /**
     * Reads the aspect value from one detail record.
     *
     * @param details Released or workspace detail record.
     *
     * @returns Aspect value.
     */
    readonly value: (details: ReleasedDetails) => unknown;

    /**
     * Compares two aspect values. The default is deep equality.
     *
     * @param left Reference value.
     * @param right Candidate value.
     *
     * @returns Whether the values are equal.
     */
    readonly equal?: (left: unknown, right: unknown) => boolean;
}

/**
 * One released aspect whose reference and candidate values differ.
 */
export interface ReleasedAspectDifference {
    /**
     * Aspect name.
     */
    readonly aspect: AdapterAspect;

    /**
     * Aspect-specific field name.
     */
    readonly field: string;

    /**
     * Reference value.
     */
    readonly left: unknown;

    /**
     * Candidate value.
     */
    readonly right: unknown;
}

/**
 * Descriptors and comparison of the non-canonical released aspects.
 */
export class ReleasedAspects {
    /**
     * Compared aspects in stable order. The verdict is first.
     */
    public static readonly all: readonly ReleasedAspect[] = [
        {
            aspect: AdapterAspect.Verdict,
            field: 'released.verdict',
            value: (details) => details.verdict,
        },
        {
            aspect: AdapterAspect.Type,
            field: 'released.type',
            value: (details) => details.type,
        },
        {
            aspect: AdapterAspect.Syntax,
            field: 'released.syntax',
            value: (details) => details.syntax,
        },
        {
            aspect: AdapterAspect.Facts,
            field: 'released.facts',
            value: (details) => details.facts,
        },
        {
            aspect: AdapterAspect.Text,
            field: 'released.text',
            value: (details) => details.generated,
        },
        {
            aspect: AdapterAspect.Conversion,
            field: 'released.conversion.adg',
            value: (details) => details.conversions.adg,
            equal: ReleasedAspects.equalConversions,
        },
        {
            aspect: AdapterAspect.Conversion,
            field: 'released.conversion.ubo',
            value: (details) => details.conversions.ubo,
            equal: ReleasedAspects.equalConversions,
        },
    ];

    /**
     * Lists the differing aspects of one input.
     *
     * A different verdict hides all other aspects, and a rule that both sides reject has no other aspects.
     *
     * @param left Reference details.
     * @param right Candidate details.
     *
     * @returns Differing aspects in stable order.
     */
    public static differences(left: ReleasedDetails, right: ReleasedDetails): ReleasedAspectDifference[] {
        const [verdict, ...others] = ReleasedAspects.all;
        let compared: readonly ReleasedAspect[] = others;
        if (left.verdict !== right.verdict) {
            compared = [verdict];
        } else if (left.verdict !== ReleasedVerdict.Accepted) {
            compared = [];
        }
        return compared
            .map((aspect) => ({
                descriptor: aspect,
                left: aspect.value(left),
                right: aspect.value(right),
            }))
            .filter((values) => !(values.descriptor.equal ?? isDeepStrictEqual)(values.left, values.right))
            .map((values) => ({
                aspect: values.descriptor.aspect,
                field: values.descriptor.field,
                left: values.left,
                right: values.right,
            }));
    }

    /**
     * Compares conversion status, forms, and form count. Error texts are diagnostics and are not compared.
     *
     * @param left Reference conversion.
     * @param right Candidate conversion.
     *
     * @returns Whether both conversions have the same outcome.
     */
    private static equalConversions(left: unknown, right: unknown): boolean {
        const a = left as ReleasedConversion;
        const b = right as ReleasedConversion;
        return a.status === b.status
            && a.formCount === b.formCount
            && isDeepStrictEqual(a.forms, b.forms);
    }
}
