import { describe, expect, it } from 'vitest';

import { redirectsCompatibilityTableData } from '../../src/compatibility-tables/compatibility-table-data';
import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { GenericPlatform, SpecificPlatform } from '../../src/compatibility-tables/platforms';
import { KNOWN_VALIDATORS, type RedirectDataSchema, redirectDataSchema } from '../../src/compatibility-tables/schemas';
import { type CompatibilityTable, type CompatibilityTableRow } from '../../src/compatibility-tables/types';
import { getActiveBitSlots } from '../../src/compatibility-tables/utils/platform-helpers';
import {
    RedirectValueFormat,
    RedirectValueFormatToken,
} from '../../src/compatibility-tables/utils/redirect-value-format';
import { type Modifier } from '../../src/nodes';
import { validateValue } from '../../src/validator/value';

const baseThirdPartyData = {
    name: 'third-party',
    aliases: ['3p'],
    // ...
};

describe('Modifiers Compatibility Table', () => {
    it('modifiersCompatibilityTable.existsAny', () => {
        expect(modifiersCompatibilityTable.existsAny('_')).toBeTruthy();
        expect(modifiersCompatibilityTable.existsAny('____')).toBeTruthy();
        expect(modifiersCompatibilityTable.existsAny('third-party')).toBeTruthy();

        expect(modifiersCompatibilityTable.existsAny('nonexistent')).toBeFalsy();
    });

    it('modifiersCompatibilityTable.exists', () => {
        expect(modifiersCompatibilityTable.exists('_', SpecificPlatform.AdgExtChrome)).toBeTruthy();
        expect(modifiersCompatibilityTable.exists('nonexistent', SpecificPlatform.AbpExtChrome)).toBeFalsy();

        expect(modifiersCompatibilityTable.exists('_', GenericPlatform.AdgExtAny)).toBeTruthy();
        expect(modifiersCompatibilityTable.exists('nonexistent', GenericPlatform.AbpExtAny)).toBeFalsy();
    });

    it('modifiersCompatibilityTable.getSingle', () => {
        expect(
            modifiersCompatibilityTable.getSingle('third-party', SpecificPlatform.AdgExtChrome),
        ).toMatchObject(baseThirdPartyData);

        expect(modifiersCompatibilityTable.getSingle('nonexistent', SpecificPlatform.AbpExtChrome)).toBeNull();

        // docs url differs
        expect(
            modifiersCompatibilityTable.getSingle('third-party', SpecificPlatform.AdgExtChrome)?.docs,
        ).not.toEqual(
            modifiersCompatibilityTable.getSingle('third-party', SpecificPlatform.AbpExtChrome)?.docs,
        );
    });

    it('modifiersCompatibilityTable.getMultiple', () => {
        expect(modifiersCompatibilityTable.getMultiple('third-party', GenericPlatform.AdgExtAny)).toMatchObject({
            [SpecificPlatform.AdgExtChrome]: baseThirdPartyData,
            [SpecificPlatform.AdgExtOpera]: baseThirdPartyData,
            [SpecificPlatform.AdgExtEdge]: baseThirdPartyData,
            [SpecificPlatform.AdgExtFirefox]: baseThirdPartyData,
        });

        expect(modifiersCompatibilityTable.getMultiple('nonexistent', GenericPlatform.AdgExtAny)).toBeNull();
    });

    // TODO: Add more tests
});

/**
 * Record of a synthetic redirects table, keyed by its platforms.
 */
type SyntheticRow = Record<number, {
    /**
     * Redirect name.
     */
    name: string;

    /**
     * Redirect aliases.
     */
    aliases?: string[];

    /**
     * Whether the redirect is removed.
     */
    removed?: boolean;
}>;

/**
 * Builds redirects compatibility table data the same way as the data loader does.
 *
 * @param rows Rows of the table.
 *
 * @returns Compatibility table data.
 */
const buildRedirectsTable = (rows: SyntheticRow[]): CompatibilityTable<RedirectDataSchema> => {
    const data: CompatibilityTable<RedirectDataSchema> = { shared: [], map: {} };

    rows.forEach((row) => {
        const tableRow: CompatibilityTableRow<RedirectDataSchema> = { shared: [], map: {} };

        Object.entries(row).forEach(([platforms, record]) => {
            tableRow.shared.push(redirectDataSchema.parse(record));

            getActiveBitSlots(Number(platforms)).forEach((bit) => {
                tableRow.map[bit] = tableRow.shared.length - 1;
            });

            [record.name, ...(record.aliases ?? [])].forEach((name) => {
                data.map[name] = data.shared.length;
            });
        });

        data.shared.push(tableRow);
    });

    return data;
};

