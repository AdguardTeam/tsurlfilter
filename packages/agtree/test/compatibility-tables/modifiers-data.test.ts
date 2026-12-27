import { describe, expect, test } from 'vitest';

import { parseModifier } from '../../src/ast-utils/parsing';
import { modifiersCompatibilityTable, Platform } from '../../src/compatibility-tables';
import { modifierValidator } from '../../src/validator';

/**
 * Names and products as test titles and arguments.
 */
const PRODUCTS = Platform.getAllConcretePlatforms().map((platform) => [platform.toString(), platform] as const);

const APPS = [Platform.AdgOsWindows, Platform.AdgOsMac, Platform.AdgOsAndroid, Platform.AdgOsLinux];
const ADG_MV2 = [Platform.AdgExtChrome, Platform.AdgExtOpera, Platform.AdgExtEdge, Platform.AdgExtFirefox];
const ADG_MV3 = [Platform.AdgExtChromeMv3, Platform.AdgExtOperaMv3, Platform.AdgExtEdgeMv3];
const ALL_ADG_MV3 = [...ADG_MV3, Platform.AdgExtFirefoxMv3];
const SAFARI = [Platform.AdgCbIos, Platform.AdgCbSafari];
const UBO_MV2 = [Platform.UboExtChrome, Platform.UboExtOpera, Platform.UboExtEdge, Platform.UboExtFirefox];
const UBO_MV3 = [Platform.UboExtChromeMv3, Platform.UboExtOperaMv3, Platform.UboExtEdgeMv3];
const ABP_CHROMIUM_MV2 = [Platform.AbpExtChrome, Platform.AbpExtOpera, Platform.AbpExtEdge];
const ABP_MV2 = [...ABP_CHROMIUM_MV2, Platform.AbpExtFirefox];
const ABP_MV3 = [Platform.AbpExtChromeMv3, Platform.AbpExtOperaMv3, Platform.AbpExtEdgeMv3];

/**
 * Validates one modifier for one product.
 *
 * @param platform Product.
 * @param raw Modifier text.
 * @param isException Whether the modifier belongs to an exception rule.
 *
 * @returns Whether the modifier is valid.
 */
const isValid = (platform: Platform, raw: string, isException = false): boolean => (
    modifierValidator.validate([platform], parseModifier(raw), isException).valid
);

