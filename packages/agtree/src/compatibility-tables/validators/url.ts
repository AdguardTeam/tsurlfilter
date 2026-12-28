/**
 * @file Validators for URL values, transformations and query parameter removal.
 */

import { DOLLAR_SIGN } from '../../shared/constants';
import { APP_ESCAPED_CHARACTERS, RegExpSyntax } from '../../shared/regexp-syntax';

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

/**
 * Checks each substitution or decoding stage. Pipes inside the pattern or replacement
 * belong to the substitution. Escaped slashes do not end either field.
 *
 * @param value Complete pipeline.
 * @param ctx Context for validation errors.
 * @param extension Whether to use the browser extension's JavaScript regexp syntax.
 */
const validatePipeline = (value: string, ctx: ValidationContext, extension: boolean): void => {
    const stage = /(?:pct|b64|\/((?:\\.|[^\\/])+)\/(?:\\.|[^\\/])*\/([a-z]*))(?=\||$)/y;

    while (true) {
        const match = stage.exec(value);
        if (!match) {
            ctx.addError(ValueIssueId.InvalidUrlTransformStage);
            return;
        }

        const [, pattern, flags] = match;
        if (pattern !== undefined) {
            if (!extension && !/^(?:i?s?|si)$/.test(flags)) {
                ctx.addError(ValueIssueId.InvalidUrlTransformFlags);
                return;
            }

            const source = RegExpSyntax.unescape(pattern, extension ? DOLLAR_SIGN : APP_ESCAPED_CHARACTERS);
            const isValid = extension ? RegExpSyntax.isValid(source, flags) : RegExpSyntax.isValidForApps(source);

            if (!isValid) {
                ctx.addError(ValueIssueId.InvalidRegexp);
                return;
            }
        }

        if (stage.lastIndex === value.length) {
            return;
        }
        // Skip the pipe matched by the lookahead.
        stage.lastIndex += 1;
    }
};

/**
 * CoreLibs substitutions support the i and s flags, and their own syntax of regular expressions.
 */
export const AppUrlTransformValidator: Validator = {
    name: 'app_url_transform',
    validate: (value, ctx) => validatePipeline(value, ctx, false),
};

/**
 * The extension compiles substitutions as JavaScript regular expressions.
 */
export const ExtensionUrlTransformValidator: Validator = {
    name: 'extension_url_transform',
    validate: (value, ctx) => validatePipeline(value, ctx, true),
};

/**
 * MV3 splits parameter names on literal pipes before percent-decoding each name.
 * An encoded pipe therefore belongs to the name.
 */
export const Mv3RemoveParamValidator: Validator = {
    name: 'mv3_remove_param',
    validate: (value, ctx) => {
        if (!value || value.startsWith('~') || value.startsWith('/')) {
            ctx.addError(ValueIssueId.InvalidRemoveParam);
            return;
        }

        try {
            for (const name of value.split('|')) {
                decodeURIComponent(name);
            }
        } catch {
            ctx.addError(ValueIssueId.InvalidRemoveParamEncoding);
        }
    },
};
