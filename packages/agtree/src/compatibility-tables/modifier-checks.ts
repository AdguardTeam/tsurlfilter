/**
 * @file Modifier checks shared by the modifier validator and the compatibility table of modifiers, so that both give
 * the same verdict.
 */

import { type Modifier } from '../nodes';
import { VALIDATION_ERROR_PREFIX } from '../validator/constants';

import { type Platform, PlatformType, ProductCode } from './platform';
import { UNESCAPED_COMMA } from './validators/unescaped-comma';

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
        if (platforms.length > 0 && platforms.every(ModifierChecks.isAdgOs)) {
            return { message: `${VALIDATION_ERROR_PREFIX.NAME_NOT_LOWER_CASE}: '${name}'`, isWarning: true };
        }

        return {
            message: `${VALIDATION_ERROR_PREFIX.NAME_CASE_SENSITIVE}: '${name}', use '${name.toLowerCase()}'`,
            isWarning: false,
        };
    }

    /**
     * Checks the commas of a modifier value. AdGuard apps split the modifier list at every unescaped comma, also inside
     * a regular expression.
     *
     * @param modifier Modifier node.
     * @param platform Platform to validate against.
     *
     * @returns An error for AdGuard apps, a warning for the other AdGuard platforms, or `null` if there is no problem.
     */
    public static checkUnescapedComma(modifier: Modifier, platform: Platform): ModifierProblem | null {
        if (platform.product !== ProductCode.Adg || !modifier.value || !UNESCAPED_COMMA.test(modifier.value.value)) {
            return null;
        }

        return {
            message: `${VALIDATION_ERROR_PREFIX.UNESCAPED_COMMA}: '${modifier.name.value}'`,
            isWarning: !ModifierChecks.isAdgOs(platform),
        };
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
