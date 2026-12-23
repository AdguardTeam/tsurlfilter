import type { CosmeticRuleDataReader, NetworkRuleDataReader } from '../../../src/parser';

/**
 * Network readers used by the allocation workload.
 */
export interface NetworkCursorReaders {
    /**
     * Reader with a pattern, modifier names, a value, and a missing value.
     */
    populated: NetworkRuleDataReader;
}

/**
 * Cosmetic readers used by the allocation workload.
 */
export interface CosmeticCursorReaders {
    /**
     * Reader with a domain and one scriptlet call.
     */
    scriptlet: CosmeticRuleDataReader;

    /**
     * Reader without domains.
     */
    emptyDomains: CosmeticRuleDataReader;

    /**
     * Reader whose body is not a scriptlet.
     */
    nonScriptlet: CosmeticRuleDataReader;

    /**
     * Reader whose scriptlet body has multiple calls.
     */
    multiCall: CosmeticRuleDataReader;
}

/**
 * Reads every measured network value once.
 *
 * @param readers Reader cases.
 *
 * @returns Numeric result that keeps the reads observable.
 */
export function readNetworkCursorPaths(readers: NetworkCursorReaders): number {
    const reader = readers.populated;
    return reader.getPattern().length
        + reader.getModifierName(0).length
        + (reader.getModifierValue(1)?.length ?? 0)
        + (reader.getModifierValue(0)?.length ?? 0);
}

/**
 * Reads every measured cosmetic value once.
 *
 * @param readers Reader cases.
 *
 * @returns Numeric result that keeps the reads observable.
 */
export function readCosmeticCursorPaths(readers: CosmeticCursorReaders): number {
    const reader = readers.scriptlet;
    return reader.getBody().length
        + reader.getSeparator().length
        + reader.getDomains().length
        + reader.getScriptletParams().length
        + readers.emptyDomains.getDomains().length
        + readers.nonScriptlet.getScriptletParams().length
        + readers.multiCall.getScriptletParams().length;
}
