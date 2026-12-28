/**
 * @file Validator for modifiers.
 */

import { sprintf } from 'sprintf-js';

import { Platform, ProductCode } from '../compatibility-tables';
import { LegacyPlatformMapper } from '../compatibility-tables/legacy-platform-mapper';
import { ModifierChecks, type ModifierProblem } from '../compatibility-tables/modifier-checks';
import { modifiersCompatibilityTable } from '../compatibility-tables/modifiers';
import { type ModifierDataSchema } from '../compatibility-tables/schemas';
import { type Modifier } from '../nodes';
import { NEWLINE, SPACE, UNDERSCORE } from '../shared/constants';
import { isValidNoopModifier } from '../shared/noop-modifier';

import { SOURCE_DATA_ERROR_PREFIX, VALIDATION_ERROR_PREFIX } from './constants';
import { getInvalidValidationResult, getValueRequiredValidationResult, type ValidationResult } from './helpers';
import { validateValue } from './value';

/**
 * Adds a problem to the validation result of a modifier.
 *
 * @param result Validation result of the modifier.
 * @param problem Problem to add.
 *
 * @returns Result with every warning and the first error.
 */
const addProblem = (result: ValidationResult, problem: ModifierProblem): ValidationResult => {
    if (problem.isWarning) {
        return { ...result, warn: result.warn ? `${result.warn}; ${problem.message}` : problem.message };
    }

    return result.valid ? getInvalidValidationResult(problem.message) : result;
};

/**
 * Checks a modifier against its compatibility data: is it assignable, negatable, etc.
 *
 * @param data Compatibility data of the modifier.
 * @param platform Platform to validate against.
 * @param modifier Parsed modifier AST node.
 * @param isException Whether the modifier is used in exception rule.
 * @param isDollarSignAllowed Whether a `$` in the value is not a problem, because of the rest of the rule.
 *
 * @returns Result of modifier validation.
 */
const validateAgainstData = (
    data: ModifierDataSchema,
    platform: Platform,
    modifier: Modifier,
    isException: boolean,
    isDollarSignAllowed: boolean,
): ValidationResult => {
    const modifierName = modifier.name.value;

    if (data.blockOnly && isException) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.BLOCK_ONLY}: '${modifierName}'`);
    }

    if (data.exceptionOnly && !isException) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY}: '${modifierName}'`);
    }

    // e.g. '~domain=example.com'
    if (!data.negatable && modifier.exception) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER}: '${modifierName}'`);
    }

    // e.g. 'domain'
    if (data.assignable) {
        if (!modifier.value) {
            // TODO: ditch value_optional after custom validators are implemented for value_format for all modifiers.
            // This checking should be done in each separate custom validator.
            // Whether the value may be omitted only in exception rules is expressed
            // via the 'value_optional_exception_only' compatibility table flag
            // (e.g. $csp, $permissions, $urltransform), while some modifiers can be used
            // without a value in both blocking and exception rules (e.g. $cookie).
            /**
             * Some assignable modifiers can be used without a value,
             * e.g. '@@||example.com^$cookie'.
             */
            if (data.valueOptional) {
                /**
                 * Some modifiers may omit the value only in exception rules,
                 * e.g. '@@||example.com^$urltransform' is valid,
                 * but '||example.com^$urltransform' is not.
                 */
                if (!data.valueOptionalExceptionOnly || isException) {
                    return { valid: true };
                }
            }
            // for other assignable modifiers the value is required
            return getValueRequiredValidationResult(modifierName);
        }

        /**
         * TODO: consider to return `{ valid: true, warn: 'Modifier value may be specified' }` (???)
         * for $stealth modifier without a value
         * but only after the extension will support value for $stealth:
         * https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2107.
         */

        if (!data.valueFormat) {
            throw new Error(`${SOURCE_DATA_ERROR_PREFIX.NO_VALUE_FORMAT_FOR_ASSIGNABLE}: '${modifierName}'`);
        }

        const result = validateValue(modifier, data.valueFormat, data.valueFormatFlags, platform);

        // One error for a value is enough, e.g. a comma can make the format invalid too
        if (!result.valid) {
            return result;
        }

        return ModifierChecks.checkListCharacters(modifier, platform, isDollarSignAllowed).reduce(addProblem, result);
    }

    if (modifier.value) {
        // e.g. 'third-party=true'
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN}: '${modifierName}'`);
    }

    return { valid: true };
};

