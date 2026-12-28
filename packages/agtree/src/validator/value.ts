import { type Platform } from '../compatibility-tables/platform';
import { redirectResourceTable } from '../compatibility-tables/redirect-resource-bridge';
import { isRegisteredValidator, REDIRECT_RESOURCE_VALIDATOR_NAME, validate } from '../compatibility-tables/validators';
import { DnsRewriteProblem, PermissionsProblem, ValueIssueId } from '../compatibility-tables/validators/messages';
import { ValidationContext, type ValidationIssue } from '../compatibility-tables/validators/types';
import { type Modifier } from '../nodes';
import { EQUALS } from '../shared/constants';
import { isString } from '../shared/type-guards';

import { SOURCE_DATA_ERROR_PREFIX, VALIDATION_ERROR_PREFIX } from './constants';
import { getInvalidValidationResult, getValueRequiredValidationResult, type ValidationResult } from './helpers';

/**
 * Issues with the message of the list parser.
 */
const PARSE_ERRORS: ReadonlySet<string> = new Set([
    ValueIssueId.AppListParseError,
    ValueIssueId.DomainListParseError,
    ValueIssueId.MethodListParseError,
    ValueIssueId.StealthOptionListParseError,
]);

/**
 * Issues with the invalid values of a list.
 */
const INVALID_VALUES: ReadonlySet<string> = new Set([
    ValueIssueId.InvalidAppListValues,
    ValueIssueId.InvalidDnsListValues,
    ValueIssueId.InvalidDomainListValues,
    ValueIssueId.InvalidMethodListValues,
    ValueIssueId.InvalidStealthOptionListValues,
]);

/**
 * Issues with the values of a list that cannot be negated.
 */
const NEGATED_VALUES: ReadonlySet<string> = new Set([
    ValueIssueId.NegatedDomainValues,
    ValueIssueId.NegatedStealthOptionValues,
]);

/**
 * Formats a list of values as quoted, comma-separated items: `'v1', 'v2'`.
 *
 * @param values Array of string values.
 *
 * @returns Formatted string.
 */
export const formatValues = (values: unknown): string => {
    if (!Array.isArray(values)) {
        return '';
    }
    return (values as string[]).map((v) => `'${v}'`).join(', ');
};

/**
 * Error prefixes of the problems of a policy. The other problems have the general error of the value.
 */
const PERMISSIONS_ERROR_PREFIXES: ReadonlyMap<unknown, string> = new Map([
    [PermissionsProblem.InvalidDirective, VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_DIRECTIVE],
    [PermissionsProblem.InvalidOrigin, VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS],
    [PermissionsProblem.OriginQuotes, VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES],
    [PermissionsProblem.UnescapedComma, VALIDATION_ERROR_PREFIX.NO_UNESCAPED_PERMISSION_COMMA],
]);

/**
 * Error prefixes of the problems in the value of `$dnsrewrite`.
 */
const DNS_REWRITE_ERROR_PREFIXES: ReadonlyMap<unknown, string> = new Map([
    [DnsRewriteProblem.InvalidRecord, VALIDATION_ERROR_PREFIX.INVALID_DNS_RECORD],
    [DnsRewriteProblem.InvalidRecordType, VALIDATION_ERROR_PREFIX.INVALID_DNS_RECORD_TYPE],
    [DnsRewriteProblem.InvalidResponseCode, VALIDATION_ERROR_PREFIX.INVALID_DNS_RESPONSE_CODE],
    [DnsRewriteProblem.WrongNumberOfParts, VALIDATION_ERROR_PREFIX.INVALID_DNS_REWRITE_PARTS],
]);

/**
 * Converts a structured validation issue from a sub-validator
 * into the human-readable string expected by the legacy API.
 *
 * @param issue Validation issue from the sub-validator.
 * @param modifierName Modifier name for context.
 * @param modifierValue Raw modifier value string.
 *
 * @returns Formatted error or warning.
 */
const formatIssue = (issue: ValidationIssue, modifierName: string, modifierValue: string): string => {
    const { messageId, data } = issue;

    // Parse errors: the actual parser error message is in data.message
    if (PARSE_ERRORS.has(messageId)) {
        return String(data?.message);
    }

    // Invalid list values
    if (INVALID_VALUES.has(messageId)) {
        return `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: '${modifierName}': ${formatValues(data?.values)}`;
    }

    // Regular expressions in domain lists for Safari
    if (messageId === ValueIssueId.DomainRegexpInSafari) {
        return `${VALIDATION_ERROR_PREFIX.SAFARI_DOMAIN_REGEXP}: '${modifierName}': ${formatValues(data?.values)}`;
    }

    // Negated values
    if (NEGATED_VALUES.has(messageId)) {
        return `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: '${modifierName}': ${formatValues(data?.values)}`;
    }

    // Repeated values
    if (messageId === ValueIssueId.RepeatedDnsTypes) {
        return `${VALIDATION_ERROR_PREFIX.REPEATED_VALUES}: '${modifierName}': ${formatValues(data?.values)}`;
    }

    // DNS rewrites
    const dnsRewritePrefix = DNS_REWRITE_ERROR_PREFIXES.get(data?.message);
    if (dnsRewritePrefix) {
        return `${dnsRewritePrefix}: '${modifierName}': '${modifierValue}'`;
    }

    // Mixed method negations
    if (messageId === ValueIssueId.MixedMethodNegations) {
        return `${VALIDATION_ERROR_PREFIX.MIXED_NEGATIONS}: '${modifierName}': ${formatValues(data?.values)}`;
    }

    // CSP-specific errors
    if (messageId === ValueIssueId.InvalidCspDirectives) {
        const dirs = (data?.directives as string[]).map((d) => `"${d}"`).join(', ');
        return `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: '${modifierName}': ${dirs}`;
    }
    if (messageId === ValueIssueId.ForbiddenCspDirective) {
        return `${VALIDATION_ERROR_PREFIX.FORBIDDEN_CSP_DIRECTIVE}: '${modifierName}': '${data?.directive}'`;
    }
    if (messageId === ValueIssueId.CspDirectiveQuoted) {
        return `${VALIDATION_ERROR_PREFIX.NO_CSP_DIRECTIVE_QUOTE}: '${modifierName}': '${data?.directive}'`;
    }
    if (messageId === ValueIssueId.CspDirectiveNoValue) {
        return `${VALIDATION_ERROR_PREFIX.NO_CSP_VALUE}: '${modifierName}': '${data?.directive}'`;
    }
    if (
        messageId === ValueIssueId.EmptyCspDirective
        || messageId === ValueIssueId.NoCspDirectives
    ) {
        return `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: '${modifierName}': "${modifierValue}"`;
    }

    // Referrer policy
    if (messageId === ValueIssueId.InvalidReferrerPolicyDirective) {
        return `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: '${modifierName}': '${modifierValue}'`;
    }

    // Permissions errors
    const permissionsPrefix = PERMISSIONS_ERROR_PREFIXES.get(data?.message);
    if (permissionsPrefix) {
        const permission = String(data?.permission);
        const subject = data?.message === PermissionsProblem.UnescapedComma ? permission : permission.split(EQUALS)[0];
        const origins = data?.values ? `: ${formatValues(data.values)}` : '';
        return `${permissionsPrefix}: '${modifierName}': '${subject}'${origins}`;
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

        if (!ctx.issues) {
            return { valid: true };
        }

        const message = formatIssue(ctx.issues[0], modifierName, modifierValue ?? '');
        return ctx.valid ? { valid: true, warn: message } : getInvalidValidationResult(message);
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
