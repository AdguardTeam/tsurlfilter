import { describe, expect, it } from 'vitest';

import { Platform, redirectsCompatibilityTable, scriptletsCompatibilityTable } from '../../src/compatibility-tables';
import { ValidationContext } from '../../src/compatibility-tables/validators/validation-context';

const baseNoopJsData = {
    name: 'noopjs',
    aliases: ['noop.js', 'blank-js'],
    // ...
};

describe('Redirects Compatibility Table', () => {
    it('redirectsCompatibilityTable.has', () => {
        expect(redirectsCompatibilityTable.has('noopjs')).toBeTruthy();
        expect(redirectsCompatibilityTable.has('noopjs:99')).toBeTruthy();
        expect(redirectsCompatibilityTable.has('noopjs:-1')).toBeTruthy();
        expect(redirectsCompatibilityTable.has('blank-js')).toBeTruthy();

        expect(redirectsCompatibilityTable.has('nonexistent')).toBeFalsy();
    });

    it.each([
        'optimizely',
        'vwo',
        'adobe-target',
        'adobe-analytics',
        'adobe-visitor',
        'adobe-tags',
        'chartbeat',
        'cxense',
        'jad',
        'kameleoon',
        'piano-analytics',
        'sensors-analytics',
        'wurfl',
    ])('supports the %s redirect on AdGuard platforms', (name) => {
        expect(redirectsCompatibilityTable.exists(name, Platform.AdgAny)).toBe(true);
    });

    it('redirectsCompatibilityTable.supports', () => {
        expect(redirectsCompatibilityTable.supports('noopjs', Platform.AdgExtChrome)).toBeTruthy();
        expect(redirectsCompatibilityTable.supports('nonexistent', Platform.AbpExtChrome)).toBeFalsy();

        expect(redirectsCompatibilityTable.supports('noopjs', Platform.AdgExtAny)).toBeTruthy();
        expect(redirectsCompatibilityTable.supports('nonexistent', Platform.AbpExtAny)).toBeFalsy();
    });

    it('redirectsCompatibilityTable.get', () => {
        expect(
            redirectsCompatibilityTable.get('noopjs', Platform.AdgExtChrome),
        ).toMatchObject(baseNoopJsData);

        expect(redirectsCompatibilityTable.get('nonexistent', Platform.AbpExtChrome)).toBeNull();
    });

    it('redirectsCompatibilityTable.queryAll', () => {
        const results = redirectsCompatibilityTable.queryAll('noopjs', Platform.AdgExtAny);
        expect(results.length).toBeGreaterThan(0);
        expect(results[0]).toMatchObject(baseNoopJsData);

        expect(redirectsCompatibilityTable.queryAll('nonexistent', Platform.AdgExtAny)).toEqual([]);
    });

    it.each([
        ['%noopjs', Platform.UboExtChrome, true],
        ['%noop.js:100', Platform.UboAny, true],
        // uBlock Origin removes only one `%`
        ['%%noopjs', Platform.UboAny, false],
        // other products do not have the prefix
        ['%noopjs', Platform.AdgExtChrome, false],
        ['%noopjs', Platform.AdgAny, false],
        ['%noopjs', Platform.AbpAny, false],
        // uBlock Origin Lite has neither the prefix nor a negative priority
        ['noopjs:0', Platform.UboExtChromeMv3, true],
        ['noopjs:1', Platform.UboExtChromeMv3, true],
        ['noopjs:-1', Platform.UboExtChrome, true],
        ['noopjs:-1', Platform.UboExtChromeMv3, false],
        ['%noopjs', Platform.UboExtChromeMv3, false],
        ['noopjs:-1', Platform.AdgExtChromeMv3, true],
        // uBlock Origin knows the names of Adblock Plus only with their prefix
        ['abp-resource:blank-js', Platform.UboExtChrome, true],
        ['abp-resource:blank-js', Platform.UboExtChromeMv3, true],
        ['blank-js', Platform.UboExtChrome, false],
        ['blank-js', Platform.UboExtChromeMv3, false],
        ['blank-mp3', Platform.UboAny, false],
        ['abp-resource:blank-mp3', Platform.UboAny, true],
        ['blank-mp4', Platform.UboAny, false],
        ['abp-resource:blank-mp4', Platform.UboAny, true],
        // Adblock Plus, too, and AdGuard only without it
        ['abp-resource:blank-js', Platform.AbpAny, true],
        ['blank-js', Platform.AbpAny, false],
        ['abp-resource:blank-js', Platform.AdgAny, false],
        ['blank-js', Platform.AdgAny, true],
        // the priority is after the prefix
        ['abp-resource:blank-js:5', Platform.UboExtChrome, true],
        ['%abp-resource:blank-js:-1', Platform.UboExtChrome, true],
        ['abp-resource:blank-js:5', Platform.UboExtChromeMv3, true],
        ['abp-resource:blank-js:-1', Platform.UboExtChromeMv3, false],
        ['abp-resource:blank-js:5', Platform.Any, true],
        // Adblock Plus has no priorities
        ['abp-resource:blank-js:5', Platform.AbpAny, false],
    ])('looks up %s for %s: %s', (name, platform, isSupported) => {
        const context = new ValidationContext();
        redirectsCompatibilityTable.validate(name, context, platform);

        expect(redirectsCompatibilityTable.supports(name, platform)).toBe(isSupported);
        expect(redirectsCompatibilityTable.query(name, platform) !== null).toBe(isSupported);
        expect(context.valid).toBe(isSupported);
    });

    it('finds a name with the prefix of Adblock Plus for every product that has it', () => {
        const redirects = redirectsCompatibilityTable.queryAll('abp-resource:blank-js', Platform.Any);

        expect(redirects.map(({ name }) => name).sort()).toEqual(['abp-resource:blank-js', 'noop.js']);
        expect(redirectsCompatibilityTable.has('abp-resource:blank-js')).toBe(true);
    });

    it('does not overflow the stack with a long prefix', () => {
        expect(redirectsCompatibilityTable.supports(`${'%'.repeat(100_000)}noopjs`, Platform.UboAny)).toBe(false);
    });

    describe('redirectsCompatibilityTable.validate', () => {
        it('valid redirect passes', () => {
            const ctx = new ValidationContext();
            redirectsCompatibilityTable.validate('noopjs', ctx, Platform.AdgExtChrome);
            expect(ctx.valid).toBe(true);
        });

        it('unknown redirect fails', () => {
            const ctx = new ValidationContext();
            redirectsCompatibilityTable.validate('nonexistent', ctx, Platform.AdgExtChrome);
            expect(ctx.valid).toBe(false);
        });

        it('valid redirect passes with a product-level wildcard', () => {
            const ctx = new ValidationContext();
            redirectsCompatibilityTable.validate('noopjs', ctx, Platform.AdgAny);
            expect(ctx.valid).toBe(true);
        });

        it('valid redirect passes with the any-product wildcard', () => {
            const ctx = new ValidationContext();
            redirectsCompatibilityTable.validate('noopjs', ctx, Platform.Any);
            expect(ctx.valid).toBe(true);
        });

        it('throws when the platform is omitted', () => {
            const ctx = new ValidationContext();
            expect(() => redirectsCompatibilityTable.validate('noopjs', ctx)).toThrow(/platform/i);
        });

        it('rejects get() with a wildcard platform', () => {
            expect(() => redirectsCompatibilityTable.get('nonexistent', Platform.AdgAny))
                .toThrow(/specific platform/i);
        });
    });

    describe('googlesyndication-adsbygoogle redirect', () => {
        const REDIRECT_ALIAS = 'googlesyndication.com/adsbygoogle.js';
        const REDIRECT_ALIAS_UNDERSCORE = 'googlesyndication_adsbygoogle.js';
        const REDIRECT_ALIAS_UBO_PREFIX = 'ubo-googlesyndication.com/adsbygoogle.js';
        const EXPECTED_ADG_NAME = 'googlesyndication-adsbygoogle';

        it('should resolve googlesyndication.com/adsbygoogle.js alias for ADG platform', () => {
            // This alias is used in uBO syntax and should be resolved to ADG redirect name
            expect(redirectsCompatibilityTable.has(REDIRECT_ALIAS)).toBeTruthy();
            expect(
                redirectsCompatibilityTable.supports(REDIRECT_ALIAS, Platform.AdgAny),
            ).toBeTruthy();

            const adgData = redirectsCompatibilityTable.query(
                REDIRECT_ALIAS,
                Platform.AdgAny,
            );
            expect(adgData).not.toBeNull();
            expect(adgData?.name).toBe(EXPECTED_ADG_NAME);
        });

        it('should resolve googlesyndication_adsbygoogle.js alias for ADG platform', () => {
            expect(
                redirectsCompatibilityTable.supports(REDIRECT_ALIAS_UNDERSCORE, Platform.AdgAny),
            ).toBeTruthy();

            const adgData = redirectsCompatibilityTable.query(
                REDIRECT_ALIAS_UNDERSCORE,
                Platform.AdgAny,
            );
            expect(adgData).not.toBeNull();
            expect(adgData?.name).toBe(EXPECTED_ADG_NAME);
        });

        it('should resolve ubo-googlesyndication.com/adsbygoogle.js alias for ADG platform', () => {
            expect(
                redirectsCompatibilityTable.supports(REDIRECT_ALIAS_UBO_PREFIX, Platform.AdgAny),
            ).toBeTruthy();

            const adgData = redirectsCompatibilityTable.query(
                REDIRECT_ALIAS_UBO_PREFIX,
                Platform.AdgAny,
            );
            expect(adgData).not.toBeNull();
            expect(adgData?.name).toBe(EXPECTED_ADG_NAME);
        });
    });

    describe('newly audited redirect mappings', () => {
        it.each([
            ['freewheel-admanager', Platform.AdgAny],
            ['google-ima3-dai', Platform.AdgAny],
            ['adthrive_abd.js', Platform.UboAny],
            ['doubleclick_instream_ad_status.js', Platform.UboAny],
            ['freestar_pubfig.js', Platform.UboAny],
            ['fundingchoices-reject.js', Platform.UboAny],
            ['nitropay_ads.js', Platform.UboAny],
            ['transcend-reject.js', Platform.UboAny],
            ['noeval-silent.js', Platform.UboAny],
        ])('supports the %s redirect', (name, platform) => {
            expect(redirectsCompatibilityTable.supports(name, platform)).toBe(true);
        });

        it('resolves the uBO google-ima-dai.js mapping', () => {
            expect(redirectsCompatibilityTable.supports('google-ima3-dai', Platform.AdgAny)).toBe(true);
            expect(redirectsCompatibilityTable.supports('google-ima-dai.js', Platform.UboAny)).toBe(true);
            expect(
                redirectsCompatibilityTable.get('google-ima-dai.js', Platform.UboExtChrome)?.resourceTypes,
            ).toEqual(['script']);
        });

        it('maps noopvmap and noopvast redirects for both products', () => {
            expect(redirectsCompatibilityTable.supports('noop-vmap1.xml', Platform.AdgAny)).toBe(true);
            expect(redirectsCompatibilityTable.supports('noop-vmap1.0.xml', Platform.UboAny)).toBe(true);
            expect(
                redirectsCompatibilityTable.get('noop-vmap1.xml', Platform.UboExtChrome)?.resourceTypes,
            ).toEqual(['xmlhttprequest']);

            for (const version of ['2.0', '3.0', '4.0']) {
                expect(redirectsCompatibilityTable.supports(`noopvast-${version}`, Platform.UboAny)).toBe(true);
                expect(redirectsCompatibilityTable.supports(`noop-vast${version.charAt(0)}.xml`, Platform.UboAny))
                    .toBe(true);
                expect(
                    redirectsCompatibilityTable.get(`noop-vast${version.charAt(0)}.xml`, Platform.UboExtChrome)
                        ?.resourceTypes,
                ).toEqual(['xmlhttprequest']);
            }
        });

        it('adds uBO mappings to the scriptlets 3.0.0 redirects', () => {
            for (const [adgName, uboName] of [
                ['optimizely', 'optimizely.js'],
                ['piano-analytics', 'piano-analytics.js'],
                ['sensors-analytics', 'sensors-analytics.js'],
            ]) {
                expect(redirectsCompatibilityTable.supports(adgName, Platform.AdgAny)).toBe(true);
                expect(redirectsCompatibilityTable.supports(`ubo-${uboName}`, Platform.AdgAny)).toBe(true);
                expect(redirectsCompatibilityTable.supports(uboName, Platform.UboAny)).toBe(true);
            }
        });

        it('resolves domain-form uBO aliases', () => {
            for (const [alias, platform] of [
                ['amazon-adsystem.com/aax2/amzn_ads.js', Platform.UboAny],
                ['ampproject.org/v0.js', Platform.UboAny],
                ['widgets.outbrain.com/outbrain.js', Platform.UboAny],
                ['google-analytics.com/cx/api.js', Platform.UboAny],
                ['google-analytics.com/inpage_linkid.js', Platform.UboAny],
                ['google-analytics.com/ga.js', Platform.UboAny],
                ['google-analytics.com/analytics.js', Platform.UboAny],
                ['googletagmanager.com/gtm.js', Platform.UboAny],
                ['static.chartbeat.com/chartbeat.js', Platform.UboAny],
                ['scorecardresearch.com/beacon.js', Platform.UboAny],
            ] as const) {
                expect(redirectsCompatibilityTable.supports(alias, platform)).toBe(true);
                expect(redirectsCompatibilityTable.supports(alias, Platform.AdgAny)).toBe(false);
            }
        });

        it('resolves the same alias to different features per product', () => {
            expect(redirectsCompatibilityTable.supports('silent-noeval.js', Platform.AdgAny)).toBe(true);
            expect(redirectsCompatibilityTable.supports('silent-noeval.js', Platform.UboAny)).toBe(true);
            expect(redirectsCompatibilityTable.supports('noeval-silent.js', Platform.UboAny)).toBe(true);
            expect(redirectsCompatibilityTable.supports('noeval-silent.js', Platform.AdgAny)).toBe(false);

            expect(redirectsCompatibilityTable.get('silent-noeval.js', Platform.AdgExtChrome)?.name)
                .toBe('noeval');
            expect(redirectsCompatibilityTable.get('silent-noeval.js', Platform.UboExtChrome)?.name)
                .toBe('noeval-silent.js');
            expect(redirectsCompatibilityTable.translate('silent-noeval.js', Platform.AdgAny)?.name)
                .toBe('noeval');
            expect(redirectsCompatibilityTable.translate('silent-noeval.js', Platform.UboAny)?.name)
                .toBe('noeval-silent.js');
        });

        it('resolves Scriptlets alias updates', () => {
            for (const [alias, platform] of [
                ['ubo-chartbeat.js', Platform.AdgAny],
                ['ubo-fingerprint2.js', Platform.AdgAny],
                ['ubo-fingerprint3.js', Platform.AdgAny],
                ['ubo-prebid-ads.js', Platform.AdgAny],
                ['popads.net.js', Platform.AdgAny],
                ['ubo-popads.net.js', Platform.AdgAny],
                ['ubo-popads-dummy.js', Platform.AdgAny],
                ['ubo-nofab.js', Platform.AdgAny],
                ['fuckadblock.js-3.2.0', Platform.AdgAny],
                ['ubo-scorecardresearch_beacon.js', Platform.AdgAny],
            ] as const) {
                expect(redirectsCompatibilityTable.supports(alias, platform)).toBe(true);
            }

            expect(redirectsCompatibilityTable.supports('popads.js', Platform.AdgAny)).toBe(false);
            expect(redirectsCompatibilityTable.supports('adobe-analytics.js', Platform.AdgAny)).toBe(false);
        });

        it('does not contain scriptlet-only names', () => {
            for (const name of ['nowebrtc', 'no-topics', 'no-protected-audience']) {
                expect(redirectsCompatibilityTable.has(name)).toBe(false);
                expect(redirectsCompatibilityTable.supports(name, Platform.AdgAny)).toBe(false);
                expect(scriptletsCompatibilityTable.supports(name, Platform.AdgAny)).toBe(true);
            }
        });

        it('marks the removed uBO redirect as removed', () => {
            const ctx = new ValidationContext();
            redirectsCompatibilityTable.validate('nobab.js', ctx, Platform.UboAny);
            expect(ctx.valid).toBe(false);
            expect(ctx.issues?.[0]?.messageId).toContain('Removed');
        });
    });

    describe('click2load.html redirect', () => {
        it('is blocking and resolves on both products', () => {
            const adg = redirectsCompatibilityTable.get('click2load.html', Platform.AdgExtChrome);
            expect(adg).toMatchObject({
                name: 'click2load.html',
                aliases: ['ubo-click2load.html'],
                isBlocking: true,
            });
            expect(redirectsCompatibilityTable.supports('ubo-click2load.html', Platform.AdgAny)).toBe(true);

            const ubo = redirectsCompatibilityTable.get('click2load.html', Platform.UboExtChrome);
            expect(ubo).toMatchObject({
                name: 'click2load.html',
                isBlocking: true,
                resourceTypes: ['sub_frame'],
            });
        });
    });

    // TODO: Add more tests
});
