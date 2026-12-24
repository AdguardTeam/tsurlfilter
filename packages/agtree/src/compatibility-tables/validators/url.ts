/**
 * @file Validator for URL values.
 */

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Validates that the value is a valid URL.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validateUrl = (value: string, ctx: ValidationContext): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyUrl);
        return;
    }

    try {
        new URL(value);
    } catch (e) {
        ctx.addError(ValueIssueId.InvalidUrl);
    }
};

/**
 * URL validator.
 */
export const UrlValidator: Validator = {
    name: 'url',
    validate: validateUrl,
};
