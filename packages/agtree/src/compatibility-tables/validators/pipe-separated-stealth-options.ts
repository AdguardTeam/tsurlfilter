/**
 * @file Validator for pipe-separated stealth options.
 */

import { parseStealthOptionList } from '../../ast-utils/parsing';
import { type StealthOptionList } from '../../nodes';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Allowed stealth options for $stealth modifier.
 *
 * @see {@link https://adguard.app/kb/general/ad-filtering/create-own-filters/#stealth-modifier}
 */
const ALLOWED_STEALTH_OPTIONS = new Set([
    'searchqueries',
    'donottrack',
    '3p-cookie',
    '1p-cookie',
    '3p-cache',
    '3p-auth',
    'webrtc',
    'push',
    'location',
    'flash',
    'java',
    'referrer',
    'useragent',
    'ip',
    'xclientdata',
    'dpi',
    'fingerprinting',
]);

/**
 * Validates pipe_separated_stealth_options format.
 * Used for $stealth modifier. Does not allow negation.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validatePipeSeparatedStealthOptions = (value: string, ctx: ValidationContext): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyStealthOptionList);
        return;
    }

    let stealthOptionsList: StealthOptionList;
    try {
        stealthOptionsList = parseStealthOptionList(value);
    } catch (e: unknown) {
        if (e instanceof Error) {
            ctx.addError(ValueIssueId.StealthOptionListParseError, { message: e.message });
        } else {
            ctx.addError(ValueIssueId.StealthOptionListSyntaxError);
        }
        return;
    }

    const negatedItems: string[] = [];
    const invalidItems: string[] = [];

    for (let i = 0; i < stealthOptionsList.children.length; i += 1) {
        const item = stealthOptionsList.children[i];
        if (item.exception) {
            negatedItems.push(item.value);
        }
        if (!ALLOWED_STEALTH_OPTIONS.has(item.value)) {
            invalidItems.push(item.value);
        }
    }

    if (negatedItems.length > 0) {
        ctx.addError(ValueIssueId.NegatedStealthOptionValues, { values: negatedItems });
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidStealthOptionListValues, { values: invalidItems });
    }
};

/**
 * Pipe-separated stealth options validator.
 */
export const PipeSeparatedStealthOptionsValidator: Validator = {
    name: 'pipe_separated_stealth_options',
    validate: validatePipeSeparatedStealthOptions,
};
