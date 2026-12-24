/**
 * @file Modifier checks shared by the modifier validator and the compatibility table of modifiers, so that both give
 * the same verdict for a modifier.
 */

import { type Modifier } from '../nodes';
import { UNESCAPED_COMMA } from '../utils/unescaped-comma';
import { VALIDATION_ERROR_PREFIX } from '../validator/constants';

import { type Platform, PlatformType, ProductCode } from './platform';

/**
 * Matches a text whose last unescaped `$` is before a letter, before `~` or at the end. AdGuard apps read such a `$` as
 * the start of the modifiers.
 */
const MODIFIER_LIST_START = /(?:^|[^\\])\$(?:[a-z~](?:[^$\\]|\\\$?)*)?$/i;

/**
 * Matches an unescaped `$`.
 */
const UNESCAPED_DOLLAR_SIGN = /(?:^|[^\\])\$/;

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
     * Finds the last modifier whose value has an unescaped `$`.
     *
     * @param modifiers Modifiers of a rule.
     *
     * @returns Index of the modifier, or `-1` if there is none.
     */
    public static findLastDollarSign(modifiers: readonly Modifier[]): number {
        return modifiers.map(({ value }) => UNESCAPED_DOLLAR_SIGN.test(value?.value ?? '')).lastIndexOf(true);
    }

    /**
     * Checks whether the last unescaped `$` of a text is the start of the modifiers for AdGuard apps.
     *
     * @param text Text to check.
     *
     * @returns `true` if the modifiers start at the last unescaped `$`.
     */
    public static hasModifierListStart(text: string): boolean {
        return MODIFIER_LIST_START.test(text);
    }

    /**
     * Checks a modifier value for characters that AdGuard apps read as a part of the modifier list, also inside a
     * regular expression: every unescaped comma, and the last unescaped `$` in some positions.
     *
     * The apps look for the last `$` of the whole rule. So the `$` in the value is not checked if a later modifier has
     * one too, e.g. in `$cookie=/[a$b]/,domain=/example\.org$/`, where the apps find the right `$`.
     *
     * @param modifier Modifier node.
     * @param platform Platform to validate against.
     * @param hasLaterDollarSign Whether a later modifier of the rule has an unescaped `$`.
     *
     * @returns Problems of the value. They are errors for AdGuard apps, and warnings for the other AdGuard platforms.
     */
    public static checkListCharacters(
        modifier: Modifier,
        platform: Platform,
        hasLaterDollarSign = false,
    ): ModifierProblem[] {
        if (platform.product !== ProductCode.Adg) {
            return [];
        }

        const value = modifier.value?.value ?? '';
        const messages: string[] = [];

        if (UNESCAPED_COMMA.test(value)) {
            messages.push(VALIDATION_ERROR_PREFIX.UNESCAPED_COMMA);
        }

        if (!hasLaterDollarSign && ModifierChecks.hasModifierListStart(value)) {
            messages.push(VALIDATION_ERROR_PREFIX.DOLLAR_SIGN);
        }

        return messages.map((message) => ({
            message: `${message}: '${modifier.name.value}'`,
            isWarning: platform.type !== PlatformType.Os,
        }));
    }
}
