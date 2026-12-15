import { describe, expect, it } from 'vitest';

import { CanonicalField, CanonicalRecords } from '../../scripts/differential/canon';
import {
    DifferenceClass,
    ExplainerName,
    Explainers,
    ReferenceKind,
} from '../../scripts/differential/explainers';
import { REFERENCE_HIERARCHY, ReferenceSyntax } from '../../scripts/differential/reference';

const context = (
    field: CanonicalField,
    left: unknown,
    right: unknown,
    input: string,
    reference = ReferenceKind.Ubo,
) => ({
    field,
    left,
    right,
    input,
    reference,
    leftRecord: CanonicalRecords.blank(),
    rightRecord: CanonicalRecords.blank(),
});

describe('reference hierarchy and difference classes', () => {
    it('orders documentation, behavior, and contract references for each syntax', () => {
        expect(REFERENCE_HIERARCHY[ReferenceSyntax.AdGuard]).toHaveLength(3);
        expect(REFERENCE_HIERARCHY[ReferenceSyntax.Ubo]).toHaveLength(3);
        expect(REFERENCE_HIERARCHY[ReferenceSyntax.Abp]).toHaveLength(1);
        expect(REFERENCE_HIERARCHY[ReferenceSyntax.Shared][0]).toEqual(
            REFERENCE_HIERARCHY[ReferenceSyntax.AdGuard][0],
        );
        expect(Object.values(DifferenceClass)).toEqual(expect.arrayContaining([
            DifferenceClass.AgtreeDefect,
            DifferenceClass.ReferenceDefect,
            DifferenceClass.AdguardSpecific,
            DifferenceClass.UboSpecific,
            DifferenceClass.AbpSpecific,
            DifferenceClass.NormalizationDifference,
            DifferenceClass.ValidationResponsibility,
            DifferenceClass.Unsupported,
            DifferenceClass.NonComparable,
            DifferenceClass.Ambiguous,
            DifferenceClass.NewUpstreamSyntax,
            DifferenceClass.ListDefect,
        ]));
    });
});

describe('initial explainers', () => {
    it('explains uBO comma unescaping only in unquoted scriptlet arguments', () => {
        const result = Explainers.explain(context(
            CanonicalField.ScrArgs,
            ['foo', 'a,b'],
            ['foo', 'a\\,b'],
            String.raw`example.com##+js(foo, a\,b)`,
        ));

        expect(result).toMatchObject({
            name: ExplainerName.UboUnescapesCommaInUnquotedArgs,
            class: DifferenceClass.NormalizationDifference,
        });
        expect(Explainers.explain(context(
            CanonicalField.ScrArgs,
            ['foo', 'a,b'],
            ['foo', 'a\\,b'],
            String.raw`example.com##+js(foo, "a\,b")`,
        ))).toBeNull();
    });

    it('explains the uBO known-option dollar anchor heuristic', () => {
        const result = Explainers.explain(context(
            CanonicalField.NetPattern,
            '||example.com^',
            '||example.com^$',
            '||example.com^$script',
        ));

        expect(result).toMatchObject({
            name: ExplainerName.UboKnownOptionDollarAnchor,
            class: DifferenceClass.UboSpecific,
        });
    });

    it('explains uBO style actions represented as AGTree CSS rules', () => {
        const result = Explainers.explain(context(
            CanonicalField.Subtype,
            'elemhide',
            'css',
            'example.com##.advert:style(color: red)',
        ));

        expect(result).toMatchObject({
            name: ExplainerName.UboStyleActionModel,
            class: DifferenceClass.UboSpecific,
        });
    });

    it('explains the AdGuard HTML filtering separator', () => {
        const result = Explainers.explain(context(
            CanonicalField.CosSeparator,
            '##',
            '$$',
            'example.com$$script[tag-content="example"]',
        ));

        expect(result).toMatchObject({
            name: ExplainerName.AdguardHtmlFilteringSeparator,
            class: DifferenceClass.AdguardSpecific,
        });
    });

    it('explains CoreLibs domain sets only when order is the sole difference', () => {
        const left = [['example.com', false], ['example.org', true]];
        const right = [['example.org', true], ['example.com', false]];
        const result = Explainers.explain(context(
            CanonicalField.CosDomains,
            left,
            right,
            'example.com,~example.org##.advert',
            ReferenceKind.CoreLibs,
        ));

        expect(result).toMatchObject({
            name: ExplainerName.DomainsAsSet,
            class: DifferenceClass.NormalizationDifference,
        });
        expect(Explainers.explain(context(
            CanonicalField.CosDomains,
            left,
            right,
            'example.com,~example.org##.advert',
            ReferenceKind.Ubo,
        ))).toBeNull();
    });

    it('explains content types implied by policy modifiers', () => {
        const input = '@@||example.com^$elemhide';
        const leftRecord = CanonicalRecords.blank();
        const rightRecord = CanonicalRecords.blank();
        rightRecord[CanonicalField.NetModifiers] = [['elemhide', false, null]];
        const result = Explainers.explain({
            ...context(
                CanonicalField.NetTypes,
                ['document'],
                [],
                input,
                ReferenceKind.CoreLibs,
            ),
            leftRecord,
            rightRecord,
        });

        expect(result).toMatchObject({
            name: ExplainerName.ImpliedContentTypes,
            class: DifferenceClass.ValidationResponsibility,
        });
    });

    it('explains cosmetic domains merged into a CoreLibs domain modifier', () => {
        const leftRecord = CanonicalRecords.blank();
        const rightRecord = CanonicalRecords.blank();
        leftRecord[CanonicalField.CosDomains] = [['example.com', false], ['example.org', true]];
        rightRecord[CanonicalField.CosDomains] = [['example.com', false]];
        rightRecord[CanonicalField.NetDomainLists] = [
            ['domain', [['example.org', true]]],
        ];
        const result = Explainers.explain({
            ...context(
                CanonicalField.CosDomains,
                leftRecord[CanonicalField.CosDomains],
                rightRecord[CanonicalField.CosDomains],
                'example.com##.advert',
                ReferenceKind.CoreLibs,
            ),
            leftRecord,
            rightRecord,
        });

        expect(result).toMatchObject({
            name: ExplainerName.CosmeticDomainModifierMerged,
            class: DifferenceClass.NormalizationDifference,
        });
    });
});
