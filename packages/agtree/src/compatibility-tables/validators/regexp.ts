/**
 * @file Validator for regular expression values.
 */

import { RegExpUtils } from '../../shared/regexp';
import { RegExpSyntax } from '../../shared/regexp-syntax';

import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Validates that the value is a valid regular expression.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validateRegexp = (value: string, ctx: ValidationContext): void => {
    if (!value) {
        ctx.addError(ValueIssueId.EmptyRegexp);
        return;
    }

    if (!RegExpSyntax.isValid(RegExpUtils.isRegexPattern(value) ? value.slice(1, -1) : value)) {
        ctx.addError(ValueIssueId.InvalidRegexp);
    }
};

/**
 * Regexp validator.
 */
export const RegexpValidator: Validator = {
    name: 'regexp',
    validate: validateRegexp,
};
