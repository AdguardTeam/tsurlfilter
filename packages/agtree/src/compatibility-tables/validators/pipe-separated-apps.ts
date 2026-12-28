/**
 * @file Validator for pipe-separated apps.
 */

import { type AppList } from '../../nodes';
import { parseAppList } from '../../parser/fragments';
import { PIPE, SLASH, WILDCARD } from '../../shared/constants';
import { getErrorMessage } from '../../shared/error';
import { RegExpSyntax } from '../../shared/regexp-syntax';
import { UNESCAPED_COMMA } from '../../shared/unescaped-comma';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Checks whether the given value is a valid app name, app name prefix with a
 * wildcard, or regular expression.
 *
 * @param value App name to check.
 *
 * @returns True if valid app name, false otherwise.
 */
const isValidAppModifierValue = (value: string): boolean => {
    // Also with an escaped `/` at the end, but then the regular expression is not valid
    if (value.startsWith(SLASH) && value.endsWith(SLASH)) {
        return RegExpSyntax.isValidForApps(RegExpSyntax.unescape(value.slice(1, -1), PIPE));
    }

    // The products use any other text as a name, e.g. `Example App (x64).exe`. A comma
    // must be escaped, and a wildcard works only at the end.
    return value !== WILDCARD && !value.slice(0, -1).includes(WILDCARD) && !UNESCAPED_COMMA.test(value);
};

/**
 * Validates pipe_separated_apps format.
 * Used for $app modifier. A wildcard is allowed only at the end of a name.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validatePipeSeparatedApps = (value: string, ctx: ValidationContext): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyAppList);
        return;
    }

    let appList: AppList;
    try {
        appList = parseAppList(value);
    } catch (e: unknown) {
        ctx.addError(ValueIssueId.AppListParseError, { message: getErrorMessage(e) });
        return;
    }

    const invalidItems: string[] = [];
    for (let i = 0; i < appList.children.length; i += 1) {
        const item = appList.children[i];
        if (!isValidAppModifierValue(item.value)) {
            invalidItems.push(item.value);
        }
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidAppListValues, { values: invalidItems });
    }
};

/**
 * Pipe-separated apps validator.
 */
export const PipeSeparatedAppsValidator: Validator = {
    name: 'pipe_separated_apps',
    validate: validatePipeSeparatedApps,
};
