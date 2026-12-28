/**
 * @file Validator for pipe-separated HTTP methods.
 */

import { type MethodList } from '../../nodes';
import { parseMethodList } from '../../parser/fragments';
import { getErrorMessage } from '../../shared/error';
import { ProductCode } from '../../vocabulary/product-codes';
import { type Platform, PlatformType } from '../platform';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Methods that every product knows.
 *
 * @see {@link https://adguard.app/kb/general/ad-filtering/create-own-filters/#method-modifier}
 * @see {@link https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#method}
 */
const METHODS: ReadonlySet<string> = new Set([
    'connect',
    'delete',
    'get',
    'head',
    'options',
    'patch',
    'post',
    'put',
]);

/**
 * Method that only AdGuard knows.
 */
const ADG_METHOD = 'trace';

/**
 * Checks whether a product accepts a method. The AdGuard browser extensions ignore the letter case, and uBlock Origin
 * accepts a name in lower case or in upper case. The other products accept only lower case.
 *
 * @param method Method, as it is written in the rule.
 * @param platform Platform to validate against.
 *
 * @returns `true` if the product accepts the method, `false` otherwise.
 */
const isValidMethod = (method: string, platform?: Platform): boolean => {
    const name = method.toLowerCase();
    const isAdg = platform?.product === ProductCode.Adg;

    if (!METHODS.has(name) && !(isAdg && name === ADG_METHOD)) {
        return false;
    }

    return method === name
        || (isAdg && platform.type === PlatformType.Ext)
        || (platform?.product === ProductCode.Ubo && method === method.toUpperCase());
};

/**
 * Validates pipe_separated_methods format.
 * Used for $method modifier. All methods must be consistently negated or not negated.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform Platform to validate against.
 */
const validatePipeSeparatedMethods = (value: string, ctx: ValidationContext, platform?: Platform): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyMethodList);
        return;
    }

    let methodList: MethodList;
    try {
        methodList = parseMethodList(value);
    } catch (e: unknown) {
        ctx.addError(ValueIssueId.MethodListParseError, { message: getErrorMessage(e) });
        return;
    }

    const firstException = methodList.children[0].exception;
    const invalidItems: string[] = [];
    const inconsistentItems: string[] = [];

    for (const method of methodList.children) {
        if (!isValidMethod(method.value, platform)) {
            invalidItems.push(method.value);
        }

        if (method.exception !== firstException) {
            inconsistentItems.push(method.value);
        }
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidMethodListValues, { values: invalidItems });
    }

    if (inconsistentItems.length > 0) {
        ctx.addError(ValueIssueId.MixedMethodNegations, { values: inconsistentItems });
    }
};

/**
 * Pipe-separated methods validator.
 */
export const PipeSeparatedMethodsValidator: Validator = {
    name: 'pipe_separated_methods',
    validate: validatePipeSeparatedMethods,
};
