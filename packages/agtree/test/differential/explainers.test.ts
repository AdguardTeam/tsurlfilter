import { describe, expect, it } from 'vitest';

import { agtreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import {
    CanonicalField,
    type CanonicalRecord,
    CanonicalRecords,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import {
    DifferenceClass,
    ExplainerName,
    Explainers,
    ReferenceKind,
} from '../../scripts/differential/explainers';
import { CosmeticRuleSeparator } from '../../src/nodes';

// Observed through the pinned parser's public option-name export at 0dced17d.
const PINNED_OPTIONS = [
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
] as const;

const PINNED_OPTIONS_AND_NEGATIONS = PINNED_OPTIONS.flatMap((name) => [name, `~${name}`]);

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

const scriptletContext = (input: string, referenceArgs: CanonicalRecord[CanonicalField.ScrArgs]) => {
    const rightRecord = agtreeAstAdapter.toCanonical([input])[0];
    return {
        ...context(
            CanonicalField.ScrArgs,
            referenceArgs,
            rightRecord[CanonicalField.ScrArgs],
            input,
        ),
        rightRecord,
    };
};

const knownOptionContext = (option: string) => {
    const input = `||example.com^$${option}`;
    const rightRecord = agtreeAstAdapter.toCanonical([input])[0];
    return {
        ...context(
            CanonicalField.NetPattern,
            '||example.com^',
            '||example.com^$',
            input,
        ),
        rightRecord,
    };
};

describe('named explainers', () => {
    it('uses per-argument metadata for uBO comma unescaping', () => {
        const unquoted = scriptletContext(
            String.raw`example.com##+js(foo, a\,b)`,
            ['foo', 'a,b'],
        );
        expect(Explainers.explain(unquoted)).toMatchObject({
            name: ExplainerName.UboUnescapesCommaInUnquotedArgs,
            class: DifferenceClass.NormalizationDifference,
        });

        const mixed = scriptletContext(
            String.raw`example.com##+js(foo, "quoted\,value", unquoted\,value)`,
            ['foo', 'quoted\\,value', 'unquoted,value'],
        );
        expect(Explainers.explain(mixed)).toMatchObject({
            name: ExplainerName.UboUnescapesCommaInUnquotedArgs,
        });

        const quotedOnly = scriptletContext(
            String.raw`example.com##+js(foo, "quoted\,value")`,
            ['foo', 'quoted,value'],
        );
        expect(Explainers.explain(quotedOnly)).toBeNull();
    });

    it('applies null-slot equivalence without counting it as the comma change', () => {
        const mixed = scriptletContext(
            String.raw`example.com##+js(foo, a\,b, , c\,d)`,
            ['foo', 'a,b', '', 'c,d'],
        );
        expect(Explainers.explain(mixed)).toMatchObject({
            name: ExplainerName.UboUnescapesCommaInUnquotedArgs,
        });

        const emptySlotOnly = scriptletContext(
            'example.com##+js(foo, , bar)',
            ['foo', '', 'bar'],
        );
        expect(Explainers.explain(emptySlotOnly)).toBeNull();
    });

    it('requires scriptlet quote and raw-argument metadata for comma unescaping', () => {
        expect(Explainers.explain(context(
            CanonicalField.ScrArgs,
            ['foo', 'a,b'],
            ['foo', 'a\\,b'],
            String.raw`example.com##+js(foo, a\,b)`,
        ))).toBeNull();
    });

    it('explains the uBO known-option dollar anchor heuristic', () => {
        const result = Explainers.explain(knownOptionContext('script'));

        expect(result).toMatchObject({
            name: ExplainerName.UboKnownOptionDollarAnchor,
            class: DifferenceClass.UboSpecific,
        });
    });

    it.each(['SCRIPT', 'Script'])('explains the uBO dollar-anchor heuristic for uppercase %s', (option) => {
        const inputContext = knownOptionContext(option);

        expect(inputContext.rightRecord[CanonicalField.NetModifiers]).toEqual([[option, false, null]]);
        expect(Explainers.explain(inputContext)).toMatchObject({
            name: ExplainerName.UboKnownOptionDollarAnchor,
            class: DifferenceClass.UboSpecific,
        });
    });

    it.each(PINNED_OPTIONS_AND_NEGATIONS)('recognizes every observed pinned option or alias: %s', (option) => {
        expect(Explainers.explain(knownOptionContext(option))).toMatchObject({
            name: ExplainerName.UboKnownOptionDollarAnchor,
        });
    });

    it.each([
        'not-an-option',
        'scriptish',
        'not-an-option,script',
    ])('does not apply the dollar-anchor explainer to non-option %s', (option) => {
        expect(Explainers.explain(knownOptionContext(option))).toBeNull();
    });

    it('explains uBO style actions represented as AGTree CSS rules', () => {
        const result = Explainers.explain(context(
            CanonicalField.Subtype,
            CanonicalSubtype.Elemhide,
            CanonicalSubtype.Css,
            'example.com##.advert:style(color: red)',
        ));

        expect(result).toMatchObject({
            name: ExplainerName.UboStyleActionModel,
            class: DifferenceClass.UboSpecific,
        });
    });

    it.each([
        [
            CosmeticRuleSeparator.ElementHiding,
            CosmeticRuleSeparator.AdgHtmlFiltering,
            'example.com$$script[tag-content="example"]',
        ],
        [
            CosmeticRuleSeparator.ElementHiding,
            CosmeticRuleSeparator.AdgHtmlFiltering,
            'example.com##^script:has-text(example)',
        ],
        [
            CosmeticRuleSeparator.ElementHidingException,
            CosmeticRuleSeparator.AdgHtmlFilteringException,
            'example.com$@$script[tag-content="example"]',
        ],
        [
            CosmeticRuleSeparator.ElementHidingException,
            CosmeticRuleSeparator.AdgHtmlFilteringException,
            'example.com#@#^script:has-text(example)',
        ],
    ])(
        'explains equivalent AdGuard and uBO HTML filtering separators %s and %s in %s',
        (elementHiding, htmlFiltering, input) => {
            const result = Explainers.explain(context(
                CanonicalField.CosSeparator,
                elementHiding,
                htmlFiltering,
                input,
                ReferenceKind.CoreLibs,
            ));

            expect(result).toMatchObject({
                name: ExplainerName.AdguardHtmlFilteringSeparator,
                class: DifferenceClass.AdguardSpecific,
            });
        },
    );

    it('limits the AdGuard HTML separator explainer to the CoreLibs reference', () => {
        const matching = (reference: ReferenceKind) => context(
            CanonicalField.CosSeparator,
            CosmeticRuleSeparator.ElementHiding,
            CosmeticRuleSeparator.AdgHtmlFiltering,
            'example.com$$script[tag-content="example"]',
            reference,
        );

        expect(Explainers.explain(matching(ReferenceKind.CoreLibs))).toMatchObject({
            name: ExplainerName.AdguardHtmlFilteringSeparator,
            class: DifferenceClass.AdguardSpecific,
        });
        expect(Explainers.explain(matching(ReferenceKind.Ubo))).toBeNull();
        expect(Explainers.explain(matching(ReferenceKind.Released))).toBeNull();
    });

    it.each(Object.values(ReferenceKind))('rejects unrelated separators for %s', (reference) => {
        expect(Explainers.explain(context(
            CanonicalField.CosSeparator,
            CosmeticRuleSeparator.ElementHiding,
            CosmeticRuleSeparator.ElementHidingException,
            'example.com#@#.advert',
            reference,
        ))).toBeNull();
    });

    it('explains CoreLibs cosmetic domain sets only when order is the sole difference', () => {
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

    it('compares items within each network domain modifier as a multiset', () => {
        const left = [
            ['domain', [['example.com', false], ['example.org', true]]],
            ['from', [['example.net', false]]],
        ];
        const reversed = [
            ['domain', [['example.org', true], ['example.com', false]]],
            ['from', [['example.net', false]]],
        ];
        const explain = (right: unknown) => Explainers.explain(context(
            CanonicalField.NetDomainLists,
            left,
            right,
            '||example.com^$domain=example.com|~example.org,from=example.net',
            ReferenceKind.CoreLibs,
        ));

        expect(explain(reversed)).toMatchObject({ name: ExplainerName.DomainsAsSet });
        expect(explain([
            ['domain', [['example.org', false], ['example.com', false]]],
            ['from', [['example.net', false]]],
        ])).toBeNull();
        expect(explain([
            ['domain', [['example.net', true], ['example.com', false]]],
            ['from', [['example.net', false]]],
        ])).toBeNull();
        expect(explain([
            ['from', [['example.net', false]]],
            ['domain', [['example.org', true], ['example.com', false]]],
        ])).toBeNull();
        expect(explain([
            ['to', [['example.org', true], ['example.com', false]]],
            ['from', [['example.net', false]]],
        ])).toBeNull();
    });

    it.each(['elemhide', 'ELEMHIDE'])('explains content types implied by policy modifier %s', (modifier) => {
        const input = `@@||example.com^$${modifier}`;
        const leftRecord = CanonicalRecords.blank();
        const rightRecord = CanonicalRecords.blank();
        rightRecord[CanonicalField.NetModifiers] = [[modifier, false, null]];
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

    it('explains real cosmetic modifiers merged into CoreLibs cosmetic domains', () => {
        const input = '[$domain=example.org]example.com##.advert';
        const rightRecord = agtreeAstAdapter.toCanonical([input])[0];
        const leftRecord = CanonicalRecords.blank();
        leftRecord[CanonicalField.CosDomains] = [['example.com', false], ['example.org', false]];

        expect(rightRecord[CanonicalField.NetModifiers]).toEqual([['domain', false, 'example.org']]);
        expect(rightRecord[CanonicalField.NetDomainLists]).toEqual([
            ['domain', [['example.org', false]]],
        ]);
        expect(Explainers.explain({
            ...context(
                CanonicalField.CosDomains,
                leftRecord[CanonicalField.CosDomains],
                rightRecord[CanonicalField.CosDomains],
                input,
                ReferenceKind.CoreLibs,
            ),
            leftRecord,
            rightRecord,
        })).toMatchObject({
            name: ExplainerName.CosmeticDomainModifierMerged,
            class: DifferenceClass.NormalizationDifference,
        });
    });

    it('recognizes only the raw domain name case-insensitively without changing its spelling', () => {
        const input = '[$DOMAIN=example.org]example.com##.advert';
        const rightRecord = agtreeAstAdapter.toCanonical([input])[0];
        const leftRecord = CanonicalRecords.blank();
        leftRecord[CanonicalField.CosDomains] = [['example.com', false], ['example.org', false]];

        expect(rightRecord[CanonicalField.NetModifiers]).toEqual([['DOMAIN', false, 'example.org']]);
        expect(rightRecord[CanonicalField.NetDomainLists]).toEqual([
            ['DOMAIN', [['example.org', false]]],
        ]);
        expect(Explainers.explain({
            ...context(
                CanonicalField.CosDomains,
                leftRecord[CanonicalField.CosDomains],
                rightRecord[CanonicalField.CosDomains],
                input,
                ReferenceKind.CoreLibs,
            ),
            leftRecord,
            rightRecord,
        })).toMatchObject({ name: ExplainerName.CosmeticDomainModifierMerged });
    });

    it.each(['from', 'to', 'denyallow'])('does not merge the %s cosmetic modifier', (modifier) => {
        const input = `[$${modifier}=example.org]example.com##.advert`;
        const rightRecord = agtreeAstAdapter.toCanonical([input])[0];
        const leftRecord = CanonicalRecords.blank();
        leftRecord[CanonicalField.CosDomains] = [['example.com', false], ['example.org', false]];

        expect(rightRecord[CanonicalField.NetDomainLists]).toEqual([
            [modifier, [['example.org', false]]],
        ]);
        expect(Explainers.explain({
            ...context(
                CanonicalField.CosDomains,
                leftRecord[CanonicalField.CosDomains],
                rightRecord[CanonicalField.CosDomains],
                input,
                ReferenceKind.CoreLibs,
            ),
            leftRecord,
            rightRecord,
        })).toBeNull();
    });
});
