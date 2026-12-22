/**
 * Reviewed conversion cases from AG-63802.
 */

/**
 * Creates a conversion case.
 *
 * @param {string} id Case ID.
 * @param {string} input Source rule.
 * @param {string[]} spec Matrix row IDs.
 * @param {object} facts Behavior facts.
 * @param {object} expectation Conversion output or error.
 * @returns {object} Case definition.
 */
function convert(id, input, spec, facts, expectation) {
    const { pin = false, ...behavior } = expectation;
    return {
        id,
        input,
        spec,
        facts,
        conversion: { target: 'adg', ...(pin ? {} : { known: 'AG-63802' }), ...behavior },
    };
}

/**
 * Creates network facts for a conversion case.
 *
 * @returns {object} Behavior facts.
 */
function networkFacts() {
    return { kind: 'Network', type: 'NetworkRule', syntax: 'Common' };
}

/**
 * Creates cosmetic facts for a conversion case.
 *
 * @param {string} type Rule node type.
 * @param {string} syntax Syntax flag.
 * @param {string[]} domains Domain texts.
 * @returns {object} Behavior facts.
 */
function cosmeticFacts(type, syntax, domains = ['example.com']) {
    return { kind: 'Cosmetic', type, syntax, domains };
}

export const CONVERSION_CASE_OVERRIDES = {
    'doc-conversion-001': { roundTripKnown: 'AG-63802' },
    'doc-conversion-003': { roundTripKnown: 'AG-63802' },
    'doc-conversion-028': {
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^$redirect=noop.js ,3p',
    },
    'doc-cosmetic-010': {
        conversion: {
            target: 'adg',
            output: ["[$path=/page]example.com#%#//scriptlet('ubo-aopr', 'a')"],
            isConverted: true,
            known: 'AG-63802',
        },
    },
};

export const CONVERSION_CASES = [
    convert(
        'doc-conversion-001',
        'example.com##.ad:matches-media((min-width: 800px))',
        ['UACT-04'],
        cosmeticFacts('ElementHidingRule', 'UblockOrigin'),
        {
            output: ['example.com#$#@media (min-width: 800px) { .ad { display: none !important; } }'],
            isConverted: true,
        },
    ),
    convert(
        'doc-conversion-002',
        'example.com##.ad:remove-attr(onclick)',
        ['UACT-03'],
        cosmeticFacts('ElementHidingRule', 'UblockOrigin'),
        { error: true },
    ),
    convert(
        'doc-conversion-003',
        'example.com##.ad:not(:matches-media((min-width: 800px)))',
        ['UACT-04'],
        cosmeticFacts('ElementHidingRule', 'UblockOrigin'),
        { error: true },
    ),
    convert(
        'doc-conversion-004',
        'example.com##+js(unknownname)',
        ['SCRG-06', 'ALIAS-03'],
        cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin'),
        { error: true },
    ),
    convert(
        'doc-conversion-005',
        'example.com#$#unknown-snippet a',
        ['SCRG-12', 'ALIAS-03'],
        cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus'),
        { error: true },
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
        { error: true },
    ),
    convert(
        'doc-conversion-013',
        "example.com##+js(set-constant, a, '')",
        ['SCRG-08', 'ALIAS-03'],
        cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin'),
        { output: ["example.com#%#//scriptlet('set-constant', 'a', '')"], isConverted: true },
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
        { output: ['[$path=/x]a.com$$script:contains(x)'], isConverted: true },
    ),
    convert(
        'doc-conversion-022',
        '~a.com##^responseheader(x)',
        ['HTML-07'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin', ['~a.com']),
        { error: true },
    ),
    convert(
        'doc-conversion-023',
        'a.com/p##^responseheader(x)',
        ['HTML-07', 'COS-11'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin', ['a.com/p']),
        { error: true },
    ),
    convert(
        'doc-conversion-024',
        "example.com#?#div:xpath(//div[contains(text(),')]):style(content:'x')",
        ['UACT-01'],
        cosmeticFacts('CssInjectionRule', 'UblockOrigin'),
        { error: true },
    ),
    convert(
        'doc-conversion-025',
        '||example.com^$~inline-script',
        ['RES-02'],
        networkFacts(),
        { error: true },
    ),
    convert(
        'doc-conversion-026',
        '@@||example.com^$csp,inline-script',
        ['MODG-07'],
        networkFacts(),
        { output: ['@@||example.com^$csp,inline-script'], isConverted: false },
    ),
    convert(
        'doc-conversion-027',
        'example.com##div[-ext-abp-has=".ad"]',
        ['COS-02'],
        cosmeticFacts('ElementHidingRule', 'Common'),
        { output: ['example.com#?#div:has(.ad)'], isConverted: true },
    ),
    convert(
        'doc-conversion-028',
        '||example.com^$redirect=noop.js , 3p',
        ['ALIAS-01', 'ALIAS-03'],
        networkFacts(),
        { output: ['||example.com^$redirect=noopjs,third-party'], isConverted: true },
    ),
    convert(
        'doc-conversion-029',
        'example.com##^script:-abp-contains(x)',
        ['HTML-06'],
        cosmeticFacts('HtmlFilteringRule', 'UblockOrigin'),
        { output: ['example.com$$script:contains(/x/i)'], isConverted: true },
    ),
];
