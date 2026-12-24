import { readFileSync } from 'node:fs';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { Platform, scriptletsCompatibilityTable } from '../../src/compatibility-tables';
import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { type ModifierDataSchema } from '../../src/compatibility-tables/schemas';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { RuleConverter } from '../../src/converter';
import { type ScriptletInjectionRule } from '../../src/nodes';
import { RuleValidator } from '../../src/validator';
import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';

const parser = new RuleParserPipeline();

/**
 * Validates a rule text.
 *
 * @param text Rule text.
 * @param platform Platform to validate against.
 *
 * @returns Messages of the issues, with the type first.
 */
const validate = (text: string, platform: Platform): string[] => {
    const context = new ValidationContext();
    RuleValidator.validate(parser.parse(text, { parseHtmlFilteringRuleBodies: true }), platform, context);
    return (context.issues ?? []).map(({ type, messageId }) => `${type}: ${messageId}`);
};

/**
 * One platform of each product type.
 */
const APP = Platform.AdgOsWindows;
const EXTENSION = Platform.AdgExtChrome;
const UBO = Platform.UboExtFirefox;

/**
 * Products whose data has conflicts.
 */
const PLATFORMS = [
    Platform.AdgOsWindows,
    Platform.AdgExtChrome,
    Platform.AdgExtFirefox,
    Platform.AdgCbIos,
    Platform.AdgCbSafari,
    Platform.UboExtFirefox,
    Platform.AbpExtChrome,
];

/**
 * Gets the modifiers of a platform that have conflicts.
 *
 * @param platform Platform.
 *
 * @returns Compatibility data.
 */
const getRowsWithConflicts = (platform: Platform): ModifierDataSchema[] => [
    ...new Set([...modifiersCompatibilityTable.getAll(platform).values()].flat()),
].filter(({ conflicts }) => conflicts);

describe('modifier conflicts', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    for (const platform of PLATFORMS) {
        for (const { name, conflicts, inverseConflicts } of getRowsWithConflicts(platform)) {
            const scope = inverseConflicts ? 'only outside' : 'inside';
            it(`${platform.toString()} $${name} conflicts ${scope} its list`, () => {
                const listed = conflicts!.filter(
                    (conflict) => modifiersCompatibilityTable.supports(conflict, platform),
                );

                for (const other of listed) {
                    const expected = inverseConflicts ? [] : [other];
                    for (const names of [[name, other], [other, name]]) {
                        expect(modifiersCompatibilityTable.findConflicts(name, names, platform)).toEqual(expected);
                    }
                }

                const unlisted = inverseConflicts ? ['cname'] : [];
                for (const other of unlisted) {
                    for (const names of [[name, other], [other, name]]) {
                        expect(modifiersCompatibilityTable.findConflicts(name, names, platform)).toEqual([other]);
                    }
                }
            });
        }
    }

    it.each([
        [true, ['generichide', 'cname']],
        [false, []],
    ])('without a list, inverseConflicts = %s allows only the modifier itself', (inverseConflicts, expected) => {
        const data = {
            ...modifiersCompatibilityTable.query('genericblock', EXTENSION)!,
            conflicts: null,
            inverseConflicts,
        };
        vi.spyOn(modifiersCompatibilityTable, 'query')
            .mockImplementation((name) => (name === 'genericblock' ? data : null));
        const names = ['genericblock', '_', 'generichide', 'cname'];

        expect(modifiersCompatibilityTable.findConflicts('genericblock', names, EXTENSION)).toEqual(expected);
    });

    it('ignores the modifier itself, its aliases and noop modifiers', () => {
        const names = ['csp', '_', '____', 'csp'];
        expect(modifiersCompatibilityTable.findConflicts('csp', names, Platform.AdgOsWindows)).toEqual([]);
        expect(modifiersCompatibilityTable.findConflicts('csp', ['csp', 'third-party'], Platform.UboExtChrome))
            .toEqual([]);
    });

    it.each([
        ["||example.com^$csp=frame-src 'none',popup", "'csp', 'popup'"],
        ["||example.com^$popup,csp=frame-src 'none'", "'popup', 'csp'"],
    ])('reports the conflict of a modifier with a value in %s', (text, pair) => {
        const issues = validate(text, Platform.AdgOsWindows);
        const [first, second] = pair.split(', ');
        expect(issues).toHaveLength(1);
        expect([
            `error: ${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: ${pair}`,
            `error: ${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: ${second}, ${first}`,
        ]).toContain(issues[0]);
    });

    it('names the modifiers as they are written', () => {
        expect(validate("||example.com^$csp=frame-src 'none',POPUP", Platform.AdgOsWindows)).toEqual([
            `error: ${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: 'csp', 'POPUP'`,
            `warn: ${VALIDATION_ERROR_PREFIX.NAME_NOT_LOWER_CASE}: 'POPUP'`,
        ]);
    });

    it.each([APP, EXTENSION])('reports a pair of modifiers once for %s', (platform) => {
        expect(validate('*$to=a.com,denyallow=b.com', platform)).toEqual([
            `error: ${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: 'to', 'denyallow'`,
        ]);
    });

    it.each([
        ['@@||example.com^$elemhide,jsinject,content,extension,~script,~stylesheet', APP, []],
        ['@@||example.com^$jsinject,~script', EXTENSION, []],
        [
            '@@||example.com^$jsinject,stylesheet',
            APP,
            [`${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: 'jsinject', 'stylesheet'`],
        ],
        // uBlock Origin counts a negated type too
        [
            "||example.com^$csp=frame-src 'none',~script",
            UBO,
            [`${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: 'csp', '~script'`],
        ],
    ])('checks the negated types in %s for %s', (text, platform, expected) => {
        expect(validate(text, platform)).toEqual(expected.map((message) => `error: ${message}`));
    });

    it('reports the conflicts of a modifier with a value in the compatibility table', () => {
        const rule = parser.parse("||example.com^$csp=frame-src 'none',popup");
        const [modifier] = rule.type === 'NetworkRule' ? rule.modifiers!.children : [];
        const context = new ValidationContext();
        const names = new Set(['csp', 'popup']);
        modifiersCompatibilityTable.validate(modifier, context, Platform.AdgOsWindows, false, names);
        expect(context.valid).toBe(false);
    });

    // [library-defect] `xmlhttpreqeust` in the data of `$removeheader`
    it.fails('the data contains only known modifiers', () => {
        for (const platform of PLATFORMS) {
            for (const { conflicts } of getRowsWithConflicts(platform)) {
                expect(conflicts!.filter((name) => !modifiersCompatibilityTable.has(name))).toEqual([]);
            }
        }
    });
});

