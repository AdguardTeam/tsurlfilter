/**
 * @file Validators for URL values, transformations and query parameter removal.
 */

import { type ValidationContext, type Validator } from './types';

/**
 * Validates that the value is a valid URL.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 */
const validateUrl = (value: string, ctx: ValidationContext): void => {
    if (!value) {
        ctx.addError('EMPTY_URL');
        return;
    }

    try {
        new URL(value);
    } catch (e) {
        ctx.addError('INVALID_URL');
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
            ctx.addError('INVALID_URL_TRANSFORM_STAGE');
            return;
        }

        const [, pattern, flags] = match;
        if (pattern !== undefined) {
            if (extension) {
                try {
                    new RegExp(pattern.replace(/\\\$/g, '$'), flags);
                } catch {
                    ctx.addError('INVALID_REGEXP');
                    return;
                }
            } else if (!/^(?:i?s?|si)$/.test(flags)) {
                ctx.addError('INVALID_URL_TRANSFORM_FLAGS');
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
 * CoreLibs substitutions support the i and s flags.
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
            ctx.addError('INVALID_REMOVE_PARAM');
            return;
        }

        try {
            for (const name of value.split('|')) {
                decodeURIComponent(name);
            }
        } catch {
            ctx.addError('INVALID_REMOVE_PARAM_ENCODING');
        }
    },
};
