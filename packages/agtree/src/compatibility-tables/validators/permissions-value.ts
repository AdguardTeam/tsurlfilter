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
} from '../../utils/constants';
import { QuoteType, QuoteUtils } from '../../utils/quotes';
import { type Platform, PlatformType, ProductCode } from '../platform';

import { type ValidationContext, type Validator } from './types';

/**
 * One of available tokens for $permission modifier value.
 *
 * @see {@link https://w3c.github.io/webappsec-permissions-policy/#structured-header-serialization}
 */
const PERMISSIONS_TOKEN_SELF = 'self';

/**
 * One of allowlist values for $permissions modifier.
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/HTTP/Permissions_Policy#allowlists}
 */
const EMPTY_PERMISSIONS_ALLOWLIST = `${OPEN_PARENTHESIS}${CLOSE_PARENTHESIS}`;

/**
 * Matches the separator of permissions: `|` or an escaped comma.
 */
const PERMISSIONS_SEPARATOR = /\||\\,/;

/**
 * Matches a directive name. The names are not checked against a list, because the adblockers accept any of them.
 */
const DIRECTIVE_NAME = /^[a-z][a-z\d-]*$/;

/**
 * Matches a `$` that starts the modifier list for AdGuard apps, so it cuts the value: an unescaped `$` before a
 * letter, before `~` or at the end.
 */
const MODIFIER_LIST_START = /(?:^|[^\\])\$(?:[a-z~]|$)/i;

/**
 * Checks whether the given origin is valid for Permissions allowlist.
 *
 * @param rawOrigin The raw origin.
 *
 * @returns Error message if invalid, null if valid.
 */
const isValidPermissionsOrigin = (rawOrigin: string): string | null => {
    const actualQuoteType = QuoteUtils.getStringQuoteType(rawOrigin);
    if (actualQuoteType !== QuoteType.Double) {
        return 'Double quotes should be used for origins';
    }

    const origin = QuoteUtils.removeQuotes(rawOrigin);
    try {
        new URL(origin);
    } catch (e) {
        return 'Invalid origin URL';
    }

    return null;
};

/**
 * Validates permission allowlist origins.
 *
 * @param allowlistChunks Array of allowlist chunks.
 *
 * @returns Error message if invalid, null if valid.
 */
const validatePermissionAllowlistOrigins = (allowlistChunks: string[]): string | null => {
    for (let i = 0; i < allowlistChunks.length; i += 1) {
        const chunk = allowlistChunks[i].trim();
        if (chunk.length === 0) {
            continue;
        }
        if (chunk.toLowerCase() === PERMISSIONS_TOKEN_SELF) {
            continue;
        }
        if (QuoteUtils.getStringQuoteType(chunk) !== QuoteType.Double) {
            return 'Double quotes should be used for origins';
        }
        const originError = isValidPermissionsOrigin(chunk);
        if (originError) {
            return originError;
        }
    }

    return null;
};

/**
 * Validates permission allowlist.
 *
 * @param allowlist Allowlist value.
 *
 * @returns Error message if invalid, null if valid.
 */
const validatePermissionAllowlist = (allowlist: string): string | null => {
    if (allowlist === WILDCARD || allowlist === EMPTY_PERMISSIONS_ALLOWLIST) {
        return null;
    }

    if (!(allowlist.startsWith(OPEN_PARENTHESIS) && allowlist.endsWith(CLOSE_PARENTHESIS))) {
        return 'Invalid allowlist format';
    }

    const allowlistChunks = allowlist.slice(1, -1).split(SPACE);
    return validatePermissionAllowlistOrigins(allowlistChunks);
};

/**
 * Validates single permission.
 *
 * @param permission Single permission value.
 * @param platform Platform to validate against.
 *
 * @returns Error message if invalid, null if valid.
 */
const validateSinglePermission = (permission: string, platform?: Platform): string | null => {
    if (!permission) {
        return 'Empty permission';
    }

    if (permission.includes(COMMA)) {
        return 'Unescaped comma in permission';
    }

    const isApp = platform?.product === ProductCode.Adg && platform.type !== PlatformType.Ext;

    if ((isApp || !platform) && MODIFIER_LIST_START.test(permission)) {
        return 'Dollar sign in permission';
    }

    // Only the first `=` is a separator, an origin can contain others
    const separatorIndex = permission.indexOf(EQUALS);

    if (separatorIndex === -1 || !DIRECTIVE_NAME.test(permission.slice(0, separatorIndex))) {
        return 'Invalid permission directive';
    }

    return validatePermissionAllowlist(permission.slice(separatorIndex + EQUALS.length));
};

/**
 * Validates permissions_value format.
 * Used for $permissions modifier.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against. Only AdGuard apps reject some values with `$`.
 */
const validatePermissionsValue = (value: string, ctx: ValidationContext, platform?: Platform): void => {
    if (!value) {
        ctx.addError('EMPTY_PERMISSIONS_VALUE');
        return;
    }

    const permissions = value.split(PERMISSIONS_SEPARATOR);

    for (let i = 0; i < permissions.length; i += 1) {
        const permission = permissions[i].trim();

        const error = validateSinglePermission(permission, platform);
        if (error) {
            ctx.addError('INVALID_PERMISSIONS_VALUE', { message: error, permission });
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
