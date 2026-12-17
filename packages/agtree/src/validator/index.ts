/**
 * @file Validator for modifiers.
 */

import { sprintf } from 'sprintf-js';

import {
    type AnyPlatform,
    GenericPlatform,
    getHumanReadablePlatformName,
    hasPlatformMultipleProducts,
    isGenericPlatform,
    stringifyPlatforms,
} from '../compatibility-tables';
import { modifiersCompatibilityTable } from '../compatibility-tables/modifiers';
import { type Modifier } from '../nodes';
import { NEWLINE, SPACE, UNDERSCORE } from '../utils/constants';
import { isValidNoopModifier } from '../utils/noop-modifier';

import { SOURCE_DATA_ERROR_PREFIX, VALIDATION_ERROR_PREFIX } from './constants';
import { getInvalidValidationResult, getValueRequiredValidationResult, type ValidationResult } from './helpers';
import { validateValue } from './value';

/**
 * Fully checks whether the given `modifier` is valid for a specific product platform:
 * is it supported by the product, deprecated, assignable, negatable, etc.
 *
 * @param platform Platform to check the modifier for. Must be a specific platform (e.g., AdgExtChrome)
 * or a generic platform for a single product (e.g., AdgAny, UboExtChromium).
 * If multiple products are specified, validation is skipped and returns valid.
 * @param modifier Parsed modifier AST node.
 * @param isException Whether the modifier is used in exception rule.
 * Needed to check whether the modifier is allowed only in blocking or exception rules.
 *
 * @returns Result of modifier validation.
 */
const validateForSpecificProduct = (
    platform: AnyPlatform,
    modifier: Modifier,
    isException: boolean,
): ValidationResult => {
    if (platform === 0) {
        throw new Error('No platforms specified');
    }

    const isGeneric = isGenericPlatform(platform);

    // Skip validation if multiple products are specified
    if (isGeneric && hasPlatformMultipleProducts(platform)) {
        return { valid: true };
    }

    const modifierName = modifier.name.value;

    // needed for validation of negation, assignment, etc.
    // Use getSingle for specific platforms, getFirst for generic platforms
    const specificBlockerData = isGeneric
        ? modifiersCompatibilityTable.getFirst(modifierName, platform)
        : modifiersCompatibilityTable.getSingle(modifierName, platform);

    // The lookups above find the row by any name or alias of any product,
    // e.g. 'redirect' finds the ABP 'rewrite' record of the same row,
    // so the name itself must also be native to the requested platform
    if (!specificBlockerData || !modifiersCompatibilityTable.exists(modifierName, platform)) {
        // a union of platforms of one product may have no predefined name, e.g. 'adg_os_windows|adg_ext_chrome'
        const platformName = isGeneric && !Object.values<number>(GenericPlatform).includes(platform)
            ? stringifyPlatforms(platform)
            : getHumanReadablePlatformName(platform);

        return getInvalidValidationResult(sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, platformName));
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

        return validateValue(modifier, specificBlockerData.valueFormat, specificBlockerData.valueFormatFlags);
    }

    if (modifier?.value) {
        // e.g. 'third-party=true'
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN}: '${modifierName}'`);
    }

    return { valid: true };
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
        return modifiersCompatibilityTable.existsAny(modifier.name.value);
    };

    /**
     * Checks whether the given `modifier` is valid for specified `platforms`.
     * It checks whether the modifier is supported by the product, deprecated, assignable, negatable, etc.
     *
     * @param platforms Platforms to check the modifier for. Can be a specific platform (e.g., AdgExtChrome)
     * or a generic platform (e.g., AdgAny, UboExtChromium, or combination of multiple products).
     * @param modifier Modifier AST node.
     * @param isException Whether the modifier is used in exception rule, default to false.
     * Needed to check whether the modifier is allowed only in blocking or exception rules.
     *
     * @returns Result of modifier validation.
     *
     * @note For single product: specific platforms use exact lookup, generic platforms use first match.
     * The modifier name or alias must be native to the product, e.g. `$redirect` is not valid for Adblock Plus.
     * ABP `$rewrite` rules have to be converted to AdGuard syntax before AdGuard validation.
     * If multiple products are specified (e.g., AdgAny | UboAny), only the noop syntax and the existence
     * of the modifier in any product are checked, product-specific checks are skipped.
     */
    public validate = (platforms: AnyPlatform, modifier: Modifier, isException = false): ValidationResult => {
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

        if (!this.exists(modifier)) {
            return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.NOT_EXISTENT}: '${modifier.name.value}'`);
        }

        return validateForSpecificProduct(platforms, modifier, isException);
    };
}

export const modifierValidator = new ModifierValidator();
