/**
 * @file Expectations for all sets without one dialect.
 */

import { type Case, DialectConfiguration, type DialectExpectation } from '../_schema';

type DialectOverrides = NonNullable<Case['dialects']>;

/**
 * Creates the overrides of a case whose syntax belongs to one dialect.
 */
export class DialectSets {
    /**
     * Overrides the result for the sets without AdGuard.
     *
     * @param result Result without the dialect.
     *
     * @returns Overrides.
     */
    public static withoutAdGuard(result: DialectExpectation): DialectOverrides {
        return {
            [DialectConfiguration.Ubo]: result,
            [DialectConfiguration.Abp]: result,
            [DialectConfiguration.UboAbp]: result,
        };
    }

    /**
     * Overrides the result for the sets without uBlock Origin.
     *
     * @param result Result without the dialect.
     *
     * @returns Overrides.
     */
    public static withoutUbo(result: DialectExpectation): DialectOverrides {
        return {
            [DialectConfiguration.AdGuard]: result,
            [DialectConfiguration.Abp]: result,
            [DialectConfiguration.AdGuardAbp]: result,
        };
    }

    /**
     * Overrides the result for the sets without Adblock Plus.
     *
     * @param result Result without the dialect.
     *
     * @returns Overrides.
     */
    public static withoutAbp(result: DialectExpectation): DialectOverrides {
        return {
            [DialectConfiguration.AdGuard]: result,
            [DialectConfiguration.Ubo]: result,
            [DialectConfiguration.AdGuardUbo]: result,
        };
    }
}
