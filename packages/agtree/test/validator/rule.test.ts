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
import { PlatformSpecific, PlatformType } from '../../src/compatibility-tables/platform';
import { type ModifierDataSchema } from '../../src/compatibility-tables/schemas';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';
import { RuleConverter } from '../../src/converter';
import { type ScriptletInjectionRule } from '../../src/nodes';
import { RuleValidator } from '../../src/validator';
import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';
import { ProductCode } from '../../src/vocabulary/product-codes';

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
        [true, ['_', 'generichide', 'cname']],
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

    it('returns a repeated modifier once', () => {
        expect(modifiersCompatibilityTable.findConflicts('csp', ['csp', 'popup', 'popup'], APP)).toEqual(['popup']);
    });

    it('ignores the modifier itself, its aliases and noop modifiers', () => {
        const names = ['csp', '_', '____', 'csp'];
        expect(modifiersCompatibilityTable.findConflicts('csp', names, Platform.AdgOsWindows)).toEqual([]);
        expect(modifiersCompatibilityTable.findConflicts('removeparam', ['removeparam', 'queryprune'], EXTENSION))
            .toEqual([]);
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

    it('checks the conflicts of a repeated modifier once', () => {
        const findConflicts = vi.spyOn(modifiersCompatibilityTable, 'findConflicts');
        const issues = validate(`||example.com^$csp=frame-src 'none',${'popup,script,~script,'.repeat(100)}popup`, APP);

        expect(findConflicts).toHaveBeenCalledTimes(3);
        expect(issues).toEqual([`error: ${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: 'csp', 'popup'`]);
    });

    it.each([
        [APP, ['network']],
        [EXTENSION, []],
        [UBO, ['cname', 'csp', 'mp4', 'permissions']],
    ])('%s has a conflict with a negated type only for %j', (platform, expected) => {
        const names = [...modifiersCompatibilityTable.getAll(platform).keys()];

        expect(names.filter((name) => (
            modifiersCompatibilityTable.findConflicts(name, [name, '~script'], platform).length > 0
        )).sort()).toEqual(expected);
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
        // For some modifiers, a negated type is a type too
        ...[
            ["||example.com^$csp=frame-src 'none',~script", UBO, "'csp', '~script'"],
            ['||example.com^$permissions=camera=(),~script', UBO, "'permissions', '~script'"],
            ['||example.com^$mp4,~script', UBO, "'mp4', '~script'"],
            ['@@||example.com^$cname,~script', UBO, "'cname', '~script'"],
            ['1.2.3.4$network,~script', APP, "'network', '~script'"],
            ['||example.com^$redirect=noopjs,~popup', UBO, "'redirect', '~popup'"],
        ].map(([text, platform, names]) => (
            [text, platform, [`${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: ${names}`]] as [string, Platform, string[]]
        )),
        ['||example.com^$redirect=noopjs,~ping', UBO, []],
        ['||example.com^$redirect-rule=noopjs,~websocket', UBO, []],
        ['||example.com^$replace=/a/b/,~ping', UBO, []],
        ['||example.com^$uritransform=/a/b/,~websocket', UBO, []],
        ['||example.com^$urlskip=?url,~ping', UBO, []],
        ["||example.com^$csp=frame-src 'none',~script", APP, []],
        ["||example.com^$csp=frame-src 'none',~script", EXTENSION, []],
    ])('checks the negated types in %s for %s', (text, platform, expected) => {
        expect(validate(text, platform)).toEqual(expected.map((message) => `error: ${message}`));
    });

    it.each([
        ['||example.com^$permissions=camera=(),first-party', EXTENSION, []],
        ['||example.com^$permissions=camera=(),~third-party', EXTENSION, []],
        ['||example.com^$permissions=camera=(),third-party', EXTENSION, ["'permissions', 'third-party'"]],
        ['||example.com^$permissions=camera=(),~first-party', EXTENSION, ["'permissions', '~first-party'"]],
        ['1.2.3.4$network,first-party', APP, ["'network', 'first-party'"]],
        ['1.2.3.4$network,~third-party', APP, ["'network', '~third-party'"]],
        ['1.2.3.4$network,_', APP, ["'network', '_'"]],
        ['||example.com^$permissions=camera=(),_', APP, []],
        ['||example.com^$permissions=camera=(),_', EXTENSION, []],
    ])('reads a negated party as the other party in %s for %s', (text, platform, expected) => {
        const messages = expected.map((names) => `error: ${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: ${names}`);

        expect(validate(text, platform)).toEqual(messages);
    });

    it('reports the conflicts of a modifier with a value in the compatibility table', () => {
        const rule = parser.parse("||example.com^$csp=frame-src 'none',popup");
        const [modifier] = rule.type === 'NetworkRule' ? rule.modifiers!.children : [];
        const context = new ValidationContext();
        const names = new Set(['csp', 'popup']);
        modifiersCompatibilityTable.validate(modifier, context, Platform.AdgOsWindows, false, names);
        expect(context.valid).toBe(false);
    });

    it('the data contains only the main names of known modifiers', () => {
        for (const platform of PLATFORMS) {
            for (const { conflicts } of getRowsWithConflicts(platform)) {
                expect(conflicts!.filter((name) => !modifiersCompatibilityTable.has(name))).toEqual([]);
                expect(conflicts!.map((name) => modifiersCompatibilityTable.query(name, platform)?.name ?? name))
                    .toEqual(conflicts);
            }
        }
    });
});

