/**
 * @file Reviewed conversion cases.
 */

import { type ConversionExpectation, ConversionTarget, type Facts } from '../test/cases/_schema';
import { KnownIssue } from '../test/known-issues';

import type { CaseOverride, EdgeCase } from './syntax-matrix-types';

/**
 * Creates a conversion case.
 *
 * @param id Case ID.
 * @param input Source rule.
 * @param spec Matrix row IDs.
 * @param facts Behavior facts.
 * @param expectation Conversion output or error.
 *
 * @returns Case definition.
 */
function convert(
    id: string,
    input: string,
    spec: string[],
    facts: Facts,
    expectation: Omit<ConversionExpectation, 'target' | 'known'> & { pin?: boolean },
): EdgeCase {
    const { pin = false, ...behavior } = expectation;
    return {
        id,
        input,
        spec,
        facts,
        conversion: {
            target: ConversionTarget.AdGuard,
            ...(pin ? {} : { known: KnownIssue.LibraryDefect }),
            ...behavior,
        },
    };
}

/**
 * Creates network facts for a conversion case.
 *
 * @returns Behavior facts.
 */
function networkFacts(): Facts {
    return { kind: 'Network', type: 'NetworkRule', syntax: 'Common' };
}

/**
 * Creates cosmetic facts for a conversion case.
 *
 * @param type Rule node type.
 * @param syntax Syntax flag.
 * @param domains Domain texts.
 *
 * @returns Behavior facts.
 */
function cosmeticFacts(type: string, syntax: Facts['syntax'], domains = ['example.com']): Facts {
    return {
        kind: 'Cosmetic', type, syntax, domains,
    };
}

/**
 * Additional expectations for the edge cases of this and other files.
 */
export const CONVERSION_CASE_OVERRIDES: Readonly<Record<string, CaseOverride>> = {
    // The AST has no field for the position of `:matches-media()`.
    'doc-conversion-001': { roundTripKnown: KnownIssue.V6Architecture },
    'doc-conversion-003': { roundTripKnown: KnownIssue.V6Architecture },
    'doc-cosmetic-010': {
        conversion: {
            target: ConversionTarget.AdGuard,
            output: ["[$path=/page]example.org#%#//scriptlet('ubo-aopr', 'a')"],
            isConverted: true,
        },
    },
};

/**
 * Edge cases with conversion expectations.
 */
