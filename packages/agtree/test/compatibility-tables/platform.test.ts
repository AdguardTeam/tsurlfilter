import { describe, expect, it } from 'vitest';

import { Platform } from '../../src/compatibility-tables';

describe('Platform', () => {
    describe('parse', () => {
        it('should parse specific platforms', () => {
            const platform = Platform.parse('adg_os_windows');
            expect(platform.product).toBe('adg');
            expect(platform.type).toBe('os');
            expect(platform.specific).toBe('windows');
            expect(platform.isWildcard).toBe(false);
        });

        it('should parse wildcard platforms', () => {
            const platform = Platform.parse('adg_os_any');
            expect(platform.product).toBe('adg');
            expect(platform.type).toBe('os');
            expect(platform.specific).toBeUndefined();
            expect(platform.isWildcard).toBe(true);
        });

        it('should parse product-level wildcards', () => {
            const platform = Platform.parse('adg_any');
            expect(platform.product).toBe('adg');
            expect(platform.type).toBeUndefined();
            expect(platform.specific).toBeUndefined();
            expect(platform.isWildcard).toBe(true);
        });

        it('should parse any platform', () => {
            const platform = Platform.parse('any');
            expect(platform.product).toBe('any');
            expect(platform.isWildcard).toBe(true);
        });

        it('should throw on invalid product code', () => {
            expect(() => Platform.parse('xyz_os_windows')).toThrow('Invalid product code');
        });

        it('should throw on invalid platform type', () => {
            expect(() => Platform.parse('adg_foo_bar')).toThrow('Invalid platform type');
        });

        it.each([
            // every part is valid, but the platform does not exist
            'ubo_os_windows',
            'adg_safari_windows',
            'abp_cb_ios',
            'adg_os_chrome',
            'adg_cb_chrome',
            'adg_dns_windows',
            'adg_os_home',
            'ubo_dns_home',
        ])('should throw on the non-existent platform %s', (str) => {
            expect(() => Platform.parse(str)).toThrow('Platform does not exist');
        });

        it('should parse every concrete platform back from its string', () => {
            for (const platform of Platform.getAllConcretePlatforms()) {
                expect(Platform.parse(platform.toString()).toString()).toBe(platform.toString());
            }
        });
    });

    it('lists the concrete platforms in the order of their strings', () => {
        const keys = Platform.getAllConcretePlatforms().map(String);

        expect(keys).toEqual([...keys].sort());
    });

    describe('toString', () => {
        it('should serialize platforms correctly', () => {
            expect(Platform.AdgOsWindows.toString()).toBe('adg_os_windows');
            expect(Platform.AdgOsAny.toString()).toBe('adg_os_any');
            expect(Platform.AdgAny.toString()).toBe('adg_any');
            expect(Platform.Any.toString()).toBe('any');
        });
    });

    describe('matches', () => {
        it('should match wildcards to specific platforms', () => {
            expect(Platform.AdgOsAny.matches(Platform.AdgOsWindows)).toBe(true);
            expect(Platform.AdgAny.matches(Platform.AdgOsWindows)).toBe(true);
            expect(Platform.Any.matches(Platform.AdgOsWindows)).toBe(true);
        });

        it('should not match different products', () => {
            expect(Platform.AdgOsAny.matches(Platform.UboExtChrome)).toBe(false);
        });

        it('should not match different types', () => {
            expect(Platform.AdgOsAny.matches(Platform.AdgExtChrome)).toBe(false);
        });

        it('should treat adg_safari_any as the Safari content-blocker family', () => {
            const safariAny = Platform.parse('adg_safari_any');

            expect(safariAny.matches(Platform.AdgCbIos)).toBe(true);
            expect(safariAny.matches(Platform.AdgCbSafari)).toBe(true);
            expect(safariAny.matches(Platform.AdgCbAndroid)).toBe(false);
            expect(safariAny.matches(Platform.AdgOsMac)).toBe(false);
        });
    });

    describe('DNS products', () => {
        const DNS_PRODUCTS = [Platform.AdgDnsHome, Platform.AdgDnsCloud, Platform.AdgDnsApps];

        it.each([
            ['adg_dns_home', Platform.AdgDnsHome, 'AdGuard Home'],
            ['adg_dns_cloud', Platform.AdgDnsCloud, 'AdGuard DNS'],
            ['adg_dns_apps', Platform.AdgDnsApps, 'DNS filtering of AdGuard apps'],
            ['adg_dns_any', Platform.AdgDnsAny, 'Any AdGuard DNS product'],
        ])('%s has a code and a name', (id, platform, name) => {
            expect(platform.toString()).toBe(id);
            expect(Platform.parse(id).toString()).toBe(id);
            expect(platform.toHumanReadable()).toBe(name);
            expect(platform.isDns).toBe(true);
        });

        it('are only the platforms with this type', () => {
            expect(Platform.getAllConcretePlatforms().filter(({ isDns }) => isDns).map(String).sort())
                .toEqual(DNS_PRODUCTS.map(String).sort());
            expect([Platform.Any, Platform.AdgAny, Platform.AdgOsAny].map(({ isDns }) => isDns))
                .toEqual([false, false, false]);
        });

        it('match only the wildcard of the DNS products', () => {
            const wildcards = [
                Platform.Any,
                Platform.AdgAny,
                Platform.AdgOsAny,
                Platform.AdgExtAny,
                Platform.UboAny,
                Platform.AbpAny,
            ];

            for (const platform of [...DNS_PRODUCTS, Platform.AdgDnsAny]) {
                expect(wildcards.filter((wildcard) => wildcard.matches(platform))).toEqual([]);
                expect(Platform.AdgDnsAny.matches(platform)).toBe(true);
            }

            expect(Platform.AdgDnsAny.matches(Platform.AdgOsWindows)).toBe(false);
            expect(Platform.AdgDnsHome.matches(Platform.AdgDnsHome)).toBe(true);
            expect(Platform.AdgDnsHome.matches(Platform.AdgDnsCloud)).toBe(false);
        });
    });
});