describe('modifier combinations', () => {
    const { REPEATED_MODIFIER, ...messages } = RULE_VALIDATION_MESSAGE;

    it.each([
        ['||example.com^$domain=a.com,domain=b.com', `${REPEATED_MODIFIER}: 'domain'`, [APP, EXTENSION, UBO]],
        ['||example.com^$domain=a.com,script,domain=a.com', `${REPEATED_MODIFIER}: 'domain'`, [APP, UBO]],
        ['||example.com^$to=a.com,to=b.com', `${REPEATED_MODIFIER}: 'to'`, [APP, UBO]],
        ['||example.com^$domain=a.com,from=b.com', `${REPEATED_MODIFIER}: 'from'`, [APP, UBO]],
        ['*$script,denyallow=a.com,denyallow=b.com,domain=c.com', `${REPEATED_MODIFIER}: 'denyallow'`, [APP, UBO]],
        ['/example/$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['||example.com^$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['|https://$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['||$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['*$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['*$script,denyallow=example.com', messages.DENYALLOW_WITHOUT_DOMAIN, [UBO]],
        ['*$script,denyallow=example.com,from=a.com', messages.DENYALLOW_WITHOUT_DOMAIN, []],
        ['$removeparam=/x/g', messages.INVALID_REMOVEPARAM_FLAGS, [APP]],
        ['$removeparam=/x/ii', messages.INVALID_REMOVEPARAM_FLAGS, [APP]],
        ['$removeparam=/x/II', messages.INVALID_REMOVEPARAM_FLAGS, [APP]],
        ['$removeparam=~/x/I', messages.INVALID_REMOVEPARAM_FLAGS, [APP]],
        ['$removeparam=/x/II', messages.INVALID_REMOVEPARAM_REGEXP, [EXTENSION]],
        ['$removeparam=/[/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION, UBO]],
        ['$removeparam=~/[/i', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION, UBO]],
        // The browser extension ends the regular expression at the first unescaped slash
        ['$removeparam=/a/b/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION]],
        ['$removeparam=//a/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION]],
        ['$removeparam=/a//', messages.INVALID_REMOVEPARAM_REGEXP, []],
        // uBlock Origin uses it as a parameter name
        ['$removeparam=/foo', messages.INVALID_REMOVEPARAM_REGEXP, [APP]],
        ['$removeparam=/foo', messages.INVALID_REMOVEPARAM_FLAGS, []],
        // The error of the value is enough
        ['$removeparam=/[,/', messages.INVALID_REMOVEPARAM_REGEXP, [EXTENSION, UBO]],
        [String.raw`$removeparam=/a\/b/`, messages.INVALID_REMOVEPARAM_REGEXP, []],
        ['$removeparam=/x/i', messages.INVALID_REMOVEPARAM_FLAGS, []],
        ['$removeparam=/x/', messages.INVALID_REMOVEPARAM_FLAGS, []],
        ['$removeparam=x', messages.INVALID_REMOVEPARAM_FLAGS, []],
        ['*$header=a:b,removeheader=request:c', messages.HEADER_WITH_REQUEST_HEADER, [EXTENSION]],
        ['*$header=a:b,removeheader=REQUEST:c', messages.HEADER_WITH_REQUEST_HEADER, [EXTENSION]],
        ['*$header=a:b,removeheader=c', messages.HEADER_WITH_REQUEST_HEADER, []],
        ['||example.com/Ad$match-case', messages.MATCH_CASE_WITHOUT_REGEXP, [UBO]],
        [String.raw`/Ad\d/$match-case`, messages.MATCH_CASE_WITHOUT_REGEXP, []],
    ])('%s: %s', (text, message, expected) => {
        for (const platform of [APP, EXTENSION, UBO]) {
            const count = validate(text, platform).filter((issue) => issue === `error: ${message}`).length;
            expect([platform.toString(), count]).toEqual([platform.toString(), expected.includes(platform) ? 1 : 0]);
        }
    });
});

describe('rule validator', () => {
    it.each([
        ['$$div:contains(ad) > p', Platform.AdgOsWindows, 1],
        ['$$div:contains(ad) > p', Platform.AdgExtChrome, 0],
        ['$$div:CONTAINS(ad) > p', Platform.AdgOsWindows, 1],
        ['$$div[min-length="5"] > p', Platform.AdgOsWindows, 1],
        // AdGuard apps compare the names of these attributes exactly
        ['$$div[MIN-LENGTH="5"] > p', Platform.AdgOsWindows, 0],
        ['$$div > p:contains(ad)', Platform.AdgOsWindows, 0],
        ['$$div:contains(ad), body > p', Platform.AdgOsWindows, 0],
        ['||example.com##.ad', Platform.AdgAny, 1],
        ['||example.com##.ad', Platform.UboAny, 1],
        // AdGuard and uBlock Origin accept a path after the domain
        ['example.com/path##.ad', Platform.AdgAny, 0],
        ['example.com/path##.ad', Platform.AdgOsWindows, 0],
        ['example.com/path##.ad', Platform.AdgExtChrome, 0],
        ['example.com/path##.ad', Platform.UboAny, 0],
        ['example.com/path##.ad', Platform.AbpAny, 1],
        // Only the browser extension of AdGuard accepts a path without a domain
        ['/path##.ad', Platform.AdgAny, 0],
        ['/path##.ad', Platform.AdgExtChrome, 0],
        ['/path##.ad', Platform.AdgOsWindows, 1],
        ['example.org,/path##.ad', Platform.AdgOsWindows, 1],
        ['/path$$div', Platform.AdgOsWindows, 1],
        ['/path##.ad', Platform.UboAny, 1],
        // `>>` cannot be used together with a path
        ['example.org>>/x##.ad', Platform.UboAny, 1],
        ['example.org>>/x##.ad', Platform.AdgOsWindows, 1],
        ['example.org>>##.ad', Platform.UboAny, 0],
        ['example.org/x>>##.ad', Platform.UboAny, 0],
        // A path can contain any character
        ['example.org/x|##.ad', Platform.AdgAny, 0],
        ['example.org/x^##.ad', Platform.UboAny, 0],
        ['example.org^/x##.ad', Platform.AdgAny, 1],
        ['example.org|/x##.ad', Platform.UboAny, 1],
        // AdGuard does not accept a path next to a negated domain
        ['~example.org/x##.ad', Platform.AdgAny, 1],
        ['~example.org/x,example.com##.ad', Platform.AdgAny, 1],
        ['~example.com,example.org/x##.ad', Platform.AdgOsWindows, 1],
        ['~example.com,example.org##.ad', Platform.AdgAny, 0],
        ['~example.org/x,example.com##.ad', Platform.UboAny, 0],
        [String.raw`/example\.(com|org)/##.ad`, Platform.AdgAny, 0],
        [String.raw`/example\.(com|org)/##.ad`, Platform.AdgOsWindows, 0],
        [String.raw`/^example\.(com|org)$/##.ad`, Platform.UboAny, 0],
        [String.raw`/example\.org\/x/##.ad`, Platform.AdgOsWindows, 0],
        [String.raw`/example\.org\/##.ad`, Platform.AdgAny, 1],
        [String.raw`~example.com,/example\.org\/x/##.ad`, Platform.AdgAny, 1],
        [String.raw`~example.com,/example\.org\/x/##.ad`, Platform.UboAny, 0],
        // AdGuard does not accept two paths
        ['[$path=/a]example.org/x##.ad', Platform.AdgAny, 1],
        ['[$path=/a]example.org##.ad', Platform.AdgAny, 0],
        ['[$domain=a.com]example.org/x##.ad', Platform.AdgAny, 0],
        ['example.org/x##.ad:matches-path(/a)', Platform.AdgAny, 1],
        ['example.org/x##.ad:matches-path(/a)', Platform.UboAny, 0],
        ['example.org##.ad', Platform.AbpAny, 0],
        ['example.org#$#ul:has(li)', Platform.AbpAny, 1],
        ['example.org#$#log a', Platform.AbpAny, 0],
        ['||example.com/path$file.js', Platform.AdgAny, 0],
        ['||example.com/ad$script.js', Platform.AdgAny, 1],
        ['/ad$script.js/', Platform.AdgAny, 0],
        ['||ex ample.com^', Platform.AdgAny, 1],
        ['/ex ample/', Platform.AdgAny, 0],
        ['1.2.3.4.5$network', Platform.AdgOsWindows, 1],
        [String.raw`$cookie=/a\,b/`, Platform.AdgOsWindows, 0],
        ['$cookie=/a,b/', Platform.AdgOsWindows, 1],
        ['$cookie=/a,b/', Platform.AdgExtChrome, 1],
        ['||example.com^$removeparam=/xx$y/', Platform.AdgOsWindows, 1],
        ['||example.com^$removeparam=/xx$y/', Platform.UboExtFirefox, 0],
    ])('%s for %s has %i issue(s)', (text, platform, count) => {
        expect(validate(text, platform)).toHaveLength(count);
    });

    it.each([
        ['||example.com/ad$script.js', true],
        ['||example.com/a$b$image/c', true],
        ['||example.com/ad$SCRIPT.js', false],
        [String.raw`||example.com/ad\$script/a`, false],
        ['script.js', false],
        ['||example.com/ad$scripts.js', false],
        ['||example.com/ad$.js', false],
    ])('modifier name in the pattern of %s: %s', (text, isReported) => {
        const issues = validate(text, Platform.AdgAny);
        expect(issues.some((issue) => issue.includes(RULE_VALIDATION_MESSAGE.MODIFIER_IN_PATTERN))).toBe(isReported);
    });

    it('names the lower-case modifier', () => {
        expect(validate('||example.com^$SCRIPT', Platform.UboAny)).toEqual([
            "error: Modifier names are case-sensitive: 'SCRIPT', use 'script'",
        ]);
        expect(validate('||example.com^$SCRIPT', Platform.AdgOsMac)).toEqual([
            "warn: Modifier names are written in lower case: 'SCRIPT'",
        ]);
    });
});

describe('agreement of the validator and the converter on paths', () => {
    const DOMAINS = [
        'example.org',
        'example.org/x',
        '/x',
        '~example.com',
        String.raw`/example\.org\/x/`,
        String.raw`/a[\/]b/`,
    ];
    const RULES = ['', '[$path=/a]', '[$domain=example.net]'].flatMap((modifiers) => (
        ['##.ad', '##.ad:matches-path(/a)', '$$div', '#%#a()'].flatMap((body) => (
            [...DOMAINS, ...DOMAINS.flatMap((first) => DOMAINS.map((second) => `${first},${second}`))]
                .map((domains) => `${modifiers}${domains}${body}`)
        ))
    ));

    it('every rule for the browser extension', () => {
        const differences: string[] = [];
        let rejected = 0;

        for (const text of RULES) {
            let rule;
            try {
                rule = parser.parse(text);
            } catch {
                continue;
            }

            let isConverted = true;
            try {
                RuleConverter.convertToAdg(rule);
            } catch {
                isConverted = false;
                rejected += 1;
            }

            const isValid = !validate(text, EXTENSION)
                .some((issue) => issue.includes(RULE_VALIDATION_MESSAGE.INVALID_DOMAIN));
            if (isConverted !== isValid) {
                differences.push(text);
            }
        }

        expect(rejected).toBeGreaterThan(0);
        expect(differences).toEqual([]);
    });
});

describe('scriptlet names', () => {
    const PRODUCTS = [
        ...PLATFORMS,
        Platform.AdgAny,
        Platform.UboAny,
        Platform.AbpAny,
        Platform.Any,
    ];

    it.each(PRODUCTS.map((platform) => [platform.toString(), platform] as const))(
        'are the same for the rule and the scriptlet validator on %s',
        (_, platform) => {
            const names = new Set([...scriptletsCompatibilityTable.getAll(Platform.Any).keys()].flatMap(
                (name) => [name, `${name}.js`, name.replace(/\.js$/, ''), `ubo-${name}`],
            ));

            for (const name of names) {
                const rule = parser.parse(`example.com##+js(${name})`) as ScriptletInjectionRule;
                const context = new ValidationContext();
                scriptletsCompatibilityTable.validate(rule.body, context, platform);
                const isUnknown = (context.issues ?? []).some(
                    ({ messageId }) => messageId === 'SCRIPTLET_NOT_SUPPORTED' || messageId === 'SCRIPTLET_NOT_FOUND',
                );

                expect(validate(`example.com##+js(${name})`, platform), name)
                    .toEqual(isUnknown ? [`error: ${RULE_VALIDATION_MESSAGE.UNKNOWN_SCRIPTLET}: '${name}'`] : []);
            }
        },
    );

    it.each([
        'example.com##+js(spoof-css, .ad, display, none)',
        'example.com##+js(spoof-css.js, .ad, display, none)',
    ])('of uBlock Origin can omit the .js suffix: %s', (rule) => {
        expect(validate(rule, UBO)).toEqual([]);
        expect(validate(rule, Platform.UboAny)).toEqual([]);
        expect(validate(rule, Platform.Any)).toEqual([]);
    });
});

describe('false rejections', () => {
    /**
     * Counts the issues of a filter list.
     *
     * @param fixture Fixture name.
     * @param platform Platform to validate against.
     *
     * @returns Issue counts by message.
     */
    const countIssues = (fixture: string, platform: Platform): Record<string, number> => {
        const counts: Record<string, number> = {};
        const text = readFileSync(new URL(`../fixtures/${fixture}.txt`, import.meta.url), 'utf8');
        for (const line of text.split(/\r?\n/)) {
            let issues: string[];
            try {
                issues = validate(line, platform);
            } catch {
                continue;
            }
            for (const issue of issues) {
                counts[issue] = (counts[issue] ?? 0) + 1;
            }
        }
        return counts;
    };

    it.each([
        Platform.AdgOsWindows,
        Platform.AdgOsMac,
        Platform.AdgOsAndroid,
    ])('AdGuard Base on %s', (platform) => {
        expect(countIssues('ag-base', platform)).toEqual({
            // `||<IP address>^$network`: the apps discard these rules
            'error: The pattern of a `$network` rule must be an IP address or a regular expression': 2,
            // [library-defect] waits for an update of the compatibility data
            "error: Value is not allowed for the modifier: 'extension'": 7,
            "error: Non-existent modifier: 'xmlprune'": 2,
            "error: Modifier conflicts with: 'csp', 'document'": 1,
            "error: Modifier conflicts with: 'csp', '~third-party'": 1,
            "error: Modifier conflicts with: 'extension', 'header'": 1,
            "error: Modifier conflicts with: 'extension', 'subdocument'": 1,
            "error: Modifier conflicts with: 'jsinject', 'header'": 1,
            "error: Modifier conflicts with: 'permissions', 'websocket'": 1,
            "error: Modifier conflicts with: 'replace', 'match-case'": 2,
            "error: Modifier conflicts with: 'replace', 'to'": 3,
        });
    });

    it('uBlock Origin list', () => {
        expect(countIssues('ubo-filters', Platform.UboExtFirefox)).toEqual({
            // [library-defect] waits for an update of the compatibility data
            "error: Modifier conflicts with: 'csp', 'document'": 1,
            "error: Value is invalid for the modifier: 'replace'": 1,
            "error: Value is required for the modifier: 'removeparam'": 1,
        });
    });
});
