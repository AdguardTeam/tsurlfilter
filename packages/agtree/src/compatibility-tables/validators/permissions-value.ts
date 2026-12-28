/**
 * @file Validator for permissions value.
 */

import {
    CLOSE_PARENTHESIS,
    COMMA,
    EQUALS,
    OPEN_PARENTHESIS,
    SPACE,
    WILDCARD,
} from '../../shared/constants';
import { QuoteType, QuoteUtils } from '../../shared/quotes';
import { ProductCode } from '../../vocabulary/product-codes';
import { type Platform } from '../platform';

import { PermissionsProblem, ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * One of available tokens for $permissions modifier value.
 *
 * @see {@link https://w3c.github.io/webappsec-permissions-policy/#structured-header-serialization}
 */
const PERMISSIONS_TOKEN_SELF = 'self';

/**
 * Matches the separator of permissions: `|` or an escaped comma.
 */
const PERMISSIONS_SEPARATOR = /\||\\,/;

/**
 * Matches a directive name. The names are not checked against a list, because the adblockers accept any of them.
 */
const DIRECTIVE_NAME = /^[a-z][a-z\d-]*$/;

/**
 * Matches the directive that sends reports to an address. A rule that contains it is not valid in uBlock Origin,
 * except after `|`.
 */
const REPORT_DIRECTIVE = /(?:^|[,;])\s*(report-to)\b/i;

/**
 * Matches a quote or whitespace, which cannot be in an origin without its outer quotes. `URL` accepts them in an
 * address, but browsers ignore the whole policy, e.g. with a tab between two origins.
 */
const INVALID_ORIGIN_CHARACTER = /["\s]/;

/**
 * Problem of a policy.
 */
interface PermissionIssue {
    /**
     * Kind of the problem.
     */
    message: PermissionsProblem;

    /**
     * Invalid origins without quotes, if the origins have the problem.
     */
    values?: string[];
}

/**
 * Checks an origin of an allowlist.
 *
 * @param origin Origin with quotes.
 *
 * @returns Problem of the origin, or `null` if it is valid.
 */
const getOriginProblem = (origin: string): PermissionsProblem | null => {
    if (QuoteUtils.getStringQuoteType(origin) !== QuoteType.Double) {
        return PermissionsProblem.OriginQuotes;
    }

    const url = QuoteUtils.removeQuotes(origin);

    if (INVALID_ORIGIN_CHARACTER.test(url)) {
        return PermissionsProblem.InvalidOrigin;
    }

    try {
        new URL(url);
    } catch (e) {
        return PermissionsProblem.InvalidOrigin;
    }

    return null;
};

/**
 * Validates an allowlist.
 *
 * @param allowlist Allowlist value.
 *
 * @returns The first problem, or `null` if the allowlist is valid.
 */
const validatePermissionAllowlist = (allowlist: string): PermissionIssue | null => {
    if (allowlist === WILDCARD) {
        return null;
    }

    if (!(allowlist.startsWith(OPEN_PARENTHESIS) && allowlist.endsWith(CLOSE_PARENTHESIS))) {
        return { message: PermissionsProblem.InvalidAllowlist };
    }

    const origins = allowlist
        .slice(1, -1)
        .split(SPACE)
        .filter((origin) => origin !== '' && origin.toLowerCase() !== PERMISSIONS_TOKEN_SELF);

    for (const origin of origins) {
        const message = getOriginProblem(origin);

        if (message !== null) {
            // One origin is enough to explain the quotes
            const invalid = message === PermissionsProblem.OriginQuotes
                ? [origin]
                : origins.filter((item) => getOriginProblem(item) === message);

            return { message, values: invalid.map((item) => QuoteUtils.removeQuotes(item)) };
        }
    }

    return null;
};

/**
 * Validates single permission.
 *
 * @param permission Single permission value.
 *
 * @returns The first problem, or `null` if the permission is valid.
 */
const validateSinglePermission = (permission: string): PermissionIssue | null => {
    if (!permission) {
        return { message: PermissionsProblem.EmptyPermission };
    }

    if (permission.includes(COMMA)) {
        return { message: PermissionsProblem.UnescapedComma };
    }

    // Only the first `=` is a separator, an origin can contain others
    const separatorIndex = permission.indexOf(EQUALS);

    if (separatorIndex === -1 || !DIRECTIVE_NAME.test(permission.slice(0, separatorIndex))) {
        return { message: PermissionsProblem.InvalidDirective };
    }

    return validatePermissionAllowlist(permission.slice(separatorIndex + EQUALS.length));
};

/**
 * Validates permissions_value format.
 * Used for $permissions modifier.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. Only uBlock Origin rejects the `report-to` directive.
 */
const validatePermissionsValue = (value: string, ctx: ValidationContext, platform?: Platform): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyPermissionsValue);
        return;
    }

    const reportDirective = platform?.product === ProductCode.Ubo && REPORT_DIRECTIVE.exec(value)?.[1];

    if (reportDirective) {
        ctx.addError(ValueIssueId.InvalidPermissionsValue, {
            message: PermissionsProblem.InvalidDirective,
            permission: reportDirective,
        });
        return;
    }

    const permissions = value.split(PERMISSIONS_SEPARATOR);

    for (let i = 0; i < permissions.length; i += 1) {
        const permission = permissions[i].trim();

        const issue = validateSinglePermission(permission);
        if (issue) {
            ctx.addError(ValueIssueId.InvalidPermissionsValue, { ...issue, permission });
            return;
        }
    }
};

/**
 * Permissions value validator.
 */
export const PermissionsValueValidator: Validator = {
    name: 'permissions_value',
    validate: validatePermissionsValue,
};