/**
 * Validates a redirect value against a value format.
 *
 * @param valueFormat Value format.
 * @param value Redirect value.
 *
 * @returns True if the value is valid, false otherwise.
 */
const isValidValue = (valueFormat: string, value: string): boolean => {
    const modifier: Modifier = {
        type: 'Modifier',
        name: { type: 'Value', value: 'redirect' },
        value: { type: 'Value', value },
    };

    return validateValue(modifier, valueFormat).valid;
};

const ADG_ANY = GenericPlatform.AdgOsAny | GenericPlatform.AdgExtAny;

const GOOGLE_ANALYTICS_ROW: SyntheticRow = {
    [ADG_ANY]: { name: 'google-analytics', aliases: ['googletagmanager-gtm', 'google-analytics_analytics.js'] },
    [GenericPlatform.UboAny]: { name: 'google-analytics_analytics.js', aliases: ['googletagmanager_gtm.js'] },
};

const GOOGLE_ANALYTICS_ROW_WITHOUT_ALIASES: SyntheticRow = {
    [ADG_ANY]: { name: 'google-analytics' },
    [GenericPlatform.UboAny]: { name: 'google-analytics_analytics.js' },
};

const NOOP_HTML_ROW: SyntheticRow = {
    [ADG_ANY]: { name: 'noopframe', aliases: ['noop.html'] },
    [GenericPlatform.UboAny]: { name: 'noop.html', aliases: ['noopframe'] },
    [GenericPlatform.AbpAny]: { name: 'blank-html' },
};

