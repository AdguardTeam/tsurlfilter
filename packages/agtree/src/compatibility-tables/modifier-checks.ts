/**
 * @file Modifier checks shared by the modifier validator and the compatibility table of modifiers, so that both give
 * the same verdict for a modifier.
 */

import { type Modifier } from '../nodes';
import {
    COMMA,
    EQUALS,
    NEGATION_MARKER,
    NETWORK_RULE_SEPARATOR,
    SLASH,
} from '../shared/constants';
import { UNESCAPED_COMMA } from '../shared/unescaped-comma';
import { VALIDATION_ERROR_PREFIX } from '../validator/constants';
import { ProductCode } from '../vocabulary/product-codes';

import { Platform, PlatformType } from './platform';

/**
 * Matches an unescaped `$`.
 */
const UNESCAPED_DOLLAR_SIGN = /(?<!\\)\$/g;

/**
 * Matches the characters of the modifier list that DNS filtering of AdGuard apps reads in a value. It has no escapes.
 */
const DNS_LIST_CHARACTERS = /[,$]/g;

/**
 * Matches the same characters for AdGuard Home and AdGuard DNS, if they are not escaped.
 */
const UNESCAPED_DNS_LIST_CHARACTERS = /(?<!\\)[,$]/g;

/**
 * Name of the modifier whose value can contain any character, and that DNS filtering of AdGuard apps does not have.
 */
const CLIENT_MODIFIER = 'client';

/**
 * Matches a text after the last `$` of a rule that AdGuard apps always read as the modifiers.
 */
const MODIFIER_LIST = /^(?:[a-z~]|$)/i;

/**
 * Problem of a modifier.
 */
export interface ModifierProblem {
    /**
     * Problem text.
     */
    message: string;

    /**
     * Whether the products still use the rule.
     */
    isWarning: boolean;
}

/**
 * `$` that AdGuard apps read as the start of the modifiers of a rule.
 */
export interface ModifierListStart {
    /**
     * Position in the rule, or `-1` if the apps read the rule as a regular expression without modifiers, because it
     * starts and ends with `/`.
     */
    position: number;

    /**
     * Modifier whose value has the `$`, if there is one.
     */
    modifier?: Modifier;
}

/**
 * Checks that do not depend on the compatibility data of a modifier.
 */
export class ModifierChecks {
    /**
     * Checks a modifier name that is known only in lower case, e.g. `$SCRIPT`. AdGuard apps ignore the letter case of
     * modifier names, other products do not.
     *
     * @param name Modifier name, as it is written in the rule.
     * @param platforms Platforms to validate against.
     *
     * @returns A warning if every platform is an AdGuard app, otherwise an error.
     */
    public static checkNameCase(name: string, platforms: readonly Platform[]): ModifierProblem {
        if (platforms.every(({ type }) => type === PlatformType.Os)) {
            return { message: `${VALIDATION_ERROR_PREFIX.NAME_NOT_LOWER_CASE}: '${name}'`, isWarning: true };
        }

        return {
            message: `${VALIDATION_ERROR_PREFIX.NAME_CASE_SENSITIVE}: '${name}', use '${name.toLowerCase()}'`,
            isWarning: false,
        };
    }

    /**
     * Finds the `$` that AdGuard apps read as the start of the modifiers of a rule.
     *
     * @param pattern Pattern of the rule.
     * @param modifiers Modifiers of the rule.
     *
     * @returns The `$`. It is the right one if its position is after the pattern, and it is not in a modifier.
     */
    public static findListStart(pattern: string, modifiers: readonly Modifier[]): ModifierListStart {
        const texts = modifiers.map(({ exception, name, value }) => (
            `${exception ? NEGATION_MARKER : ''}${name.value}${value ? `${EQUALS}${value.value}` : ''}`
        ));
        const position = ModifierChecks.findListStartPosition(
            `${pattern}${NETWORK_RULE_SEPARATOR}${texts.join(COMMA)}`,
        );
        let end = pattern.length;

        return {
            position,
            modifier: position <= pattern.length ? undefined : modifiers.find((_, index) => {
                // There is one character before each modifier, `$` or `,`
                end += 1 + texts[index].length;
                return position < end;
            }),
        };
    }

