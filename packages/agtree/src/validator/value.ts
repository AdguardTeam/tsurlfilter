import { type Platform } from '../compatibility-tables/platform';
import { redirectResourceTable } from '../compatibility-tables/redirect-resource-bridge';
import { isRegisteredValidator, REDIRECT_RESOURCE_VALIDATOR_NAME, validate } from '../compatibility-tables/validators';
import { ValidationContext, type ValidationIssue } from '../compatibility-tables/validators/types';
import { type Modifier } from '../nodes';
import { isString } from '../utils/type-guards';

import { SOURCE_DATA_ERROR_PREFIX, VALIDATION_ERROR_PREFIX } from './constants';
import { getInvalidValidationResult, getValueRequiredValidationResult, type ValidationResult } from './helpers';

/**
 * Formats a list of values as quoted, comma-separated items: `'v1', 'v2'`.
 *
 * @param values Array of string values.
 *
 * @returns Formatted string.
 */
const formatValues = (values: unknown): string => {
    if (!Array.isArray(values)) {
        return '';
    }
    return (values as string[]).map((v) => `'${v}'`).join(', ');
};

/**
 * Checks if a string is enclosed in double quotes.
 *
 * @param s String to check.
 *
 * @returns True if double-quoted.
 */
const isDoubleQuoted = (s: string): boolean => s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"';

/**
 * Checks if an unquoted string is a valid URL.
 *
 * @param s String to check.
 *
 * @returns True if it parses as a URL.
 */
const isValidUrl = (s: string): boolean => {
    try {
        // eslint-disable-next-line no-new
        new URL(s);
        return true;
    } catch {
        return false;
    }
};

/**
 * Formats an error of the origins of a policy.
 *
 * @param prefix Error prefix.
 * @param modifierName Modifier name.
 * @param permission Policy with the error.
 *
 * @returns Formatted error string.
 */