export const CONVERSION_CASES: readonly EdgeCase[] = [
    convert(
        'doc-conversion-001',
        'example.com##.ad:matches-media((min-width: 800px))',
        ['UACT-04'],
        cosmeticFacts('ElementHidingRule', 'UblockOrigin'),
        {
            output: ['example.com#$#@media (min-width: 800px) { .ad { display: none !important; } }'],
            isConverted: true,
            pin: true,
        },
    ),
    convert(
        'doc-conversion-002',
        'example.com##.ad:remove-attr(onclick)',
        ['UACT-03'],
        // Both AdGuard and uBO document this pseudo-class.
        cosmeticFacts('ElementHidingRule', 'Common'),
        { output: ['example.com#?#.ad:remove-attr(onclick)'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-003',
        'example.com##.ad:not(:matches-media((min-width: 800px)))',
        ['UACT-04'],
        cosmeticFacts('ElementHidingRule', 'UblockOrigin'),
        {
            output: ['example.com#$#@media not (min-width: 800px) { .ad { display: none !important; } }'],
            isConverted: true,
            pin: true,
        },
    ),
    convert(
        'doc-conversion-004',
        'example.com##+js(unknownname)',
        ['SCRG-06', 'ALIAS-03'],
        cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin'),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-005',
        'example.com#$#unknown-snippet a',
        ['SCRG-12', 'ALIAS-03'],
        cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus'),
        { error: true, pin: true },
    ),
    ...[
        ['doc-conversion-006', 'noop-vast2.xml', 'noopvast-2.0', 'REDIRECT-ubo-noop-vast2.xml'],
        ['doc-conversion-007', 'noop-vast3.xml', 'noopvast-3.0', 'REDIRECT-ubo-noop-vast3.xml'],
        ['doc-conversion-008', 'noop-vast4.xml', 'noopvast-4.0', 'REDIRECT-ubo-noop-vast4.xml'],
        ['doc-conversion-009', 'noop-vmap1.xml', 'noopvmap-1.0', 'REDIRECT-ubo-noop-vmap1.xml'],
        ['doc-conversion-010', 'google-ima-dai.js', 'google-ima3-dai', 'REDIRECT-ubo-google-ima-dai.js'],
    ].map(([id, source, target, spec]) => convert(
        id,
        `||example.com^$script,redirect=${source}`,
        [spec, 'ALIAS-03'],
        networkFacts(),
        { output: [`||example.com^$script,redirect=${target}`], isConverted: true, pin: true },
    )),
    convert(
        'doc-conversion-011',
        '||example.com^$3p,popunder',
        ['ALIAS-01', 'RES-07'],
        networkFacts(),
        { output: ['||example.com^$third-party,popunder'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-012',
        'example.org$$script[min-length="9000"][max-length="1000"]',
        ['HTML-02'],
        cosmeticFacts('HtmlFilteringRule', 'AdGuard', ['example.org']),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-013',
        "example.com##+js(set-constant, a, '')",
        ['SCRG-08', 'ALIAS-03'],
        cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin'),
        { output: ["example.com#%#//scriptlet('ubo-set-constant', 'a', '')"], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-014',
        'example.com##^script:has-text(x)',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { output: ['example.com$$script:contains(/x/i)'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-015',
        'example.com##^script:has-text("x")',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { output: ['example.com$$script:contains(/x/i)'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-016',
        'example.com##^script:has-text( x )',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { output: ['example.com$$script:contains(/ x /i)'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-017',
        'example.com##^script:contains(x)',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { output: ['example.com$$script:contains(/x/i)'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-018',
        'example.com##^script:has-text("x"y)',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-019',
        'example.com##^script:has-text(x):has-text(/y/)',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-020',
        'example.com##^script:has-text(x):has-text(/(y)\\1/)',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-021',
        '[$path=/x]a.com$$script[tag-content="x"]',
        ['COS-12', 'HTML-02'],
        cosmeticFacts('HtmlFilteringRule', 'AdGuard', ['a.com']),
        { output: ['[$path=/x]a.com$$script:contains(x)'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-022',
        '~a.com##^responseheader(x)',
        ['HTML-07'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin', ['~a.com']),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-023',
        'a.com/p##^responseheader(x)',
        ['HTML-07', 'COS-11'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin', ['a.com/p']),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-024',
        "example.com#?#div:xpath(//div[contains(text(),')]):style(content:'x')",
        ['UACT-01'],
        cosmeticFacts('CssInjectionRule', 'UblockOrigin'),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-025',
        '||example.com^$~inline-script',
        ['RES-02'],
        networkFacts(),
        { error: true, pin: true },
    ),
    convert(
        'doc-conversion-026',
        '@@||example.com^$csp,inline-script',
        ['MODG-07'],
        networkFacts(),
        { output: ['@@||example.com^$csp'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-027',
        'example.com##div[-ext-abp-has=".ad"]',
        ['COS-02'],
        cosmeticFacts('ElementHidingRule', 'Common'),
        { output: ['example.com#?#div:has(.ad)'], isConverted: true, pin: true },
    ),
    {
        id: 'doc-conversion-028',
        input: '||example.com^$redirect=noop.js , 3p',
        spec: ['ALIAS-01', 'ALIAS-03'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
        known: KnownIssue.V6Architecture,
    },
    convert(
        'doc-conversion-038',
        '||example.com^$redirect=noop.js,3p',
        ['ALIAS-01', 'ALIAS-03'],
        networkFacts(),
        { output: ['||example.com^$redirect=noopjs,third-party'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-029',
        'example.com##^script:-abp-contains(x)',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { output: ['example.com$$script:contains(/x/i)'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-030',
        '||example.com^$from=example.org|~a.example.org',
        ['RES-07'],
        networkFacts(),
        { output: ['||example.com^$domain=example.org|~a.example.org'], isConverted: true, pin: true },
    ),
    convert(
        'doc-conversion-039',
        'example.com##::selection:style(color: red)',
        ['UACT-01'],
        cosmeticFacts('CssInjectionRule', 'UblockOrigin'),
        { output: ['example.com#$#::selection { color: red }'], isConverted: true, pin: true },
    ),
    // The compatibility data does not know these aliases yet
    ...([
        ['doc-conversion-031', 'beacon', 'ping'],
        ['doc-conversion-032', 'responseheader=x:y', 'header=x:y'],
        ['doc-conversion-033', 'background', 'image'],
        ['doc-conversion-034', 'xbl', 'other'],
        ['doc-conversion-035', 'dtd', 'other'],
    ].map(([id, source, target]) => convert(
        id,
        `||example.com^$${source}`,
        ['ALIAS-01'],
        networkFacts(),
        { output: [`||example.com^$${target}`], isConverted: true },
    ))),
    // The apps know these aliases
    ...([
        ['doc-conversion-036', 'strict1p'],
        ['doc-conversion-037', 'strict3p'],
    ].map(([id, source]) => convert(
        id,
        `||example.com^$${source}`,
        ['ALIAS-01'],
        networkFacts(),
        { output: [`||example.com^$${source}`], isConverted: false, pin: true },
    ))),
];
