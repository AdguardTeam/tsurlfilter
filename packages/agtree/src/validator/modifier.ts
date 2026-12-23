/**
 * @file Validator for modifiers.
 */

import { sprintf } from 'sprintf-js';

import { Platform, ProductCode } from '../compatibility-tables';
import { LegacyPlatformMapper } from '../compatibility-tables/legacy-platform-mapper';
import { modifiersCompatibilityTable } from '../compatibility-tables/modifiers';
import { PlatformType } from '../compatibility-tables/platform';
import { type Modifier } from '../nodes';
import { NEWLINE, SPACE, UNDERSCORE } from '../utils/constants';
import { isValidNoopModifier } from '../utils/noop-modifier';

import { SOURCE_DATA_ERROR_PREFIX, VALIDATION_ERROR_PREFIX } from './constants';
import { getInvalidValidationResult, getValueRequiredValidationResult, type ValidationResult } from './helpers';
import { validateValue } from './value';

/**
 * Matches a comma that is not directly after a backslash.
 */
const UNESCAPED_COMMA = /(?:^|[^\\]),/;

/**
 * Checks the commas of a valid modifier value. AdGuard apps split the modifier
 * list at every unescaped comma, also inside a regular expression.
 *
 * @param platform Platform to validate against.
 * @param modifier Parsed modifier AST node.
 * @param result Validation result of the modifier.
 *
 * @returns The given result, or a result that reports the comma.
 */
const checkUnescapedComma = (platform: Platform, modifier: Modifier, result: ValidationResult): ValidationResult => {
    if (
        !result.valid
        || platform.product !== ProductCode.Adg
        || !modifier.value
        || !UNESCAPED_COMMA.test(modifier.value.value)
    ) {
        return result;
    }

    const message = `${VALIDATION_ERROR_PREFIX.UNESCAPED_COMMA}: '${modifier.name.value}'`;

    return platform.type === PlatformType.Os
        ? getInvalidValidationResult(message)
        : { valid: true, warn: result.warn ? `${result.warn}; ${message}` : message };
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
 *
 * @returns Result of modifier validation.
 */
const validateForSpecificProduct = (
    platforms: Platform[],
    modifier: Modifier,
    isException: boolean,
): ValidationResult => {
    const modifierName = modifier.name.value;

    if (platforms.length === 0) {
        throw new Error('At least one platform must be specified for validation');
    }

    // Detect if multiple products are specified. `Platform.Any` spans all
    // products, so it is treated like a multi-product set.
    const uniqueProducts = new Set(platforms.map((p) => p.product));
    if (uniqueProducts.size > 1 || uniqueProducts.has(ProductCode.Any)) {
        // Multiple products specified, skip validation
        return { valid: true };
    }

    // Use the first platform for validation (all are same product)
    const platform = platforms[0];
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

    if (specificBlockerData.deprecated) {
        if (!specificBlockerData.deprecationMessage) {
            throw new Error(`${SOURCE_DATA_ERROR_PREFIX.NO_DEPRECATION_MESSAGE}: '${modifierName}'`);
        }
        // prepare the message which is multiline in the yaml file
        const warn = specificBlockerData.deprecationMessage.replace(NEWLINE, SPACE);
        return {
            valid: true,
            warn,
        };
    }

    if (specificBlockerData.blockOnly && isException) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.BLOCK_ONLY}: '${modifierName}'`);
    }

    if (specificBlockerData.exceptionOnly && !isException) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY}: '${modifierName}'`);
    }

    // e.g. '~domain=example.com'
    if (!specificBlockerData.negatable && modifier.exception) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER}: '${modifierName}'`);
    }

    // e.g. 'domain'
    if (specificBlockerData.assignable) {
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
            if (specificBlockerData.valueOptional) {
                /**
                 * Some modifiers may omit the value only in exception rules,
                 * e.g. '@@||example.com^$urltransform' is valid,
                 * but '||example.com^$urltransform' is not.
                 */
                if (!specificBlockerData.valueOptionalExceptionOnly || isException) {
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

        if (!specificBlockerData.valueFormat) {
            throw new Error(`${SOURCE_DATA_ERROR_PREFIX.NO_VALUE_FORMAT_FOR_ASSIGNABLE}: '${modifierName}'`);
        }

        return checkUnescapedComma(
            platform,
            modifier,
            validateValue(modifier, specificBlockerData.valueFormat, specificBlockerData.valueFormatFlags, platform),
        );
    }

    if (modifier?.value) {
        // e.g. 'third-party=true'
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN}: '${modifierName}'`);
    }

    return { valid: true };
};

/**
 * Validates a modifier whose name is known only in lower case, e.g. `$SCRIPT`.
 * AdGuard apps ignore the letter case of modifier names, other products do not.
 *
 * @param platforms Platforms to validate against.
 * @param modifier Parsed modifier AST node.
 * @param name Modifier name in lower case.
 * @param isException Whether the modifier is used in exception rule.
 *
 * @returns Result of modifier validation.
 */
const validateNameInOtherCase = (
    platforms: Platform[],
    modifier: Modifier,
    name: string,
    isException: boolean,
): ValidationResult => {
    const isAdgOs = platforms.length > 0 && platforms.every(({ product, type }) => (
        product === ProductCode.Adg && type === PlatformType.Os
    ));

    if (!isAdgOs) {
        return getInvalidValidationResult(
            `${VALIDATION_ERROR_PREFIX.NAME_CASE_SENSITIVE}: '${modifier.name.value}', use '${name}'`,
        );
    }

    const result = validateForSpecificProduct(
        platforms,
        { ...modifier, name: { ...modifier.name, value: name } },
        isException,
    );

    if (!result.valid) {
        return result;
    }

    const message = `${VALIDATION_ERROR_PREFIX.NAME_NOT_LOWER_CASE}: '${modifier.name.value}'`;

    return { valid: true, warn: result.warn ? `${result.warn}; ${message}` : message };
};

// TODO: move to modifier.ts and use index.ts only for exporting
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
     * the rule, so it does not report modifiers that cannot be used together.
     *
     * @param platforms Platforms to check the modifier for. Can be a specific platform (e.g., [AdgExtChrome])
     * or a generic platform (e.g., [AdgAny]), or combination of multiple products (e.g., [AdgAny, UboAny]).
     * A legacy `GenericPlatform` or `SpecificPlatform` bitmask is also accepted.
     * @param modifier Modifier AST node.
     * @param isException Whether the modifier is used in exception rule, default to false.
     * Needed to check whether the modifier is allowed only in blocking or exception rules.
     *
     * @returns Result of modifier validation.
     *
     * @note For single product: validates using first platform's compatibility data.
     * If multiple products are specified (e.g., [AdgAny, UboAny]) or the global
     * `Platform.Any` wildcard is used, validation is skipped and returns valid.
     */
    public validate = (platforms: (Platform | number)[], modifier: Modifier, isException = false): ValidationResult => {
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
                return validateNameInOtherCase(queries, modifier, lowerCaseName, isException);
            }

            return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.NOT_EXISTENT}: '${modifier.name.value}'`);
        }

        return validateForSpecificProduct(queries, modifier, isException);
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

        if (platforms.length === 0 || !(platforms[0] instanceof Platform)) {
            throw new TypeError(`Unknown platform: ${platform}`);
        }

        return platforms;
    }
}

export const modifierValidator = new ModifierValidator();