describe('modifier combinations', () => {
    const { REPEATED_MODIFIER, ...messages } = RULE_VALIDATION_MESSAGE;
    const INVALID_REMOVEPARAM_VALUE = `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'removeparam'`;
    const INVALID_URLTRANSFORM_VALUE = `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'urltransform'`;
    const INVALID_PERMISSIONS_VALUE = `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_DIRECTIVE}: `
        + "'permissions': 'report-to'";

    it.each([
        ['||example.com^$domain=a.com,domain=b.com', `${REPEATED_MODIFIER}: 'domain'`, [APP, EXTENSION, UBO]],
        ['||example.com^$domain=a.com,script,domain=a.com', `${REPEATED_MODIFIER}: 'domain'`, [APP, UBO]],
        ['||example.com^$domain,domain=a.com', `${REPEATED_MODIFIER}: 'domain'`, [APP, EXTENSION, UBO]],
        ['||example.com^$to=a.com,to=b.com', `${REPEATED_MODIFIER}: 'to'`, [APP, UBO]],
        ['||example.com^$domain=a.com,from=b.com', `${REPEATED_MODIFIER}: 'from'`, [APP, UBO]],
        ['*$script,denyallow=a.com,denyallow=b.com,domain=c.com', `${REPEATED_MODIFIER}: 'denyallow'`, [APP, UBO]],
        // uBlock Origin does not accept any repeated modifier, only `_`
        ['||example.com^$script,script', `${REPEATED_MODIFIER}: 'script'`, [UBO]],
        ['||example.com^$script,~script', `${REPEATED_MODIFIER}: 'script'`, [UBO]],
        ['||example.com^$3p,third-party', `${REPEATED_MODIFIER}: 'third-party'`, [UBO]],
        ['||example.com^$important,important', `${REPEATED_MODIFIER}: 'important'`, [UBO]],
        ['||example.com^$removeparam=a,queryprune=b', `${REPEATED_MODIFIER}: 'queryprune'`, [UBO]],
        ['||example.com^$_,script,_', `${REPEATED_MODIFIER}: '_'`, []],
        ['||example.com^$_,script,___', `${REPEATED_MODIFIER}: '___'`, []],
        ['||example.com^$1p,3p', `${REPEATED_MODIFIER}: '3p'`, []],
        // Unknown modifiers have their own error
        ['||example.com^$foo,bar', `${REPEATED_MODIFIER}: 'bar'`, []],
        ['/example/$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['||example.com^$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['||a$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['|https://example.com|$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, [APP]],
        ['|https://$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['|HTTPS://$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['||$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['||*$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['||^$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['*$denyallow=example.com,domain=a.com', messages.DENYALLOW_PATTERN, []],
        ['*$script,denyallow=example.com', messages.DENYALLOW_WITHOUT_DOMAIN, [UBO]],
        ['*$script,denyallow=example.com,from=a.com', messages.DENYALLOW_WITHOUT_DOMAIN, []],
        ['$removeparam=/x/g', INVALID_REMOVEPARAM_VALUE, [APP]],
        ['$removeparam=/x/ii', INVALID_REMOVEPARAM_VALUE, [APP]],
        ['$removeparam=/x/II', INVALID_REMOVEPARAM_VALUE, [APP, EXTENSION]],
        ['$removeparam=~/x/I', INVALID_REMOVEPARAM_VALUE, [APP, EXTENSION]],
        ['$removeparam=/x/II', messages.INVALID_REMOVEPARAM_REGEXP, []],
        // uBlock Origin uses it as a parameter name
        ['$removeparam=/x/ii', messages.INVALID_REMOVEPARAM_REGEXP, [EXTENSION]],
        ['$removeparam=/[/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION, UBO]],
        ['$removeparam=~/[/i', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION, UBO]],
        // The apps read `\$` as `$`, which cannot be repeated, and `\,` as `,`
        [String.raw`$removeparam=/^\$?a/`, messages.INVALID_REMOVEPARAM_REGEXP, [APP]],
        [String.raw`$removeparam=/a{2\,1}/`, messages.INVALID_REMOVEPARAM_REGEXP, [APP]],
        // Only the regular expressions of the apps have this syntax
        ['$removeparam=/(?i)utm/', messages.INVALID_REMOVEPARAM_REGEXP, [EXTENSION, UBO]],
        ['$removeparam=~/a++/i', messages.INVALID_REMOVEPARAM_REGEXP, [EXTENSION, UBO]],
        [String.raw`$removeparam=/\Q(\E/`, messages.INVALID_REMOVEPARAM_REGEXP, [EXTENSION, UBO]],
        // The browser extension ends the regular expression at the first unescaped slash
        ['$removeparam=/a/b/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION]],
        ['$removeparam=//a/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION]],
        ['$removeparam=/a//', messages.INVALID_REMOVEPARAM_REGEXP, []],
        // The extension reads an escaped slash at the end as a part of the regular expression
        [String.raw`$removeparam=/a\/`, messages.INVALID_REMOVEPARAM_REGEXP, [APP, UBO]],
        // uBlock Origin uses it as a parameter name
        ['$removeparam=/foo', messages.INVALID_REMOVEPARAM_REGEXP, []],
        ['$removeparam=/foo', INVALID_REMOVEPARAM_VALUE, [APP, EXTENSION]],
        ['$removeparam=~/foo', INVALID_REMOVEPARAM_VALUE, [APP, EXTENSION]],
        // The first `~` inverts the match, the rest is the name
        ['$removeparam=~', INVALID_REMOVEPARAM_VALUE, [APP]],
        ['$removeparam=~~', INVALID_REMOVEPARAM_VALUE, []],
        ['$removeparam=~~foo', INVALID_REMOVEPARAM_VALUE, []],
        ['$removeparam=~~/foo', INVALID_REMOVEPARAM_VALUE, []],
        // An alias has the same checks
        ['$queryprune=/[/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION, UBO]],
        ['$queryprune=/a/b/', messages.INVALID_REMOVEPARAM_REGEXP, [APP, EXTENSION]],
        ['$urltransform=/(a/b/', INVALID_URLTRANSFORM_VALUE, [APP, EXTENSION]],
        ['$urltransform=pct|/[a/b/', INVALID_URLTRANSFORM_VALUE, [APP, EXTENSION]],
        ['$urltransform=/(?:a/b/', INVALID_URLTRANSFORM_VALUE, [APP, EXTENSION]],
        ['$urltransform=/(?=a/b/', INVALID_URLTRANSFORM_VALUE, [APP, EXTENSION]],
        ['$urltransform=/(?!a/b/', INVALID_URLTRANSFORM_VALUE, [APP, EXTENSION]],
        // Only the regular expressions of the apps have this syntax
        ['$urltransform=/(?i)a/b/', INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        ['$urltransform=/(?<=a)?b/c/', INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        ['$urltransform=/a++/b/', INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        ['$urltransform=/a*+/b/', INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        ['$urltransform=/a?+/b/', INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        ['$urltransform=/a{1}+/b/', INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        [String.raw`$urltransform=/\Q(\E/b/`, INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        [String.raw`$urltransform=/[\x{61}-\x{7a}]/b/`, INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        ['$urltransform=/(*UTF)a/b/', INVALID_URLTRANSFORM_VALUE, [EXTENSION]],
        ['$urltransform=/a/b/i', INVALID_URLTRANSFORM_VALUE, []],
        ['$urltransform=/a/b/is', INVALID_URLTRANSFORM_VALUE, []],
        ['$urltransform=/a/b/si', INVALID_URLTRANSFORM_VALUE, []],
        ['$urltransform=/a/b/g', INVALID_URLTRANSFORM_VALUE, [APP]],
        // The products read `\$` as `$`, which cannot be repeated, and the apps also `\,` as `,`
        [String.raw`$urltransform=/a\$|b\$+/c/`, INVALID_URLTRANSFORM_VALUE, [APP, EXTENSION]],
        [String.raw`$urltransform=/a{2\,1}/b/`, INVALID_URLTRANSFORM_VALUE, [APP]],
        [String.raw`$urltransform=/\(a/b/`, INVALID_URLTRANSFORM_VALUE, []],
        ['$urltransform=/a/b/x', INVALID_URLTRANSFORM_VALUE, [APP, EXTENSION]],
        ['$urltransform=/a$b/c/', INVALID_URLTRANSFORM_VALUE, []],
        ['$urltransform=/a{1,2}/b/', INVALID_URLTRANSFORM_VALUE, []],
        // Only uBlock Origin drops a rule with this directive
        ['$permissions=report-to=()', INVALID_PERMISSIONS_VALUE, [UBO]],
        [String.raw`$permissions=camera=()\, report-to=()`, INVALID_PERMISSIONS_VALUE, [UBO]],
        ['$permissions=camera=("https://example.com/;report-to")', INVALID_PERMISSIONS_VALUE, [UBO]],
        [
            '$permissions=camera=("https://example.com/;Report-To")',
            INVALID_PERMISSIONS_VALUE.replace('report-to', 'Report-To'),
            [UBO],
        ],
        ['$permissions=camera=()|report-to=()', INVALID_PERMISSIONS_VALUE, []],
        ['$permissions=x-report-to=()', INVALID_PERMISSIONS_VALUE, []],
        ['$permissions=report-tool=()', INVALID_PERMISSIONS_VALUE, []],
        // The error of the value is enough
        ['$removeparam=/[,/', messages.INVALID_REMOVEPARAM_REGEXP, [EXTENSION, UBO]],
        [String.raw`$removeparam=/a\/b/`, messages.INVALID_REMOVEPARAM_REGEXP, []],
        ['*$header=a:b,removeheader=request:c', messages.HEADER_WITH_REQUEST_HEADER, [EXTENSION]],
        ['*$header=a:b,removeheader=REQUEST:c', messages.HEADER_WITH_REQUEST_HEADER, [EXTENSION]],
        ['*$header=a:b,removeheader=c', messages.HEADER_WITH_REQUEST_HEADER, []],
        ['*$header=a:b,removeheader=c-request:d', messages.HEADER_WITH_REQUEST_HEADER, []],
        ['*$header=a:b,removeheader', messages.HEADER_WITH_REQUEST_HEADER, []],
        ['*$header=a:b', messages.HEADER_WITH_REQUEST_HEADER, []],
        ['||example.com/Ad$match-case', messages.MATCH_CASE_WITHOUT_REGEXP, [UBO]],
        [String.raw`/Ad\d/$match-case`, messages.MATCH_CASE_WITHOUT_REGEXP, []],
    ])('%s: %s on [%s]', (text, message, expected) => {
        for (const platform of [APP, EXTENSION, UBO]) {
            const count = validate(text, platform).filter((issue) => issue === `error: ${message}`).length;
            expect([platform.toString(), count]).toEqual([platform.toString(), expected.includes(platform) ? 1 : 0]);
        }
    });

    it('AdGuard apps accept other repeated modifiers', () => {
        const names = [...modifiersCompatibilityTable.getAll(APP).keys()];

        expect(names.filter((name) => (
            validate(`||example.com^$${name},${name}`, APP).includes(`error: ${REPEATED_MODIFIER}: '${name}'`)
        )).sort()).toEqual(['denyallow', 'domain', 'from', 'to']);
    });

    it('content blockers accept two lists of domains', () => {
        expect(validate('||example.com^$domain=a.com,domain=b.com', Platform.AdgCbSafari)).toEqual([]);
    });
});

describe('DNS products', () => {
    const HOME = Platform.AdgDnsHome;
    const CLOUD = Platform.AdgDnsCloud;
    const APPS = Platform.AdgDnsApps;
    const ANY = Platform.AdgDnsAny;
    const ALL = [HOME, CLOUD, APPS, ANY];
    const { COSMETIC_RULE_FOR_DNS, DOLLAR_SIGN_IN_DNS_PATTERN, REPEATED_MODIFIER } = RULE_VALIDATION_MESSAGE;
    const INVALID_DENYALLOW = `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow'`;

    it.each<[string, string, Platform[]]>([
        ['example.org##.ad', COSMETIC_RULE_FOR_DNS, ALL],
        ['#@#.ad', COSMETIC_RULE_FOR_DNS, ALL],
        ["#%#//scriptlet('unknown')", COSMETIC_RULE_FOR_DNS, ALL],
        ['||example.org^$important,important', `${REPEATED_MODIFIER}: 'important'`, [APPS, ANY]],
        ['*$denyallow=a.com,denyallow=b.com', `${REPEATED_MODIFIER}: 'denyallow'`, [APPS, ANY]],
        ['*$denyallow=~a.com', `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'denyallow': 'a.com'`, ALL],
        // Only AdGuard Home and AdGuard DNS read it as any TLD, and do not check the name before it
        ['*$denyallow=example.*', `${INVALID_DENYALLOW}: 'example.*'`, [APPS, ANY]],
        ['*$denyallow=a.b.*', `${INVALID_DENYALLOW}: 'a.b.*'`, [APPS, ANY]],
        ['*$denyallow=a_b.*', `${INVALID_DENYALLOW}: 'a_b.*'`, [APPS, ANY]],
        ['*$denyallow=xn--a.*', `${INVALID_DENYALLOW}: 'xn--a.*'`, [APPS, ANY]],
        ['*$denyallow=*.*', `${INVALID_DENYALLOW}: '*.*'`, ALL],
        // The apps do not check the names
        ['*$denyallow=_a.b_c.com', `${INVALID_DENYALLOW}: '_a.b_c.com'`, [HOME, CLOUD, ANY]],
        ['*$denyallow=xn--a.com', `${INVALID_DENYALLOW}: 'xn--a.com'`, [HOME, CLOUD, ANY]],
        ['*$denyallow=a.xn--b1c', `${INVALID_DENYALLOW}: 'a.xn--b1c'`, [HOME, CLOUD, ANY]],
        ['*$denyallow=a.xn--b1c.com', `${INVALID_DENYALLOW}: 'a.xn--b1c.com'`, [HOME, CLOUD, ANY]],
        // No product finds a domain with an uppercase letter
        ['*$denyallow=EXAMPLE.com|a.com', `${INVALID_DENYALLOW}: 'EXAMPLE.com'`, ALL],
        // Only the apps ignore an empty item, the spaces around an item, and the dot at the end
        ['*$denyallow=a.com||b.com', `${INVALID_DENYALLOW}: ''`, [HOME, CLOUD, ANY]],
        ['*$denyallow=a.com| b.com', `${INVALID_DENYALLOW}: ' b.com'`, [HOME, CLOUD, ANY]],
        ['*$denyallow=example.com.', `${INVALID_DENYALLOW}: 'example.com.'`, [HOME, CLOUD, ANY]],
        ['*$denyallow=1.2.3.40', `${INVALID_DENYALLOW}: '1.2.3.40'`, ALL],
        ['*$denyallow=a.c', `${INVALID_DENYALLOW}: 'a.c'`, ALL],
        ['*$denyallow=a.co1', `${INVALID_DENYALLOW}: 'a.co1'`, ALL],
        ['*$denyallow=a-.com', `${INVALID_DENYALLOW}: 'a-.com'`, ALL],
        [`*$denyallow=a.${'b'.repeat(64)}`, `${INVALID_DENYALLOW}: 'a.${'b'.repeat(64)}'`, ALL],
        // The apps that filter web traffic read this whole rule as a regular expression
        ['/ads/$denyallow=/a$.b/', `${INVALID_DENYALLOW}: '/a$.b/'`, ALL],
        ['*$denyallow=[::1]', `${INVALID_DENYALLOW}: '[::1]'`, ALL],
        ['*$denyallow=*.example.com', `${INVALID_DENYALLOW}: '*.example.com'`, ALL],
        ['*$denyallow=-a.com', `${INVALID_DENYALLOW}: '-a.com'`, ALL],
        [`*$denyallow=${'a'.repeat(64)}.com`, `${INVALID_DENYALLOW}: '${'a'.repeat(64)}.com'`, ALL],
        [
            `*$denyallow=${'a.'.repeat(125)}comm`,
            `${INVALID_DENYALLOW}: '${'a.'.repeat(125)}comm'`,
            ALL,
        ],
        // The apps start the modifiers at the last `$`, and drop a pattern with another one
        ['||a$b^$important', DOLLAR_SIGN_IN_DNS_PATTERN, [APPS, ANY]],
        [String.raw`||a\$b^$important`, DOLLAR_SIGN_IN_DNS_PATTERN, [APPS, ANY]],
        ['||example.org^$denyallow=example.com$important', DOLLAR_SIGN_IN_DNS_PATTERN, [APPS, ANY]],
        ['||a$b^', DOLLAR_SIGN_IN_DNS_PATTERN, [APPS, ANY]],
    ])('%s: %s on [%s]', (text, message, expected) => {
        for (const platform of ALL) {
            expect([platform.toString(), validate(text, platform)])
                .toEqual([platform.toString(), expected.includes(platform) ? [`error: ${message}`] : []]);
        }
    });

    it.each([
        '||example.org^',
        '@@||example.org^$important',
        '||example.org^$badfilter',
        // Without `$domain`, and with a domain in the pattern
        '*$denyallow=example.com|example.net|localhost|xn--p1ai.xn--p1ai|a.xn--b1c8.com|axn--b.com',
        `*$denyallow=${'a.'.repeat(125)}com`,
        `*$denyallow=${'a'.repeat(63)}.com`,
        '||org^$denyallow=example.org',
        // The apps that filter web traffic read these rules in another way
        '/ads/$important',
        '/a$b/$important',
        '/a$b/',
    ])('accept %s', (text) => {
        for (const platform of ALL) {
            expect(validate(text, platform)).toEqual([]);
        }
    });

    it('need a domain in $denyallow', () => {
        expect(validate('*$denyallow=|', APPS))
            .toEqual([`error: ${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'denyallow'`]);

        for (const platform of [HOME, CLOUD, ANY]) {
            expect(validate('*$denyallow=|', platform)).toEqual([`error: ${INVALID_DENYALLOW}: '', ''`]);
        }
    });

    it('do not support the modifiers for web traffic', () => {
        expect(validate('||example.org^$script', HOME)).toEqual(['error: AdGuard Home does not support the modifier']);
        expect(validate('||example.org^$domain=a.com', CLOUD))
            .toEqual(['error: AdGuard DNS does not support the modifier']);
        expect(validate('||example.org^$third-party', APPS))
            .toEqual(['error: DNS filtering of AdGuard apps does not support the modifier']);
    });

    describe('values of $dnstype', () => {
        const INVALID = `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'dnstype'`;
        const REPEATED = `${VALIDATION_ERROR_PREFIX.REPEATED_VALUES}: 'dnstype'`;

        it.each<[string, string, Platform[]]>([
            ['A', '', []],
            ['aaaa|~Cname', '', []],
            ['~HTTPS|~SVCB', '', []],
            ['NSAP-PTR|TYPE', `${INVALID}: 'TYPE'`, ALL],
            ['IPV6|A', `${INVALID}: 'IPV6'`, ALL],
            ['~~A', `${INVALID}: '~~A'`, ALL],
            ['A|IPV6|A', `${INVALID}: 'IPV6'`, ALL],
            // Only AdGuard Home and AdGuard DNS know these types
            ['RESINFO', `${INVALID}: 'RESINFO'`, [APPS, ANY]],
            ['UNSPEC|~AMTRELAY', `${INVALID}: 'UNSPEC', '~AMTRELAY'`, [APPS, ANY]],
            // Only the apps know these types, and read numbers
            ['WKS', `${INVALID}: 'WKS'`, [HOME, CLOUD, ANY]],
            ['~TYPE65', `${INVALID}: '~TYPE65'`, [HOME, CLOUD, ANY]],
            ['type065', `${INVALID}: 'type065'`, [HOME, CLOUD, ANY]],
            ['TYPE0', `${INVALID}: 'TYPE0'`, ALL],
            ['TYPE65A', `${INVALID}: 'TYPE65A'`, ALL],
            ['NTYPE65', `${INVALID}: 'NTYPE65'`, ALL],
            // Only the apps ignore an empty item, and the spaces around an item
            ['A||MX', `${INVALID}: ''`, [HOME, CLOUD, ANY]],
            ['A| MX', `${INVALID}: ' MX'`, [HOME, CLOUD, ANY]],
            // The apps drop a rule with the same type twice, but only next to each other if the kind is the same
            ['A|a', `${REPEATED}: 'a'`, [APPS, ANY]],
            ['~A|~A', `${REPEATED}: '~A'`, [APPS, ANY]],
            ['A|~MX|A', `${REPEATED}: 'A'`, [APPS, ANY]],
            ['A|MX|A', '', []],
            ['A|MX|~A', `${REPEATED}: '~A'`, [APPS, ANY]],
            ['~A|~MX|A', `${REPEATED}: 'A'`, [APPS, ANY]],
        ])('%s: %s on [%s]', (value, message, expected) => {
            for (const platform of ALL) {
                expect([platform.toString(), validate(`||example.org^$dnstype=${value}`, platform)])
                    .toEqual([platform.toString(), expected.includes(platform) ? [`error: ${message}`] : []]);
            }
        });

        it.each([
            ['TYPE65535', ''],
            ['TYPE65536', `${INVALID}: 'TYPE65536'`],
            ['AAAA|TYPE28', `${REPEATED}: 'TYPE28'`],
            ['TYPE28|AAAA', `${REPEATED}: 'AAAA'`],
            ['TYPE65|type00065', `${REPEATED}: 'type00065'`],
            ['HTTPS|A|~TYPE65', `${REPEATED}: '~TYPE65'`],
            ['TYPE1000|TYPE01000', `${REPEATED}: 'TYPE01000'`],
            ['TYPE1000|TYPE1001', ''],
            ['AAAA|A|TYPE28', ''],
        ])('are compared by number in the apps: %s', (value, message) => {
            expect(validate(`||example.org^$dnstype=${value}`, APPS)).toEqual(message ? [`error: ${message}`] : []);
        });

        it('have the right numbers', () => {
            const types = `
                A=1 NS=2 MD=3 MF=4 CNAME=5 SOA=6 MB=7 MG=8 MR=9 NULL=10 WKS=11 PTR=12 HINFO=13 MINFO=14 MX=15 TXT=16
                RP=17 AFSDB=18 X25=19 ISDN=20 RT=21 NSAP=22 NSAP-PTR=23 SIG=24 KEY=25 PX=26 GPOS=27 AAAA=28 LOC=29
                NXT=30 EID=31 NIMLOC=32 SRV=33 ATMA=34 NAPTR=35 KX=36 CERT=37 A6=38 DNAME=39 SINK=40 OPT=41 APL=42
                DS=43 SSHFP=44 IPSECKEY=45 RRSIG=46 NSEC=47 DNSKEY=48 DHCID=49 NSEC3=50 NSEC3PARAM=51 TLSA=52
                SMIMEA=53 HIP=55 TALINK=58 CDS=59 CDNSKEY=60 OPENPGPKEY=61 CSYNC=62 ZONEMD=63 SVCB=64 HTTPS=65 SPF=99
                NID=104 L32=105 L64=106 LP=107 EUI48=108 EUI64=109 TKEY=249 TSIG=250 IXFR=251 AXFR=252 MAILB=253
                MAILA=254 ANY=255 URI=256 CAA=257 DLV=32769
            `.trim().split(/\s+/).map((type) => type.split('='));

            expect(types).toHaveLength(79);

            for (const [name, number] of types) {
                expect(validate(`||example.org^$dnstype=${name}|TYPE${number}`, APPS))
                    .toEqual([`error: ${REPEATED}: 'TYPE${number}'`]);
            }
        });

        it.each<[string, string, Platform[]]>([
            ['all products', `
                A AAAA AFSDB ANY APL ATMA AXFR CAA CDNSKEY CDS CERT CNAME CSYNC DHCID DLV DNAME DNSKEY DS EID
                EUI48 EUI64 GPOS HINFO HIP HTTPS IPSECKEY ISDN IXFR KEY KX L32 L64 LOC LP MAILA MAILB MB MD MF
                MG MINFO MR MX NAPTR NID NIMLOC NS NSAP-PTR NSEC NSEC3 NSEC3PARAM NULL NXT OPENPGPKEY OPT PTR
                PX RP RRSIG RT SIG SMIMEA SOA SPF SRV SSHFP SVCB TALINK TKEY TLSA TSIG TXT URI X25 ZONEMD
            `, []],
            [
                'AdGuard Home and AdGuard DNS',
                'AMTRELAY AVC GID NINFO NXNAME RESINFO RKEY TA UID UINFO UNSPEC',
                [APPS, ANY],
            ],
            ['the apps', 'A6 NSAP SINK WKS', [HOME, CLOUD, ANY]],
        ])('can be these types for %s: %s', (_products, types, expected) => {
            for (const type of types.trim().split(/\s+/)) {
                for (const platform of ALL) {
                    expect([platform.toString(), validate(`||example.org^$dnstype=${type}`, platform)])
                        .toEqual([
                            platform.toString(),
                            expected.includes(platform) ? [`error: ${INVALID}: '${type}'`] : [],
                        ]);
                }
            }
        });

        it('are optional only in the exceptions of the apps', () => {
            const required = [`error: ${VALIDATION_ERROR_PREFIX.VALUE_REQUIRED}: 'dnstype'`];

            for (const platform of ALL) {
                expect(validate('||example.org^$dnstype', platform)).toEqual(required);
                expect(validate('@@||example.org^$dnstype', platform)).toEqual(platform === APPS ? [] : required);
            }

            expect(validate('||example.org^$dnstype=|', APPS))
                .toEqual([`error: ${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'dnstype'`]);
        });
    });

    describe('values of $dnsrewrite', () => {
        const PREFIXES = {
            code: VALIDATION_ERROR_PREFIX.INVALID_DNS_RESPONSE_CODE,
            parts: VALIDATION_ERROR_PREFIX.INVALID_DNS_REWRITE_PARTS,
            record: VALIDATION_ERROR_PREFIX.INVALID_DNS_RECORD,
            type: VALIDATION_ERROR_PREFIX.INVALID_DNS_RECORD_TYPE,
        };
        const SERVERS = [HOME, CLOUD, ANY];
        const LABEL = 'a'.repeat(63);
        const LONGEST_NAME = `${'a.'.repeat(126)}a`;

        it.each<[string, Partial<Record<'servers' | 'apps', keyof typeof PREFIXES>>]>([
            // A response code, an address or a host
            ['NOERROR', {}],
            ['NXDOMAIN', {}],
            ['REFUSED', {}],
            ['SERVFAIL', {}],
            ['192.0.2.1', {}],
            ['2001:db8::1', {}],
            ['example.net', {}],
            ['nxdomain', {}],
            // Only the apps read the other codes without the other two parts, and ignore empty parts
            ['FORMERR', { servers: 'code' }],
            ['NOTIMPL', { servers: 'code' }],
            ['NXDOMAIN;;', {}],
            ['NXDOMAIN;', { servers: 'parts' }],
            [';;', { servers: 'code' }],
            // Not a code, so the apps read it as a host. The name of a type is not a host for them
            ['EXAMPLE', { servers: 'code' }],
            ['NOTIMP', { servers: 'code' }],
            ['MX', { servers: 'code', apps: 'type' }],
            ['mx', { apps: 'type' }],
            ['srv', {}],
            ['TYPE65', { apps: 'type' }],
            ['TYPE2', {}],
            // Hosts
            ['example.net.', { servers: 'record' }],
            ['.example.net', { servers: 'record', apps: 'record' }],
            ['example..net', { servers: 'record' }],
            ['example_1.net', { servers: 'record' }],
            ['-example.net', { servers: 'record' }],
            ['example-.net', { servers: 'record' }],
            ['bücher.example', { apps: 'record' }],
            // The limits count for the name in Punycode, e.g. `xn--9ca` for `é`
            [`${'é'.repeat(57)}.example`, { apps: 'record' }],
            [`${'é'.repeat(58)}.example`, { servers: 'record', apps: 'record' }],
            [`${'é.'.repeat(30)}example`, { apps: 'record' }],
            [`${'é.'.repeat(31)}example`, { servers: 'record', apps: 'record' }],
            ['\u0080.example', { apps: 'record' }],
            ['é/a.example', { servers: 'record', apps: 'record' }],
            ['é:80.example', { servers: 'record', apps: 'record' }],
            ['example.net/a', { servers: 'record', apps: 'record' }],
            ['example.123', { servers: 'record' }],
            ['192.0.2.256', { servers: 'record' }],
            ['[2001:db8::1]', { servers: 'record', apps: 'record' }],
            [`${LABEL}.net`, {}],
            [`a${LABEL}.net`, { servers: 'record', apps: 'record' }],
            [LONGEST_NAME, {}],
            [`a${LONGEST_NAME}`, { servers: 'record' }],
            [`aa${LONGEST_NAME}`, { servers: 'record' }],
            [`aaa${LONGEST_NAME}`, { servers: 'record', apps: 'record' }],
            // The number of parts
            ['NOERROR;A', { servers: 'parts', apps: 'parts' }],
            ['NOERROR;;192.0.2.1', { servers: 'type', apps: 'parts' }],
            ['NOERROR;TXT;a;b', { apps: 'parts' }],
            ['NOERROR;PTR;;', { servers: 'record', apps: 'parts' }],
            // A part of spaces is not empty in the apps
            ['NOERROR; ;192.0.2.1', { servers: 'type' }],
            ['NOERROR; 192.0.2.1', { servers: 'parts', apps: 'parts' }],
            // Codes
            ['noerror;A;192.0.2.1', { apps: 'code' }],
            ['NOERR;A;192.0.2.1', { servers: 'code', apps: 'code' }],
            ['NOTIMP;A;192.0.2.1', { apps: 'code' }],
            ['NOTIMPL;A;192.0.2.1', {}],
            ['BADSIG;;', {}],
            ['BADSIG;A;192.0.2.1', { apps: 'code' }],
            // AdGuard Home and AdGuard DNS know this code only as `BADSIG`
            ['BADVERS;;', { servers: 'code' }],
            ['BADVERS;A;192.0.2.1', { servers: 'code', apps: 'code' }],
            ['YXRRSET;A;192.0.2.1', {}],
            // AdGuard Home and AdGuard DNS read a record only after `NOERROR`
            ['REFUSED;NS;a b', { apps: 'type' }],
            ['REFUSED;A;a', { apps: 'record' }],
            // Only the apps read the number of a type
            ['NOERROR;TYPE65;1 a.b', { servers: 'type' }],
            ['NOERROR;type00001;192.0.2.1', { servers: 'type' }],
            ['NOERROR;TYPE1;example.net', { servers: 'type', apps: 'record' }],
            ['NOERROR;TYPE2;example.net', { servers: 'type', apps: 'type' }],
            ['NOERROR;TYPE33;30 60 8080 example.net', { servers: 'type', apps: 'type' }],
            // Records
            ['NOERROR;;', {}],
            ['NOERROR;PTR;a b.', { servers: 'record', apps: 'record' }],
            ['NOERROR;a;192.0.2.1', {}],
            ['NOERROR; A; 192.0.2.1', { servers: 'type' }],
            ['NOERROR;A;192.0.2.1;', { servers: 'record' }],
            ['NOERROR;A;2001:db8::1', { servers: 'record', apps: 'record' }],
            ['NOERROR;AAAA;2001:db8::1', {}],
            ['NOERROR;AAAA;192.0.2.1', { servers: 'record', apps: 'record' }],
            ['NOERROR;CNAME;example.net', {}],
            ['NOERROR;CNAME;example.net.', { servers: 'record' }],
            ['NOERROR;CNAME;a b', { servers: 'record', apps: 'record' }],
            ['NOERROR;CNAME;192.0.2.1', { servers: 'record', apps: 'record' }],
            ['NOERROR;MX;32 example.mail', {}],
            ['NOERROR;MX;32  example.mail', { servers: 'record' }],
            ['NOERROR;MX;example.mail', { servers: 'record', apps: 'record' }],
            ['NOERROR;MX;65535 example.mail', {}],
            ['NOERROR;MX;65536 example.mail', { servers: 'record', apps: 'record' }],
            ['NOERROR;MX;-1 example.mail', { servers: 'record', apps: 'record' }],
            ['NOERROR;MX;32 a b', { servers: 'record', apps: 'record' }],
            ['NOERROR;MX;32 .', { servers: 'record', apps: 'record' }],
            ['NOERROR;MX;32 example.mail.', { servers: 'record', apps: 'record' }],
            ['NOERROR;NS;example.net', { servers: 'type', apps: 'type' }],
            ['NOERROR;TXT;hello world', {}],
            ['NOERROR;TXT;', { apps: 'parts' }],
            ['NOERROR;SRV;30 60 8080 example.net', { apps: 'type' }],
            ['NOERROR;SRV;30 60 8080 .', { apps: 'type' }],
            ['NOERROR;SRV;30 60 8080 a b', { apps: 'type' }],
            ['NOERROR;SRV;30 60 8080', { servers: 'record', apps: 'type' }],
            ['NOERROR;SRV;30 a 8080 example.net', { servers: 'record', apps: 'type' }],
            ['NOERROR;SRV;30 60 65536 example.net', { servers: 'record', apps: 'type' }],
            ['NOERROR;HTTPS;32 example.net alpn=h3', {}],
            ['NOERROR;SVCB;32 example.net alpn=h2 port=443', {}],
            ['NOERROR;SVCB;1 .', {}],
            ['NOERROR;SVCB;a .', { servers: 'record', apps: 'record' }],
            ['NOERROR;SVCB;1', { servers: 'record', apps: 'record' }],
            // Parameters: AdGuard Home and AdGuard DNS need one `=`, and the apps know the names and check the values
            ['NOERROR;SVCB;1 a.b alpn', { servers: 'record' }],
            ['NOERROR;SVCB;1 a.b alpn=', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b mandatory=', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b mandatory=port', {}],
            ['NOERROR;SVCB;1 a.b mandatory=key65000', {}],
            ['NOERROR;SVCB;1 a.b mandatory=foo', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=!!!', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=YWJj', {}],
            ['NOERROR;SVCB;1 a.b echconfig=YWI', {}],
            ['NOERROR;SVCB;1 a.b echconfig=YWJ', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=YQ', {}],
            ['NOERROR;SVCB;1 a.b echconfig=YR', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=Y', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=YWI=', { servers: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=YWI==', { servers: 'record', apps: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=YQ==', { servers: 'record' }],
            ['NOERROR;SVCB;1 a.b echconfig=YQ===', { servers: 'record', apps: 'record' }],
            ['NOERROR;SVCB;1 a.b no-default-alpn', { servers: 'record' }],
            ['NOERROR;SVCB;1 a.b no-default-alpn=1', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b port ipv4hint ipv6hint', { servers: 'record' }],
            ['NOERROR;SVCB;1 a.b port=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b port="443"', {}],
            ['NOERROR;SVCB;1 a.b port="443', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b port="4"3"', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b port=443"', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b alpn="', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b alpn=""', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b alpn=a"b', {}],
            ['NOERROR;SVCB;1 a.b alpn="a"b', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b alpn="a"b"', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key7="', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b ipv4hint=192.0.2.1 ipv6hint=2001:db8::1', {}],
            ['NOERROR;SVCB;1 a.b ipv4hint=2001:db8::1', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b ipv6hint=192.0.2.1', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b ipv6hint=::ffff:192.0.2.1', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b ipv6hint=fe80::1%eth0', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b ipv6hint=abc', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b ipv6hint=FE80::1', {}],
            ['NOERROR;SVCB;1 a.b dohpath=/q', { apps: 'record' }],
            // The number of a parameter, e.g. of `mandatory`, `alpn`, `no-default-alpn`, `port` and three others
            ['NOERROR;SVCB;1 a.b key0=foo', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key1=', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key2=1', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key3=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key4=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key4=192.0.2.1 key5=YQ key6=::1', {}],
            ['NOERROR;SVCB;1 a.b key5=!', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key6=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key7=', {}],
            ['NOERROR;SVCB;1 a.b key1a=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b akey1=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key000007=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b key65535=a', {}],
            ['NOERROR;SVCB;1 a.b key65536=a', { apps: 'record' }],
            ['NOERROR;SVCB;1 a.b abc1=a', { apps: 'record' }],
        ])('%s: %o', (value, { servers, apps }) => {
            const getExpected = (problem: keyof typeof PREFIXES | undefined): string[] => (
                problem ? [`error: ${PREFIXES[problem]}: 'dnsrewrite': '${value}'`] : []
            );
            const text = `||example.org^$dnsrewrite=${value}`;

            expect([HOME, CLOUD, APPS, ANY].map((platform) => validate(text, platform))).toEqual([
                getExpected(servers),
                getExpected(servers),
                getExpected(apps),
                getExpected(servers ?? apps),
            ]);
        });

        it.each<[string, string, Platform[]]>([
            [
                'all products',
                'NOERROR FORMERR SERVFAIL NXDOMAIN NOTIMPL REFUSED YXDOMAIN YXRRSET NXRRSET NOTAUTH NOTZONE',
                [],
            ],
            [
                'AdGuard Home and AdGuard DNS',
                'BADALG BADCOOKIE BADKEY BADMODE BADNAME BADSIG BADTIME BADTRUNC DSOTYPENI NOTIMP',
                [APPS, ANY],
            ],
        ])('can have these response codes for %s: %s', (_products, codes, expected) => {
            for (const value of codes.split(' ').map((code) => `${code};A;192.0.2.1`)) {
                const error = `error: ${PREFIXES.code}: 'dnsrewrite': '${value}'`;

                for (const platform of ALL) {
                    expect(validate(`||example.org^$dnsrewrite=${value}`, platform))
                        .toEqual(expected.includes(platform) ? [error] : []);
                }
            }
        });

        it('are optional', () => {
            for (const platform of ALL) {
                expect(validate('||example.org^$dnsrewrite', platform)).toEqual([]);
                expect(validate('@@||example.org^$dnsrewrite', platform)).toEqual([]);
            }
        });

        it('need a dot at the end of a PTR record only in the apps', () => {
            const pattern = '||1.0.0.127.in-addr.arpa.^';
            const withDot = `${pattern}$dnsrewrite=NOERROR;PTR;example.net.`;
            const withoutDot = `${pattern}$dnsrewrite=NOERROR;PTR;example.net`;
            const error = `error: ${PREFIXES.record}: 'dnsrewrite'`;

            for (const platform of ALL) {
                expect(validate(withDot, platform)).toEqual([]);
                expect(validate(withoutDot, platform))
                    .toEqual(SERVERS.includes(platform) && platform !== ANY
                        ? []
                        : [`${error}: 'NOERROR;PTR;example.net'`]);
                expect(validate(`${pattern}$dnsrewrite=NOERROR;PTR;a b.`, platform))
                    .toEqual([`${error}: 'NOERROR;PTR;a b.'`]);
            }
        });

        it.each([
            ['||1.0.0.127.in-addr.arpa.^', true],
            ['|1.0.0.127.in-addr.arpa.|', true],
            ['||1.0.8.b.d.0.1.0.0.2.ip6.arpa./', true],
            // The domain in the documentation has no dot
            ['||1.0.0.127.in-addr.arpa^', false],
            ['1.0.0.127.in-addr.arpa.^', false],
            ['||1.0.0.127.in-addr.arpa.', false],
            ['||*.0.0.127.in-addr.arpa.^', false],
            ['||in-addr.arpa.^', false],
            ['||example.org^', false],
            [String.raw`/\.in-addr\.arpa\.$/`, false],
        ])('with a PTR record need the pattern of an address in the apps: %s', (pattern, isValid) => {
            const error = `error: ${RULE_VALIDATION_MESSAGE.PTR_PATTERN}`;

            for (const platform of ALL) {
                for (const value of ['NOERROR;PTR;example.net.', 'NXDOMAIN;ptr;example.net.']) {
                    expect(validate(`${pattern}$dnsrewrite=${value}`, platform))
                        .toEqual(isValid || platform === HOME || platform === CLOUD ? [] : [error]);
                }

                expect(validate(`${pattern}$dnsrewrite=NOERROR;TXT;PTR`, platform)).toEqual([]);
            }

            expect(validate(`${pattern}$client=NOERROR;PTR;example.net.`, ANY)).toEqual([]);

            // The apps ignore empty parts
            for (const value of [
                'NOERROR;TYPE12;example.net.',
                ';NOERROR;PTR;example.net.',
                'NOERROR;;PTR;example.net.',
            ]) {
                expect(validate(`${pattern}$dnsrewrite=${value}`, APPS)).toEqual(isValid ? [] : [error]);
            }
        });
    });

    describe('values of the modifiers for clients and locations', () => {
        const INVALID = VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES;

        it.each<[string, Platform[], string[]]>([
            ['client=192.0.2.1|2001:db8::/32|~kids', [HOME, CLOUD], []],
            [String.raw`client="Mary's\, John's\, and Boris's laptops"|~'a\|b'`, [HOME, CLOUD], []],
            ['client=a||b', [HOME, CLOUD], []],
            [String.raw`client=a\|~`, [HOME, CLOUD], []],
            ['client=|', [HOME, CLOUD], [`${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'client'`]],
            ['client=~|a|\'\'|~""', [HOME, CLOUD], [`${INVALID}: 'client': '~', '''', '~""'`]],
            [
                'ctag=device_audio|device_camera|device_gameconsole|device_laptop|device_nas|device_other|device_pc'
                    + '|~device_phone|~device_printer|~device_securityalarm|~device_tablet|~device_tv',
                [HOME],
                [],
            ],
            [
                'ctag=os_android|os_ios|~os_linux|os_macos|os_other|~os_windows|user_admin|user_child|user_regular',
                [HOME],
                [],
            ],
            ['ctag=device_car|DEVICE_PC|~|', [HOME], [`${INVALID}: 'ctag': 'device_car', 'DEVICE_PC', '~', ''`]],
            ['respgeo=US|~gb|--|AS--|~AS64496', [CLOUD], []],
            ['respgeo=AS4294967295', [CLOUD], []],
            ['respgeo=AS4294967296', [CLOUD], [`${INVALID}: 'respgeo': 'AS4294967296'`]],
            [
                'respgeo=USA|U|~~us|as64496|AS1a|-|',
                [CLOUD],
                [`${INVALID}: 'respgeo': 'USA', 'U', '~~us', 'as64496', 'AS1a', '-', ''`],
            ],
        ])('%s on [%s]: %s', (modifier, supported, errors) => {
            for (const platform of ALL) {
                const name = platform.toHumanReadable();

                expect(validate(`||example.org^$${modifier}`, platform)).toEqual(
                    supported.includes(platform) || platform === ANY
                        ? errors.map((error) => `error: ${error}`)
                        : [`error: ${name} does not support the modifier`],
                );
            }
        });

        it.each(['client', 'ctag', 'respgeo'])('are required for $%s', (name) => {
            const messages = ALL.map((platform) => validate(`||example.org^$${name}`, platform)).flat();

            expect(messages.filter((message) => message.includes(VALIDATION_ERROR_PREFIX.VALUE_REQUIRED)))
                .toHaveLength(name === 'client' ? 3 : 2);
        });
    });

    it.each(['client=a', 'ctag=user_child', 'dnsrewrite', 'dnstype=A', 'respgeo=US'])(
        'have $%s, but the products for web traffic do not',
        (modifier) => {
            expect(validate(`||example.org^$${modifier}`, ANY)).toEqual([]);
            expect(validate(`||example.org^$~${modifier}`, ANY)).not.toEqual([]);

            for (const platform of [APP, Platform.AdgExtChrome, Platform.UboExtFirefox, Platform.AbpExtChrome]) {
                expect(validate(`||example.org^$${modifier}`, platform))
                    .toEqual([`error: ${platform.toHumanReadable()} does not support the modifier`]);
            }
        },
    );

    it('accept host rules', () => {
        const rule = parser.parse('127.0.0.1 example.org', { parseHostRules: true });

        for (const platform of ALL) {
            const context = new ValidationContext();
            RuleValidator.validate(rule, platform, context);
            expect(context.issues ?? []).toEqual([]);
        }
    });
});

describe('regular expressions of AdGuard apps', () => {
    describe.each([
        ['removeparam', (pattern: string) => `/${pattern}/`],
        ['urltransform', (pattern: string) => `/${pattern}/b/`],
        ['app', (pattern: string) => `/${pattern}/`],
        ['domain', (pattern: string) => `/${pattern}/`],
    ])('$%s', (name, getValue) => {
        // New versions of JavaScript have `(?i:a)`, so its result must not depend on the version
        it.each([
            'a',
            '(?i)a',
            '(?i:a)',
            '(*UCP)a',
            '(?>a)b',
            '(?<=a)b',
            '(?<!a)b',
            'a*+',
            'a++',
            'a?+',
            'a{2}+',
            String.raw`\QE(\E`,
            String.raw`\Q\((\E`,
            String.raw`\Q(`,
            String.raw`\x{41}\x{42}{2}`,
            String.raw`[\x{61}-\x{7a}]`,
            String.raw`[\x{61}-b]`,
            String.raw`[b-\x{ff}]`,
            String.raw`\Qa.b\E+`,
            '[a]++',
            // Escaped characters and character classes do not have this syntax
            String.raw`\[(?i)a]`,
            '[?+-.]',
            String.raw`[\]?+-.]`,
        ])('accepts %s', (pattern) => {
            expect(validate(`||example.com^$${name}=${getValue(pattern)}`, APP)).toEqual([]);
        });

        it.each([
            '[',
            '+a',
            '*a',
            '(a',
            '(?:a',
            '(?=a',
            '(?!a',
            'a?(',
            'a*(',
            // The rest of the pattern must be valid too
            '(?<=a',
            '(?<!a)b(',
            '(?i)a(',
            'a++(',
            '[*+',
            String.raw`\*+(`,
            String.raw`\Qa\E(\Qb\E`,
            // The last `/` is always the end
            'a\\',
        ])('rejects %s', (pattern) => {
            expect(validate(`||example.com^$${name}=${getValue(pattern)}`, APP)).toHaveLength(1);
        });
    });

    it.each([
        // They read `\$` as `$`, which cannot be repeated
        [String.raw`||example.com^$domain=/^\$?a/`, false],
        [String.raw`||example.com^$domain=/a\$/`, true],
        // In the name of an app, they do it only with `|`
        [String.raw`||example.com^$app=/^\$?a/`, true],
        [String.raw`||example.com^$app=/a{2\,1}/`, true],
        [String.raw`||example.com^$app=/a\|*b/`, false],
    ])('an escaped character in %s: %s', (text, isValid) => {
        expect(validate(text, APP).length === 0).toBe(isValid);
    });

    it.each([EXTENSION, UBO])('%s does not have their syntax in $domain', (platform) => {
        expect(validate('||example.com^$domain=/(?i)a/', platform)).toHaveLength(1);
    });
});

describe('rules that AdGuard apps read as a regular expression without modifiers', () => {
    it.each([
        [String.raw`/ads/$domain=/example\.org$/`, true],
        [String.raw`@@/ads/*$domain=/example\.org$/`, true],
        [String.raw`/ads$domain=/example\.org$/`, true],
        [String.raw`/ads/$cookie=/[a$b]/,domain=/example\.org$/`, true],
        [String.raw`/ads/$_,domain=/example\.org/`, true],
        [String.raw`/ads/$3p,domain=/example\.org/`, true],
        [String.raw`/ads/$~3p,domain=/example\.org/`, false],
        // The rule does not start with `/`
        [String.raw`||example.com^$domain=/example\.org$/`, false],
        // The rule does not end with `/`
        [String.raw`/ads/$domain=/example\.org$/,script`, false],
        // The last `$` is the start of the modifiers
        [String.raw`/ads/$domain=/example\.org/`, false],
        [String.raw`/ads/$domain=/example\.org\$/`, false],
        // The rule has no modifiers
        ['/ads$/', false],
    ])('%s: %s', (text, isReported) => {
        const message = RULE_VALIDATION_MESSAGE.READ_AS_REGEXP;

        expect(validate(text, APP)).toEqual(isReported ? [`error: ${message}`] : []);
        // It is only a warning for the other AdGuard products
        for (const platform of [EXTENSION, Platform.AdgCbIos]) {
            expect(validate(text, platform).includes(`warn: ${message}`)).toBe(isReported);
        }
        expect(validate(text, UBO).some((issue) => issue.includes(message))).toBe(false);
    });
});

describe('`$` that AdGuard apps read as the start of the modifiers', () => {
    const IN_COOKIE = `${VALIDATION_ERROR_PREFIX.DOLLAR_SIGN}: 'cookie'`;
    const IN_PATTERN = RULE_VALIDATION_MESSAGE.DOLLAR_SIGN_IN_PATTERN;

    it.each([
        ['/ads$/$domain=/x$/,script', IN_PATTERN],
        ['||example.com/a$b/c^$domain=/x$/', IN_PATTERN],
        ['||example.com^$cookie=a$.b,domain=/x$/', IN_COOKIE],
        ['||example.com^$~third-party,cookie=/a$b/,domain=x.com', IN_COOKIE],
        ['||example.com^$domain=/x$/,cookie=/a$b/', IN_COOKIE],
        // The `$` at the end starts an empty list
        ['||example.com/a$/b$cookie=a$', IN_COOKIE],
        ['/ads$/$domain=/x/', undefined],
        // There is no `/` between the two `$`
        ['||example.com/a$b^$domain=/x$/', undefined],
        // The rule has no modifiers
        ['||example.com/a$b/c', undefined],
        ['||example.com/a$b\\', undefined],
        ['/ads$1\\', undefined],
    ])('%s: %s', (text, message) => {
        expect(validate(text, APP)).toEqual(message ? [`error: ${message}`] : []);
        expect(validate(text, EXTENSION)).toEqual(message ? [`warn: ${message}`] : []);
        expect(validate(text, UBO).some((issue) => issue.includes('AdGuard apps'))).toBe(false);
    });
});

describe('domains of cosmetic rules', () => {
    it.each<[string, Platform[]]>([
        ['*', [APP, EXTENSION, UBO]],
        ['example.*', [APP, EXTENSION, UBO]],
        ['*.example.*', [APP]],
        ['*.example.org', [APP]],
        ['*example.org', [APP]],
        ['example.**', [APP]],
        ['*.*', [APP]],
        ['[2001:DB8::1]', [APP, UBO]],
        ['[::1]>>', [APP, UBO]],
        ['[1:2]', [APP]],
        ['[a]', [APP]],
        ['example.org>>', [APP, UBO]],
        ['example.*>>', [APP, UBO]],
        ['*>>', [APP, UBO]],
        ['EXAMPLE.org', [APP, UBO]],
        ['.example.org', [APP]],
        ['example.org.', [APP]],
        ['example.org:8080', [APP]],
        ['a+b.org', [APP]],
        ['a[b.org', [APP]],
        ['a`b.org', [APP]],
        ['a{b.org', [APP]],
        ['a!b.org', [APP]],
        ['a"b.org', [APP]],
        ['user@example.org', [APP]],
        ['example>>.org', [APP]],
        ['[1.2.3.4]', [APP]],
        // AdGuard apps divide the list at an unescaped comma, also in a regular expression
        ['/a{1,2}/', [EXTENSION, UBO]],
        [String.raw`/a{1\,2}/`, [APP, EXTENSION, UBO]],
        // AdGuard reads `\,` as `,`, and uBlock Origin reads `\|` as `|`
        [String.raw`/a{2\,1}/`, [UBO]],
        [String.raw`/example\.org\/a{2\,1}/`, [UBO]],
        [String.raw`/a\|*b/`, [APP, EXTENSION]],
        [String.raw`/example\.org\/a\|*b/`, [APP, EXTENSION]],
        // AdGuard apps add another `$` before the path
        [String.raw`/example\.org$\/x/`, [EXTENSION, UBO]],
        [String.raw`/example\.org\/x$/`, [APP, EXTENSION, UBO]],
        // uBlock Origin ends the regular expression at the first unescaped slash
        ['/example.org/x/', [APP, EXTENSION]],
        [String.raw`/a\\/b/`, [APP, EXTENSION]],
        // It looks for the path at the closing slash too
        [String.raw`/a\\/`, [APP, EXTENSION]],
        [String.raw`/a\/b\\/`, [APP, EXTENSION, UBO]],
    ])('%s', (domain, expected) => {
        for (const platform of [APP, EXTENSION, UBO]) {
            const isValid = validate(`${domain}##.ad`, platform).length === 0;
            expect([platform.toString(), isValid]).toEqual([platform.toString(), expected.includes(platform)]);
        }
    });

    it.each([
        ['example.org', true],
        ['EXAMPLE.org', true],
        ['[::1]', true],
        ['example.*', true],
        ['~example.*', true],
        ['*', false],
        ['*.example.org', false],
        ['example.*.org', false],
        ['example*', false],
        ['example.org,*', false],
        [String.raw`/example\.org/`, false],
        [String.raw`/example\.org\/x/`, false],
        ['example.org/x', false],
    ])('%s for Adblock Plus', (domains, expected) => {
        for (const platform of [Platform.AbpExtChrome, Platform.AbpExtChromeMv3, Platform.AbpExtAny]) {
            expect(validate(`${domains}##.ad`, platform).length === 0).toBe(expected);
        }
    });
});

describe('regular expressions whose path cannot be separated', () => {
    const REGEXP = String.raw`/^example\.(org|com)(\/|$)/`;
    const WARNING = `warn: ${RULE_VALIDATION_MESSAGE.PATH_NOT_SEPARATED}: '${REGEXP}'`;
    const getError = (domain: string): string => `error: ${RULE_VALIDATION_MESSAGE.INVALID_DOMAIN}: '${domain}'`;

    // The browser extension keeps the rule as it is, and compares the regular expression with the domain
    it.each([
        [`${REGEXP}##.ad`, [WARNING]],
        [`${REGEXP}#%#a()`, [WARNING]],
        [`~${REGEXP}##.ad`, [WARNING]],
        [`${REGEXP},~a.example.org##.ad`, [WARNING]],
        [`[$path=/x]${REGEXP}##.ad`, [WARNING]],
        [`example.net,${REGEXP}##.ad`, [WARNING]],
        // The other paths of the rule are not separated either
        [`${REGEXP},example.net/x##.ad`, [WARNING, getError('example.net/x')]],
        [String.raw`${REGEXP},/example\.net\/x/##.ad`, [WARNING, getError(String.raw`/example\.net\/x/`)]],
        // It does not know the syntax of the other products
        [`${REGEXP}##.ad:matches-path(/x)`, [getError(REGEXP)]],
        [`${REGEXP}#$#log a`, [getError(REGEXP)]],
        // The whole regular expression is not valid
        [String.raw`/example\.org(\/|$/##.ad`, [getError(String.raw`/example\.org(\/|$/`)]],
        [String.raw`/example\.org(\/|$){2\,1}/##.ad`, [getError(String.raw`/example\.org(\/|$){2\,1}/`)]],
        // They are not regular expressions with a path
        ['/a[^]b/##.ad', []],
        ['x(a/b)c##.ad', [getError('x(a/b)c')]],
    ])('%s for the browser extension', (text, issues) => {
        for (const platform of [EXTENSION, Platform.AdgExtChromeMv3, Platform.AdgExtAny]) {
            expect(validate(text, platform)).toEqual(issues);
        }
    });

    it.each([APP, Platform.AdgAny, Platform.AdgCbSafari, UBO])('it is an error for %s', (platform) => {
        expect(validate(`${REGEXP}##.ad`, platform)).toEqual([getError(REGEXP)]);
    });
});

describe('length of the domains', () => {
    // It is 252 bytes, but only 168 characters
    const DOMAIN = 'é.'.repeat(84);
    const REGEXP = 'é'.repeat(126);

    it.each([
        // The first text makes the domain 255 bytes long, the second one 256
        [`||example.com^$domain=example.org|${DOMAIN}`, 'org', 'info'],
        [`||example.com^$domain=~${DOMAIN}`, 'org', 'info'],
        [`||example.com^$domain=/${REGEXP}`, 'a/', 'aa/'],
        [`||example.com^$to=${DOMAIN}`, 'a.*', 'aa.*'],
        [`*$domain=example.org,denyallow=${DOMAIN}`, 'org', 'info'],
        [`example.org,${DOMAIN}`, 'org##.ad', 'info##.ad'],
        [`~${DOMAIN}`, 'org##.ad', 'info##.ad'],
        [`/${REGEXP}`, 'a/##.ad', 'aa/##.ad'],
        // The path does not count, only the regular expression of the domain, which ends with `$`
        [`${DOMAIN}`, `org/${DOMAIN}##.ad`, `info/${DOMAIN}##.ad`],
        [`/${REGEXP}`, String.raw`\/${DOMAIN}/##.ad`, String.raw`a\/${DOMAIN}/##.ad`],
    ])('%s has a limit only for AdGuard apps', (start, valid, invalid) => {
        for (const platform of [APP, Platform.AdgOsAny, Platform.AdgAny]) {
            expect(validate(start + valid, platform)).toEqual([]);
            expect(validate(start + invalid, platform)).toHaveLength(1);
        }
        for (const platform of [EXTENSION, Platform.UboExtFirefox]) {
            expect(validate(start + invalid, platform)).toEqual([]);
        }
    });
});

describe('domain lists of the rules that the browser applies', () => {
    const MV3 = Object.values(PlatformSpecific).filter((browser) => browser.endsWith('_mv3'));

    /**
     * Checks the issues of a rule in every browser with Manifest V3.
     *
     * @param text Rule text.
     * @param product Product.
     * @param values Expected end of the error, if there is one: the modifier and the values that it cannot have.
     */
    const expectError = (text: string, product: ProductCode, values?: string): void => {
        for (const browser of MV3) {
            expect(validate(text, new Platform(product, PlatformType.Ext, browser)))
                .toEqual(values ? [`error: ${VALIDATION_ERROR_PREFIX.MANIFEST_V3_VALUES}: ${values}`] : []);
        }
    };

    it.each([
        ['||example.com^$domain=/a/', "'domain': '/a/'"],
        ['||example.com^$domain=example.org|~/a/|example.*|*', "'domain': '/a/', '*'"],
        ['||example.com^$to=/a/|example.org', "'to': '/a/'"],
        // It does not limit the rule
        ['||example.com^$to=*', undefined],
        ['||example.com^$script,domain=~*', "'domain': '*'"],
        ['||example.com^$removeparam=a,domain=/a/', "'domain': '/a/'"],
        ['@@||example.com^$document,domain=/a/', "'domain': '/a/'"],
        // The browser extension applies these rules
        ['||example.com^$cookie=a,domain=/a/|*', undefined],
        ['||example.com^$popup,domain=/a/|*', undefined],
        ['@@||example.com^$elemhide,domain=/a/|*', undefined],
        ['@@||example.com^$ehide,domain=/a/|*', undefined],
        ['@@||example.com^$generichide,domain=/a/|*', undefined],
        ['@@||example.com^$specifichide,domain=/a/|*', undefined],
        ['@@||example.com^$jsinject,domain=/a/|*', undefined],
        // It is not a domain
        ['||example.com^$urltransform=/a/b/', undefined],
    ])('%s for AdGuard', (text, values) => {
        expectError(text, ProductCode.Adg, values);
        for (const platform of [EXTENSION, Platform.AdgExtAny, Platform.AdgAny]) {
            expect(validate(text, platform)).toEqual([]);
        }
    });

    it.each([
        ['||example.com^$domain=example.org|~example.*', "'domain': 'example.*'"],
        ['||example.com^$popup,domain=example.*', undefined],
        ['@@||example.com^$elemhide,domain=example.*', undefined],
        ['@@||example.com^$generichide,domain=example.*', undefined],
    ])('%s for Adblock Plus', (text, values) => {
        expectError(text, ProductCode.Abp, values);
        expect(validate(text, Platform.AbpExtChrome)).toEqual([]);
    });

    it('does not report an invalid modifier again', () => {
        expect(validate('||example.com^$domain=/a/|b..c', Platform.AdgExtChromeMv3)).toEqual([
            `error: ${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'b..c'`,
        ]);
    });
});

describe('patterns of $network rules', () => {
    it.each([
        '1.2.3.4',
        '|1.2.3.4',
        '1.2.3.4^',
        '1.2.3.4:1',
        '1.2.3.4:65535^',
        '1.2.3.*',
        '1.2.*',
        '1.*:80',
        '*',
        '[2001:DB8::A]',
        '[2001:db8::1]:443^',
        '[1::]',
        '[1:2:*]',
        '[1::*]',
        '[*]',
        '/1/',
        String.raw`/^1\.2\.3\.4:(80|443)$/`,
        // Only the regular expressions of the apps have this syntax
        '/1++/',
    ])('%s is valid', (pattern) => {
        expect(validate(`${pattern}$network`, APP)).toEqual([]);
    });

    it.each([
        '1.2.3',
        '1.2.3.4.5',
        '1.2.3.256',
        '256.*',
        '1.2.3*',
        '1.2.*.4',
        '1.2.3.4.*',
        '1.2.3.4:0',
        '1.2.3.4:65536',
        '1.2.3.4/24',
        '||1.2.3.4',
        '::1',
        '[1:2*]',
        '[1:2:3]',
        '[::ffff:1.2.3.4]',
        'example.org',
        '/[/',
        '/+1/',
        String.raw`/1\.2\.3\.4:(80|443/`,
    ])('%s is not valid', (pattern) => {
        expect(validate(`${pattern}$network`, APP)).toEqual([
            `error: ${RULE_VALIDATION_MESSAGE.INVALID_NETWORK_PATTERN}`,
        ]);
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
        ['$$div:contains(ad) p', Platform.AdgOsWindows, 0],
        // Another condition after it does not matter
        ['$$div:contains(ad):empty > p', Platform.AdgOsWindows, 1],
        ['$$div[min-length="5"][id="a"] > p', Platform.AdgOsWindows, 1],
        // One error for a selector is enough
        ['$$div:contains(ad) > p > a', Platform.AdgOsWindows, 1],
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
        // The regular expressions of the domain and of the path must be valid
        ...[APP, EXTENSION, UBO].flatMap((platform): [string, Platform, number][] => [
            ['/[/##.ad', platform, 1],
            ['/(/##.ad', platform, 1],
            ['/+a/##.ad', platform, 1],
            ['//##.ad', platform, 1],
            ['/example.org##.ad', platform, platform === EXTENSION ? 0 : 1],
            [String.raw`/(example\.org\/x)/##.ad`, platform, 1],
            [String.raw`/example\.org\/x)/##.ad`, platform, 1],
        ]),
        ['/(?i)a/##.ad', APP, 0],
        ['/(?i)a/##.ad', EXTENSION, 1],
        ['/(?i)a/##.ad', UBO, 1],
        // The path does not change the check of the domain
        ...['*.example.org', '[::1]', 'example.org>>'].map((domain): [string, Platform, number] => (
            [`${domain}/x##.ad`, EXTENSION, 1]
        )),
        ['*.example.org/x##.ad', UBO, 1],
        ['[::1]/x##.ad', UBO, 0],
        ['example.*/x##.ad', EXTENSION, 0],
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
        // The error of the modifier is enough
        ['1.2.3.4.5$network', UBO, 1],
        // A negated modifier of a resource type can be used with it, others cannot
        ['1.2.3.4$network,~third-party', APP, 1],
        ['||example.com^$domain=[::1]', APP, 0],
        ['||example.com^$domain=x::1]', APP, 1],
        ['||example.com^$domain=[::1x', APP, 1],
        ['||example.com^$domain=a.com,domain=b.com', Platform.AbpExtChrome, 0],
        ['||example.com^$removeheader=request:c', EXTENSION, 0],
        ['||example.com^$removeparam=a(b/', APP, 0],
        ['||example.com^$removeparam=a(b/', UBO, 0],
        // Names in upper case have the same checks: the warnings of the names, and the error
        ['||example.com^$DENYALLOW=x.com,DOMAIN=a.com', APP, 3],
        // The `$` in the pattern of a rule with modifiers is not a mistake
        ['||example.com/a$script/b$image', APP, 0],
        [String.raw`$cookie=/a\,b/`, Platform.AdgOsWindows, 0],
        ['$cookie=/a,b/', Platform.AdgOsWindows, 1],
        // The apps look for the start of the modifiers from the end of the rule
        [String.raw`$cookie=/[a$b]/,domain=/example\.org$/`, APP, 0],
        ['$cookie=/[a$b]/,app=$.x', APP, 0],
        ['$cookie=/[a$b]/,third-party', APP, 1],
        ['$COOKIE=/[a$b]/,domain=/a$/', APP, 1],
        [String.raw`$cookie=/[a$b]/,domain=/a\$/`, APP, 1],
        ['$cookie=/a,b$c/,domain=/a$/', APP, 1],
        // Only the `$` of `$removeparam` is a problem, and the modifiers cannot be used together
        ['$cookie=/[a$b]/,removeparam=/a$c/', APP, 2],
        ['||example.com^$domain=/x/,cookie=a$.b', APP, 0],
        ['$cookie=/a,b/', Platform.AdgExtChrome, 1],
        ['||example.com^$removeparam=/xx$y/', Platform.AdgOsWindows, 1],
        ['||example.com^$removeparam=/xx$y/', Platform.UboExtFirefox, 0],
    ])('%s for %s has %i issue(s)', (text, platform, count) => {
        expect(validate(text, platform)).toHaveLength(count);
    });

    it.each([
        ['||example.com/ad$script.js', true],
        ['||example.com/a$b$image/c', true],
        ['||example.com/ad$third-party.js', true],
        ['||example.com/ad$3p.js', true],
        ['||example.com/ad$SCRIPT.js', false],
        ['||example.com/ad$scriptA.js', false],
        [String.raw`||example.com/ad\$script/a`, false],
        ['script.js', false],
        ['||example.com/ad$scripts.js', false],
        ['||example.com/ad$.script', false],
    ])('modifier name in the pattern of %s: %s', (text, isReported) => {
        const issues = validate(text, Platform.AdgAny);
        expect(issues.some((issue) => issue.includes(RULE_VALIDATION_MESSAGE.MODIFIER_IN_PATTERN))).toBe(isReported);
    });

    it('does not check the text of an HTML filtering rule', () => {
        const context = new ValidationContext();
        const rule = parser.parse('$$div:contains(a) > p', { parseHtmlFilteringRuleBodies: false });
        RuleValidator.validate(rule, APP, context);
        expect(context.issues).toBeNull();
    });

    it('does not check host rules', () => {
        const context = new ValidationContext();
        RuleValidator.validate(parser.parse('0.0.0.0 example.com', { parseHostRules: true }), APP, context);
        expect(context.issues).toBeNull();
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
        String.raw`/(a\/b)/`,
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

            const isValid = !validate(text, EXTENSION).some((issue) => (
                issue.includes(RULE_VALIDATION_MESSAGE.INVALID_DOMAIN)
                || issue.includes(RULE_VALIDATION_MESSAGE.PATH_NOT_SEPARATED)
            ));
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

    it.each(['#@%#//scriptlet()', "#@%#//scriptlet('')"])('can be omitted in %s', (rule) => {
        expect(validate(rule, EXTENSION)).toEqual([]);
    });

    it.each([
        [
            'example.com##+js(aopr, a):matches-path(/b)',
            UBO,
            [`warn: ${RULE_VALIDATION_MESSAGE.SCRIPTLET_SUFFIX_NOT_APPLIED}`],
        ],
        ['example.com##+js(aopr, a)', UBO, []],
        [
            'example.com##+js(aopr, a):matches-path(/b)',
            EXTENSION,
            [`error: ${RULE_VALIDATION_MESSAGE.UNKNOWN_SCRIPTLET}: 'aopr'`],
        ],
        ["[$path=/b]example.com#%#//scriptlet('abort-on-property-read', 'a')", EXTENSION, []],
        ["[$path=/b]example.com#%#//scriptlet('aopr', 'a')", UBO, []],
    ])('%s for %s: %j', (rule, platform, expected) => {
        expect(validate(rule, platform)).toEqual(expected);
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
            // They end with a regular expression that has a `$`, e.g. `$domain=/example\.org$/`
            [`error: ${RULE_VALIDATION_MESSAGE.READ_AS_REGEXP}`]: 3,
        });
    });

    it('uBlock Origin list', () => {
        expect(countIssues('ubo-filters', Platform.UboExtFirefox)).toEqual({});
    });
});