    /**
     * Finds the position of the `$` that AdGuard apps read as the start of the modifiers.
     *
     * They look for it from the end of the rule. The last unescaped `$` is the start if it is before a letter, before
     * `~` or at the end. Otherwise the apps go to the last `$` before the nearest `/`, and repeat this as long as they
     * find one. So they find the right `$` in `||example.org^$domain=/example\.com$/`, but not in
     * `||example.org^$cookie=a$.b`.
     *
     * @param rule Text of the rule, with at least one unescaped `$`.
     *
     * @returns Position of the `$`, or `-1` if the apps do not read modifiers.
     */
    private static findListStartPosition(rule: string): number {
        const positions = Array.from(rule.matchAll(UNESCAPED_DOLLAR_SIGN), ({ index }) => index).reverse();
        let [start] = positions;

        if (MODIFIER_LIST.test(rule.slice(start + 1))) {
            return start;
        }

        let slash = rule.lastIndexOf(SLASH, start);

        for (const position of positions) {
            if (position < slash) {
                start = position;
                slash = rule.lastIndexOf(SLASH, start);
            }
        }

        return rule.startsWith(SLASH) && rule.endsWith(SLASH) ? -1 : start;
    }

    /**
     * Checks a modifier value for characters that AdGuard apps read as a part of the modifier list, also inside a
     * regular expression: every unescaped comma, and a `$` that hides the start of the modifiers.
     *
     * @param modifier Modifier node.
     * @param platform Platform to validate against.
     * @param isDollarSignAllowed Whether a `$` in the value is not a problem, because of the rest of the rule.
     *
     * @returns Problems of the value. They are errors for AdGuard apps and DNS products, and warnings for the other
     * AdGuard platforms.
     */
    public static checkListCharacters(
        modifier: Modifier,
        platform: Platform,
        isDollarSignAllowed = false,
    ): ModifierProblem[] {
        if (platform.product !== ProductCode.Adg) {
            return [];
        }

        const value = modifier.value?.value ?? '';

        if (platform.isDns) {
            return ModifierChecks.checkDnsListCharacters(modifier.name.value, value, platform);
        }

        const messages: string[] = [];

        if (UNESCAPED_COMMA.test(value)) {
            messages.push(VALIDATION_ERROR_PREFIX.UNESCAPED_COMMA);
        }

        if (!isDollarSignAllowed && ModifierChecks.findListStart('', [modifier]).modifier) {
            messages.push(VALIDATION_ERROR_PREFIX.DOLLAR_SIGN);
        }

        return messages.map((message) => ({
            message: `${message}: '${modifier.name.value}'`,
            isWarning: platform.type !== PlatformType.Os,
        }));
    }

    /**
     * Checks a modifier value for characters that DNS products read as a part of the modifier list.
     *
     * @param name Modifier name.
     * @param value Modifier value.
     * @param platform DNS product, or all of them.
     *
     * @returns An error, or nothing.
     */
    private static checkDnsListCharacters(name: string, value: string, platform: Platform): ModifierProblem[] {
        const hasEscapes = !platform.matches(Platform.AdgDnsApps) || name === CLIENT_MODIFIER;
        const pattern = hasEscapes ? UNESCAPED_DNS_LIST_CHARACTERS : DNS_LIST_CHARACTERS;
        const characters = [...new Set(value.match(pattern))].map((character) => `'${character}'`);

        return characters.length === 0 ? [] : [{
            message: `${VALIDATION_ERROR_PREFIX.DNS_LIST_CHARACTERS}: '${name}': ${characters.join(', ')}`,
            isWarning: false,
        }];
    }
}
