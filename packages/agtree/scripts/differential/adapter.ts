import type { Platform } from '../../src/compatibility-tables';

import type { CanonicalRecord } from './canon';

/**
 * Aspects compared by the differential tools.
 */
export enum AdapterAspect {
    Canonical = 'canonical',
    Verdict = 'verdict',
    Type = 'type',
    Syntax = 'syntax',
    Facts = 'facts',
    Text = 'text',
    Conversion = 'conversion',
}

/**
 * Product whose modifier data decides a validator verdict.
 *
 * Values are the platform names shared by the workspace `Platform` class and the released `SpecificPlatform` enum.
 */
export enum ValidatorProduct {
    AdguardForWindows = 'AdgOsWindows',
    UboForFirefox = 'UboExtFirefox',
}

/**
 * Options shared by AGTree adapters.
 */
export interface AdapterOptions {
    /**
     * Reference product platforms used by the modifier validator.
     */
    readonly platforms?: readonly Platform[];
}

/**
 * Common differential adapter contract.
 */
export interface CanonicalAdapter {
    /**
     * Converts input lines to canonical records.
     *
     * @param lines Input lines.
     * @param options Adapter options.
     *
     * @returns One canonical record per input line.
     */
    toCanonical(lines: readonly string[], options?: AdapterOptions): CanonicalRecord[];
}
