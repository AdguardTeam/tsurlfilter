/**
 * @file Expectations for all sets without one dialect.
 */

import { type Case, DialectConfiguration, type DialectExpectation } from '../_schema';

type DialectOverrides = NonNullable<Case['dialects']>;

/**
 * Configuration that a case can override.
 */
export type DialectName = keyof DialectOverrides;

/**
 * Configurations without one dialect, and the overrides of a case whose syntax belongs to it.
 */
export class DialectSets {
    /**
     * Configurations without AdGuard.
     */
    public static readonly WITHOUT_ADGUARD: readonly DialectName[] = [
        DialectConfiguration.Ubo,
        DialectConfiguration.Abp,
        DialectConfiguration.UboAbp,
    ];

    /**
     * Configurations without uBlock Origin.
     */
    public static readonly WITHOUT_UBO: readonly DialectName[] = [
        DialectConfiguration.AdGuard,
        DialectConfiguration.Abp,
        DialectConfiguration.AdGuardAbp,
    ];

    /**
     * Configurations without Adblock Plus.
     */
    public static readonly WITHOUT_ABP: readonly DialectName[] = [
        DialectConfiguration.AdGuard,
        DialectConfiguration.Ubo,
        DialectConfiguration.AdGuardUbo,
    ];

    /**
     * Overrides the result for the sets without AdGuard.
     *
     * @param result Result without the dialect.
     *
     * @returns Overrides.
     */
    public static withoutAdGuard(result: DialectExpectation): DialectOverrides {
        return DialectSets.override(DialectSets.WITHOUT_ADGUARD, result);
    }

    /**
     * Overrides the result for the sets without uBlock Origin.
     *
     * @param result Result without the dialect.
     *
     * @returns Overrides.
     */
    public static withoutUbo(result: DialectExpectation): DialectOverrides {
        return DialectSets.override(DialectSets.WITHOUT_UBO, result);
    }

    /**
     * Overrides the result for the sets without Adblock Plus.
     *
     * @param result Result without the dialect.
     *
     * @returns Overrides.
     */
    public static withoutAbp(result: DialectExpectation): DialectOverrides {
        return DialectSets.override(DialectSets.WITHOUT_ABP, result);
    }

    /**
     * Gives several configurations the same result.
     *
     * @param names Configurations.
     * @param result Result for each of them.
     *
     * @returns Overrides.
     */
    public static override(names: readonly DialectName[], result: DialectExpectation): DialectOverrides {
        return Object.fromEntries(names.map((name) => [name, result]));
    }
}
