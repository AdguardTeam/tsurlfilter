/**
 * @file Schema for Extended CSS pseudo-class data.
 */

import zod from 'zod';

import { getErrorMessage } from '../../shared/error';
import {
    ExtendedCssPseudoClassArgumentType,
    ExtendedCssPseudoClassParentheses,
} from '../extended-css-pseudo-class-types';
import { zodToCamelCase } from '../utils/zod-camelcase';

import {
    baseCompatibilityDataSchema,
    baseRefineLogic,
    booleanSchema,
    nonEmptyStringSchema,
} from './base';

/**
 * Zod schema for Extended CSS pseudo-class data.
 */
export const extendedCssPseudoClassDataSchema = zodToCamelCase(baseCompatibilityDataSchema.extend({
    /**
     * Whether browsers know the pseudo-class too, and the product can leave it to them. It is about the name,
     * not about the aliases.
     */
    native: booleanSchema.default(false),

    /**
     * Whether the product has its own implementation. If `false`, only the browser handles the pseudo-class,
     * so its argument cannot contain extended pseudo-classes.
     */
    extended: booleanSchema.default(true),

    /**
     * Whether the pseudo-class does something with the selected elements instead of selecting them, e.g. `:remove()`.
     */
    action: booleanSchema.default(false),

    /**
     * Whether the pseudo-class can be used only at the end of the selector. Only an action can follow it.
     */
    end_only: booleanSchema.default(false),

    /**
     * Whether the product accepts the pseudo-class in HTML filtering rules. It is about the name, not about the
     * aliases. It is `false` on platforms without such rules.
     */
    html_filtering: booleanSchema.default(false),

    /**
     * Kind of the argument. If it is `null`, then the pseudo-class has no argument.
     */
    argument_type: zod.nativeEnum(ExtendedCssPseudoClassArgumentType).nullable().default(null),

    /**
     * Regular expression for the argument. It does not check everything, e.g. whether a selector is valid.
     */
    argument_format: nonEmptyStringSchema.nullable().default(null),

    /**
     * Whether the parentheses are required, optional or forbidden.
     */
    parentheses: zod.nativeEnum(ExtendedCssPseudoClassParentheses).default(ExtendedCssPseudoClassParentheses.Required),
}).superRefine((data, ctx) => {
    baseRefineLogic(data, ctx);

    if (!data.native && !data.extended) {
        ctx.addIssue({
            code: zod.ZodIssueCode.custom,
            message: 'native or extended must be true',
        });
    }

    if (data.action && !data.end_only) {
        ctx.addIssue({
            code: zod.ZodIssueCode.custom,
            message: 'end_only is required for actions',
        });
    }

    if (data.argument_type && data.parentheses === ExtendedCssPseudoClassParentheses.Forbidden) {
        ctx.addIssue({
            code: zod.ZodIssueCode.custom,
            message: 'argument_type is not allowed if the parentheses are forbidden',
        });
    }

    if (data.argument_format) {
        if (!data.argument_type) {
            ctx.addIssue({
                code: zod.ZodIssueCode.custom,
                message: 'argument_type is required for argument_format',
            });
        }

        try {
            new RegExp(data.argument_format);
        } catch (error: unknown) {
            ctx.addIssue({
                code: zod.ZodIssueCode.custom,
                message: getErrorMessage(error),
            });
        }
    }
}));

/**
 * Type of the Extended CSS pseudo-class data schema.
 */
export type ExtendedCssPseudoClassDataSchema = zod.infer<typeof extendedCssPseudoClassDataSchema>;