const formatPermissionsOriginError = (prefix: string, modifierName: string, permission: string): string => {
    const separatorIndex = permission.indexOf('=');
    const directive = permission.slice(0, separatorIndex);
    const origins = permission
        .slice(separatorIndex + 1)
        .slice(1, -1)
        .split(/\s+/)
        .filter((origin) => origin.length > 0 && origin.toLowerCase() !== 'self');
    const unquote = (origin: string): string => origin.replace(/^["']|["']$/g, '');

    const failing = prefix === VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES
        // Only the first origin without double quotes is reported
        ? origins.filter((origin) => !isDoubleQuoted(origin)).slice(0, 1).map(unquote)
        : origins.map(unquote).filter((origin) => !isValidUrl(origin));

    return `${prefix}: '${modifierName}': '${directive}': ${formatValues(failing)}`;
};

/**
 * Formats a permissions sub-validator error into the legacy error string.
 *
 * @param message Internal error message from the permissions validator.
 * @param modifierName Modifier name.
 * @param permission Policy with the error.
 *
 * @returns Formatted error string.
 */
const formatPermissionsError = (message: string, modifierName: string, permission: string): string => {
    switch (message) {
        case 'Invalid permission directive': {
            const [directive] = permission.split('=');
            return `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_DIRECTIVE}: '${modifierName}': '${directive}'`;
        }
        case 'Double quotes should be used for origins':
            return formatPermissionsOriginError(
                VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES,
                modifierName,
                permission,
            );
        case 'Invalid origin URL':
            return formatPermissionsOriginError(
                VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS,
                modifierName,
                permission,
            );
        case 'Unescaped comma in permission':
            return `${VALIDATION_ERROR_PREFIX.NO_UNESCAPED_PERMISSION_COMMA}: '${modifierName}': '${permission}'`;
        case 'Dollar sign in permission':
            return `${VALIDATION_ERROR_PREFIX.DOLLAR_IN_PERMISSION}: '${modifierName}': '${permission}'`;
        default:
            return `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}'`;
    }
};

/**
 * Converts a structured validation issue from a sub-validator
 * into the human-readable error string expected by the legacy API.
 *
 * @param issue Validation issue from the sub-validator.
 * @param modifierName Modifier name for context.
 * @param modifierValue Raw modifier value string.
 *
 * @returns Formatted error string.
 */
const formatIssueAsError = (issue: ValidationIssue, modifierName: string, modifierValue: string): string => {
    const { messageId, data } = issue;

    // Parse errors: the actual parser error message is in data.message
    if (messageId.endsWith('_PARSE_ERROR') && data?.message) {
        return String(data.message);
    }

    // Invalid list values: INVALID_*_VALUES with data.values
    if (messageId.startsWith('INVALID_') && messageId.endsWith('_VALUES') && data?.values) {
        return `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: '${modifierName}': ${formatValues(data.values)}`;
    }

    // Negated values: NEGATED_*_VALUES with data.values
    if (messageId.startsWith('NEGATED_') && messageId.endsWith('_VALUES') && data?.values) {
        return `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: '${modifierName}': ${formatValues(data.values)}`;
    }

    // Mixed method negations
    if (messageId === 'MIXED_METHOD_NEGATIONS' && data?.values) {
        return `${VALIDATION_ERROR_PREFIX.MIXED_NEGATIONS}: '${modifierName}': ${formatValues(data.values)}`;
    }

    // CSP-specific errors
    if (messageId === 'INVALID_CSP_DIRECTIVES' && data?.directives) {
        const dirs = (data.directives as string[]).map((d) => `"${d}"`).join(', ');
        return `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: '${modifierName}': ${dirs}`;
    }
    if (messageId === 'FORBIDDEN_CSP_DIRECTIVE' && data?.directive) {
        return `${VALIDATION_ERROR_PREFIX.FORBIDDEN_CSP_DIRECTIVE}: '${modifierName}': '${data.directive}'`;
    }
    if (messageId === 'CSP_DIRECTIVE_QUOTED' && data?.directive) {
        return `${VALIDATION_ERROR_PREFIX.NO_CSP_DIRECTIVE_QUOTE}: '${modifierName}': '${data.directive}'`;
    }
    if (messageId === 'CSP_DIRECTIVE_NO_VALUE' && data?.directive) {
        return `${VALIDATION_ERROR_PREFIX.NO_CSP_VALUE}: '${modifierName}': '${data.directive}'`;
    }
    if (messageId === 'EMPTY_CSP_VALUE' || messageId === 'EMPTY_CSP_DIRECTIVE' || messageId === 'NO_CSP_DIRECTIVES') {
        return `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}': "${modifierValue}"`;
    }

    // Referrer policy
    if (messageId === 'INVALID_REFERRER_POLICY_DIRECTIVE') {
        return `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: '${modifierName}': '${modifierValue}'`;
    }

    // Permissions errors
    if (messageId === 'INVALID_PERMISSIONS_VALUE' && data?.message) {
        return formatPermissionsError(String(data.message), modifierName, String(data.permission));
    }

    // Fallback: generic "value is invalid"
    return `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}'`;
};

/**
 * Checks whether the value for given `modifier` is valid.
 *
 * @param modifier Modifier AST node.
 * @param valueFormat Value format for the modifier.
 * @param valueFormatFlags Optional; RegExp flags for the value format.
 * @param platform Optional platform for platform-aware validators (e.g. `redirect_resource`).
 *
 * @returns Validation result.
 */
export const validateValue = (
    modifier: Modifier,
    valueFormat: string,
    valueFormatFlags?: string | null,
    platform?: Platform,
): ValidationResult => {
    const modifierName = modifier.name.value;
    const modifierValue = modifier.value?.value;

    // Platform-aware redirect resource validator — handled directly to avoid
    // circular dependency through validators/index.ts.
    if (valueFormat === REDIRECT_RESOURCE_VALIDATOR_NAME) {
        if (!modifierValue) {
            return getValueRequiredValidationResult(modifierName);
        }
        if (platform !== undefined) {
            // Platform available: perform full platform-aware validation.
            const tempCtx = new ValidationContext();
            redirectResourceTable.validate(modifierValue, tempCtx, platform);
            if (!tempCtx.valid) {
                return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}'`);
            }
            return { valid: true };
        }
        // No platform context: fail closed rather than silently accepting
        // cross-platform values — a uBO-only redirect must not pass ADG validation.
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}'`);
    }

    if (isRegisteredValidator(valueFormat)) {
        const ctx = new ValidationContext();
        validate(valueFormat, modifierValue ?? '', ctx, platform);

        if (!ctx.valid && ctx.issues) {
            const error = formatIssueAsError(ctx.issues[0], modifierName, modifierValue ?? '');
            return getInvalidValidationResult(error);
        }

        return { valid: true };
    }

    if (!modifierValue) {
        return getValueRequiredValidationResult(modifierName);
    }

    let regExp: RegExp;
    try {
        if (isString(valueFormatFlags)) {
            regExp = new RegExp(valueFormat, valueFormatFlags);
        } else {
            regExp = new RegExp(valueFormat);
        }
    } catch (e) {
        throw new Error(`${SOURCE_DATA_ERROR_PREFIX.INVALID_VALUE_FORMAT_REGEXP}: '${modifierName}'`);
    }

    const isValid = regExp.test(modifierValue);
    if (!isValid) {
        return getInvalidValidationResult(`${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}'`);
    }

    return { valid: true };
};
