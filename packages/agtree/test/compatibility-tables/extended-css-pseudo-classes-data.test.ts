import { readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

import {
    ExtendedCssPseudoClassArgumentType,
    extendedCssPseudoClassesCompatibilityTable,
    ExtendedCssPseudoClassParentheses,
    Platform,
    ProductCode,
} from '../../src/compatibility-tables';
import { type ExtendedCssPseudoClassDataSchema } from '../../src/compatibility-tables/schemas';

const table = extendedCssPseudoClassesCompatibilityTable;

const DATA_DIR = path.resolve(__dirname, '../../src/compatibility-tables/extended-css-pseudo-classes');

/**
 * Names and aliases in AdGuard products with Extended CSS.
 */
const ADG_NAMES = [
    '-abp-contains', '-abp-has', 'contains', 'empty-trimmed', 'has', 'has-text', 'if', 'if-not', 'is', 'matches-attr',
    'matches-css', 'matches-css-after', 'matches-css-before', 'matches-property', 'not', 'nth-ancestor', 'remove',
    'remove-attr', 'remove-class', 'upward', 'xpath',
];

/**
 * Names in AdGuard Mini for Android, which has no Extended CSS.
 */
const ADG_CB_ANDROID_NAMES = ['has', 'is', 'not'];

/**
 * Names and aliases in uBlock Origin Lite.
 */
const UBO_MV3_NAMES = [
    '-abp-contains', '-abp-has', 'contains', 'has', 'has-text', 'if', 'if-not', 'is', 'matches-attr', 'matches-css',
    'matches-css-after', 'matches-css-before', 'matches-media', 'matches-path', 'matches-prop', 'min-text-length',
    'not', 'nth-ancestor', 'others', 'remove', 'remove-attr', 'remove-class', 'shadow', 'style', 'upward',
    'watch-attr', 'watch-attrs', 'xpath',
];

/**
 * Names and aliases in uBlock Origin.
 */
const UBO_MV2_NAMES = [...UBO_MV3_NAMES, 'content'].sort();

/**
 * Names and aliases in Adblock Plus.
 */
const ABP_NAMES = ['-abp-contains', '-abp-has', '-abp-properties', 'has', 'has-text', 'is', 'not', 'xpath'];

const PLATFORMS = Platform.getAllConcretePlatforms();

/**
 * Platforms of uBlock Origin Lite.
 */
const UBO_MV3 = [
    Platform.UboExtChromeMv3, Platform.UboExtOperaMv3, Platform.UboExtEdgeMv3, Platform.UboExtFirefoxMv3,
];

/**
 * Gets the names that a platform has to support.
 *
 * @param platform Platform.
 *
 * @returns Sorted names.
 */
const getExpectedNames = (platform: Platform): string[] => {
    // DNS filtering has no CSS
    if (platform.isDns) {
        return [];
    }

    switch (platform.product) {
        case ProductCode.Adg:
            return platform === Platform.AdgCbAndroid ? ADG_CB_ANDROID_NAMES : ADG_NAMES;
        case ProductCode.Ubo:
            return UBO_MV3.includes(platform) ? UBO_MV3_NAMES : UBO_MV2_NAMES;
        case ProductCode.Abp:
            return ABP_NAMES;
        default:
            throw new Error(`No names for ${platform}`);
    }
};

/**
 * Describes the fields of an entry in one line. Fields with the default value are left out.
 *
 * @param data Entry.
 *
 * @returns Argument type and flags.
 */
const describeEntry = (data: ExtendedCssPseudoClassDataSchema): string => [
    data.argumentType ?? 'no argument',
    data.native && 'native',
    !data.extended && 'browser only',
    data.action && 'action',
    data.endOnly && 'end only',
    data.htmlFiltering && 'html',
    data.parentheses !== ExtendedCssPseudoClassParentheses.Required && `parentheses ${data.parentheses}`,
    data.deprecated && 'deprecated',
    data.removed && 'removed',
].filter(Boolean).join(', ');

/**
 * Gets the unique entries of a platform by their names.
 *
 * @param platform Platform.
 *
 * @returns Entries, without the aliases.
 */
const getEntries = (platform: Platform): ExtendedCssPseudoClassDataSchema[] => (
    [...new Set([...table.getAll(platform).values()].flat())]
);

/**
 * Describes one field of all entries of a platform.
 *
 * @param platform Platform.
 * @param getValue Function that gets the value of the field.
 *
 * @returns Values by name.
 */
const collectValues = <T>(
    platform: Platform,
    getValue: (data: ExtendedCssPseudoClassDataSchema) => T,
): Record<string, T> => (
    Object.fromEntries(getEntries(platform).map((data) => [data.name, getValue(data)]))
);

/**
 * Gets the versions of an entry.
 *
 * @param data Entry.
 *
 * @returns Versions in which the pseudo-class was added and removed, if they are known.
 */
const describeVersions = (data: ExtendedCssPseudoClassDataSchema): string => (
    [data.versionAdded, data.versionRemoved && `removed in ${data.versionRemoved}`].filter(Boolean).join(', ')
);

describe('Extended CSS pseudo-class data', () => {
    test.each(PLATFORMS.map((platform) => [platform.toString(), platform] as const))('names of %s', (_id, platform) => {
        const all = table.getAll(platform);

        expect([...all.keys()].sort()).toEqual(getExpectedNames(platform));
        expect([...all.values()].filter((entries) => entries.length !== 1)).toEqual([]);
    });

    test('files are named after a name of the pseudo-class', () => {
        const files = readdirSync(DATA_DIR)
            .filter((file) => file.endsWith('.yml'))
            .map((file) => path.parse(file).name);
        const names = PLATFORMS.flatMap((platform) => getEntries(platform).map(({ name }) => name));

        expect(files).toHaveLength(27);
        expect(files.filter((file) => !names.includes(file))).toEqual([]);
    });

    test.each([
        ['contains', Platform.AdgAny, ['has-text', '-abp-contains']],
        ['has', Platform.AdgExtChrome, ['-abp-has']],
        ['has', Platform.AdgOsWindows, ['-abp-has']],
        ['has', Platform.AdgCbAndroid, null],
        ['has-text', Platform.UboAny, ['contains', '-abp-contains']],
        ['has', Platform.UboAny, ['-abp-has']],
        ['upward', Platform.UboAny, ['nth-ancestor']],
        ['watch-attr', Platform.UboAny, ['watch-attrs']],
        ['has-text', Platform.AbpAny, ['-abp-contains']],
        ['has', Platform.AbpAny, ['-abp-has']],
    ])('aliases of %s in %s', (name, platform, aliases) => {
        expect(table.query(name, platform)?.aliases).toEqual(aliases);
    });

    test('fields in AdGuard apps', () => {
        expect(collectValues(Platform.AdgOsWindows, describeEntry)).toEqual({
            contains: 'text, html',
            'empty-trimmed': 'no argument, parentheses forbidden',
            has: 'selector_list, native',
            if: 'selector_list, removed',
            'if-not': 'selector_list, removed',
            is: 'selector_list, native',
            'matches-attr': 'name_value',
            'matches-css': 'css_property',
            'matches-css-after': 'css_property, deprecated',
            'matches-css-before': 'css_property, deprecated',
            'matches-property': 'name_value',
            not: 'selector_list, native',
            'nth-ancestor': 'number',
            remove: 'no argument, action, end only',
            'remove-attr': 'text, action, end only',
            'remove-class': 'text, action, end only',
            upward: 'number_or_selector_list',
            xpath: 'xpath, end only',
        });
    });

    test.each([
        ['has', 'selector_list, native, html'],
        ['is', 'selector_list, native, html'],
        ['not', 'selector_list, native, html'],
    ])('the AdGuard extension accepts :%s() in HTML filtering rules', (name, fields) => {
        expect(describeEntry(table.get(name, Platform.AdgExtFirefox)!)).toBe(fields);
    });

    test('fields in AdGuard Mini for Android', () => {
        expect(collectValues(Platform.AdgCbAndroid, describeEntry)).toEqual({
            has: 'selector_list, native, browser only',
            is: 'selector_list, native, browser only',
            not: 'selector_list, native, browser only',
        });
    });

    test('fields in uBlock Origin', () => {
        expect(collectValues(Platform.UboExtFirefox, describeEntry)).toEqual({
            content: 'selector_list, html',
            has: 'selector_list, native, html',
            'has-text': 'text, html',
            if: 'selector_list, html',
            'if-not': 'selector_list, html',
            is: 'selector_list, native, browser only, html',
            'matches-attr': 'name_value',
            'matches-css': 'css_property',
            'matches-css-after': 'css_property',
            'matches-css-before': 'css_property',
            'matches-media': 'media_query',
            'matches-path': 'text',
            'matches-prop': 'name_value',
            'min-text-length': 'number, html',
            not: 'selector_list, native, html',
            others: 'no argument, parentheses optional',
            remove: 'no argument, action, end only, html, parentheses optional',
            'remove-attr': 'text, action, end only',
            'remove-class': 'text, action, end only',
            shadow: 'selector_list',
            style: 'declaration_list, action, end only',
            upward: 'number_or_selector_list, html',
            'watch-attr': 'name_list, parentheses optional',
            xpath: 'xpath, html',
        });
    });

    test('fields in Adblock Plus', () => {
        expect(collectValues(Platform.AbpExtChrome, describeEntry)).toEqual({
            '-abp-properties': 'text',
            has: 'selector_list, native',
            'has-text': 'text',
            is: 'selector_list, native, browser only',
            not: 'selector_list, native',
            xpath: 'xpath',
        });
    });

    test.each([Platform.AdgOsWindows, Platform.AdgExtChrome])('versions in %s', (platform) => {
        expect(collectValues(platform, describeVersions)).toEqual({
            contains: '',
            'empty-trimmed': '2.2.0',
            has: '',
            if: '1.0.10, removed in 2.0.22',
            'if-not': '1.0.10, removed in 2.0.22',
            is: '1.3.8',
            'matches-attr': '1.2.15',
            'matches-css': '',
            'matches-css-after': '',
            'matches-css-before': '',
            'matches-property': '1.2.15',
            not: '',
            'nth-ancestor': '1.2.0',
            remove: '1.2.12',
            'remove-attr': '2.3.0',
            'remove-class': '2.3.0',
            upward: '1.2.7',
            xpath: '1.2.0',
        });
    });

    test('versions in uBlock Origin', () => {
        expect(collectValues(Platform.UboExtChrome, describeVersions)).toEqual({
            content: '1.74.0',
            has: '1.8.0',
            'has-text': '1.11.0',
            if: '1.11.0',
            'if-not': '1.11.0',
            is: '',
            'matches-attr': '1.46.0',
            'matches-css': '1.9.0',
            'matches-css-after': '1.10.2',
            'matches-css-before': '1.10.2',
            'matches-media': '1.44.0',
            'matches-path': '1.38.0',
            'matches-prop': '1.59.0',
            'min-text-length': '1.21.0',
            not: '',
            others: '1.42.0',
            remove: '1.26.0',
            'remove-attr': '1.46.0',
            'remove-class': '1.46.0',
            shadow: '1.57.0',
            style: '1.8.0',
            upward: '1.26.0',
            'watch-attr': '1.21.0',
            xpath: '1.8.0',
        });
    });

    test('versions in Adblock Plus', () => {
        expect(collectValues(Platform.AbpExtChrome, describeVersions)).toEqual({
            '-abp-properties': '',
            has: '',
            'has-text': '',
            is: '',
            not: '',
            xpath: '3.13',
        });
    });

    test.each([
        [ProductCode.Adg, [
            Platform.AdgOsWindows, Platform.AdgOsLinux, Platform.AdgOsMac, Platform.AdgOsAndroid,
            Platform.AdgExtFirefox,
        ]],
        [ProductCode.Ubo, [Platform.UboExtFirefox]],
        [ProductCode.Abp, []],
    ])('only platforms with HTML filtering rules have pseudo-classes for them: %s', (product, expected) => {
        const actual = PLATFORMS.filter((platform) => (
            platform.product === product && getEntries(platform).some(({ htmlFiltering }) => htmlFiltering)
        ));

        expect(actual.map(String).sort()).toEqual(expected.map(String).sort());
    });

    test.each([
        Platform.AdgAny,
        Platform.AdgExtAny,
        Platform.AdgOsAny,
        Platform.UboAny,
        Platform.UboExtAny,
    ])('a query for %s finds the HTML filtering of one of its platforms', (platform) => {
        for (const [name, entries] of table.getAll(platform)) {
            const expected = entries.some(({ htmlFiltering }) => htmlFiltering);

            expect(table.query(name, platform)?.htmlFiltering, name).toBe(expected);
        }
    });

    // AdGuard Mini for Android and uBlock Origin Lite have fewer pseudo-classes and other fields
    test('the other platforms of a product differ only in their HTML filtering rules', () => {
        const describeOthers = (data: ExtendedCssPseudoClassDataSchema) => ({ ...data, htmlFiltering: null });

        for (const [platform, others] of [
            [Platform.AdgExtFirefox, [
                Platform.AdgOsWindows, Platform.AdgExtChrome, Platform.AdgExtFirefoxMv3, Platform.AdgCbIos,
            ]],
            [Platform.UboExtFirefox, [Platform.UboExtChrome, Platform.UboExtOpera, Platform.UboExtEdge]],
        ] as const) {
            for (const other of others) {
                expect(collectValues(other, describeOthers)).toEqual(collectValues(platform, describeOthers));
            }
        }
    });

    test('every entry has a description', () => {
        const missing = PLATFORMS.flatMap(getEntries).filter(({ description }) => !description);

        expect(missing).toEqual([]);
    });

    test.each([
        [Platform.AdgExtChrome, 'https://adguard.app/kb/', ['if']],
        [Platform.AdgCbAndroid, 'https://adguard.app/kb/', []],
        [Platform.UboExtChrome, 'https://github.com/gorhill/uBlock/wiki/', ['content', 'if', 'if-not', 'is', 'shadow']],
        [Platform.AbpExtChrome, 'https://help.adblockplus.org/', ['is']],
    ])('entries of %s link to the documentation', (platform, prefix, undocumented) => {
        const entries = getEntries(platform);

        expect(entries.filter(({ docs }) => !docs).map(({ name }) => name).sort()).toEqual(undocumented);
        expect(entries.filter(({ docs }) => docs && !docs.startsWith(prefix))).toEqual([]);
    });

    test.each([
        ['matches-css-before', 'deprecationMessage', 'Use `:matches-css(before, ...)` instead.'],
        ['matches-css-after', 'deprecationMessage', 'Use `:matches-css(after, ...)` instead.'],
        ['if', 'removalMessage', 'Use `:has()` instead.'],
        ['if-not', 'removalMessage', 'Use `:not(:has())` instead.'],
    ] as const)('AdGuard suggests a replacement for %s', (name, field, message) => {
        expect(table.query(name, Platform.AdgAny)?.[field]).toBe(message);
    });

    test('every argument type is used', () => {
        const used = new Set(PLATFORMS.flatMap(getEntries).map(({ argumentType }) => argumentType));

        expect(Object.values(ExtendedCssPseudoClassArgumentType).filter((type) => !used.has(type))).toEqual([]);
    });
});