describe('Redirect value format', () => {
    it('builds the value formats of the tokens', () => {
        const data = buildRedirectsTable([GOOGLE_ANALYTICS_ROW, NOOP_HTML_ROW]);

        expect(RedirectValueFormat.build(RedirectValueFormatToken.AdgOsAny, data)).toBe(
            '^(google-analytics|googletagmanager-gtm|noopframe)?$',
        );
        expect(RedirectValueFormat.build(RedirectValueFormatToken.AdgExtAny, data)).toBe(
            '^(google-analytics|googletagmanager-gtm|noopframe)?$',
        );
        expect(RedirectValueFormat.build(RedirectValueFormatToken.UboExtAny, data)).toBe(
            '^(google-analytics_analytics\\.js|googletagmanager_gtm\\.js|none|noop\\.html|noopframe)(:[0-9]+)?$',
        );
        expect(RedirectValueFormat.build(RedirectValueFormatToken.AbpAny, data)).toBe(
            '^abp-resource:(blank-html)$',
        );
    });

    it('accepts a new active redirect', () => {
        const data = buildRedirectsTable([
            GOOGLE_ANALYTICS_ROW,
            NOOP_HTML_ROW,
            { [ADG_ANY]: { name: 'new-redirect' }, [GenericPlatform.UboAny]: { name: 'new-redirect.js' } },
        ]);

        const adgFormat = RedirectValueFormat.build(RedirectValueFormatToken.AdgOsAny, data);
        const uboFormat = RedirectValueFormat.build(RedirectValueFormatToken.UboExtAny, data);

        expect(isValidValue(adgFormat, 'new-redirect')).toBe(true);
        expect(isValidValue(uboFormat, 'new-redirect.js')).toBe(true);
        expect(isValidValue(uboFormat, 'new-redirect.js:10')).toBe(true);
        expect(isValidValue(uboFormat, 'new-redirectXjs')).toBe(false);
    });

    it('rejects a removed redirect and its aliases', () => {
        const data = buildRedirectsTable([
            GOOGLE_ANALYTICS_ROW,
            NOOP_HTML_ROW,
            {
                [ADG_ANY]: { name: 'old-redirect', aliases: ['old-alias'], removed: true },
                [GenericPlatform.UboAny]: { name: 'old-redirect.js', removed: true },
            },
        ]);

        const adgValues = RedirectValueFormat.getValues(RedirectValueFormatToken.AdgOsAny, data);
        const uboValues = RedirectValueFormat.getValues(RedirectValueFormatToken.UboExtAny, data);

        expect(adgValues).not.toContain('old-redirect');
        expect(adgValues).not.toContain('old-alias');
        expect(uboValues).not.toContain('old-redirect.js');
    });

    it('accepts the selected aliases only on their own active record', () => {
        // the aliases are deleted
        const withoutAliases = buildRedirectsTable([
            GOOGLE_ANALYTICS_ROW_WITHOUT_ALIASES,
            { [ADG_ANY]: { name: 'noopframe' }, [GenericPlatform.UboAny]: { name: 'noop.html' } },
        ]);

        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.AdgOsAny, withoutAliases))
            .toEqual(['google-analytics', 'noopframe']);
        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.UboExtAny, withoutAliases))
            .toEqual(['google-analytics_analytics.js', 'none', 'noop.html']);

        // the aliases are moved to other records
        const withMovedAliases = buildRedirectsTable([
            GOOGLE_ANALYTICS_ROW_WITHOUT_ALIASES,
            {
                [ADG_ANY]: { name: 'google-analytics-ga', aliases: ['googletagmanager-gtm'] },
                [GenericPlatform.UboAny]: {
                    name: 'google-analytics_ga.js',
                    aliases: ['googletagmanager_gtm.js', 'noopframe'],
                },
            },
            { [ADG_ANY]: { name: 'noopframe' }, [GenericPlatform.UboAny]: { name: 'noop.html' } },
        ]);

        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.AdgOsAny, withMovedAliases))
            .toEqual(['google-analytics', 'google-analytics-ga', 'noopframe']);
        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.UboExtAny, withMovedAliases))
            .toEqual(['google-analytics_analytics.js', 'google-analytics_ga.js', 'none', 'noop.html']);

        // the canonical record is removed
        const withRemovedRecord = buildRedirectsTable([
            {
                [ADG_ANY]: { name: 'google-analytics', aliases: ['googletagmanager-gtm'], removed: true },
                [GenericPlatform.UboAny]: {
                    name: 'google-analytics_analytics.js',
                    aliases: ['googletagmanager_gtm.js'],
                    removed: true,
                },
            },
            NOOP_HTML_ROW,
        ]);

        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.AdgOsAny, withRemovedRecord))
            .toEqual(['noopframe']);
        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.UboExtAny, withRemovedRecord))
            .toEqual(['none', 'noop.html', 'noopframe']);
    });

    it('lets a removed record veto the selected aliases and the reserved values', () => {
        const data = buildRedirectsTable([
            GOOGLE_ANALYTICS_ROW,
            NOOP_HTML_ROW,
            {
                [ADG_ANY]: { name: 'legacy', aliases: ['googletagmanager-gtm'], removed: true },
                [GenericPlatform.UboAny]: { name: 'legacy.js', aliases: ['none', 'noopframe'], removed: true },
            },
        ]);

        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.AdgOsAny, data))
            .toEqual(['google-analytics', 'noopframe']);
        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.UboExtAny, data))
            .toEqual(['google-analytics_analytics.js', 'googletagmanager_gtm.js', 'noop.html']);
    });

    it('escapes regex special characters in the names', () => {
        const data = buildRedirectsTable([
            { [GenericPlatform.AbpAny]: { name: 'a.b' } },
            { [GenericPlatform.AbpAny]: { name: 'c|d' } },
            { [GenericPlatform.AbpAny]: { name: 'e f' } },
            { [GenericPlatform.AbpAny]: { name: 'g#h' } },
        ]);

        const format = RedirectValueFormat.build(RedirectValueFormatToken.AbpAny, data);

        expect(format).toBe('^abp-resource:(a\\.b|c\\|d|e f|g#h)$');

        ['a.b', 'c|d', 'e f', 'g#h'].forEach((name) => {
            expect(isValidValue(format, `abp-resource:${name}`), name).toBe(true);
        });

        ['aXb', 'c', 'd', 'ef', 'g', 'a.b', 'abp-resource:'].forEach((value) => {
            expect(isValidValue(format, value), value).toBe(false);
        });
    });

    it('throws if the platforms of a token have different redirects', () => {
        const data = buildRedirectsTable([
            GOOGLE_ANALYTICS_ROW,
            { [SpecificPlatform.AdgOsWindows]: { name: 'windows-only' } },
        ]);

        expect(() => RedirectValueFormat.build(RedirectValueFormatToken.AdgOsAny, data)).toThrow(
            "Platforms of '@redirect:adg_os_any' have different redirects",
        );
        expect(RedirectValueFormat.build(RedirectValueFormatToken.AdgExtAny, data)).toBe(
            '^(google-analytics|googletagmanager-gtm)?$',
        );
    });

    it('throws if a token has no redirects', () => {
        const data = buildRedirectsTable([{ [GenericPlatform.AbpAny]: { name: 'blank-js' } }]);

        expect(() => RedirectValueFormat.build(RedirectValueFormatToken.AdgOsAny, data)).toThrow(
            "No redirects found for '@redirect:adg_os_any'",
        );
    });

    it('throws if a token has only reserved values in an empty table', () => {
        const data = buildRedirectsTable([]);

        expect(() => RedirectValueFormat.build(RedirectValueFormatToken.UboExtAny, data)).toThrow(
            "No redirects found for '@redirect:ubo_ext_any'",
        );
    });

    it('throws if a token has only reserved values next to removed redirects', () => {
        const data = buildRedirectsTable([
            { [GenericPlatform.UboAny]: { name: 'old-redirect.js', removed: true } },
        ]);

        expect(() => RedirectValueFormat.build(RedirectValueFormatToken.UboExtAny, data)).toThrow(
            "No redirects found for '@redirect:ubo_ext_any'",
        );
    });

    it('keeps an active primary name which a removed record lists as an alias', () => {
        const data = buildRedirectsTable([
            { [ADG_ANY]: { name: 'other' } },
            { [ADG_ANY]: { name: 'googletagmanager-gtm' } },
            { [ADG_ANY]: { name: 'legacy', aliases: ['googletagmanager-gtm'], removed: true } },
        ]);

        expect(RedirectValueFormat.getValues(RedirectValueFormatToken.AdgOsAny, data))
            .toEqual(['googletagmanager-gtm', 'other']);
    });

    it('throws if the platforms of a token have different redirects with the same joined text', () => {
        const data = buildRedirectsTable([
            { [SpecificPlatform.AdgOsWindows]: { name: 'aa-x1' } },
            { [SpecificPlatform.AdgOsWindows]: { name: 'aa-x2' } },
            { [SpecificPlatform.AdgOsMac | SpecificPlatform.AdgOsAndroid]: { name: 'aa-x1\naa-x2' } },
        ]);

        expect(() => RedirectValueFormat.build(RedirectValueFormatToken.AdgOsAny, data)).toThrow(
            "Platforms of '@redirect:adg_os_any' have different redirects",
        );
    });

    it('expands only the known tokens', () => {
        const data = buildRedirectsTable([NOOP_HTML_ROW]);

        expect(RedirectValueFormat.expand('@redirect:abp_any', data)).toBe('^abp-resource:(blank-html)$');
        expect(RedirectValueFormat.expand('pipe_separated_domains', data)).toBe('pipe_separated_domains');
        expect(RedirectValueFormat.expand('^[a-z]+$', data)).toBe('^[a-z]+$');
        expect(() => RedirectValueFormat.expand('@redirect:adg_any', data)).toThrow(
            "Unknown redirect value format token: '@redirect:adg_any'",
        );
    });

    it('expands the redirect modifiers of the compatibility table', () => {
        const {
            AdgOsAny,
            AdgExtAny,
            UboExtAny,
            AbpAny,
        } = RedirectValueFormatToken;
        const cases = [
            { modifier: 'redirect', platform: SpecificPlatform.AdgOsWindows, token: AdgOsAny },
            { modifier: 'redirect', platform: SpecificPlatform.AdgExtChrome, token: AdgExtAny },
            { modifier: 'redirect', platform: SpecificPlatform.UboExtChrome, token: UboExtAny },
            { modifier: 'rewrite', platform: SpecificPlatform.AbpExtChrome, token: AbpAny },
            { modifier: 'redirect-rule', platform: SpecificPlatform.AdgOsMac, token: AdgOsAny },
            { modifier: 'redirect-rule', platform: SpecificPlatform.AdgExtFirefox, token: AdgExtAny },
            { modifier: 'redirect-rule', platform: SpecificPlatform.UboExtFirefox, token: UboExtAny },
        ];

        cases.forEach(({ modifier, platform, token }) => {
            expect(modifiersCompatibilityTable.getSingle(modifier, platform)?.valueFormat, `${modifier} ${token}`)
                .toBe(RedirectValueFormat.build(token, redirectsCompatibilityTableData));
        });
    });

    it('leaves no tokens in the value formats of the compatibility table', () => {
        const records = modifiersCompatibilityTable.getRowsByProduct().flatMap(
            (row) => Object.values(row).flatMap((productRecords) => Object.values(productRecords)),
        );

        expect(records.length).toBeGreaterThan(0);

        records.forEach(({ name, valueFormat, valueFormatFlags }) => {
            if (!valueFormat || KNOWN_VALIDATORS.has(valueFormat)) {
                return;
            }

            expect(valueFormat, name).not.toContain('@redirect:');
            expect(() => new RegExp(valueFormat, valueFormatFlags ?? ''), name).not.toThrow();
        });
    });
});
