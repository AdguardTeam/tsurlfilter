/**
 * @file Validator for pipe-separated apps.
 */

import { parseAppList } from '../../ast-utils/parsing';
import { type AppList } from '../../nodes';
import { WILDCARD } from '../../utils/constants';
import { RegExpUtils } from '../../utils/regexp';
import { UNESCAPED_COMMA } from '../../utils/unescaped-comma';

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
    if (RegExpUtils.isRegexPattern(value)) {
        try {
            new RegExp(value.slice(1, -1));
            return true;
        } catch {
            return false;
        }
    }

    // The products use any other text as a name, e.g. `Example App (x64).exe`. A comma
    // must be escaped, and a wildcard works only at the end.
    const name = value.endsWith(WILDCARD) ? value.slice(0, -WILDCARD.length) : value;

    return name.length > 0 && !name.includes(WILDCARD) && !UNESCAPED_COMMA.test(name);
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
        if (e instanceof Error) {
            ctx.addError(ValueIssueId.AppListParseError, { message: e.message });
        } else {
            ctx.addError(ValueIssueId.AppListSyntaxError);
        }
        return;
    }

    if (appList.children.length === 0) {
        ctx.addError(ValueIssueId.EmptyAppList);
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