describe('modifier data', () => {
    /**
     * Conflicting names of every product. A shared conflict list may name a modifier which only some products
     * of the same adblocker support.
     */
    const knownNames = new Map(PRODUCTS.map(([, { product }]) => [
        product,
        new Set(PRODUCTS.filter(([, other]) => other.product === product).flatMap(([, other]) => (
            [...modifiersCompatibilityTable.getAll(other).values()].flat().map(({ name }) => name)
        ))),
    ]));

    describe.each(PRODUCTS)('consistency for %s', (_id, platform) => {
        const names = [...modifiersCompatibilityTable.getAll(platform).keys()];

        test('has one entry for every name', () => {
            const ambiguous = names.filter((name) => modifiersCompatibilityTable.queryAll(name, platform).length !== 1);

            expect(ambiguous).toEqual([]);
        });

        test('names conflicting modifiers by the canonical name of the adblocker', () => {
            const unknown = names.flatMap((name) => {
                const data = modifiersCompatibilityTable.get(name, platform);
                return (data?.conflicts ?? [])
                    .filter((other) => !knownNames.get(platform.product)?.has(other))
                    .map((other) => `${name}: ${other}`);
            });

            expect(unknown).toEqual([]);
        });

        test('does not list a modifier as its own conflict', () => {
            const own = names.filter((name) => {
                const data = modifiersCompatibilityTable.get(name, platform);
                return data?.conflicts?.includes(data.name);
            });

            expect(own).toEqual([]);
        });
    });

    describe('support', () => {
        test.each([
            ['xmlprune', APPS, [...ADG_MV2, ...ADG_MV3, ...SAFARI, Platform.AdgCbAndroid, ...UBO_MV2]],
            ['strict-first-party', [...APPS, ...UBO_MV2], [...ADG_MV2, ...ADG_MV3, ...SAFARI, ...UBO_MV3]],
            ['strict3p', [...APPS, ...UBO_MV2], [...ADG_MV2, ...ADG_MV3, ...SAFARI, ...UBO_MV3]],
            ['reason', [...APPS, ...UBO_MV2], [...ADG_MV2, ...ADG_MV3, ...SAFARI, ...UBO_MV3]],
            ['popunder', [...APPS, ...UBO_MV2], [...ADG_MV2, ...ADG_MV3, ...SAFARI, ...UBO_MV3, ...ABP_MV2]],
            ['from', [...APPS, ...SAFARI, ...UBO_MV2, ...UBO_MV3], [...ADG_MV2, ...ADG_MV3, Platform.AdgCbAndroid]],
            [
                'permissions',
                [...APPS, ...ADG_MV2, ...ADG_MV3, ...UBO_MV2, ...UBO_MV3],
                [...SAFARI, Platform.AdgCbAndroid],
            ],
            ['stealth', [...APPS, ...ADG_MV2, ...ADG_MV3], [...SAFARI, ...UBO_MV2, ...ABP_MV2]],
            ['content', [...APPS, Platform.AdgExtFirefox], [Platform.AdgExtChrome, ...ADG_MV3, ...SAFARI]],
            ['redirect-rule', [...APPS, ...ADG_MV2, ...UBO_MV2], [...ADG_MV3, ...SAFARI, ...UBO_MV3]],
            ['urlblock', [...APPS, ...ADG_MV2, ...SAFARI], [...ADG_MV3, Platform.AdgCbAndroid]],
            ['method', [...APPS, ...ADG_MV2, ...ADG_MV3, ...SAFARI], [Platform.AdgCbAndroid, ...ABP_MV2]],
            ['object', [...APPS, ...ADG_MV2, Platform.AdgCbAndroid], SAFARI],
            ['important', [...APPS, ...ADG_MV2, ...ADG_MV3, ...SAFARI], [Platform.AdgCbAndroid]],
            ['popup', [...APPS, ...ADG_MV2, ...ADG_MV3, ...SAFARI], [Platform.AdgCbAndroid]],
            ['top', [...UBO_MV2, ...UBO_MV3], [Platform.UboExtFirefoxMv3, ...APPS, ...ADG_MV2, ...ABP_MV2]],
            ['requestheader', UBO_MV2, [...UBO_MV3, ...APPS, ...ADG_MV2]],
            ['uritransform', [...UBO_MV2, ...UBO_MV3], [...APPS, ...ADG_MV2]],
            ['ipaddress', UBO_MV2, [...UBO_MV3, ...APPS]],
            ['cname', [Platform.UboExtFirefox], [Platform.UboExtChrome, ...UBO_MV3, ...APPS]],
            [
                'sitekey',
                [...ABP_MV2, ...ABP_MV3],
                [Platform.AbpExtFirefoxMv3, ...APPS, ...ADG_MV2, ...UBO_MV2],
            ],
            [
                'addheader',
                [...ABP_MV2, ...ABP_MV3],
                [Platform.AbpExtFirefoxMv3, ...APPS, ...ADG_MV2, ...UBO_MV2],
            ],
            ['webbundle', [...ABP_CHROMIUM_MV2, ...ABP_MV3], [Platform.AbpExtFirefox, ...APPS, ...UBO_MV2]],
            [
                'header',
                [...APPS, ...ADG_MV2, ...ADG_MV3, ...UBO_MV2, Platform.AbpExtFirefox],
                [Platform.UboExtFirefoxMv3, Platform.AbpExtFirefoxMv3, ...ABP_CHROMIUM_MV2, ...ABP_MV3],
            ],
        ])('$%s is known only to the right products', (name, supported, unsupported) => {
            const supports = (platform: Platform): boolean => modifiersCompatibilityTable.supports(name, platform);

            expect(supported.filter((platform) => !supports(platform)).map(String)).toEqual([]);
            expect(unsupported.filter(supports).map(String)).toEqual([]);
        });

        test.each([
            [Platform.AdgOsWindows, 'doc', 'document'],
            [Platform.AdgOsWindows, 'css', 'stylesheet'],
            [Platform.AdgOsWindows, 'frame', 'subdocument'],
            [Platform.AdgExtChrome, 'queryprune', 'removeparam'],
            [Platform.AdgCbSafari, 'doc', 'document'],
            [Platform.UboExtFirefox, 'beacon', 'ping'],
            [Platform.UboExtFirefox, 'object-subrequest', 'object'],
            [Platform.UboExtFirefox, 'responseheader', 'header'],
            [Platform.UboExtFirefox, 'queryprune', 'removeparam'],
            [Platform.AbpExtChrome, 'background', 'image'],
            [Platform.AbpExtChrome, 'xbl', 'other'],
        ])('%s reads $%s as $%s', (platform, alias, name) => {
            const canonical = modifiersCompatibilityTable.get(name, platform);
            expect(canonical?.name).toBe(name);
            expect(modifiersCompatibilityTable.get(alias, platform)).toBe(canonical);
        });
    });

    describe('DNS products', () => {
        test.each([
            [Platform.AdgDnsHome, ['client', 'ctag', 'dnsrewrite', 'dnstype']],
            [Platform.AdgDnsCloud, ['client', 'dnsrewrite', 'dnstype', 'respgeo']],
            [Platform.AdgDnsApps, ['dnsrewrite', 'dnstype']],
        ])('%s supports only the DNS modifiers', (platform, ownNames) => {
            expect([...modifiersCompatibilityTable.getAll(platform).keys()].sort())
                .toEqual(['badfilter', 'denyallow', 'important', ...ownNames].sort());
        });

        test.each(['client', 'ctag', 'dnsrewrite', 'dnstype', 'respgeo'])('$%s is only for DNS products', (name) => {
            expect(modifiersCompatibilityTable.supports(name, Platform.Any)).toBe(false);
            expect(modifiersCompatibilityTable.supports(name, Platform.AdgDnsAny)).toBe(true);
            expect(modifiersCompatibilityTable.queryAll(name, Platform.AdgDnsAny).map(({ docs }) => docs))
                .toContain(`https://adguard-dns.io/kb/general/dns-filtering-syntax/#${name}-modifier`);
        });

        test('are not in the answers for the other products of AdGuard', () => {
            const { docs } = modifiersCompatibilityTable.get('important', Platform.AdgDnsHome)!;

            expect(docs).toBe('https://adguard-dns.io/kb/general/dns-filtering-syntax/#important-modifier');
            expect(modifiersCompatibilityTable.queryAll('important', Platform.AdgDnsAny).map((data) => data.docs))
                .toEqual([docs]);

            for (const platform of [Platform.AdgAny, Platform.Any]) {
                expect(modifiersCompatibilityTable.queryAll('important', platform).map((data) => data.docs))
                    .not.toContain(docs);
            }

            const grouped = [...modifiersCompatibilityTable.groupByProduct().values()]
                .flatMap((features) => features.get('important') ?? []);

            expect(grouped).toHaveLength(2);
            expect(grouped.map((data) => data.docs)).not.toContain(docs);
        });
    });

    describe('negation and rule type', () => {
        test.each([
            [Platform.AdgOsWindows, '~document', true],
            [Platform.AdgExtChrome, '~document', true],
            [Platform.UboExtFirefox, '~document', true],
            [Platform.AdgCbIos, '~document', false],
            [Platform.AdgCbIos, '~first-party', true],
            [Platform.UboExtFirefox, '~popup', true],
            [Platform.AdgOsWindows, '~popup', false],
            [Platform.UboExtFirefox, '~match-case', false],
            [Platform.UboExtFirefox, '~strict3p', false],
            [Platform.AdgOsWindows, '~match-case', false],
            [Platform.AdgExtChrome, '~match-case', true],
            [Platform.AdgOsWindows, '~strict-third-party', false],
            [Platform.AdgOsWindows, '~inline-script', false],
        ])('%s: %s is valid: %s', (platform, raw, expected) => {
            expect(isValid(platform, raw)).toBe(expected);
        });

        test.each([
            [Platform.UboExtFirefox, 'important', true, false],
            [Platform.AdgOsWindows, 'important', true, true],
            [Platform.UboExtFirefox, 'popunder', true, true],
            [Platform.AbpExtChrome, 'addheader=x-a:b', true, false],
            [Platform.AdgCbAndroid, 'document', false, true],
            [Platform.AdgOsWindows, 'hls', false, true],
            [Platform.AdgOsWindows, 'jsonprune', false, true],
            [Platform.AdgOsWindows, 'xmlprune', false, true],
            [Platform.UboExtFirefox, 'urlskip', false, true],
            [Platform.UboExtFirefox, 'uritransform', false, true],
            [Platform.UboExtFirefox, 'removeparam', true, true],
        ])('%s: $%s in blocking rules: %s, in exceptions: %s', (platform, raw, blocking, exception) => {
            expect(isValid(platform, raw)).toBe(blocking);
            expect(isValid(platform, raw, true)).toBe(exception);
        });
    });

    test.each([...APPS, ...ADG_MV2, ...ALL_ADG_MV3])('%s rejects the "all" modifier in exceptions', (platform) => {
        expect(isValid(platform, 'all', true)).toBe(false);
    });

    test.each(SAFARI)('%s accepts the "all" modifier in exceptions', (platform) => {
        expect(isValid(platform, 'all', true)).toBe(true);
    });

    describe('value formats', () => {
        test.each(ALL_ADG_MV3)('%s rejects header regexps', (platform) => {
            expect(isValid(platform, 'header=set-cookie:/foo/')).toBe(false);
            expect(isValid(platform, 'header=x:/')).toBe(false);
            expect(isValid(platform, 'header=x.name:/path')).toBe(true);
            expect(isValid(platform, 'header=server')).toBe(true);
            expect(isValid(platform, 'header=content-type:text/html')).toBe(true);
        });

        test.each([...APPS, ...ADG_MV2])('%s accepts header regexps', (platform) => {
            expect(isValid(platform, 'header=set-cookie:/foo/')).toBe(true);
        });

        test.each(ALL_ADG_MV3)('%s accepts removeparam lists', (platform) => {
            expect(isValid(platform, 'removeparam=a|b')).toBe(true);
            expect(isValid(platform, 'removeparam=a%7Cb|c')).toBe(true);
            expect(isValid(platform, 'removeparam=~a')).toBe(false);
            expect(isValid(platform, 'removeparam=/a|b/i')).toBe(false);
            expect(isValid(platform, 'removeparam=a|%zz')).toBe(false);
            expect(isValid(platform, 'removeparam=%80')).toBe(false);
            expect(isValid(platform, 'removeparam=a|%C3')).toBe(false);
            expect(isValid(platform, 'removeparam=%C3%A9')).toBe(true);
        });

        test.each(ADG_MV2)('%s accepts removeparam negation and regexps but rejects lists', (platform) => {
            expect(isValid(platform, 'removeparam=a|b')).toBe(false);
            expect(isValid(platform, 'removeparam=~a')).toBe(true);
            expect(isValid(platform, 'removeparam=/a|b/i')).toBe(true);
        });

        test.each([...APPS, ...ADG_MV2, ...ALL_ADG_MV3])('%s checks removeheader tokens', (platform) => {
            expect(isValid(platform, 'removeheader=x.name')).toBe(true);
            expect(isValid(platform, 'removeheader=request:x+name')).toBe(true);
            expect(isValid(platform, 'removeheader=x+name')).toBe(true);
            expect(isValid(platform, 'removeheader=x/name')).toBe(false);
            expect(isValid(platform, 'removeheader=origin')).toBe(false);
            expect(isValid(platform, 'removeheader=request:Origin')).toBe(false);
        });

        test.each([Platform.AdgOsWindows, Platform.AdgExtChrome])('%s checks every urltransform stage', (platform) => {
            expect(isValid(platform, 'urltransform=/a/b/x|pct')).toBe(false);
            expect(isValid(platform, 'urltransform=/a/b/|garbage|pct')).toBe(false);
            expect(isValid(platform, 'urltransform=pct|/a/b/ii|b64')).toBe(false);
            expect(isValid(platform, 'urltransform=/a|b/c|d/i|pct')).toBe(true);
            expect(isValid(platform, 'urltransform=/a\\/b/c\\/d/s|b64')).toBe(true);
        });

        test('urltransform uses product-specific flags', () => {
            expect(isValid(Platform.AdgOsWindows, 'urltransform=/a/b/g|pct')).toBe(false);
            expect(isValid(Platform.AdgExtChrome, 'urltransform=/a/b/g|pct')).toBe(true);
            expect(isValid(Platform.AdgExtChrome, 'urltransform=/[/b/|pct')).toBe(false);
        });

        test.each(['~', '~/a', '~/a/x'])('AdGuard apps reject $removeparam=%s', (value) => {
            expect(isValid(Platform.AdgOsWindows, `removeparam=${value}`)).toBe(false);
        });

        test('AdGuard apps treat a pipe in $removeparam as a literal', () => {
            expect(isValid(Platform.AdgOsWindows, 'removeparam=a|b')).toBe(true);
            expect(isValid(Platform.UboExtFirefox, 'removeparam=a|b')).toBe(false);
        });

        test.each(SAFARI)('%s accepts only non-negated HTTP methods', (platform) => {
            expect(isValid(platform, 'method=post')).toBe(true);
            expect(isValid(platform, 'method=get|post')).toBe(true);
            expect(isValid(platform, 'method=~post')).toBe(false);
            expect(isValid(platform, 'method=~get|~post')).toBe(false);
            expect(isValid(platform, 'method=get|~post')).toBe(false);
            expect(isValid(platform, 'method=get||post')).toBe(false);
            expect(isValid(platform, 'method=get|unknown')).toBe(false);
        });

        test.each([Platform.AdgOsWindows, Platform.AdgExtChrome, Platform.UboExtFirefox])(
            '%s still accepts negated HTTP methods',
            (platform) => {
                expect(isValid(platform, 'method=~post')).toBe(true);
            },
        );

        test.each([
            [Platform.AdgOsWindows, 'header'],
            [Platform.AdgExtChrome, 'header'],
            [Platform.UboExtFirefox, 'header'],
            [Platform.UboExtFirefox, 'requestheader'],
        ] as const)('%s accepts HTTP token characters in $%s names', (platform, name) => {
            expect(isValid(platform, `${name}=x.name:a`)).toBe(true);
            expect(isValid(platform, `${name}=x+name!^:a`)).toBe(true);
            expect(isValid(platform, `${name}=x name:a`)).toBe(false);
            expect(isValid(platform, `${name}=x/name:a`)).toBe(false);
        });

        test.each([
            [Platform.AdgOsWindows, 'removeparam=/a/i', 'removeparam=~a', 'removeparam=/a/g'],
            [Platform.AdgOsWindows, 'replace=/a/b/i', 'replace=/a/b/', 'replace=/a/b/g'],
            [Platform.AdgOsWindows, 'urltransform=/a/b/|pct', 'urltransform=/a/b/|b64|/c/d/', 'urltransform=a'],
            [Platform.AdgOsWindows, 'cookie=a;maxAge=3600;sameSite=lax', 'cookie=/a/', 'cookie=a;sameSite=none'],
            [Platform.AdgOsWindows, 'header=set-cookie:/a/', 'header=link:/a/>;rel=preload/', 'header=:a'],
            [Platform.UboExtFirefox, 'replace=/a/b/gs', 'replace=jsonl:$..a', 'replace=/a/b/x'],
            [Platform.UboExtFirefox, 'uritransform=/^a//', "uritransform='/a/b/g'", 'uritransform=/a/'],
            [Platform.UboExtFirefox, 'urlskip=?url', 'urlskip=/(https?://.+)/ -base64 +https', 'urlskip=url'],
            [Platform.UboExtFirefox, 'ipaddress=192.168.*', 'ipaddress=lan', 'ipaddress=example.com'],
            [Platform.UboExtFirefox, 'removeparam=/_ui/track.js', 'removeparam=~/a/i', 'removeparam=a|b'],
            [Platform.UboExtFirefox, 'requestheader=cookie:*a*', 'header=server', 'requestheader=a b'],
            [Platform.AbpExtChrome, 'addheader=response:x-a:b', 'addheader=request: x-a.b: c', 'addheader=server:a'],
            [Platform.AbpExtFirefox, 'header=x-a=b', 'header=x-a', 'header=x-a=/b/'],
            [Platform.AbpExtChrome, 'sitekey=abc', 'sitekey=abc|DEF==', 'sitekey=a b'],
        ])('%s accepts $%s and $%s, rejects $%s', (platform, first, second, invalid) => {
            expect(isValid(platform, first)).toBe(true);
            expect(isValid(platform, second)).toBe(true);
            expect(isValid(platform, invalid)).toBe(false);
        });

        test('AdGuard apps accept extension names in exceptions', () => {
            expect(isValid(Platform.AdgOsWindows, 'extension="Example Script"', true)).toBe(true);
            expect(isValid(Platform.AdgOsWindows, "extension=~'A'|~'B'", true)).toBe(true);
            expect(isValid(Platform.AdgOsWindows, 'extension=~A|B', true)).toBe(false);
        });

        test('Adblock Plus rejects headers which cannot be added', () => {
            expect(isValid(Platform.AbpExtChrome, 'addheader=x-frame-options:a')).toBe(false);
            expect(isValid(Platform.AbpExtChrome, 'addheader=request:X-XSS-Protection:0')).toBe(false);
        });
    });

    describe('conflicts', () => {
        test.each([
            [Platform.AdgOsWindows, 'csp', 'redirect'],
            [Platform.AdgOsWindows, 'generichide', 'elemhide'],
            [Platform.AdgOsWindows, 'urlblock', 'genericblock'],
            [Platform.UboExtFirefox, 'csp', 'permissions'],
            [Platform.UboExtFirefox, 'removeparam', 'redirect'],
        ])('%s: $%s and $%s exclude each other', (platform, first, second) => {
            expect(modifiersCompatibilityTable.get(first, platform)?.conflicts).toContain(second);
            expect(modifiersCompatibilityTable.get(second, platform)?.conflicts).toContain(first);
        });

        test.each([Platform.AdgExtChrome, Platform.AdgExtChromeMv3])(
            '[regression] removeheader allows XMLHttpRequest on %s',
            (platform) => {
                const data = modifiersCompatibilityTable.get('removeheader', platform);
                const xhr = modifiersCompatibilityTable.get('xhr', platform);

                expect(xhr?.name).toBe('xmlhttprequest');
                expect(data?.inverseConflicts).toBe(true);
                expect(data?.conflicts).toContain(xhr?.name);
                expect(data?.conflicts).not.toContain('xmlhttpreqeust');
            },
        );

        test.each([
            ['removeparam', 'domain', 'csp'],
            ['removeheader', 'third-party', 'removeparam'],
            ['permissions', 'first-party', 'third-party'],
            ['header', 'csp', 'redirect'],
            ['urltransform', 'important', 'removeparam'],
        ])('AdGuard Browser Extension allows $%s with $%s but not with $%s', (name, allowed, rejected) => {
            for (const platform of [Platform.AdgExtChrome, Platform.AdgExtChromeMv3]) {
                const data = modifiersCompatibilityTable.get(name, platform);

                expect(data?.inverseConflicts).toBe(true);
                expect(data?.conflicts).toContain(allowed);
                expect(data?.conflicts).not.toContain(rejected);
            }
        });

        test.each(['header', 'removeparam'])('only MV2 allows document with $%s', (name) => {
            const mv2 = modifiersCompatibilityTable.get(name, Platform.AdgExtChrome);
            const mv3 = modifiersCompatibilityTable.get(name, Platform.AdgExtChromeMv3);

            expect(mv2?.conflicts).toContain('document');
            expect(mv3?.conflicts).not.toContain('document');
        });

        test('AdGuard Browser Extension rejects $csp with $cookie only in Manifest V3', () => {
            expect(modifiersCompatibilityTable.get('csp', Platform.AdgExtChromeMv3)?.conflicts).toEqual(['cookie']);
            expect(modifiersCompatibilityTable.get('csp', Platform.AdgExtChrome)?.conflicts).toBeNull();
        });

        test('uBlock Origin allows $denyallow with $to', () => {
            expect(modifiersCompatibilityTable.get('denyallow', Platform.UboExtFirefox)?.conflicts).toBeNull();
            expect(modifiersCompatibilityTable.get('to', Platform.UboExtFirefox)?.conflicts).toBeNull();
        });
    });
});