/**
 * Checks a modifier for one platform: is it supported, removed, deprecated, assignable, negatable, etc.
 *
 * @param platform Platform to validate against.
 * @param modifier Parsed modifier AST node.
 * @param isException Whether the modifier is used in exception rule.
 * @param isDollarSignAllowed Whether a `$` in the value is not a problem, because of the rest of the rule.
 *
 * @returns Result of modifier validation.
 */
const validateForPlatform = (
    platform: Platform,
    modifier: Modifier,
    isException: boolean,
    isDollarSignAllowed: boolean,
): ValidationResult => {
    const modifierName = modifier.name.value;
    const specificBlockerData = modifiersCompatibilityTable.query(modifierName, platform);

    // if no specific blocker data is found
    if (!specificBlockerData) {
        return getInvalidValidationResult(
            sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, platform.toHumanReadable()),
        );
    }

    // e.g. 'object-subrequest'
    if (specificBlockerData.removed) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.REMOVED}: '${modifierName}'`);
    }

    const result = validateAgainstData(specificBlockerData, platform, modifier, isException, isDollarSignAllowed);

    if (specificBlockerData.deprecated) {
        if (!specificBlockerData.deprecationMessage) {
            throw new Error(`${SOURCE_DATA_ERROR_PREFIX.NO_DEPRECATION_MESSAGE}: '${modifierName}'`);
        }
        // prepare the message which is multiline in the yaml file
        const message = specificBlockerData.deprecationMessage.replace(NEWLINE, SPACE);
        return addProblem(result, { message, isWarning: true });
    }

    return result;
};

/**
 * Fully checks whether the given `modifier` is valid for specified platforms:
 * is it supported by the product, deprecated, assignable, negatable, etc.
 *
 * @param platforms Platforms to check the modifier for. Can be a specific platform (e.g., [AdgExtChrome])
 * or a generic platform for a single product (e.g., [AdgAny]).
 * If multiple products are specified (e.g., [AdgAny, UboAny]), validation is skipped and returns valid.
 * `Platform.Any` spans all products, so it is treated the same way.
 * @param modifier Parsed modifier AST node.
 * @param isException Whether the modifier is used in exception rule.
 * Needed to check whether the modifier is allowed only in blocking or exception rules.
 * @param isDollarSignAllowed Whether a `$` in the value is not a problem, because of the rest of the rule.
 *
 * @returns Result of modifier validation.
 */
const validateForSpecificProduct = (
    platforms: Platform[],
    modifier: Modifier,
    isException: boolean,
    isDollarSignAllowed: boolean,
): ValidationResult => {
    if (platforms.length === 0) {
        throw new Error('At least one platform must be specified for validation');
    }

    // Detect if multiple products are specified. `Platform.Any` spans all
    // products, so it is treated like a multi-product set. The DNS products
    // of AdGuard count as a product of their own, like in the tables.
    const uniqueProducts = new Set(platforms.map((platform) => platform.toPath()[0]));
    if (uniqueProducts.size > 1 || uniqueProducts.has(ProductCode.Any)) {
        // Multiple products specified, skip validation
        return { valid: true };
    }

    // The first platform is enough, because all are the same product. Only the DNS products do not have the same
    // modifiers and do not read the values in the same way, so a value must be valid for each of them that has the
    // modifier.
    const dnsPlatforms = platforms.filter((platform) => (
        platform.isDns && modifiersCompatibilityTable.supports(modifier.name.value, platform)
    ));
    const results = (dnsPlatforms.length > 0 ? dnsPlatforms : platforms.slice(0, 1)).map((platform) => (
        validateForPlatform(platform, modifier, isException, isDollarSignAllowed)
    ));

    return results.find(({ valid }) => !valid) ?? results[0];
};

/**
 * Validates a modifier whose name is known only in lower case, e.g. `$SCRIPT`.
 *
 * @param platforms Platforms to validate against.
 * @param modifier Parsed modifier AST node.
 * @param name Modifier name in lower case.
 * @param isException Whether the modifier is used in exception rule.
 * @param isDollarSignAllowed Whether a `$` in the value is not a problem, because of the rest of the rule.
 *
 * @returns Result of modifier validation.
 */
const validateNameInOtherCase = (
    platforms: Platform[],
    modifier: Modifier,
    name: string,
    isException: boolean,
    isDollarSignAllowed: boolean,
): ValidationResult => {
    const problem = ModifierChecks.checkNameCase(modifier.name.value, platforms);

    if (!problem.isWarning) {
        return getInvalidValidationResult(problem.message);
    }

    return addProblem(
        validateForSpecificProduct(
            platforms,
            { ...modifier, name: { ...modifier.name, value: name } },
            isException,
            isDollarSignAllowed,
        ),
        problem,
    );
};

/**
 * Modifier validator class.
 */
class ModifierValidator {
    /**
     * Simply checks whether the modifier exists in any adblocker.
     *
     * **Deprecated** and **removed** modifiers are considered as **existent**.
     *
     * @param modifier Already parsed modifier AST node.
     *
     * @returns True if modifier exists, false otherwise.
     */
    // eslint-disable-next-line class-methods-use-this
    public exists = (modifier: Modifier): boolean => {
        return modifiersCompatibilityTable.has(modifier.name.value);
    };

    /**
     * Checks whether the given `modifier` is valid for specified `platforms`.
     * It checks whether the modifier is supported by the product, deprecated, assignable, negatable, etc.
     *
     * It checks only this one modifier. It does not know the other modifiers of
     * the rule, so it does not report modifiers that cannot be used together. With
     * Manifest V3, it does not report domains that only the browser does not
     * support, e.g. `$domain=/ads/`, because the extension applies some rules itself.
     *
     * @param platforms Platforms to check the modifier for. Can be a specific platform (e.g., [AdgExtChrome])
     * or a generic platform (e.g., [AdgAny]), or combination of multiple products (e.g., [AdgAny, UboAny]).
     * A legacy `GenericPlatform` or `SpecificPlatform` bitmask is also accepted.
     * @param modifier Modifier AST node.
     * @param isException Whether the modifier is used in exception rule, default to false.
     * Needed to check whether the modifier is allowed only in blocking or exception rules.
     * @param isDollarSignAllowed Whether a `$` in the value is not a problem, because of the rest of the rule, default
     * to false. AdGuard apps look for the start of the modifiers in the whole rule, but this method does not know it.
     *
     * @returns Result of modifier validation.
     *
     * @note For single product: validates using first platform's compatibility data. For several DNS products, a
     * value must be valid for each of them that has the modifier.
     * If multiple products are specified (e.g., [AdgAny, UboAny]) or the global
     * `Platform.Any` wildcard is used, validation is skipped and returns valid.
     */
    public validate = (
        platforms: (Platform | number)[],
        modifier: Modifier,
        isException = false,
        isDollarSignAllowed = false,
    ): ValidationResult => {
        // special case: handle noop modifier which may be used as multiple underscores (not just one)
        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#noop-modifier
        if (modifier.name.value.startsWith(UNDERSCORE)) {
            // check whether the modifier value contains something else besides underscores
            if (!isValidNoopModifier(modifier.name.value)) {
                return getInvalidValidationResult(
                    `${VALIDATION_ERROR_PREFIX.INVALID_NOOP}: '${modifier.name.value}'`,
                );
            }
        }

        const queries = platforms.flatMap((platform) => ModifierValidator.toPlatforms(platform));

        if (!this.exists(modifier)) {
            const lowerCaseName = modifier.name.value.toLowerCase();

            if (modifiersCompatibilityTable.has(lowerCaseName)) {
                return validateNameInOtherCase(queries, modifier, lowerCaseName, isException, isDollarSignAllowed);
            }

            return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.NOT_EXISTENT}: '${modifier.name.value}'`);
        }

        return validateForSpecificProduct(queries, modifier, isException, isDollarSignAllowed);
    };

    /**
     * Gets the platforms of a platform query or of a legacy bitmask.
     *
     * @param platform Platform query, or a legacy bitmask.
     *
     * @returns Platforms.
     *
     * @throws If the value is not a platform.
     */
    private static toPlatforms(platform: Platform | number): Platform[] {
        const platforms = typeof platform === 'number' ? LegacyPlatformMapper.map(platform) : [platform];

        if (!(platforms[0] instanceof Platform)) {
            throw new TypeError(`Unknown platform: ${platform}`);
        }

        return platforms;
    }
}

export const modifierValidator = new ModifierValidator();
