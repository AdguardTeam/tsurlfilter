/**
 * @file Pairs of modifiers for `checkCombination()` of 6.0.0, with and without a `~`, and repeated ones.
 */

import { ValidationPlatform } from '../cases/_schema';

const { AdgExtChrome, AdgOsWindows, UboExtFirefox } = ValidationPlatform;

/**
 * Verdicts of the cases, with the values of `CombinationCheck` in the contract.
 */
export enum CombinationVerdict {
    /**
     * The modifiers can be used together.
     */
    Ok = 'Ok',

    /**
     * The modifiers exclude each other.
     */
    Conflict = 'Conflict',

    /**
     * One modifier allows only certain others, and the other one is none of them.
     */
    OnlyWith = 'OnlyWith',

    /**
     * The modifier may occur only once.
     */
    Duplicate = 'Duplicate',
}

/**
 * Two modifiers in one rule.
 */
export interface CombinationCase {
    /**
     * Name of the product in `ProductCode`.
     */
    product: ValidationPlatform;

    /**
     * Main names of the modifiers, with the `~` of a negated one.
     */
    modifiers: readonly [string, string];

    /**
     * Verdict in both orders.
     */
    verdict: CombinationVerdict;
}

/**
 * A rule with two `$domain` modifiers.
 */
export interface RepeatedDomainCase {
    /**
     * Name of the product in `ProductCode`.
     */
    product: ValidationPlatform;

    /**
     * Text of the rule.
     */
    rule: string;

    /**
     * Verdict of `checkCombination()`, which does not know the values.
     */
    combination: CombinationVerdict;

    /**
     * Verdict of `validateRule()`, which compares the values.
     */
    validation: CombinationVerdict;
}

/**
 * Pairs of modifiers. Each pair stands next to its form with a `~`.
 */
export const COMBINATION_CASES: readonly CombinationCase[] = [
    // A negated party is the opposite party
    { product: AdgExtChrome, modifiers: ['permissions', 'first-party'], verdict: CombinationVerdict.Ok },
    { product: AdgExtChrome, modifiers: ['permissions', '~first-party'], verdict: CombinationVerdict.OnlyWith },
    { product: AdgExtChrome, modifiers: ['permissions', 'third-party'], verdict: CombinationVerdict.OnlyWith },
    { product: AdgExtChrome, modifiers: ['permissions', '~third-party'], verdict: CombinationVerdict.Ok },

    // A negated request type is no type of the rule
    { product: AdgOsWindows, modifiers: ['cookie', 'script'], verdict: CombinationVerdict.Conflict },
    { product: AdgOsWindows, modifiers: ['cookie', '~script'], verdict: CombinationVerdict.Ok },
    { product: UboExtFirefox, modifiers: ['replace', 'ping'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['replace', '~ping'], verdict: CombinationVerdict.Ok },

    // These modifiers do not accept a negated request type either
    { product: AdgOsWindows, modifiers: ['network', 'script'], verdict: CombinationVerdict.OnlyWith },
    { product: AdgOsWindows, modifiers: ['network', '~script'], verdict: CombinationVerdict.OnlyWith },
    { product: UboExtFirefox, modifiers: ['csp', 'script'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['csp', '~script'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['cname', 'script'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['cname', '~script'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['mp4', 'script'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['mp4', '~script'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['permissions', 'script'], verdict: CombinationVerdict.Conflict },
    { product: UboExtFirefox, modifiers: ['permissions', '~script'], verdict: CombinationVerdict.Conflict },
];

/**
 * Two `$domain` lists in one rule. The verdicts of the two functions differ only for AdGuard Browser Extension.
 */
export const REPEATED_DOMAIN_CASES: readonly RepeatedDomainCase[] = [
    {
        product: AdgExtChrome,
        rule: '||example.com^$domain=a.com,domain=a.com',
        combination: CombinationVerdict.Ok,
        validation: CombinationVerdict.Ok,
    },
    {
        product: AdgExtChrome,
        rule: '||example.com^$domain=a.com,domain=b.com',
        combination: CombinationVerdict.Ok,
        validation: CombinationVerdict.Duplicate,
    },
    {
        product: AdgOsWindows,
        rule: '||example.com^$domain=a.com,domain=a.com',
        combination: CombinationVerdict.Duplicate,
        validation: CombinationVerdict.Duplicate,
    },
    {
        product: UboExtFirefox,
        rule: '||example.com^$domain=a.com,domain=a.com',
        combination: CombinationVerdict.Duplicate,
        validation: CombinationVerdict.Duplicate,
    },
];
