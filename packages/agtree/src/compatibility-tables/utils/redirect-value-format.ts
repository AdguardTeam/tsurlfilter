/**
 * @file Builds the `value_format` of redirect modifiers from the redirects compatibility table.
 *
 * Only the compatibility table data loader uses it, when it reads the modifier YAML files,
 * so it is never part of the bundle: the build inlines the already expanded data.
 */

import { RegExpUtils } from '../../utils/regexp';
import { GenericPlatform } from '../platforms';
import { type RedirectDataSchema } from '../schemas';
import { type CompatibilityTable } from '../types';

/**
 * Prefix of the redirect value format tokens.
 */
export const REDIRECT_VALUE_FORMAT_TOKEN_PREFIX = '@redirect:';

/**
 * Value format tokens which the loader replaces with a regex built from the redirects compatibility table.
 */
export enum RedirectValueFormatToken {
    AdgOsAny = '@redirect:adg_os_any',
    AdgExtAny = '@redirect:adg_ext_any',
    UboExtAny = '@redirect:ubo_ext_any',
    AbpAny = '@redirect:abp_any',
}

/**
 * Alias which is accepted as a redirect value next to the primary names,
 * only while it is listed on the active record with the given name.
 */
type AcceptedAlias = {
    /**
     * Name of the record which should list the alias.
     */
    recordName: string;

    /**
     * Accepted alias.
     */
    alias: string;
};

/**
 * Describes how to build the value format of a token.
 */
type RedirectValueFormatConfig = {
    /**
     * Platforms whose redirects are accepted.
     */
    platforms: number;

    /**
     * Aliases accepted next to the primary names.
     */
    acceptedAliases: readonly AcceptedAlias[];

    /**
     * Values which are not redirect resources but are accepted by the product.
     */
    reservedValues: readonly string[];

    /**
     * Builds the regex source from the alternation of the escaped names.
     */
    buildPattern: (alternation: string) => string;
};

/**
 * Value format configs by token.
 *
 * Only primary names are accepted by default: the aliases in `redirects/*.yml` mostly serve the conversion
 * between products (e.g. `ubo-*` and URL-style names). The `acceptedAliases` lists keep only the aliases
 * which the former hand-written `value_format` lists accepted, so existing rules stay valid.
 */
const REDIRECT_VALUE_FORMAT_CONFIGS: Readonly<Record<RedirectValueFormatToken, RedirectValueFormatConfig>> = {
    [RedirectValueFormatToken.AdgOsAny]: {
        platforms: GenericPlatform.AdgOsAny,
        acceptedAliases: [{ recordName: 'google-analytics', alias: 'googletagmanager-gtm' }],
        reservedValues: [],
        buildPattern: (alternation) => `^(${alternation})?$`,
    },
    [RedirectValueFormatToken.AdgExtAny]: {
        platforms: GenericPlatform.AdgExtAny,
        acceptedAliases: [{ recordName: 'google-analytics', alias: 'googletagmanager-gtm' }],
        reservedValues: [],
        buildPattern: (alternation) => `^(${alternation})?$`,
    },
    [RedirectValueFormatToken.UboExtAny]: {
        platforms: GenericPlatform.UboExtAny,
        acceptedAliases: [
            { recordName: 'noop.html', alias: 'noopframe' },
            { recordName: 'google-analytics_analytics.js', alias: 'googletagmanager_gtm.js' },
        ],
        // `none` is a reserved uBO value, not a redirect resource:
        // it disables the redirection, see https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#redirect
        reservedValues: ['none'],
        // uBO accepts a priority after the resource name, e.g. `noop.js:10`
        buildPattern: (alternation) => `^(${alternation})(:[0-9]+)?$`,
    },
    [RedirectValueFormatToken.AbpAny]: {
        platforms: GenericPlatform.AbpAny,
        acceptedAliases: [],
        reservedValues: [],
        // ABP resources always start with the `abp-resource:` prefix
        buildPattern: (alternation) => `^abp-resource:(${alternation})$`,
    },
};

/**
 * Builds the `value_format` of redirect modifiers from the redirects compatibility table.
 */
export class RedirectValueFormat {
    /**
     * Gets active bit slots from a number, i.e. positions where bits are 1.
     *
     * @param n Number to get active bit slots from.
     *
     * @returns List of active bit slots.
     *
     * @example
     * ```ts
     * RedirectValueFormat.getActiveBitSlots(0b101) // => [1, 4]
     * ```
     */
    public static getActiveBitSlots(n: number): number[] {
        const result = [];

        for (let i = 0; i < 32; i += 1) {
            // eslint-disable-next-line no-bitwise
            const p = n & (1 << i);
            if (p) {
                result.push(p);
            }
        }

        return result;
    }

