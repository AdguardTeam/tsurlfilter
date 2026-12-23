/**
 * @file Validator for the steps of the $urlskip modifier.
 */

import { RegExpUtils } from '../../utils/regexp';

import { type ValidationContext, type Validator } from './types';

/**
 * Steps that have a fixed form.
 *
 * @see {@link https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#urlskip}
 */
const FIXED_STEPS: ReadonlySet<string> = new Set([
    '#',
    '+https',
    '-base64',
    '-safebase64',
    '-uricomponent',
    '-blocked',
]);

/**
 * Matches a step that extracts a parameter by its name or by its position.
 */
const PARAMETER_STEP = /^(?:\?.+|&[1-9]\d*)$/;

/**
 * Validates urlskip_value format.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validateUrlskipValue = (value: string, ctx: ValidationContext): void => {
    const steps = value.trim().split(/\s+/);

    const isValid = steps.every((step) => {
        if (FIXED_STEPS.has(step) || PARAMETER_STEP.test(step)) {
            return true;
        }

        if (!RegExpUtils.isRegexPattern(step)) {
            return false;
        }

        try {
            new RegExp(step.slice(1, -1));
            return true;
        } catch {
            return false;
        }
    });

    if (!isValid) {
        ctx.addError('INVALID_URLSKIP_STEP');
    }
};

/**
 * Validator of $urlskip steps.
 */
export const UrlskipValueValidator: Validator = {
    name: 'urlskip_value',
    validate: validateUrlskipValue,
};
