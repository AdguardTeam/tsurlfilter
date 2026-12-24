/**
 * @file Modifier checks shared by the modifier validator and the compatibility table of modifiers, so that both give
 * the same verdict.
 */

import { type Modifier } from '../nodes';
import { UNESCAPED_COMMA } from '../utils/unescaped-comma';
import { VALIDATION_ERROR_PREFIX } from '../validator/constants';

import { type Platform, PlatformType, ProductCode } from './platform';

/**
 * Matches a value whose last unescaped `$` is before a letter, before `~` or at the end. AdGuard apps read such a `$`
 * as the start of the modifiers.
 */
const MODIFIER_LIST_START = /(?:^|[^\\])\$(?:[a-z~](?:[^$\\]|\\\$?)*)?$/i;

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
        if (platforms.every(ModifierChecks.isAdgOs)) {
            return { message: `${VALIDATION_ERROR_PREFIX.NAME_NOT_LOWER_CASE}: '${name}'`, isWarning: true };
        }

        return {
            message: `${VALIDATION_ERROR_PREFIX.NAME_CASE_SENSITIVE}: '${name}', use '${name.toLowerCase()}'`,
            isWarning: false,
        };
    }

    /**
     * Checks a modifier value for characters that AdGuard apps read as a part of the modifier list, also inside a
     * regular expression: every unescaped comma, and the last unescaped `$` in some positions.
     *
     * It does not know the other modifiers of the rule. So it also reports the value of `$cookie` in
     * `$cookie=/[a$b]/,domain=/example\.org$/`, where the apps find the right `$`, because the last one is before `/`.
     *
     * @param modifier Modifier node.
     * @param platform Platform to validate against.
     *
     * @returns Problems of the value. They are errors for AdGuard apps, and warnings for the other AdGuard platforms.
     */
    public static checkListCharacters(modifier: Modifier, platform: Platform): ModifierProblem[] {
        if (platform.product !== ProductCode.Adg || !modifier.value) {
            return [];
        }

        const { value } = modifier.value;
        const messages: string[] = [];

        if (UNESCAPED_COMMA.test(value)) {
            messages.push(VALIDATION_ERROR_PREFIX.UNESCAPED_COMMA);
        }

        if (MODIFIER_LIST_START.test(value)) {
            messages.push(VALIDATION_ERROR_PREFIX.DOLLAR_SIGN);
        }

        return messages.map((message) => ({
            message: `${message}: '${modifier.name.value}'`,
            isWarning: !ModifierChecks.isAdgOs(platform),
        }));
    }

    /**
     * Checks whether a platform is an AdGuard app.
     *
     * @param platform Platform.
     *
     * @returns Whether the platform is an AdGuard app.
     */
    private static isAdgOs(platform: Platform): boolean {
        return platform.product === ProductCode.Adg && platform.type === PlatformType.Os;
    }
}