    /**
     * Checks whether the value format is a redirect value format token, known or not.
     *
     * @param valueFormat Trimmed value format.
     *
     * @returns True if the value format starts with the token prefix, false otherwise.
     */
    public static isToken(valueFormat: string): boolean {
        return valueFormat.startsWith(REDIRECT_VALUE_FORMAT_TOKEN_PREFIX);
    }

    /**
     * Collects the accepted redirect values of a single platform.
     *
     * @param data Redirects compatibility table data.
     * @param platform Single platform bit.
     * @param config Value format config.
     *
     * @returns Set of the accepted values, empty if the platform has no active redirects.
     */
    private static getPlatformValues(
        data: CompatibilityTable<RedirectDataSchema>,
        platform: number,
        config: RedirectValueFormatConfig,
    ): Set<string> {
        const primaryValues = new Set<string>();
        const exceptionValues = new Set<string>(config.reservedValues);
        const removedValues = new Set<string>();

        for (const row of data.shared) {
            const index = row.map[platform];

            if (index === undefined) {
                continue;
            }

            const record = row.shared[index];

            if (record.removed) {
                removedValues.add(record.name);
                record.aliases?.forEach((alias) => removedValues.add(alias));
                continue;
            }

            primaryValues.add(record.name);

            for (const { recordName, alias } of config.acceptedAliases) {
                if (record.name === recordName && record.aliases?.includes(alias)) {
                    exceptionValues.add(alias);
                }
            }
        }

        // Selected aliases and reserved values only extend a platform which has active redirects
        if (primaryValues.size === 0) {
            return primaryValues;
        }

        const values = new Set<string>(primaryValues);

        // A removed record vetoes the exceptions, but never an active primary name
        for (const value of exceptionValues) {
            if (!removedValues.has(value)) {
                values.add(value);
            }
        }

        return values;
    }

    /**
     * Compares two sorted lists element by element.
     *
     * @param first First sorted list.
     * @param second Second sorted list.
     *
     * @returns True if the lists have the same length and the same elements in the same order, false otherwise.
     */
    private static isSameList(first: string[], second: string[]): boolean {
        return first.length === second.length && first.every((value, index) => value === second[index]);
    }

    /**
     * Collects the accepted redirect values of a token.
     *
     * @param token Value format token.
     * @param data Redirects compatibility table data.
     *
     * @returns Sorted list of the accepted values.
     *
     * @throws If a platform of the token has no values,
     * or if the platforms of the token accept different values.
     */
    public static getValues(token: RedirectValueFormatToken, data: CompatibilityTable<RedirectDataSchema>): string[] {
        const config = REDIRECT_VALUE_FORMAT_CONFIGS[token];
        let result: string[] | null = null;

        for (const platform of RedirectValueFormat.getActiveBitSlots(config.platforms)) {
            const values = Array.from(RedirectValueFormat.getPlatformValues(data, platform, config)).sort();

            if (values.length === 0) {
                throw new Error(`No redirects found for '${token}' on platform ${platform}`);
            }

            if (result === null) {
                result = values;
            } else if (!RedirectValueFormat.isSameList(result, values)) {
                throw new Error(`Platforms of '${token}' have different redirects, use a narrower token`);
            }
        }

        if (result === null) {
            throw new Error(`No platforms found for '${token}'`);
        }

        return result;
    }

    /**
     * Builds the regex source of a token.
     *
     * @param token Value format token.
     * @param data Redirects compatibility table data.
     *
     * @returns Native regex source which matches the accepted values.
     */
    public static build(token: RedirectValueFormatToken, data: CompatibilityTable<RedirectDataSchema>): string {
        const alternation = RedirectValueFormat.getValues(token, data)
            .map((name) => RegExpUtils.escapeRegexSpecials(name))
            .join('|');

        return REDIRECT_VALUE_FORMAT_CONFIGS[token].buildPattern(alternation);
    }

    /**
     * Expands a redirect value format token, other value formats are returned as is.
     *
     * @param valueFormat Trimmed value format.
     * @param data Redirects compatibility table data.
     *
     * @returns Expanded value format.
     *
     * @throws If the value format is an unknown redirect value format token.
     */
    public static expand(valueFormat: string, data: CompatibilityTable<RedirectDataSchema>): string {
        if (!RedirectValueFormat.isToken(valueFormat)) {
            return valueFormat;
        }

        const token = Object.values(RedirectValueFormatToken).find((value) => value === valueFormat);

        if (!token) {
            throw new Error(`Unknown redirect value format token: '${valueFormat}'`);
        }

        return RedirectValueFormat.build(token, data);
    }
}
