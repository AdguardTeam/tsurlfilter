/**
 * @file Name lookups resolve against the entry of the platform, not the whole feature row (F-025).
 */

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    modifiersCompatibilityTable,
    Platform,
    redirectsCompatibilityTable,
    scriptletsCompatibilityTable,
} from '../../src/compatibility-tables';
import { GenericPlatform, SpecificPlatform } from '../../src/compatibility-tables/platform-compat';
import { TrieNode } from '../../src/compatibility-tables/trie';

describe('Name lookups are pinned to the platform entry', () => {
    describe('modifiers', () => {
        it('does not resolve a name that only another product declares', () => {
            // `rewrite` is an ABP modifier, AdGuard calls it `redirect`
            expect(modifiersCompatibilityTable.supports('rewrite', Platform.AbpExtChrome)).toBe(true);
            expect(modifiersCompatibilityTable.supports('rewrite', Platform.AdgExtChrome)).toBe(false);
            expect(modifiersCompatibilityTable.supports('rewrite', Platform.AdgAny)).toBe(false);
            expect(modifiersCompatibilityTable.get('rewrite', Platform.AdgExtChrome)).toBeNull();
            expect(modifiersCompatibilityTable.queryAll('rewrite', Platform.AdgAny)).toEqual([]);
            expect(modifiersCompatibilityTable.query('rewrite', Platform.AdgAny)).toBeNull();

            // `redirect` is not an ABP modifier
            expect(modifiersCompatibilityTable.supports('redirect', Platform.AdgExtChrome)).toBe(true);
            expect(modifiersCompatibilityTable.supports('redirect', Platform.AbpExtChrome)).toBe(false);
            expect(modifiersCompatibilityTable.queryAll('redirect', Platform.AbpAny)).toEqual([]);
        });

        it('collects the entries of a wildcard platform only once', () => {
            const search = vi.spyOn(TrieNode.prototype, 'query');
            const first = modifiersCompatibilityTable.queryAll('script', Platform.UboAny);
            search.mockClear();

            expect(modifiersCompatibilityTable.queryAll('script', Platform.UboAny)).toEqual(first);
            expect(search).not.toHaveBeenCalled();
            search.mockRestore();
        });

        it('resolves a name declared as an alias by the platform entry', () => {
            expect(modifiersCompatibilityTable.supports('3p', Platform.AdgExtChrome)).toBe(true);
            expect(modifiersCompatibilityTable.get('3p', Platform.AdgExtChrome)?.name).toBe('third-party');
            expect(modifiersCompatibilityTable.queryAll('3p', Platform.AdgExtAny)).toHaveLength(1);
        });

        it('does not resolve an alias on a product whose entry does not declare it', () => {
            // `ghide` is an alias of `generichide` for AdGuard and uBO, but not for ABP
            expect(modifiersCompatibilityTable.supports('ghide', Platform.UboExtChrome)).toBe(true);
            expect(modifiersCompatibilityTable.supports('ghide', Platform.AdgExtChrome)).toBe(true);
            expect(modifiersCompatibilityTable.supports('ghide', Platform.AbpAny)).toBe(false);
            expect(modifiersCompatibilityTable.supports('generichide', Platform.AbpAny)).toBe(true);
        });

        it('lists a feature only under the names the platform declares', () => {
            const adg = modifiersCompatibilityTable.getAll(Platform.AdgExtChrome);
            const abp = modifiersCompatibilityTable.getAll(Platform.AbpExtChrome);

            expect(adg.has('third-party')).toBe(true);
            expect(adg.has('3p')).toBe(true);
            expect(adg.has('rewrite')).toBe(false);
            expect(abp.has('rewrite')).toBe(true);
            expect(abp.has('redirect')).toBe(false);
        });

        it('legacy exists() answers per product as AGTree v4 did', () => {
            expect(modifiersCompatibilityTable.exists('rewrite', GenericPlatform.AdgAny)).toBe(false);
            expect(modifiersCompatibilityTable.exists('redirect', GenericPlatform.AbpAny)).toBe(false);
            expect(modifiersCompatibilityTable.exists('3p', GenericPlatform.AbpAny)).toBe(false);
            expect(modifiersCompatibilityTable.exists('ghide', GenericPlatform.AbpAny)).toBe(false);
            expect(modifiersCompatibilityTable.exists('generichide', GenericPlatform.AbpAny)).toBe(true);

            expect(modifiersCompatibilityTable.exists('rewrite', SpecificPlatform.AbpExtChrome)).toBe(true);
            expect(modifiersCompatibilityTable.exists('redirect', GenericPlatform.AdgAny)).toBe(true);
            expect(modifiersCompatibilityTable.exists('3p', GenericPlatform.UboAny)).toBe(true);
        });
    });

    describe('redirects', () => {
        it('resolves names declared by the platform entry only', () => {
            // AdGuard name and its aliases, one of which is the uBO name
            expect(redirectsCompatibilityTable.supports('noopjs', Platform.AdgExtChrome)).toBe(true);
            expect(redirectsCompatibilityTable.supports('noop.js', Platform.AdgExtChrome)).toBe(true);

            // uBO calls it `noop.js` and declares `noopjs` and the ABP alias as its own aliases
            expect(redirectsCompatibilityTable.supports('noop.js', Platform.UboExtChrome)).toBe(true);
            expect(redirectsCompatibilityTable.supports('noopjs', Platform.UboExtChrome)).toBe(true);
            expect(redirectsCompatibilityTable.supports('abp-resource:blank-js', Platform.UboExtChrome)).toBe(true);

            // `chartbeat.js` is a uBO name, AdGuard calls it `chartbeat`
            expect(redirectsCompatibilityTable.supports('chartbeat', Platform.UboExtChrome)).toBe(false);
            expect(redirectsCompatibilityTable.supports('chartbeat.js', Platform.AdgExtChrome)).toBe(true);

            // ABP does not know a name without the prefix
            expect(redirectsCompatibilityTable.supports('abp-resource:blank-js', Platform.AbpExtChrome)).toBe(true);
            expect(redirectsCompatibilityTable.supports('blank-js', Platform.AbpExtChrome)).toBe(false);
            expect(redirectsCompatibilityTable.supports('noop.js', Platform.AbpExtChrome)).toBe(false);
        });

        it('still normalizes the priority suffix', () => {
            expect(redirectsCompatibilityTable.supports('noop.js:99', Platform.UboExtChrome)).toBe(true);
        });

        it('translates string names when looking up resource type modifiers', () => {
            expect(redirectsCompatibilityTable.getResourceTypeModifiers('noopjs', Platform.UboAny))
                .toEqual(new Set(['script']));
        });
    });

    describe('scriptlets', () => {
        it('does not resolve a uBO alias on AdGuard and vice versa', () => {
            // `acs` is a uBO alias, AdGuard only knows `acs.js` and `ubo-acs`
            expect(scriptletsCompatibilityTable.supports('acs', Platform.UboExtChrome)).toBe(true);
            expect(scriptletsCompatibilityTable.supports('acs', Platform.AdgExtChrome)).toBe(false);
            expect(scriptletsCompatibilityTable.query('acs', Platform.AdgAny)).toBeNull();

            expect(scriptletsCompatibilityTable.supports('ubo-acs', Platform.AdgExtChrome)).toBe(true);
            expect(scriptletsCompatibilityTable.supports('ubo-acs', Platform.UboExtChrome)).toBe(false);
            expect(scriptletsCompatibilityTable.query('ubo-acs', Platform.UboAny)).toBeNull();
        });

        it('resolves a shared alias to the row of the queried product', () => {
            expect(scriptletsCompatibilityTable.get('json-edit', Platform.AdgExtChrome)?.name)
                .toBe('json-prune');
            expect(scriptletsCompatibilityTable.get('json-edit', Platform.UboExtChrome)?.name)
                .toBe('json-edit.js');
            expect(scriptletsCompatibilityTable.translate('json-edit', Platform.AdgAny)?.name)
                .toBe('json-prune');
            expect(scriptletsCompatibilityTable.translate('json-edit', Platform.UboAny)?.name)
                .toBe('json-edit.js');
        });

        it('keeps cookie reload names distinct from the base cookie scriptlets', () => {
            expect(scriptletsCompatibilityTable.get('set-cookie', Platform.UboExtChrome)?.name)
                .toBe('set-cookie.js');
            expect(scriptletsCompatibilityTable.get('set-cookie-reload', Platform.UboExtChrome)?.name)
                .toBe('set-cookie-reload.js');
            expect(scriptletsCompatibilityTable.get('trusted-set-cookie', Platform.UboExtChrome)?.name)
                .toBe('trusted-set-cookie.js');
            expect(scriptletsCompatibilityTable.get('trusted-set-cookie-reload', Platform.UboExtChrome)?.name)
                .toBe('trusted-set-cookie-reload.js');
        });
    });

    describe('translate()', () => {
        it('maps a name of one product onto the entry of another platform', () => {
            expect(scriptletsCompatibilityTable.translate('acs', Platform.AdgAny)?.name)
                .toBe('abort-current-inline-script');
            expect(scriptletsCompatibilityTable.translate('abort-current-inline-script', Platform.UboAny)?.name)
                .toBe('abort-current-script.js');
            expect(redirectsCompatibilityTable.translate('noopjs', Platform.UboAny)?.name).toBe('noop.js');
            expect(redirectsCompatibilityTable.translate('%noopjs', Platform.UboAny)?.name).toBe('noop.js');
            // uBlock Origin does not have this name
            expect(redirectsCompatibilityTable.translate('abp-resource:blank-css', Platform.UboAny)?.name)
                .toBe('noop.css');
            // uBlock Origin Lite does not have a negative priority, and ABP does not have any
            expect(redirectsCompatibilityTable.translate('noop.js:-1', Platform.UboExtChromeMv3)?.name).toBe('noop.js');
            expect(redirectsCompatibilityTable.translate('noop.js:5', Platform.AbpAny)?.name)
                .toBe('abp-resource:blank-js');
            expect(redirectsCompatibilityTable.translate('silent-noeval.js', Platform.AdgAny)?.name).toBe('noeval');
            expect(redirectsCompatibilityTable.translate('silent-noeval.js', Platform.UboAny)?.name)
                .toBe('noeval-silent.js');
            expect(modifiersCompatibilityTable.translate('rewrite', Platform.AdgAny)?.name).toBe('redirect');
        });

        it('returns null for an unknown name or a platform the feature does not exist on', () => {
            expect(modifiersCompatibilityTable.translate('nonexistent', Platform.AdgAny)).toBeNull();
            // `hls` has no ABP entry
            expect(modifiersCompatibilityTable.translate('hls', Platform.AdgAny)).not.toBeNull();
            expect(modifiersCompatibilityTable.translate('hls', Platform.AbpAny)).toBeNull();
        });
    });
});
